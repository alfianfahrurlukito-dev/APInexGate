import { useEffect } from 'react'
import { getBrand } from './brand'

type PageMeta = {
  title: string
  description: string
  canonicalPath?: string
  noindex?: boolean
}

function setMeta(selector: string, attr: string, value: string | null) {
  const el = document.querySelector(selector)
  if (!el) return
  if (value === null) el.removeAttribute(attr)
  else el.setAttribute(attr, value)
}

function ensureMeta(name: string, attr: string): HTMLMetaElement {
  let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, name)
    document.head.appendChild(el)
  }
  return el
}

export function usePageMeta({ title, description, canonicalPath, noindex }: PageMeta) {
  useEffect(() => {
    const brand = getBrand()
    document.title = `${title} — ${brand.name}`.replace(/\s+/g, ' ').trim()

    const siteUrl = brand.siteUrl.replace(/\/$/, '')
    const path = canonicalPath ?? window.location.pathname
    const canonical = `${siteUrl}${path}`

    setMeta('link[rel="canonical"]', 'href', canonical)

    setMeta('meta[name="description"]', 'content', description)
    setMeta('meta[property="og:title"]', 'content', `${title} — ${brand.name}`)
    setMeta('meta[property="og:description"]', 'content', description)
    setMeta('meta[property="og:url"]', 'content', canonical)
    setMeta('meta[name="twitter:title"]', 'content', `${title} — ${brand.name}`)
    setMeta('meta[name="twitter:description"]', 'content', description)

    const robots = ensureMeta('robots', 'name')
    robots.setAttribute('content', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large')

    return () => {
      if (noindex) robots.setAttribute('content', 'index, follow, max-image-preview:large')
    }
  }, [title, description, canonicalPath, noindex])
}
