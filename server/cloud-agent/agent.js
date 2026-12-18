import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const exec = promisify(execFile);
const PORT = 9100;
const INSTANCES_DIR = '/opt/tokenation-cloud/instances';
const AUTH_TOKEN = process.env.AGENT_TOKEN;
const GATEWAY_IP = '43.173.33.246';

if (!AUTH_TOKEN) { console.error('AGENT_TOKEN env required'); process.exit(1); }

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) reject(new Error('too large')); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('bad json')); } });
  });
}

function isAuthorized(req) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  return token === AUTH_TOKEN;
}

function isAllowedIP(req) {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  return ip === GATEWAY_IP || ip === `::ffff:${GATEWAY_IP}` || ip === '127.0.0.1' || ip === '::1';
}

function readMeta(id) {
  const file = join(INSTANCES_DIR, id, 'meta.json');
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeMeta(id, meta) {
  const dir = join(INSTANCES_DIR, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
}

async function docker(args) {
  const { stdout, stderr } = await exec('docker', args, { timeout: 60000 });
  return stdout.trim();
}

function planLimits(plan) {
  if (plan === 'pro') return { memory: '1g', cpus: '1.0' };
  return { memory: '512m', cpus: '0.5' };
}

function yamlString(value) {
  return JSON.stringify(String(value));
}

/**
 * Write Hermes config.yaml so the custom Tokenation provider exposes every
 * allowed model to Telegram (/model) and picks the chosen default.
 */
function writeHermesConfig(instanceId, meta) {
  const dir = join(INSTANCES_DIR, instanceId, 'data');
  mkdirSync(dir, { recursive: true });
  const listed = Array.isArray(meta.models) ? meta.models.filter((m) => typeof m === 'string' && m.trim()) : [];
  const models = listed.length ? listed : [meta.model].filter(Boolean);
  const model = models.includes(meta.model) ? meta.model : (models[0] || '');
  const baseUrl = meta.api_base_url || '';
  const apiKey = meta.api_key || '';
  const modelsBlock = models.length
    ? `    discover_models: false\n    models:\n${models.map((m) => `      ${yamlString(m)}: {}`).join('\n')}\n`
    : '    discover_models: true\n';
  const yaml = `providers:\n  tokenation:\n    name: "Tokenation"\n    api: ${yamlString(baseUrl)}\n    api_key: ${yamlString(apiKey)}\n    transport: "chat_completions"\n${model ? `    default_model: ${yamlString(model)}\n` : ''}${modelsBlock}model:\n  default: ${yamlString(model)}\n  provider: "custom:tokenation"\n  base_url: ${yamlString(baseUrl)}\n  context_length: 1000000\n`;
  writeFileSync(join(dir, 'config.yaml'), yaml, { mode: 0o600 });
  return model;
}

const routes = {
  'GET /health': async () => ({ status: 200, body: { ok: true } }),

  'GET /instances': async () => {
    const out = await docker(['ps', '-a', '--filter', 'name=^tc-', '--format', '{{.Names}}\t{{.Status}}']);
    return { status: 200, body: out ? out.split('\n').map(l => { const [name, status] = l.split('\t'); return { name, status }; }) : [] };
  },

  'POST /instances': async (req) => {
    const { instance_id, telegram_bot_token, telegram_user_id, plan, api_base_url, api_key, model, models } = await parseBody(req);
    if (!instance_id || !api_base_url || !api_key) return { status: 400, body: { error: 'instance_id, api_base_url, api_key required' } };

    if (readMeta(instance_id)) return { status: 409, body: { error: 'instance already exists' } };

    const dir = join(INSTANCES_DIR, instance_id);
    mkdirSync(join(dir, 'data'), { recursive: true });

    const meta = { instance_id, plan: plan || 'starter', api_base_url, api_key, telegram_bot_token: telegram_bot_token || '', telegram_user_id: telegram_user_id || '', models: Array.isArray(models) ? models : [], model: model || '', status: 'running', container_name: `tc-${instance_id}`, created_at: new Date().toISOString() };
    meta.model = writeHermesConfig(instance_id, meta);

    const limits = planLimits(plan || 'starter');
    const name = `tc-${instance_id}`;

    await docker([
      'run', '-d', '--name', name,
      '--restart', 'unless-stopped',
      '--memory', limits.memory, '--cpus', String(limits.cpus),
      '-v', `${join(dir, 'data')}:/opt/data`,
      '-e', `TELEGRAM_BOT_TOKEN=${telegram_bot_token || ''}`,
      '-e', `TELEGRAM_ALLOWED_USERS=${telegram_user_id || ''}`,
      '-e', `HERMES_UID=10000`,
      '-e', `HERMES_GID=10000`,
      '-e', `INSTANCE_ID=${instance_id}`,
      'hermes-agent:latest',
      'gateway', 'run',
    ]);

    writeMeta(instance_id, meta);
    return { status: 201, body: meta };
  },

  'POST /instances/:id/model': async (req, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    const body = await parseBody(req);
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    const models = Array.isArray(body.models) ? body.models.filter((m) => typeof m === 'string' && m.trim()) : (meta.models || []);
    if (!model || (models.length && !models.includes(model))) return { status: 400, body: { error: 'invalid model' } };
    meta.models = models;
    meta.model = model;
    meta.model = writeHermesConfig(id, meta);
    writeMeta(id, meta);
    try { await docker(['restart', `tc-${id}`]); } catch {}
    return { status: 200, body: { model: meta.model } };
  },

  'POST /instances/:id/config': async (req, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    const body = await parseBody(req);
    if (Array.isArray(body.models)) meta.models = body.models.filter((m) => typeof m === 'string' && m.trim());
    if (typeof body.model === 'string' && body.model.trim()) meta.model = body.model.trim();
    if (meta.models.length && !meta.models.includes(meta.model)) meta.model = meta.models[0];
    meta.model = writeHermesConfig(id, meta);
    writeMeta(id, meta);
    return { status: 200, body: { model: meta.model, models: meta.models } };
  },

  'GET /instances/:id': async (_, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    try { meta.status = (await docker(['inspect', '--format', '{{.State.Status}}', `tc-${id}`])).replace(/'/g, ''); } catch { meta.status = 'missing'; }
    writeMeta(id, meta);
    return { status: 200, body: meta };
  },

  'POST /instances/:id/start': async (_, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    await docker(['start', `tc-${id}`]);
    meta.status = 'running'; writeMeta(id, meta);
    return { status: 200, body: meta };
  },

  'POST /instances/:id/stop': async (_, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    await docker(['stop', `tc-${id}`]);
    meta.status = 'stopped'; writeMeta(id, meta);
    return { status: 200, body: meta };
  },

  'POST /instances/:id/restart': async (_, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    await docker(['restart', `tc-${id}`]);
    meta.status = 'running'; writeMeta(id, meta);
    return { status: 200, body: meta };
  },

  'DELETE /instances/:id': async (_, id) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    try { await docker(['rm', '-f', `tc-${id}`]); } catch {}
    rmSync(join(INSTANCES_DIR, id), { recursive: true, force: true });
    return { status: 200, body: { deleted: id } };
  },

  'GET /instances/:id/logs': async (_, id, url) => {
    const meta = readMeta(id);
    if (!meta) return { status: 404, body: { error: 'not found' } };
    const tail = url.searchParams.get('tail') || '100';
    const logs = await docker(['logs', '--tail', tail, `tc-${id}`]);
    return { status: 200, body: { instance_id: id, logs } };
  },
};

function matchRoute(method, pathname) {
  const key = `${method} ${pathname}`;
  if (routes[key]) return { handler: routes[key], params: {} };

  for (const [pattern, handler] of Object.entries(routes)) {
    const [pMethod, pPath] = pattern.split(' ');
    if (pMethod !== method) continue;
    const paramNames = [];
    const regex = pPath.replace(/:(\w+)/g, (_, n) => { paramNames.push(n); return '([^/]+)'; });
    const m = pathname.match(new RegExp(`^${regex}$`));
    if (m) {
      const params = {};
      paramNames.forEach((n, i) => params[n] = m[i + 1]);
      return { handler, params };
    }
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (!isAllowedIP(req)) return json(res, 403, { error: 'forbidden' });
  if (url.pathname === '/health') return json(res, 200, { ok: true });
  if (!isAuthorized(req)) return json(res, 401, { error: 'unauthorized' });

  const matched = matchRoute(req.method, url.pathname);
  if (!matched) return json(res, 404, { error: 'not found' });

  try {
    const { status, body } = await matched.handler(req, matched.params.id, url);
    json(res, status, body);
  } catch (e) {
    json(res, e.status || 500, { error: e.message });
  }
});

async function migrateLegacyConfigs() {
  if (!existsSync(INSTANCES_DIR)) return;
  for (const id of readdirSync(INSTANCES_DIR)) {
    try {
      const meta = readMeta(id);
      if (!meta || !meta.api_base_url) continue;
      const configPath = join(INSTANCES_DIR, id, 'data', 'config.yaml');
      const current = existsSync(configPath) ? readFileSync(configPath, 'utf8') : '';
      if (current.includes('providers:') && current.includes('tokenation:')) continue;
      meta.model = writeHermesConfig(id, meta);
      writeMeta(id, meta);
      try { await docker(['restart', `tc-${id}`]); } catch {}
      console.log(`Migrated Hermes config for ${id}`);
    } catch (e) {
      console.error(`Config migration failed for ${id}:`, e.message);
    }
  }
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Tokenation Cloud agent on :${PORT}`);
  migrateLegacyConfigs();
});
