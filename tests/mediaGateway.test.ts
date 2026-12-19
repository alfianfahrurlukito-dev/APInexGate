import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'

process.env.DB_PATH = ':memory:'

const { registerGatewayRoutes } = await import('../server/gateway.ts')
const { createProviderKey, deleteProviderKey } = await import('../server/providerKeys.ts')
const { db, id, nowIso } = await import('../server/db.ts')
const Fastify = (await import('fastify')).default

function balanceOf(userId: string): number {
  return (db.prepare('SELECT balance_tokens FROM users WHERE id = ?').get(userId) as { balance_tokens: number })
    .balance_tokens
}

test('media gateway bills images and voice from the USD wallet', async () => {
  const { setGlobalDispatcher, getGlobalDispatcher, MockAgent } = await import('undici')
  const prevDispatcher = getGlobalDispatcher()
  const mockAgent = new MockAgent()
  mockAgent.disableNetConnect()
  setGlobalDispatcher(mockAgent)

  const pool = mockAgent.get('https://api.apinex.bond')
  pool
    .intercept({ path: '/v1/images/generations', method: 'POST' })
    .reply(200, {
      created: 1,
      data: [{ b64_json: 'aGVsbG8=' }],
      usage: { cost_tokens: 1000 },
    })
  pool
    .intercept({ path: '/v1/images/edits', method: 'POST' })
    .reply(200, { created: 1, data: [{ url: 'https://example.test/img.png' }] })
    .persist()
  pool
    .intercept({ path: '/v1/tools/voice/tts', method: 'POST' })
    .reply(200, {
      object: 'audio',
      format: 'mp3',
      content_type: 'audio/mpeg',
      audio_base64: 'aGVsbG8=',
      usage: { unit: 'character', units: 10, cost_tokens: 600, model: 'aura-2-thalia-en' },
    })
    .persist()
  pool
    .intercept({ path: '/v1/tools/voice/stt?language=ru', method: 'POST' })
    .reply(200, {
      metadata: { duration: 2.1 },
      results: { channels: [{ alternatives: [{ transcript: 'halo' }] }] },
      usage: { unit: 'second', units: 2, cost_tokens: 800, model: 'nova-3' },
    })
    .persist()
  pool
    .intercept({ path: '/v1/images/generations', method: 'POST' })
    .reply(400, { error: { message: 'bad prompt' } })

  try {
    db.exec('DELETE FROM provider_keys')
    const pkey = createProviderKey({
      provider: 'apinex',
      email: 'upstream@apinex.bond',
      secret: 'sk-apx-media-upstream-key',
    })

    const app = Fastify()
    app.addContentTypeParser('audio/ogg', { parseAs: 'buffer' }, (_request, body, done) => done(null, body))
    await registerGatewayRoutes(app)

    const userId = id('user_media')
    const keyId = id('key_media')
    const rawSecret = 'sk-test-media-key'
    const secretHash = createHash('sha256').update(rawSecret).digest('hex')
    const now = nowIso()
    db.prepare(
      `INSERT INTO users (id, name, email, plan, status, balance_cents, balance_tokens, requests, created_at)
       VALUES (?, 'Media User', ?, 'default', 'active', 100, 1000000, 0, ?)`,
    ).run(userId, `${userId}@example.test`, now)
    db.prepare(
      `INSERT INTO api_keys (id, user_id, name, prefix, secret_hash, secret, status, created_at)
       VALUES (?, ?, 'Media Key', 'sk-media', ?, ?, 'active', ?)`,
    ).run(keyId, userId, secretHash, rawSecret, now)

    const auth = { authorization: `Bearer ${rawSecret}` }

    // Image generation: upstream cost 1,000 × 1.5 markup = 1,500 wallet micros
    const imgRes = await app.inject({
      method: 'POST',
      url: '/v1/images/generations',
      headers: auth,
      payload: { model: 'grok-imagine-2', prompt: 'a cat' },
    })
    assert.equal(imgRes.statusCode, 200)
    assert.equal(imgRes.json().model, 'grok-imagine-2')
    assert.equal(balanceOf(userId), 1_000_000 - 1_500)

    // Image edits without upstream cost: fallback $0.05 = 50,000 wallet micros
    const editRes = await app.inject({
      method: 'POST',
      url: '/v1/images/edits',
      headers: auth,
      payload: { model: 'grok-imagine-2', prompt: 'make it blue', image: 'data:image/png;base64,AQI=' },
    })
    assert.equal(editRes.statusCode, 200)
    assert.equal(balanceOf(userId), 1_000_000 - 1_500 - 50_000)

    // TTS: upstream cost 600 × 1.5 = 900 wallet micros, usage cost hidden
    const ttsRes = await app.inject({
      method: 'POST',
      url: '/v1/tools/voice/tts',
      headers: auth,
      payload: { text: 'Halo semua', model: 'aura-2-thalia-en' },
    })
    assert.equal(ttsRes.statusCode, 200)
    assert.deepEqual(ttsRes.json().usage, { unit: 'character', units: 10 })
    assert.equal(balanceOf(userId), 1_000_000 - 1_500 - 50_000 - 900)

    // STT raw upload: upstream cost 800 × 1.5 = 1,200 wallet micros
    const sttRes = await app.inject({
      method: 'POST',
      url: '/v1/tools/voice/stt?language=ru',
      headers: { ...auth, 'content-type': 'audio/ogg' },
      payload: Buffer.from('OggS-audio-bytes'),
    })
    assert.equal(sttRes.statusCode, 200)
    assert.deepEqual(sttRes.json().usage, { unit: 'second', units: 2 })
    assert.equal(balanceOf(userId), 1_000_000 - 1_500 - 50_000 - 900 - 1_200)

    // Upstream error: no charge and reservation is released
    const before = balanceOf(userId)
    const badRes = await app.inject({
      method: 'POST',
      url: '/v1/images/generations',
      headers: auth,
      payload: { model: 'grok-imagine-2', prompt: 'x' },
    })
    assert.equal(badRes.statusCode, 400)
    assert.equal(balanceOf(userId), before)

    // Auth is required on media routes
    const noAuth = await app.inject({
      method: 'POST',
      url: '/v1/images/generations',
      payload: { model: 'grok-imagine-2', prompt: 'x' },
    })
    assert.equal(noAuth.statusCode, 401)

    deleteProviderKey(pkey)
    await app.close()
  } finally {
    setGlobalDispatcher(prevDispatcher)
    await mockAgent.close()
  }
})
