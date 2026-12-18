import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandName } from '../components/BrandName'
import { ProviderIcon } from '../components/ProviderIcon'
import { PublicChrome } from '../components/PublicChrome'
import { useToast } from '../components/Toast'
import { usePageMeta } from '../lib/usePageMeta'
import { formatIdr } from '../lib/currency'
import { userApi, type UserTokenPackage } from '../auth/userApi'
import {
  TOKEN_PACKAGE_GROUPS,
  TOKEN_PACKAGE_TIERS,
  blendedPricePer1M,
  formatPackageTokenEstimate,
  resolvePackageGroup,
  type TokenPackageCatalogModel,
  type TokenPackageGroup,
  type TokenPackageTier,
} from '../../shared/tokenPackages'

import './TokenPackages.css'

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: 'Apa yang saya dapat dari sebuah paket?',
    a: 'Paket memberi kuota token khusus untuk grup model yang dipilih (DeepSeek Uncensored, DeepSeek, Claude, GLM, atau OpenAI). Saat kamu memanggil model di grup itu, token input dan output dipotong dari kuota paket lebih dulu. Kuota yang diberikan mengikuti estimasi model termurah di grup saat pembelian.',
  },
  {
    q: 'Kapan saldo wallet dipakai?',
    a: 'Saldo wallet baru dipakai kalau kuota paket untuk grup model itu sudah habis, atau kalau kamu memanggil model di luar grup paket. Jadi kuota paket selalu terpakai lebih dulu.',
  },
  {
    q: 'Kenapa jumlah token tiap model berbeda?',
    a: 'Setiap model punya harga per 1 juta token yang berbeda, dan harga input serta output juga berbeda. Estimasi memakai campuran 50:50 input dan output. Kuota paket dihitung dari model termurah di grup, jadi pemakaian model yang lebih mahal di grup yang sama tetap memotong kuota yang sama per token.',
  },
  {
    q: 'Bagaimana cara membayar paket?',
    a: 'Pembelian paket memakai saldo wallet. Kalau saldo kurang, top-up dulu lewat QRIS, virtual account, atau e-wallet melalui Poketo, lalu beli paket lagi.',
  },
  {
    q: 'Apakah model DeepSeek Uncensored berbeda dari DeepSeek biasa?',
    a: 'Ya. Model uncensored memakai varian tanpa filter bawaan (V4.1 Flash 1214 dan 1017). Paketnya terpisah dari DeepSeek biasa, dan model uncensored tetap tunduk pada kebijakan pemakaian serta hukum yang berlaku.',
  },
]

