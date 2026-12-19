/**
 * Wallet pricing for media endpoints (images + voice).
 *
 * APInex bills media from the same upstream balance ($1 = 1,000,000 tokens):
 * - Images: billed per generated image; the upstream response may report
 *   `usage.cost_tokens`. When it does, retail = upstream cost × markup.
 * - STT: 400 upstream tokens per audio second ($0.0004/s).
 * - TTS: 60 upstream tokens per character ($0.00006/char).
 *
 * Retail prices below already include the markup. They are used for the
 * pre-authorization hold and as fallback when upstream reports no cost.
 */

export const MEDIA_MARKUP_MULTIPLIER = 1.5
export const TOKENS_PER_USD = 1_000_000

/** Retail USD per generated image when upstream reports no cost. */
export const IMAGE_DEFAULT_USD_PER_IMAGE = 0.05

/** Optional per-model overrides (public or upstream model id). */
export const IMAGE_MODEL_USD_PER_IMAGE: Record<string, number> = {}

/** Retail USD per billable audio second for STT ($0.0004 × 1.5). */
export const STT_USD_PER_SECOND = 0.0006

/** Retail USD per character for TTS ($0.00006 × 1.5). */
export const TTS_USD_PER_CHAR = 0.00009

/** Fixed pre-authorization hold for STT: 60 seconds at retail rate. */
export const STT_RESERVE_SECONDS = 60

export const TTS_MAX_CHARS = 20_000

export function usdToWalletMicros(usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) return 0
  return Math.max(1, Math.ceil(usd * TOKENS_PER_USD))
}

export function imageUnitPriceWalletMicros(modelId: string): number {
  const key = modelId.trim().toLowerCase()
  const override = IMAGE_MODEL_USD_PER_IMAGE[key] ?? IMAGE_MODEL_USD_PER_IMAGE[modelId.trim()]
  const usd = Number.isFinite(override) && Number(override) > 0 ? Number(override) : IMAGE_DEFAULT_USD_PER_IMAGE
  return usdToWalletMicros(usd)
}

export function sttReservationWalletMicros(): number {
  return Math.max(1, Math.ceil(STT_RESERVE_SECONDS * STT_USD_PER_SECOND * TOKENS_PER_USD))
}

export function sttPriceWalletMicros(seconds: number): number {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1
  return Math.max(1, Math.ceil(safeSeconds * STT_USD_PER_SECOND * TOKENS_PER_USD))
}

export function ttsPriceWalletMicros(characters: number): number {
  const safeChars = Number.isFinite(characters) && characters > 0 ? characters : 1
  return Math.max(1, Math.ceil(safeChars * TTS_USD_PER_CHAR * TOKENS_PER_USD))
}

/** Convert an upstream-reported cost_tokens (micro-USD) to the retail wallet charge. */
export function retailWalletMicrosFromUpstreamCost(upstreamCostTokens: number): number {
  const cost = Number(upstreamCostTokens)
  if (!Number.isFinite(cost) || cost <= 0) return 0
  return Math.max(1, Math.ceil(cost * MEDIA_MARKUP_MULTIPLIER))
}
