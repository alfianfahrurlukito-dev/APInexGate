import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '../components/Toast'
import { usePageMeta } from '../lib/usePageMeta'
import { PublicChrome } from '../components/PublicChrome'
import './Cloud.css'

interface CloudInstance {
  id: string
  user_id: string
  plan: string
  status: string
  telegram_bot_token: string
  telegram_user_id: string
  container_name: string
  model: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  last_error: string | null
}

interface CloudBilling {
  instance_id: string
  price_idr: number
  current_period_start: string
  current_period_end: string
  last_charge_at: string | null
  suspended: number
}

interface CloudEvent {
  event_type: string
  details: string
  created_at: string
}

async function cloudRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const data = await res.json().catch(() => ({})) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

export function Cloud() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)

  useEffect(() => {
    fetch('/api/user/me', { credentials: 'include' })
      .then((res) => setLoggedIn(res.ok))
      .catch(() => setLoggedIn(false))
  }, [])

  if (loggedIn === null) {
    return <div className="page cloud-page"><p>Loading...</p></div>
  }

  if (!loggedIn) {
    return <CloudLanding />
  }

  return <CloudDashboard />
}

function CloudLanding() {
  usePageMeta({
    title: 'Deploy Hermes AI Agent Tanpa VPS',
    description: 'Punya agent AI pribadi 24/7 lewat Telegram. Tanpa setup server, Docker, atau Linux. Mulai Rp29.000/bulan.',
    canonicalPath: '/cloud',
  })

  return (
    <PublicChrome>
      <div className="cloud-landing">
        <section className="cloud-hero">
          <span className="cloud-hero-badge">AI Agent — Beta</span>
          <h1>Punya agent AI pribadi.<br />Tanpa sewa VPS.</h1>
          <p className="cloud-hero-lead">
            Deploy Hermes Agent 24/7 langsung dari dashboard Tokenation.
            Cukup hubungkan bot Telegram — tanpa install Linux, Docker, atau mikir uptime.
            Model AI-nya diambil dari Tokenation.
          </p>
          <div className="cloud-hero-cta">
            <Link to="/register" className="btn btn-primary btn-lg">Deploy agent sekarang</Link>
            <span className="cloud-hero-price">Rp29rb/bulan &middot; dari saldo wallet</span>
          </div>
          <p className="cloud-hero-note">Tanpa kartu kredit &middot; tanpa setup server &middot; bisa berhenti kapan saja</p>
        </section>

        <section className="cloud-what">
          <h2>Apa itu Hermes Agent?</h2>
          <p>
            Hermes adalah agent AI open-source yang bisa kamu chat lewat Telegram.
            Dia punya memory — ingat percakapan sebelumnya, bisa browsing web, menjalankan kode,
            dan memakai tools yang kamu pilih. Bayangkan ChatGPT, tapi milik kamu sendiri,
            jalan di server sendiri, dan bisa diakses dari HP kapan saja lewat Telegram.
          </p>
          <p>
            Tokenation Cloud mengurus infrastrukturnya. Kamu tinggal deploy, hubungkan bot Telegram,
            dan langsung bisa chat. Model AI-nya (GPT, Claude, Gemini, DeepSeek) disedikan lewat
            gateway Tokenation — satu saldo untuk semua model.
          </p>
        </section>

        <section className="cloud-how">
          <h2>Cara kerjanya</h2>
          <div className="cloud-steps-grid">
            <div className="cloud-step-card">
              <span className="cloud-step-num">1</span>
              <h3>Daftar & top up</h3>
              <p>
                Buat akun Tokenation gratis. Top up saldo minimum Rp19.000 lewat QRIS,
                virtual account, atau e-wallet. Kurs tetap Rp19.000/USD.
              </p>
            </div>
            <div className="cloud-step-card">
              <span className="cloud-step-num">2</span>
              <h3>Buat Telegram Bot</h3>
              <p>
                Buka <a href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a> di
                Telegram, kirim <code>/newbot</code>, ikuti langkahnya, dan copy token yang dikasih.
                Proses 2 menit.
              </p>
            </div>
            <div className="cloud-step-card">
              <span className="cloud-step-num">3</span>
              <h3>Deploy dari dashboard</h3>
              <p>
                Masuk ke halaman Cloud di dashboard, paste bot token, klik Deploy.
                Agent langsung online dan bisa di-chat lewat Telegram.
              </p>
            </div>
            <div className="cloud-step-card">
              <span className="cloud-step-num">4</span>
              <h3>Chat dari mana saja</h3>
              <p>
                Buka Telegram, chat bot kamu. Hermes ingat percakapan, bisa browse web,
                jalankan kode, dan bantu tugas harian. Tersedia 24/7.
              </p>
            </div>
          </div>
        </section>

        <section className="cloud-compare">
          <h2>Tokenation Cloud vs Sewa VPS Sendiri</h2>
          <div className="cloud-compare-table">
            <div className="cloud-compare-header">
              <span />
              <span>Tokenation Cloud</span>
              <span>VPS Self-Host</span>
            </div>
            <div className="cloud-compare-row">
              <span>Biaya bulanan</span>
              <span className="cloud-compare-highlight">Rp29.000</span>
              <span>Rp80.000–250.000</span>
            </div>
            <div className="cloud-compare-row">
              <span>Setup awal</span>
              <span className="cloud-compare-highlight">2 menit, klik deploy</span>
              <span>1–3 jam (install Docker, config, SSL)</span>
            </div>
            <div className="cloud-compare-row">
              <span>Update & maintenance</span>
              <span className="cloud-compare-highlight">Otomatis</span>
              <span>Manual (SSH, pull image, restart)</span>
            </div>
            <div className="cloud-compare-row">
              <span>Model AI</span>
              <span className="cloud-compare-highlight">50+ model, satu saldo</span>
              <span>Daftar terpisah di setiap vendor</span>
            </div>
            <div className="cloud-compare-row">
              <span>Pembayaran</span>
              <span className="cloud-compare-highlight">QRIS, VA, e-wallet</span>
              <span>Kartu kredit USD</span>
            </div>
            <div className="cloud-compare-row">
              <span>Uptime monitoring</span>
              <span className="cloud-compare-highlight">Built-in</span>
              <span>Setup sendiri (UptimeRobot, dll)</span>
            </div>
            <div className="cloud-compare-row">
              <span>Log & debugging</span>
              <span className="cloud-compare-highlight">Dashboard + log viewer</span>
              <span>SSH ke container</span>
            </div>
            <div className="cloud-compare-row">
              <span>Stop & hapus</span>
              <span className="cloud-compare-highlight">1 klik</span>
              <span>Manual stop, remove container, hapus VM</span>
            </div>
          </div>
          <p className="cloud-compare-note">
            * Perbandingan dengan VPS entry-level (1 vCPU, 1GB RAM) dari provider populer.
            Hermes Agent butuh minimum 512MB RAM dan Docker yang ter-config.
          </p>
        </section>

        <section className="cloud-faq">
          <h2>Pertanyaan umum</h2>

          <details>
            <summary>Model AI apa saja yang bisa dipakai?</summary>
            <p>
              Semua 50+ model di katalog Tokenation: GPT, Claude, Gemini, DeepSeek, Grok, GLM,
              Kimi, dan lainnya. Hermes memakai API key Tokenation kamu, jadi semua model yang
              ada di saldo kamu bisa dipakai.
            </p>
          </details>

          <details>
            <summary>Bagaimana billing-nya?</summary>
            <p>
              Agent dikenakan biaya Rp29.000/bulan yang otomatis dipotong dari saldo wallet
              Tokenation kamu. Biaya pemakaian AI (token) juga dipotong dari saldo yang sama.
              Tidak ada kontrak — bisa dihentikan kapan saja.
            </p>
          </details>

          <details>
            <summary>Apakah data percakapan aman?</summary>
            <p>
              Agent berjalan di instance Docker terisolasi di server Tokenation. Percakapan
              disimpan di instance kamu dan tidak dibagikan. Model AI dipanggil lewat gateway
              Tokenation yang ter-enkripsi.
            </p>
          </details>

          <details>
            <summary>Bisa ganti model di tengah jalan?</summary>
            <p>
              Bisa. Hermes mendukung konfigurasi model lewat chat. Kamu bisa switch antara
              Claude, GPT, Gemini, atau model lainnya tanpa redeploy.
            </p>
          </details>

          <details>
            <summary>Bagaimana kalau saldo habis?</summary>
            <p>
              Agent akan di-suspend sementara jika saldo tidak cukup untuk biaya bulanan.
              Top up saldo dan agent otomatis aktif kembali. Data dan konfigurasi tidak hilang.
            </p>
          </details>
        </section>

        <section className="cloud-bottom-cta">
          <h2>Siap punya agent AI pribadi?</h2>
          <p>Deploy dalam 2 menit. Tanpa kartu kredit. Bisa berhenti kapan saja.</p>
          <Link to="/register" className="btn btn-primary btn-lg">Mulai deploy</Link>
        </section>
      </div>
    </PublicChrome>
  )
}

