/**
 * Token package menu (Paket Token).
 *
 * A package is a Rupiah top-up: the customer pays RpX, the wallet is credited
 * USD at the fixed rate, and the gateway bills every request from the live
 * catalog. Token figures here are estimates at current prices, assuming an
 * even 50:50 split between input and output tokens.
 */

export const TOKEN_PACKAGE_IDR_PER_USD = 19_000

export type TokenPackageTier = {
  key: string
  idr: number
  label: string
  tagline: string
  featured?: boolean
}

export const TOKEN_PACKAGE_TIERS: TokenPackageTier[] = [
  { key: 'tier25', idr: 25_000, label: 'Rp25.000', tagline: 'Mulai kecil' },
  { key: 'tier50', idr: 50_000, label: 'Rp50.000', tagline: 'Paling laris', featured: true },
  { key: 'tier100', idr: 100_000, label: 'Rp100.000', tagline: 'Untuk proyek' },
]

export type TokenPackageModelPrice = {
  id: string
  name: string
  /** Retail USD per 1M input tokens. */
  inputPer1M: number
  /** Retail USD per 1M output tokens. */
  outputPer1M: number
}

/** Shape of a model from GET /api/public/models. */
export type TokenPackageCatalogModel = {
  id: string
  provider: string
  name: string
  dollarsPer1M: number
  inputDollarsPer1M?: number
  outputDollarsPer1M?: number
}

export type TokenPackageGroup = {
  key: string
  title: string
  /** Provider name used for the brand icon. */
  provider: string
  tagline: string
  badge?: string
  matches: (model: TokenPackageCatalogModel) => boolean
  /** Reference prices (published list) used when the catalog has no match yet. */
  referenceModels: TokenPackageModelPrice[]
}

function isFreeModel(model: TokenPackageCatalogModel) {
  return model.provider.trim().toLowerCase() === 'free' || model.id.startsWith('free/')
}

function hasUncensored(model: TokenPackageCatalogModel) {
  return `${model.id} ${model.name}`.toLowerCase().includes('uncensored')
}

function isProvider(model: TokenPackageCatalogModel, provider: string) {
  return model.provider.trim().toLowerCase() === provider.toLowerCase()
}

