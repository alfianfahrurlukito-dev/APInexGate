import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { apiBase } from '../lib/brand'
import { BrandName } from '../components/BrandName'
import { usePageMeta } from '../lib/usePageMeta'
import './Developers.css'

type NavItem = {
  to: string
  label: string
  end?: boolean
}

type NavGroup = {
  title: string
  items: NavItem[]
}

const NAV: NavGroup[] = [
  {
    title: 'Start',
    items: [
      { to: '/docs', label: 'Overview', end: true },
      { to: '/docs/auth', label: 'Authentication' },
      { to: '/docs/balance', label: 'Balance' },
      { to: '/docs/subscription', label: 'Subscription' },
      { to: '/docs/rpm', label: 'RPM' },
      { to: '/docs/errors', label: 'Errors' },
    ],
  },
  {
    title: 'Models',
    items: [
      { to: '/docs/models', label: 'Catalog', end: true },
      { to: '/docs/models/chat', label: 'Chat' },
      { to: '/docs/models/responses', label: 'Responses' },
      { to: '/docs/models/messages', label: 'Messages' },
      { to: '/docs/models/decisions', label: 'Decisions' },
      { to: '/docs/models/media', label: 'Image & Voice' },
      { to: '/docs/models/connect', label: 'Connect' },
    ],
  },
]

function Mark() {
  return (
    <svg className="ref-nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M4 7h16M4 12h10M4 17h7" />
    </svg>
  )
}

const DOC_TITLES: Record<string, string> = {
  '/docs': 'API Documentation',
  '/developers': 'API Documentation',
  '/docs/auth': 'Authentication',
  '/developers/auth': 'Authentication',
  '/docs/balance': 'Wallet Balance API',
  '/developers/balance': 'Wallet Balance API',
  '/docs/subscription': 'Subscription & Quota API',
  '/developers/subscription': 'Subscription & Quota API',
  '/docs/rpm': 'Rate Limits (RPM) API',
  '/developers/rpm': 'Rate Limits (RPM) API',
  '/docs/errors': 'Error Codes',
  '/developers/errors': 'Error Codes',
  '/docs/models': 'Model Catalog & Endpoints',
  '/developers/models': 'Model Catalog & Endpoints',
  '/docs/models/chat': 'Chat Completions API',
  '/developers/models/chat': 'Chat Completions API',
  '/docs/models/responses': 'Responses API',
  '/developers/models/responses': 'Responses API',
  '/docs/models/messages': 'Messages API',
  '/developers/models/messages': 'Messages API',
  '/docs/models/decisions': 'Decisions API',
  '/developers/models/decisions': 'Decisions API',
  '/docs/models/media': 'Image & Voice API',
  '/developers/models/media': 'Image & Voice API',
  '/docs/models/connect': 'IDE & SDK Setup',
  '/developers/models/connect': 'IDE & SDK Setup',
}

export function DevelopersLayout() {
  const location = useLocation()
  const path = location.pathname
  const docTitle = DOC_TITLES[path] || 'API Documentation'

  usePageMeta({
    title: `${docTitle} — Tokenation API`,
    description: `Panduan lengkap API Tokenation: ${docTitle}. OpenAI-compatible endpoint, satu API key untuk semua model.`,
    canonicalPath: path.replace(/^\/developers/, '/docs'),
  })

  useEffect(() => {
    const hash = location.hash.slice(1)
    if (!hash) {
      window.scrollTo(0, 0)
      return
    }
    const jump = () => {
      const target = document.getElementById(hash)
      if (!target) return false
      const top = target.getBoundingClientRect().top + window.scrollY - 88
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
      return true
    }
    if (!jump()) {
      const frame = window.requestAnimationFrame(jump)
      return () => window.cancelAnimationFrame(frame)
    }
  }, [location.pathname, location.hash])

  return (
    <div className="ref-shell">
      <aside className="ref-side">
        <a className="ref-brand" href="/">
          <img src="/brand/mark.png" alt="" width={28} height={28} />
          <span>
            <strong><BrandName /></strong>
            <small>Reference</small>
          </span>
        </a>
        <div className="ref-nav-wrap">
          <nav className="ref-nav" aria-label="Reference">
            {NAV.map((group) => (
              <div key={group.title}>
                <div className="ref-nav-label">{group.title}</div>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `ref-nav-link ${isActive ? 'is-active' : ''}`}
                  >
                    <Mark />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="ref-origin">
          <span>Base</span>
          <code>{apiBase().replace(/^https?:\/\//, '')}</code>
        </div>
        <div className="ref-side-actions">
          <a className="btn btn-secondary btn-sm" href="/setup">
            Setup
          </a>
          <a className="btn btn-primary btn-sm" href="/register">
            Get key
          </a>
        </div>
      </aside>
      <main className="ref-main">
        <Outlet />
      </main>
    </div>
  )
}