function CloudDashboard() {
  usePageMeta({
    title: 'AI Agent Dashboard',
    description: 'Kelola Hermes AI agent kamu.',
    noindex: true,
  })

  const { toast } = useToast()
  const [instances, setInstances] = useState<CloudInstance[]>([])
  const [loading, setLoading] = useState(true)
  const [billing, setBilling] = useState<CloudBilling | null>(null)
  const [events, setEvents] = useState<CloudEvent[]>([])
  const [logs, setLogs] = useState('')
  const [showDeploy, setShowDeploy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [balance, setBalance] = useState(0)
  const [hasApiKey, setHasApiKey] = useState(false)
  const [models, setModels] = useState<Array<{ id: string; name: string; provider: string }>>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [savingModel, setSavingModel] = useState(false)

  const refresh = useCallback(async () => {
    const data = await cloudRequest<{ instances: CloudInstance[] }>('/api/user/cloud/instances')
    setInstances(data.instances)
  }, [])

  useEffect(() => {
    refresh().catch(() => toast('Failed to load cloud instances', 'error')).finally(() => setLoading(false))
    cloudRequest<{ user: { balanceTokens: number } }>('/api/user/me')
      .then(d => setBalance(d.user.balanceTokens))
      .catch(() => {})
    cloudRequest<{ keys: Array<{ id: string; status: string; name?: string }> }>('/api/user/keys')
      .then(d => setHasApiKey(d.keys.some(k => k.status === 'active' && k.name !== '__playground')))
      .catch(() => {})
    cloudRequest<{ models: Array<{ id: string; name: string; provider: string }> }>('/api/user/models')
      .then(d => setModels(d.models || []))
      .catch(() => {})
  }, [refresh, toast])

  useEffect(() => {
    const current = instances[0]
    setSelectedModel(current?.model || (models[0]?.id ?? ''))
  }, [instances, models])

  async function loadDetail(id: string) {
    try {
      const data = await cloudRequest<{ instance: CloudInstance; billing: CloudBilling; events: CloudEvent[] }>(`/api/user/cloud/instances/${id}`)
      setBilling(data.billing)
      setEvents(data.events)
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }

  async function loadLogs(id: string) {
    try {
      const data = await cloudRequest<{ logs: string }>(`/api/user/cloud/instances/${id}/logs?tail=200`)
      setLogs(data.logs || 'No logs yet')
    } catch (e: any) {
      setLogs(`Failed to load logs: ${e.message}`)
    }
  }

  async function instanceAction(id: string, action: string) {
    setBusy(true)
    try {
      await cloudRequest(`/api/user/cloud/instances/${id}/${action}`, { method: 'POST' })
      toast(`Instance ${action} successful`, 'success')
      await loadDetail(id)
      await refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function saveModel(id: string) {
    if (!selectedModel) return
    setSavingModel(true)
    try {
      await cloudRequest(`/api/user/cloud/instances/${id}/model`, {
        method: 'POST',
        body: JSON.stringify({ model: selectedModel }),
      })
      toast('Model AI disimpan, agent restart', 'success')
      await loadDetail(id)
      await refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setSavingModel(false)
    }
  }

  async function deleteInstance(id: string) {
    if (!confirm('Delete this instance? This cannot be undone.')) return
    setBusy(true)
    try {
      await cloudRequest(`/api/user/cloud/instances/${id}`, { method: 'DELETE' })
      toast('Instance deleted', 'success')
      await refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="page cloud-page"><p>Loading...</p></div>

  const activeInstance = instances[0]

  return (
    <div className="page cloud-page">
      <div className="page-header">
        <div>
          <h1>AI Agent</h1>
          <p>Deploy dan kelola Hermes AI agent pribadi kamu.</p>
        </div>
      </div>

      {!activeInstance && !showDeploy && (
        <div className="cloud-empty">
          <div className="cloud-empty-icon">&#9729;</div>
          <h2>Belum ada agent yang di-deploy</h2>
          <p>Deploy Hermes AI agent pribadi yang jalan 24/7 di infrastruktur kami. Hubungkan ke Telegram dan chat dengan AI kamu kapan saja.</p>
          <ul className="cloud-features">
            <li>Personal Hermes Agent instance</li>
            <li>24/7 uptime on cloud infrastructure</li>
            <li>Telegram integration — chat with your agent anywhere</li>
            <li>AI API credits from your Tokenation wallet</li>
            <li>Rp29,000/bulan — cancel anytime</li>
          </ul>
          <button className="btn btn-primary" onClick={() => setShowDeploy(true)}>Deploy Agent</button>
        </div>
      )}

      {showDeploy && <DeployForm onDeployed={() => { setShowDeploy(false); refresh() }} toast={toast} balance={balance} hasApiKey={hasApiKey} models={models} />}

      {activeInstance && !showDeploy && (
        <div className="cloud-dashboard">
          <div className="cloud-instance-card">
            <div className="cloud-instance-header">
              <div>
                <h3>Your Agent</h3>
                <span className={`cloud-status cloud-status-${activeInstance.status}`}>{activeInstance.status}</span>
              </div>
              <div className="cloud-instance-actions">
                {activeInstance.status === 'stopped' && (
                  <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => instanceAction(activeInstance.id, 'start')}>Start</button>
                )}
                {activeInstance.status === 'running' && (
                  <>
                    <button className="btn btn-sm" disabled={busy} onClick={() => instanceAction(activeInstance.id, 'stop')}>Stop</button>
                    <button className="btn btn-sm" disabled={busy} onClick={() => instanceAction(activeInstance.id, 'restart')}>Restart</button>
                  </>
                )}
                <button className="btn btn-sm" onClick={() => { loadDetail(activeInstance.id); loadLogs(activeInstance.id) }}>View Logs</button>
                <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => deleteInstance(activeInstance.id)}>Delete</button>
              </div>
            </div>

            <div className="cloud-instance-details">
              <div className="cloud-detail-row">
                <span className="cloud-detail-label">Plan</span>
                <span className="cloud-detail-value">{activeInstance.plan} — Rp29,000/bulan</span>
              </div>
              <div className="cloud-detail-row cloud-model-row">
                <span className="cloud-detail-label">Model AI</span>
                <div className="cloud-model-control">
                  <select
                    className="cloud-model-select"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    disabled={busy || savingModel}
                  >
                    {!selectedModel && <option value="">Pilih model…</option>}
                    {selectedModel && !models.some((m) => m.id === selectedModel) && (
                      <option value={selectedModel}>{selectedModel}</option>
                    )}
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>
                    ))}
                  </select>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={busy || savingModel || !selectedModel || selectedModel === activeInstance.model}
                    onClick={() => saveModel(activeInstance.id)}
                  >
                    {savingModel ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </div>
              <p className="cloud-model-hint">Model ini jadi default untuk chat baru di Telegram. Ketik <code>/model</code> di bot untuk ganti model per sesi.</p>
              <div className="cloud-detail-row">
                <span className="cloud-detail-label">Created</span>
                <span className="cloud-detail-value">{new Date(activeInstance.created_at).toLocaleDateString('id-ID', { dateStyle: 'medium' })}</span>
              </div>
              {billing && (
                <>
                  <div className="cloud-detail-row">
                    <span className="cloud-detail-label">Current period</span>
                    <span className="cloud-detail-value">
                      {new Date(billing.current_period_start).toLocaleDateString('id-ID')} — {new Date(billing.current_period_end).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                  {billing.suspended ? (
                    <div className="cloud-detail-row cloud-warning">
                      <span className="cloud-detail-value">Suspended — insufficient balance</span>
                    </div>
                  ) : null}
                </>
              )}
              {activeInstance.last_error && (
                <div className="cloud-detail-row cloud-warning">
                  <span className="cloud-detail-label">Last error</span>
                  <span className="cloud-detail-value">{activeInstance.last_error}</span>
                </div>
              )}
            </div>
          </div>

          {logs && (
            <div className="cloud-logs">
              <h3>Agent Logs</h3>
              <pre className="cloud-logs-pre">{logs}</pre>
            </div>
          )}

          {events.length > 0 && (
            <div className="cloud-events">
              <h3>Event History</h3>
              <div className="cloud-events-list">
                {events.map((ev, i) => (
                  <div key={i} className="cloud-event-row">
                    <span className="cloud-event-type">{ev.event_type}</span>
                    <span className="cloud-event-details">{ev.details}</span>
                    <span className="cloud-event-time">{new Date(ev.created_at).toLocaleString('id-ID')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function DeployForm({ onDeployed, toast, balance, hasApiKey, models }: { onDeployed: () => void; toast: (msg: string, tone?: 'success' | 'info' | 'error') => void; balance: number; hasApiKey: boolean; models: Array<{ id: string; name: string; provider: string }> }) {
  const [botToken, setBotToken] = useState('')
  const [telegramUserId, setTelegramUserId] = useState('')
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!model && models.length > 0) setModel(models[0].id)
  }, [models, model])

  const minBalanceTokens = 1_000_000
  const hasBalance = balance >= minBalanceTokens
  const allReady = hasBalance && hasApiKey && botToken.trim()

  async function deploy() {
    if (!botToken.trim()) {
      toast('Telegram bot token is required', 'error')
      return
    }
    if (!hasBalance) {
      toast('Top up your wallet first (min Rp19,000)', 'error')
      return
    }
    if (!hasApiKey) {
      toast('Create an API key first', 'error')
      return
    }
    setBusy(true)
    try {
      await cloudRequest('/api/user/cloud/instances', {
        method: 'POST',
        body: JSON.stringify({
          plan: 'starter',
          telegram_bot_token: botToken.trim(),
          telegram_user_id: telegramUserId.trim(),
          ...(model ? { model } : {}),
        }),
      })
      toast('Agent deployed successfully!', 'success')
      onDeployed()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cloud-deploy-form">
      <h2>Deploy Your Agent</h2>

      <div className="cloud-steps">
        <h3>Before you start</h3>
        <ol className="cloud-steps-list">
          <li className={hasBalance ? 'done' : ''}>
            <span className="cloud-step-icon">{hasBalance ? '✓' : '1'}</span>
            <div>
              <strong>Top up your wallet</strong>
              <p>Minimum Rp19,000 untuk biaya langganan bulanan. <a href="/billing">Top up sekarang →</a></p>
              <span className="cloud-step-status">
                {hasBalance ? `Saldo: ${formatTokens(balance)}` : `Saldo: ${formatTokens(balance)} (kurang)`}
              </span>
            </div>
          </li>
          <li className={hasApiKey ? 'done' : ''}>
            <span className="cloud-step-icon">{hasApiKey ? '✓' : '2'}</span>
            <div>
              <strong>Buat API Key</strong>
              <p>API key dipakai Hermes untuk akses AI gateway. <a href="/api-keys">Buat API key →</a></p>
              <span className="cloud-step-status">{hasApiKey ? 'API key aktif' : 'Belum ada API key'}</span>
            </div>
          </li>
          <li className={botToken.trim() ? 'done' : ''}>
            <span className="cloud-step-icon">{botToken.trim() ? '✓' : '3'}</span>
            <div>
              <strong>Buat Telegram Bot</strong>
              <p>Buka <a href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a> di Telegram, kirim <code>/newbot</code>, lalu copy token yang dikasih.</p>
            </div>
          </li>
          <li>
            <span className="cloud-step-icon">4</span>
            <div>
              <strong>Cari Telegram User ID (opsional)</strong>
              <p>Kirim pesan ke <a href="https://t.me/userinfobot" target="_blank" rel="noopener">@userinfobot</a> untuk dapat ID angka kamu. Ini buat batasi siapa yang bisa chat bot kamu.</p>
            </div>
          </li>
        </ol>
      </div>

      <label className="cloud-field">
        <span>Telegram Bot Token</span>
        <input
          type="password"
          placeholder="123456:ABC-DEF..."
          value={botToken}
          onChange={(e) => setBotToken(e.target.value)}
        />
      </label>

      <label className="cloud-field">
        <span>Telegram User ID <small>(opsional — angka, bukan username)</small></span>
        <input
          type="text"
          placeholder="123456789"
          value={telegramUserId}
          onChange={(e) => setTelegramUserId(e.target.value)}
        />
      </label>

      <label className="cloud-field">
        <span>Model AI default <small>(bisa diganti nanti)</small></span>
        <select
          className="cloud-model-select cloud-field-select"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          disabled={busy}
        >
          {models.length === 0 && <option value="">Model default</option>}
          {models.map((m) => (
            <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>
          ))}
        </select>
        <div className="cloud-model-hint">Model ini dipakai bot Telegram saat mulai chat. Ganti kapan saja lewat dashboard atau <code>/model</code>.</div>
      </label>

      <div className="cloud-deploy-summary">
        <strong>Starter Plan</strong> — Rp29,000/bulan, auto-debit dari wallet
      </div>

      <div className="cloud-deploy-actions">
        <button className="btn btn-primary" disabled={busy || !allReady} onClick={deploy}>
          {busy ? 'Deploying...' : 'Deploy Agent'}
        </button>
        {!allReady && (
          <span className="cloud-deploy-hint">
            {!hasBalance ? 'Top up wallet dulu' : !hasApiKey ? 'Buat API key dulu' : 'Isi bot token untuk deploy'}
          </span>
        )}
      </div>
    </div>
  )
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M tokens`
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K tokens`
  return `${tokens} tokens`
}
