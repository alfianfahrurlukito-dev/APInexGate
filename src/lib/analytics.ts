type DataLayer = Record<string, unknown>[]

declare global {
  interface Window {
    dataLayer?: DataLayer
  }
}

export function track(event: string, params: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push({ event, ...params })
}