export const TOKEN_PACKAGE_GROUPS: TokenPackageGroup[] = [
  {
    key: 'deepseek-uncensored',
    title: 'DeepSeek Uncensored',
    provider: 'DeepSeek',
    tagline: 'V4.1 Flash 1214 & 1017 tanpa filter bawaan',
    badge: 'Hype',
    matches: (model) =>
      !isFreeModel(model) &&
      hasUncensored(model) &&
      (isProvider(model, 'DeepSeek') || `${model.id} ${model.name}`.toLowerCase().includes('deepseek')),
    referenceModels: [
      {
        id: 'deepseek-v4.1-flash-1214-uncensored',
        name: 'DeepSeek V4.1 Flash 1214 Uncensored',
        inputPer1M: 0.44,
        outputPer1M: 1.21,
      },
      {
        id: 'deepseek-v4.1-flash-1017-uncensored',
        name: 'DeepSeek V4.1 Flash 1017 Uncensored',
        inputPer1M: 0.44,
        outputPer1M: 1.21,
      },
    ],
  },
  {
    key: 'deepseek',
    title: 'DeepSeek',
    provider: 'DeepSeek',
    tagline: 'V4.1 Flash & V4 Pro',
    badge: 'Termurah',
    matches: (model) => !isFreeModel(model) && isProvider(model, 'DeepSeek') && !hasUncensored(model),
    referenceModels: [
      {
        id: 'deepseek-v4.1-flash',
        name: 'DeepSeek V4.1 Flash',
        inputPer1M: 0.15,
        outputPer1M: 0.6,
      },
      {
        id: 'deepseek-v4-pro',
        name: 'DeepSeek V4 Pro',
        inputPer1M: 0.66,
        outputPer1M: 1.98,
      },
    ],
  },
  {
    key: 'claude',
    title: 'Claude',
    provider: 'Claude',
    tagline: 'Sonnet 5 · Opus 5.5 · Fable 5.1',
    matches: (model) => !isFreeModel(model) && isProvider(model, 'Claude'),
    referenceModels: [
      { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', inputPer1M: 2, outputPer1M: 10 },
      { id: 'claude-opus-5.5', name: 'Claude Opus 5.5', inputPer1M: 4, outputPer1M: 20 },
      { id: 'claude-fable-5.1', name: 'Claude Fable 5.1', inputPer1M: 10, outputPer1M: 50 },
    ],
  },
  {
    key: 'glm',
    title: 'GLM',
    provider: 'GLM',
    tagline: 'GLM 5.3 & GLM 5.3 Flash',
    matches: (model) => !isFreeModel(model) && isProvider(model, 'GLM'),
    referenceModels: [
      { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', inputPer1M: 0.15, outputPer1M: 0.5 },
      { id: 'glm-5.3', name: 'GLM 5.3', inputPer1M: 1.4, outputPer1M: 4.4 },
    ],
  },
  {
    key: 'openai',
    title: 'OpenAI',
    provider: 'GPT',
    tagline: 'GPT-6 Sol · Astra · Luna',
    matches: (model) => !isFreeModel(model) && isProvider(model, 'GPT'),
    referenceModels: [
      { id: 'gpt-6-sol', name: 'GPT-6 Sol', inputPer1M: 2, outputPer1M: 10 },
      { id: 'gpt-6-astra', name: 'GPT-6 Astra', inputPer1M: 10, outputPer1M: 50 },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', inputPer1M: 0.1, outputPer1M: 0.5 },
    ],
  },
]

export type ResolvedPackageModel = TokenPackageModelPrice & {
  /** Estimated tokens per tier key. */
  tokensByTier: Record<string, number>
}

export type ResolvedPackageGroup = {
  group: TokenPackageGroup
  source: 'catalog' | 'reference'
  models: ResolvedPackageModel[]
  /** Cheapest model in the group: the headline figure for each tier. */
  headline: ResolvedPackageModel | null
}

export function blendedPricePer1M(price: { inputPer1M: number; outputPer1M: number }) {
  return (Math.max(0, price.inputPer1M) + Math.max(0, price.outputPer1M)) / 2
}

export function estimatePackageTokens(
  idr: number,
  price: { inputPer1M: number; outputPer1M: number },
  idrPerUsd = TOKEN_PACKAGE_IDR_PER_USD,
) {
  const rate = Number.isFinite(idrPerUsd) && idrPerUsd > 0 ? idrPerUsd : TOKEN_PACKAGE_IDR_PER_USD
  const usd = Math.max(0, idr) / rate
  const blended = blendedPricePer1M(price)
  if (!(blended > 0) || usd <= 0) return 0
  return Math.floor((usd / blended) * 1_000_000)
}

export function resolvePackageGroup(
  group: TokenPackageGroup,
  catalogModels: TokenPackageCatalogModel[],
  idrPerUsd = TOKEN_PACKAGE_IDR_PER_USD,
): ResolvedPackageGroup {
  const fromCatalog: TokenPackageModelPrice[] = []
  for (const model of catalogModels) {
    if (!group.matches(model)) continue
    const rawInput = Number(model.inputDollarsPer1M ?? model.dollarsPer1M)
    const rawOutput = Number(model.outputDollarsPer1M ?? model.dollarsPer1M)
    const inputPer1M = Number.isFinite(rawInput) ? Math.max(0, rawInput) : 0
    const outputPer1M = Number.isFinite(rawOutput) ? Math.max(0, rawOutput) : inputPer1M
    if (inputPer1M <= 0 && outputPer1M <= 0) continue
    fromCatalog.push({ id: model.id, name: model.name, inputPer1M, outputPer1M })
  }

  const source: 'catalog' | 'reference' = fromCatalog.length > 0 ? 'catalog' : 'reference'
  const base = source === 'catalog' ? fromCatalog : group.referenceModels
  const models: ResolvedPackageModel[] = base
    .map((price) => {
      const tokensByTier: Record<string, number> = {}
      for (const tier of TOKEN_PACKAGE_TIERS) {
        tokensByTier[tier.key] = estimatePackageTokens(tier.idr, price, idrPerUsd)
      }
      return { ...price, tokensByTier }
    })
    .sort((a, b) => {
      const diff = blendedPricePer1M(a) - blendedPricePer1M(b)
      return diff !== 0 ? diff : a.name.localeCompare(b.name)
    })

  return {
    group,
    source,
    models,
    headline: models[0] ?? null,
  }
}

const idNumber = new Intl.NumberFormat('id-ID')

/** 3,2 juta / 438,6 rb / 1.250 */
export function formatPackageTokenEstimate(tokens: number) {
  if (!Number.isFinite(tokens) || tokens <= 0) return '—'
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000
    const digits = millions >= 100 ? 0 : millions >= 10 ? 1 : 2
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: digits }).format(millions)} juta`
  }
  if (tokens >= 1_000) {
    const thousands = tokens / 1_000
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: thousands >= 100 ? 0 : 1 }).format(thousands)} rb`
  }
  return idNumber.format(tokens)
}
