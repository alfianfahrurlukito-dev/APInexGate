// Server-rendered landing content for crawlers that never execute JavaScript
// (AI answer engines, most social unfurlers). React replaces this block on mount
// because createRoot() discards existing children of #root, so no hydration is
// involved — but the copy below should stay close to src/pages/Landing.tsx.
// FAQ_ITEMS here mirrors the client constant; keep them in sync.
import { db } from './db.js'
import { siteBaseUrl } from './googleAuth.js'
import { IDR_PER_USD, MIN_TOPUP_IDR } from './poketo.js'
import { getReferralSettings } from './referrals.js'
import { getSubscriptionSettings } from './subscriptions.js'

const CACHE_TTL_MS = 60_000
let cache: { html: string; expiresAt: number } | null = null

const idrFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

function rupiah(idr: number): string {
  return `Rp${idrFormatter.format(Math.max(0, Math.round(idr)))}`
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function quotaLabel(tokens: number): string {
  if (tokens > 0 && tokens % 1_000_000 === 0) return `${tokens / 1_000_000} juta`
  if (tokens >= 1_000_000) return `${Math.round((tokens / 1_000_000) * 10) / 10} juta`
  return `${Math.round(tokens / 1000)} ribu`
}

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: 'Apakah benar ada model AI gratis?',
    a: 'Ya. Model yang diberi label Free bisa dipakai dengan kuota harian gratis yang direset setiap 00:00 UTC. Tidak perlu kartu kredit untuk mulai.',
  },
  {
    q: 'Bagaimana kuota gratis dihitung?',
    a: 'Pemakaian dihitung dari token input ditambah token output, lalu dikali faktor level akun. Level 1 memakai faktor 3x dan Level 5 memakai 1x, jadi level yang lebih tinggi membuat kuota bertahan lebih lama.',
  },
  {
    q: 'Kalau mau lanjut setelah kuota habis, bagaimana?',
    a: 'Top-up saldo dalam Rupiah lewat QRIS, virtual account, atau e-wallet. Minimum Rp10.000 dengan kurs tetap Rp19.000 per USD, dan saldo langsung masuk setelah pembayaran terkonfirmasi.',
  },
  {
    q: 'Apakah kompatibel dengan OpenAI dan Anthropic SDK?',
    a: 'Kompatibel. Gunakan /v1/chat/completions untuk format OpenAI, /v1/messages untuk Anthropic Messages, dan /v1/responses untuk OpenAI Responses, semuanya dengan satu API key.',
  },
  {
    q: 'Bagaimana cara mendapat bonus referral?',
    a: 'Bagikan kode referral dari dashboard. Kamu dan temanmu sama-sama mendapat saldo bonus setelah teman melakukan top-up pertama yang memenuhi minimum pembelian.',
  },
  {
    q: 'CLI dan editor apa saja yang didukung?',
    a: 'Cursor, OpenCode, Hermes, Codex, dan Claude Code didukung lewat base URL yang sama. Claude Code memakai origin tanpa /v1 dan API key sebagai auth token.',
  },
  {
    q: 'Bisa deploy AI Agent tanpa VPS?',
    a: 'Bisa. Tokenation menyediakan Hermes Agent terkelola seharga Rp29.000/bulan pada harga perkenalan beta. Deploy langsung dari dashboard, hubungkan bot Telegram, dan agent jalan 24/7 tanpa setup server, Docker, atau Linux.',
  },
]

type FreeModelRow = { id: string; name: string; context_window: string }
type PaidModelRow = {
  name: string
  provider: string
  input_price_micros: number
  output_price_micros: number
}