export function TokenPackages() {
  usePageMeta({
    title: 'Paket Token AI Rp25.000, Rp50.000, Rp100.000',
    description:
      'Paket token AI mulai Rp25.000 untuk DeepSeek Uncensored, DeepSeek, Claude, GLM, dan OpenAI. Kuota token khusus per grup model, dipakai lebih dulu sebelum saldo wallet.',
    canonicalPath: '/paket',
  })

  const { toast } = useToast()
  const [loggedIn, setLoggedIn] = useState(false)
  const [models, setModels] = useState<TokenPackageCatalogModel[]>([])
  const [idrPerUsd, setIdrPerUsd] = useState(19_000)
  const [activeGroupKey, setActiveGroupKey] = useState(TOKEN_PACKAGE_GROUPS[0].key)
  const [packages, setPackages] = useState<UserTokenPackage[]>([])
  const [buyingKey, setBuyingKey] = useState<string | null>(null)
  const [topupHint, setTopupHint] = useState<{ idr: number; message: string } | null>(null)

  useEffect(() => {
    let cancelled = false

    userApi
      .me()
      .then((data) => {
        if (cancelled) return
        const isLoggedIn = Boolean(data.user)
        setLoggedIn(isLoggedIn)
        if (isLoggedIn) {
          return userApi.tokenPackages().then((list) => {
            if (!cancelled) setPackages(list.packages)
          })
        }
        return undefined
      })
      .catch(() => undefined)

    fetch('/api/public/models')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { models?: TokenPackageCatalogModel[] } | null) => {
        if (cancelled || !Array.isArray(data?.models)) return
        setModels(data.models)
      })
      .catch(() => undefined)

    fetch('/api/public/offers')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { idrPerUsd?: number } | null) => {
        const rate = Number(data?.idrPerUsd)
        if (!cancelled && Number.isFinite(rate) && rate > 0) setIdrPerUsd(rate)
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [])

  const activeGroup = useMemo<TokenPackageGroup>(
    () => TOKEN_PACKAGE_GROUPS.find((group) => group.key === activeGroupKey) ?? TOKEN_PACKAGE_GROUPS[0],
    [activeGroupKey],
  )

  const resolved = useMemo(
    () => resolvePackageGroup(activeGroup, models, idrPerUsd),
    [activeGroup, models, idrPerUsd],
  )

  async function buy(tier: TokenPackageTier) {
    if (!loggedIn || buyingKey) return
    const key = `${activeGroup.key}:${tier.key}`
    setBuyingKey(key)
    setTopupHint(null)
    try {
      const result = await userApi.purchaseTokenPackage({ groupKey: activeGroup.key, tierKey: tier.key })
      setPackages(result.packages)
      toast(
        `Paket aktif: ${formatPackageTokenEstimate(result.package.remaining)} token ${result.package.groupTitle}`,
        'success',
      )
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Gagal membeli paket'
      toast(message, 'error')
      if (/insufficient balance/i.test(message)) {
        setTopupHint({ idr: tier.idr, message })
      }
    } finally {
      setBuyingKey(null)
    }
  }

  return (
    <PublicChrome>
      <div className="tp-wrap">
        <header className="tp-hero">
          <span className="tp-kicker">Paket Token</span>
          <h1>
            Paket token AI,
            <br />
            mulai Rp25.000.
          </h1>
          <p>
            Pilih model yang lagi hype — DeepSeek Uncensored, DeepSeek, Claude, GLM, atau OpenAI.
            Satu paket memberi kuota token khusus untuk grup model itu, dan kuota dipakai lebih dulu
            sebelum saldo wallet.
          </p>
        </header>

        {loggedIn && packages.length > 0 ? (
          <section className="tp-card tp-active" aria-label="Kuota paket kamu">
            <div className="tp-card-head">
              <h2>Kuota paket kamu</h2>
              <p>Kuota grup model terpakai lebih dulu saat request API, lalu saldo wallet.</p>
            </div>
            <div className="tp-active-grid">
              {packages.map((pkg) => {
                const pct = pkg.tokenQuota > 0 ? Math.min(100, Math.round((pkg.tokensUsed / pkg.tokenQuota) * 100)) : 0
                return (
                  <article key={pkg.id} className={`tp-active-item ${pkg.remaining <= 0 ? 'is-empty' : ''}`}>
                    <span className="tp-active-group">{pkg.groupTitle}</span>
                    <strong>
                      {pkg.remaining > 0
                        ? `${formatPackageTokenEstimate(pkg.remaining)} token tersisa`
                        : 'Kuota habis'}
                    </strong>
                    <small>
                      {pkg.packageLabel} · {formatPackageTokenEstimate(pkg.tokensUsed)} terpakai dari{' '}
                      {formatPackageTokenEstimate(pkg.tokenQuota)}
                    </small>
                    <div className="tp-progress" aria-hidden>
                      <i style={{ width: `${pct}%` }} />
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        ) : null}

        <section className="tp-groups" role="tablist" aria-label="Pilih grup model">
          {TOKEN_PACKAGE_GROUPS.map((group) => {
            const active = group.key === activeGroup.key
            return (
              <button
                key={group.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`tp-group ${active ? 'is-active' : ''}`}
                onClick={() => setActiveGroupKey(group.key)}
              >
                <span className="tp-group-top">
                  <ProviderIcon provider={group.provider} size={20} />
                  <strong>{group.title}</strong>
                  {group.badge ? <span className="tp-group-badge">{group.badge}</span> : null}
                </span>
                <small>{group.tagline}</small>
              </button>
            )
          })}
        </section>

        {topupHint ? (
          <div className="tp-topup-hint" role="status">
            <span>{topupHint.message} Top-up dulu, lalu beli paket lagi.</span>
            <Link className="btn btn-primary btn-sm" to={`/billing?amount=${topupHint.idr}`}>
              Top-up Rp{topupHint.idr.toLocaleString('id-ID')}
            </Link>
          </div>
        ) : null}

        <section className="tp-tier-grid" aria-label="Daftar paket token">
          {TOKEN_PACKAGE_TIERS.map((tier) => {
            const headline = resolved.headline
            const tokens = headline?.tokensByTier[tier.key] ?? 0
            const busy = buyingKey === `${activeGroup.key}:${tier.key}`
            return (
              <article key={tier.key} className={`tp-tier ${tier.featured ? 'is-featured' : ''}`}>
                <div className="tp-tier-head">
                  <span className="tp-tier-price">{tier.label}</span>
                  {tier.featured ? (
                    <span className="tp-tier-badge">{tier.tagline}</span>
                  ) : (
                    <span className="tp-tier-tag">{tier.tagline}</span>
                  )}
                </div>
                <span className="tp-tier-kicker">Kuota dapat</span>
                <strong className="tp-tier-tokens">≈ {formatPackageTokenEstimate(tokens)}</strong>
                <span className="tp-tier-unit">token {activeGroup.title}</span>
                <p className="tp-tier-model">{headline?.name ?? 'Model belum tersedia'}</p>
                <div className="tp-tier-meta">
                  <span>Khusus grup {activeGroup.title}</span>
                  {headline ? (
                    <span>≈ {formatIdr(blendedPricePer1M(headline))} / 1 jt token</span>
                  ) : null}
                </div>
                {loggedIn ? (
                  <button
                    type="button"
                    className={`btn ${tier.featured ? 'btn-primary' : 'btn-secondary'} tp-tier-cta`}
                    disabled={!headline || busy}
                    onClick={() => void buy(tier)}
                  >
                    {busy ? 'Memproses…' : `Beli Paket ${tier.label}`}
                  </button>
                ) : (
                  <Link
                    className={`btn ${tier.featured ? 'btn-primary' : 'btn-secondary'} tp-tier-cta`}
                    to="/register"
                  >
                    Daftar & beli paket
                  </Link>
                )}
              </article>
            )
          })}
        </section>

        {resolved.source === 'reference' ? (
          <p className="tp-inline-note">
            Model {activeGroup.title} belum muncul di katalog publik. Estimasi memakai harga
            referensi resmi dan akan mengikuti harga katalog setelah model aktif.
          </p>
        ) : null}

        <section className="tp-card">
          <div className="tp-card-head">
            <h2>Rincian token {activeGroup.title}</h2>
            <p>
              Harga per 1 juta token dalam Rupiah (kurs tetap Rp{idrPerUsd.toLocaleString('id-ID')}/USD).
              Estimasi memakai campuran 50:50 input dan output.
            </p>
          </div>
          <div className="tp-table-wrap">
            <table className="tp-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Input / 1jt</th>
                  <th>Output / 1jt</th>
                  {TOKEN_PACKAGE_TIERS.map((tier) => (
                    <th key={tier.key}>{tier.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {resolved.models.map((model) => (
                  <tr key={model.id}>
                    <td>
                      <div className="tp-model-cell">
                        <ProviderIcon provider={activeGroup.provider} modelId={model.id} size={18} />
                        <span>
                          <strong>{model.name}</strong>
                          <code>{model.id}</code>
                        </span>
                      </div>
                    </td>
                    <td className="tp-num">{formatIdr(model.inputPer1M)}</td>
                    <td className="tp-num">{formatIdr(model.outputPer1M)}</td>
                    {TOKEN_PACKAGE_TIERS.map((tier) => (
                      <td key={tier.key} className="tp-num tp-token-num">
                        ≈ {formatPackageTokenEstimate(model.tokensByTier[tier.key] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="tp-steps" aria-label="Cara membeli paket">
          <article className="tp-step">
            <span className="tp-step-num">01</span>
            <h3>Pilih grup &amp; paket</h3>
            <p>Pilih grup model, lalu paket Rp25.000, Rp50.000, atau Rp100.000. Pembelian memakai saldo wallet.</p>
          </article>
          <article className="tp-step">
            <span className="tp-step-num">02</span>
            <h3>Kuota token masuk</h3>
            <p>
              Kuota token khusus grup itu langsung aktif di akun <BrandName /> kamu.
            </p>
          </article>
          <article className="tp-step">
            <span className="tp-step-num">03</span>
            <h3>Dipakai lebih dulu</h3>
            <p>
              Saat request API ke model di grup itu, kuota paket dipotong lebih dulu. Saldo wallet
              baru dipakai setelah kuota habis.
            </p>
          </article>
        </section>

        <section className="tp-faq" aria-label="Pertanyaan umum paket token">
          {FAQ_ITEMS.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>

        <p className="tp-note">
          Angka token adalah estimasi dari harga katalog saat ini dengan campuran 50:50 input dan
          output. Kuota paket dihitung saat pembelian dan dipotong sebesar token input + output yang
          terpakai. Model uncensored tetap tunduk pada kebijakan pemakaian dan hukum yang berlaku.
        </p>
      </div>
    </PublicChrome>
  )
}