function renderShell(): string {
  const settings = getSubscriptionSettings()
  const referral = getReferralSettings()
  const quota = quotaLabel(settings.freeDailyTokens)

  const freeModels = db
    .prepare(
      `SELECT id, name, COALESCE(context_window, '') AS context_window
       FROM model_catalog
       WHERE status = 'active' AND (provider = 'Free' OR id LIKE 'free/%')
       ORDER BY name ASC
       LIMIT 10`,
    )
    .all() as FreeModelRow[]
  const activeCount = (
    db.prepare(`SELECT COUNT(*) AS c FROM model_catalog WHERE status = 'active'`).get() as { c: number }
  ).c
  const paidModels = db
    .prepare(
      `SELECT name, provider, COALESCE(input_price_micros, 0) AS input_price_micros,
              COALESCE(output_price_micros, 0) AS output_price_micros
       FROM model_catalog
       WHERE status = 'active'
         AND provider NOT IN ('Free', 'Jev Group')
         AND id NOT LIKE 'free/%' AND id NOT LIKE '%decisions%'
         AND input_price_micros > 0
       ORDER BY input_price_micros ASC, name ASC
       LIMIT 6`,
    )
    .all() as PaidModelRow[]

  const exampleId = freeModels[0]?.id ?? 'free/model'
  const chips = freeModels
    .map(
      (model) =>
        `<span class="lp-free-chip"><span class="lp-free-chip-dot" aria-hidden></span><span>${esc(model.name)}</span>${
          model.context_window ? `<small>${esc(model.context_window)}</small>` : ''
        }</span>`,
    )
    .join('')

  const priceRows = paidModels
    .map((model) => {
      const input = (model.input_price_micros / 1_000_000) * IDR_PER_USD
      const outputMicros = model.output_price_micros > 0 ? model.output_price_micros : model.input_price_micros
      const output = (outputMicros / 1_000_000) * IDR_PER_USD
      return `<tr><td><span class="lp-price-model">${esc(model.name)}<small>${esc(model.provider)}</small></span></td><td class="lp-price-num">${rupiah(input)}</td><td class="lp-price-num">${rupiah(output)}</td></tr>`
    })
    .join('')

  const referralLine = referral.enabled
    ? `<p class="lp-fineprint">Bonus referral dua sisi: ${rupiah((referral.referrerRewardCents / 100) * IDR_PER_USD)} untuk kamu dan ${rupiah((referral.refereeRewardCents / 100) * IDR_PER_USD)} untuk teman setelah top-up pertama memenuhi minimum ${rupiah((referral.minPurchaseCents / 100) * IDR_PER_USD)}.</p>`
    : ''

  const faq = FAQ_ITEMS.map(
    (item) => `<details class="lp-faq-item"><summary>${esc(item.q)}</summary><p>${esc(item.a)}</p></details>`,
  ).join('')

  return `<div class="lp lp-shell">
  <section class="lp-shell-hero">
    <p class="lp-kicker">API AI murah untuk Indonesia</p>
    <h1 class="lp-shell-h1">Semua model AI.<br>Satu kunci.<br><span class="lp-hero-gradient-text">Bayar Rupiah.</span></h1>
    <p class="lp-shell-lead">GPT, Claude, Gemini, DeepSeek, dan model AI lainnya lewat satu endpoint OpenAI-compatible. Harga dalam Rupiah, kuota gratis harian, dan top-up QRIS — tanpa drama billing.</p>
    <div class="lp-shell-cta">
      <a class="btn btn-primary btn-lg" href="/register">Ambil API key gratis</a>
      <a class="btn btn-secondary btn-lg" href="/models">Jelajahi ${activeCount} model</a>
    </div>
  </section>

  <section class="lp-section lp-agent" id="ai-agent">
    <div class="lp-agent-layout">
      <div class="lp-agent-copy">
        <span class="lp-kicker">AI Agent · Tanpa VPS</span>
        <h2>Punya agent AI pribadi.<br><span class="lp-hero-gradient-text">Tanpa sewa VPS.</span></h2>
        <p>Deploy Hermes Agent 24/7 langsung dari dashboard. Cukup hubungkan bot Telegram — tanpa install Linux, Docker, atau mikir uptime. Model AI-nya diambil dari Tokenation.</p>
        <div class="lp-agent-points">
          <span class="lp-agent-point"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6"></path></svg>Deploy di bawah 2 menit</span>
          <span class="lp-agent-point"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6"></path></svg>Online 24/7</span>
          <span class="lp-agent-point"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6"></path></svg>Chat lewat Telegram</span>
        </div>
        <div class="lp-section-actions lp-agent-actions">
          <a class="btn btn-primary btn-lg" href="/cloud">Deploy agent sekarang</a>
          <span class="lp-agent-action-note">Rp29rb/bulan · dari saldo wallet</span>
        </div>
        <p class="lp-fineprint">Tanpa kartu kredit · tanpa setup server · bisa berhenti kapan saja.</p>
      </div>
      <div class="lp-agent-visual">
        <div class="lp-agent-glow" aria-hidden="true"></div>
        <div class="lp-agent-chat">
          <div class="lp-agent-chat-head">
            <span class="lp-agent-avatar"><img src="/brand/hermes.png" alt="Hermes Agent"></span>
            <span class="lp-agent-identity"><strong>Hermes Agent</strong><small><span class="lp-agent-live" aria-hidden="true"></span>online · 24/7</small></span>
            <span class="lp-agent-telegram">Telegram</span>
          </div>
          <div class="lp-agent-thread">
            <div class="lp-agent-msg is-user">Bantu susun rencana konten Instagram seminggu.</div>
            <div class="lp-agent-msg is-agent"><strong>Hermes</strong>Siap. Aku buat 7 ide + caption, plus jam posting terbaik.</div>
            <div class="lp-agent-msg is-user">Gas. Kabari aku tiap pagi ya.</div>
            <div class="lp-agent-msg is-agent"><strong>Hermes</strong>Dijadwalkan. Aku kirim lewat Telegram ini setiap pagi.</div>
            <span class="lp-agent-typing" aria-hidden="true"><i></i><i></i><i></i></span>
          </div>
          <div class="lp-agent-models">
            <span>Ditenagai model favoritmu</span>
            <div class="lp-agent-model-row">
              <span class="lp-agent-model"><img src="/brand/gpt.png" alt="">GPT</span>
              <span class="lp-agent-model"><img src="/brand/claude.png" alt="">Claude</span>
              <span class="lp-agent-model"><img src="/brand/gemini.png" alt="">Gemini</span>
              <span class="lp-agent-model"><img src="/brand/deepseek.png" alt="">DeepSeek</span>
            </div>
          </div>
        </div>
        <div class="lp-agent-price">
          <span class="lp-agent-price-badge">Hemat 51%</span>
          <span class="lp-agent-price-old">Rp59.000</span>
          <strong>Rp29.000<small>/bulan</small></strong>
          <span class="lp-agent-price-note">Harga perkenalan beta</span>
        </div>
      </div>
    </div>
  </section>

  <section class="lp-section lp-free" id="gratis">
    <div class="lp-section-head">
      <span class="lp-kicker">Gratis dulu</span>
      <h2>Kuota AI gratis <span class="lp-hero-gradient-text">setiap hari</span>.<br>Tanpa kartu kredit.</h2>
      <p>Daftar pakai Google, buat satu API key, dan langsung akses model berlabel <strong>Free</strong> dengan kuota harian ${quota} token. Reset otomatis setiap 00:00 UTC, cukup untuk belajar, eksperimen prompt, dan prototipe aplikasi.</p>
    </div>
    <div class="lp-free-stats">
      <div class="lp-free-stat"><strong>${quota}</strong><span>token gratis / hari</span></div>
      <div class="lp-free-stat"><strong>Rp0</strong><span>biaya untuk mulai</span></div>
      <div class="lp-free-stat"><strong>00:00 UTC</strong><span>reset harian otomatis</span></div>
      <div class="lp-free-stat"><strong>1 key</strong><span>untuk semua model</span></div>
    </div>
    ${chips ? `<div class="lp-free-models"><span class="lp-free-models-label">Model gratis yang bisa langsung dipakai</span><div class="lp-free-model-chips">${chips}</div></div>` : ''}
    <div class="lp-section-actions">
      <a class="btn btn-primary btn-lg" href="/register">Klaim kuota gratis</a>
      <a class="btn btn-secondary btn-lg" href="/models">Lihat semua model</a>
    </div>
    <p class="lp-fineprint">Kuota dihitung dari token input + output dikali faktor level akun: Level 1 = 3x, Level 5 = 1x. Makin tinggi level, makin lama kuota bertahan. Top-up berbayar mulai ${rupiah(MIN_TOPUP_IDR)}.</p>
  </section>

  <section class="lp-section lp-price" id="harga">
    <div class="lp-section-head">
      <span class="lp-kicker">Harga transparan</span>
      <h2>Bayar per token, <span class="lp-hero-gradient-text">dalam Rupiah</span>.</h2>
      <p>Enam model berbayar termurah saat ini. Kurs tetap ${rupiah(IDR_PER_USD)} per USD dan harga per 1 juta token ditampilkan langsung, tanpa biaya langganan.</p>
    </div>
    <div class="lp-price-table-wrap">
      <table class="lp-price-table">
        <thead><tr><th>Model</th><th>Input / 1 jt token</th><th>Output / 1 jt token</th></tr></thead>
        <tbody>${priceRows}</tbody>
      </table>
    </div>
    <p class="lp-fineprint">Model berlabel Free tetap Rp0 dengan kuota gratis harian. Harga mengikuti katalog terbaru di halaman harga.</p>
    <div class="lp-section-actions">
      <a class="btn btn-secondary btn-lg" href="/pricing">Lihat semua model &amp; harga</a>
    </div>
  </section>

  <section class="lp-section lp-bonus">
    <div class="lp-section-head">
      <span class="lp-kicker">Bonus &amp; hemat</span>
      <h2>Makin sering dipakai, makin murah.</h2>
      <p>Selain kuota gratis harian, level akun menurunkan faktor pemakaian model gratis dan program referral memberi saldo bonus dua sisi.</p>
    </div>
    ${referralLine}
  </section>

  <section class="lp-section lp-how">
    <div class="lp-section-head">
      <span class="lp-kicker">Tiga langkah</span>
      <h2>Dari daftar sampai request pertama, di bawah satu menit.</h2>
    </div>
    <div class="lp-how-grid">
      <div class="lp-how-step"><span class="lp-how-num">01</span><h3>Daftar pakai Google</h3><p>Tanpa kartu kredit. Akun otomatis mendapat kuota gratis harian untuk model Free.</p></div>
      <div class="lp-how-step"><span class="lp-how-num">02</span><h3>Salin API key</h3><p>Buat key di dashboard, salin sekali, lalu simpan di environment variable aplikasi.</p></div>
      <div class="lp-how-step"><span class="lp-how-num">03</span><h3>Panggil API</h3><p>Ganti base URL ke endpoint kami. Format request tetap OpenAI-compatible.</p></div>
    </div>
    <pre class="lp-how-code"><code>curl ${esc(siteBaseUrl())}/v1/chat/completions \\
  -H "Authorization: Bearer sk-..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${esc(exampleId)}",
    "messages": [{ "role": "user", "content": "Halo!" }]
  }'</code></pre>
    <p class="lp-fineprint">Untuk Claude Code gunakan base URL origin tanpa <code>/v1</code>. Panduan lengkap ada di <a href="/docs">dokumentasi</a>.</p>
  </section>

  <section class="lp-section lp-faq">
    <div class="lp-section-head">
      <span class="lp-kicker">FAQ</span>
      <h2>Pertanyaan yang sering muncul.</h2>
    </div>
    <div class="lp-faq-list">${faq}</div>
  </section>

  <section class="lp-final">
    <div class="lp-final-inner">
      <span class="lp-kicker">Siap mulai?</span>
      <h2>Kuota gratis hari ini <span class="lp-hero-gradient-text">hangus kalau tidak dipakai</span>.</h2>
      <p>Daftar sekali, dapat API key, dan coba model gratis sekarang juga.</p>
      <div class="lp-section-actions">
        <a class="btn btn-primary btn-lg" href="/register">Daftar gratis</a>
        <a class="btn btn-secondary btn-lg" href="/pricing">Lihat harga</a>
      </div>
    </div>
  </section>
</div>`
}

export function landingShellHtml(): string {
  const now = Date.now()
  if (cache && cache.expiresAt > now) return cache.html
  try {
    const html = renderShell()
    cache = { html, expiresAt: now + CACHE_TTL_MS }
    return html
  } catch (error) {
    console.error('[landing] shell render failed:', error)
    return ''
  }
}
