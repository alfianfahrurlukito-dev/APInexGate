import { db, id, nowIso } from './db.js'
import { debitWalletForPurchase } from './wallet.js'
import { debitApiTokens, debitRegularTokens } from './restrictedCredits.js'
import { normalizeProviderName } from '../shared/providers.js'
import {
  TOKEN_PACKAGE_GROUPS,
  TOKEN_PACKAGE_IDR_PER_USD,
  TOKEN_PACKAGE_TIERS,
  resolvePackageGroup,
  type TokenPackageCatalogModel,
  type TokenPackageGroup,
  type TokenPackageTier,
} from '../shared/tokenPackages.js'

/**
 * Group token packages: a purchased package holds a fixed raw-token quota for
 * one model group. The gateway spends that quota before the USD wallet.
 */

export type TokenPackagePurchaseRow = {
  id: string
  user_id: string
  package_key: string
  package_label: string
  tier_key: string
  amount_idr: number
  amount_cents: number
  token_quota: number
  tokens_used: number
  tokens_reserved: number
  status: string
  source: string
  source_ref: string | null
  created_at: string
  updated_at: string
  depleted_at: string | null
}

function ensureSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS token_package_purchases (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      package_key TEXT NOT NULL,
      package_label TEXT NOT NULL,
      tier_key TEXT NOT NULL,
      amount_idr INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL,
      token_quota INTEGER NOT NULL,
      tokens_used INTEGER NOT NULL DEFAULT 0,
      tokens_reserved INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      source TEXT NOT NULL DEFAULT 'balance',
      source_ref TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      depleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_token_package_purchases_user
      ON token_package_purchases(user_id, package_key, created_at);
  `)
}

ensureSchema()

{
  const cols = new Set(
    (db.prepare('PRAGMA table_info(token_reservations)').all() as Array<{ name: string }>).map((c) => c.name),
  )
  if (!cols.has('is_package_model')) {
    db.exec('ALTER TABLE token_reservations ADD COLUMN is_package_model INTEGER NOT NULL DEFAULT 0')
  }
  if (!cols.has('package_id')) {
    db.exec('ALTER TABLE token_reservations ADD COLUMN package_id TEXT')
  }
}

function groupByKey(key: string): TokenPackageGroup | null {
  return TOKEN_PACKAGE_GROUPS.find((group) => group.key === key) ?? null
}

function tierByKey(key: string): TokenPackageTier | null {
  return TOKEN_PACKAGE_TIERS.find((tier) => tier.key === key) ?? null
}

/** Which package group a paid catalog model belongs to, or null. */
export function packageGroupKeyForModel(model: { id: string; provider: string; name: string }): string | null {
  const candidate: TokenPackageCatalogModel = {
    id: model.id,
    provider: normalizeProviderName(model.provider),
    name: model.name,
    dollarsPer1M: 1,
  }
  for (const group of TOKEN_PACKAGE_GROUPS) {
    if (group.matches(candidate)) return group.key
  }
  return null
}

function loadCatalogModels(): TokenPackageCatalogModel[] {
  const rows = db
    .prepare(
      `SELECT id, provider, name,
              COALESCE(input_price_micros, 0) AS input_price_micros,
              COALESCE(output_price_micros, 0) AS output_price_micros
       FROM model_catalog
       WHERE status = 'active'`,
    )
    .all() as Array<{
    id: string
    provider: string
    name: string
    input_price_micros: number
    output_price_micros: number
  }>
  return rows.map((row) => {
    const input = Math.max(0, Number(row.input_price_micros) || 0) / 1_000_000
    const output = Math.max(0, Number(row.output_price_micros) || 0) / 1_000_000
    return {
      id: row.id,
      provider: normalizeProviderName(row.provider),
      name: row.name,
      dollarsPer1M: input,
      inputDollarsPer1M: input,
      outputDollarsPer1M: output > 0 ? output : input,
    }
  })
}

export function quoteTokenPackage(groupKey: string, tierKey: string) {
  const group = groupByKey(groupKey)
  if (!group) throw new Error('Unknown package group')
  const tier = tierByKey(tierKey)
  if (!tier) throw new Error('Unknown package tier')
  const resolved = resolvePackageGroup(group, loadCatalogModels(), TOKEN_PACKAGE_IDR_PER_USD)
  const quota = resolved.headline?.tokensByTier[tier.key] ?? 0
  return { group, tier, quota, source: resolved.source, headline: resolved.headline }
}

export type PublicTokenPackage = {
  id: string
  groupKey: string
  groupTitle: string
  packageLabel: string
  tierKey: string
  amountIdr: number
  tokenQuota: number
  tokensUsed: number
  tokensReserved: number
  remaining: number
  status: 'active' | 'depleted'
  createdAt: string
}

function publicPackage(row: TokenPackagePurchaseRow): PublicTokenPackage {
  const remaining = Math.max(0, row.token_quota - row.tokens_used - row.tokens_reserved)
  return {
    id: row.id,
    groupKey: row.package_key,
    groupTitle: groupByKey(row.package_key)?.title ?? row.package_key,
    packageLabel: row.package_label,
    tierKey: row.tier_key,
    amountIdr: row.amount_idr,
    tokenQuota: row.token_quota,
    tokensUsed: row.tokens_used,
    tokensReserved: row.tokens_reserved,
    remaining,
    status: remaining > 0 ? 'active' : 'depleted',
    createdAt: row.created_at,
  }
}

export function listUserTokenPackages(userId: string): PublicTokenPackage[] {
  const rows = db
    .prepare(
      `SELECT * FROM token_package_purchases
       WHERE user_id = ?
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 50`,
    )
    .all(userId) as TokenPackagePurchaseRow[]
  return rows.map(publicPackage)
}

export function purchaseTokenPackage(input: { userId: string; groupKey: string; tierKey: string }): PublicTokenPackage {
  const { group, tier, quota } = quoteTokenPackage(input.groupKey, input.tierKey)
  if (quota <= 0) throw new Error('This package is not available right now')

  const amountCents = Math.max(1, Math.round((tier.idr / TOKEN_PACKAGE_IDR_PER_USD) * 100))
  const purchaseId = id('tpkg')
  const label = `${group.title} · ${tier.label}`
  const when = nowIso()

  const row = db
    .transaction(() => {
      debitWalletForPurchase({
        userId: input.userId,
        amountCents,
        kind: 'token_package',
        sourceRef: `pkg:${purchaseId}`,
        note: `Token package ${label}`,
      })
      db.prepare(
        `INSERT INTO token_package_purchases
          (id, user_id, package_key, package_label, tier_key, amount_idr, amount_cents,
           token_quota, tokens_used, tokens_reserved, status, source, source_ref, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', 'balance', ?, ?, ?)`,
      ).run(
        purchaseId,
        input.userId,
        group.key,
        label,
        tier.key,
        tier.idr,
        amountCents,
        quota,
        `pkg:${purchaseId}`,
        when,
        when,
      )
      return db
        .prepare('SELECT * FROM token_package_purchases WHERE id = ?')
        .get(purchaseId) as TokenPackagePurchaseRow
    })
    .immediate()

  return publicPackage(row)
}

/** True when the user has at least one token of usable quota for this group. */
export function hasActivePackageQuota(userId: string, groupKey: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS ok FROM token_package_purchases
       WHERE user_id = ? AND package_key = ? AND status = 'active'
         AND token_quota - tokens_used - tokens_reserved > 0
       LIMIT 1`,
    )
    .get(userId, groupKey) as { ok: number } | undefined
  return Boolean(row?.ok)
}

/**
 * Hold part of a group package quota for one in-flight request.
 * Returns null when no package has usable quota (caller then uses the wallet).
 */
export function reserveTokenPackageForRequest(input: {
  userId: string
  apiKeyId: string
  modelId?: string | null
  path?: string | null
  groupKey: string
  estimate: number
  expiresAt: string
}): { reservationId: string; held: number } | null {
  const estimate = Math.max(1, Math.floor(Number(input.estimate) || 0))

  return db
    .transaction(() => {
      const user = db.prepare('SELECT status FROM users WHERE id = ?').get(input.userId) as
        | { status: string }
        | undefined
      if (!user || user.status !== 'active') return null
      const key = db.prepare('SELECT status FROM api_keys WHERE id = ?').get(input.apiKeyId) as
        | { status: string }
        | undefined
      if (!key || key.status !== 'active') return null

      const pkg = db
        .prepare(
          `SELECT id, token_quota, tokens_used, tokens_reserved
           FROM token_package_purchases
           WHERE user_id = ? AND package_key = ? AND status = 'active'
             AND token_quota - tokens_used - tokens_reserved > 0
           ORDER BY datetime(created_at) ASC, id ASC
           LIMIT 1`,
        )
        .get(input.userId, input.groupKey) as
        | { id: string; token_quota: number; tokens_used: number; tokens_reserved: number }
        | undefined
      if (!pkg) return null

      const remaining = Math.max(0, pkg.token_quota - pkg.tokens_used - pkg.tokens_reserved)
      if (remaining <= 0) return null
      const held = Math.min(estimate, remaining)
      const when = nowIso()
      db.prepare(
        `UPDATE token_package_purchases
         SET tokens_reserved = tokens_reserved + ?, updated_at = ?
         WHERE id = ?`,
      ).run(held, when, pkg.id)

      const reservationId = id('tres')
      db.prepare(
        `INSERT INTO token_reservations
          (id, user_id, api_key_id, model_id, path, reserved_tokens, charged_tokens, status,
           is_package_model, package_id, created_at, updated_at, expires_at, settled_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'open', 1, ?, ?, ?, ?, NULL)`,
      ).run(
        reservationId,
        input.userId,
        input.apiKeyId,
        input.modelId ?? null,
        input.path ?? null,
        held,
        pkg.id,
        when,
        when,
        input.expiresAt,
      )

      return { reservationId, held }
    })
    .immediate()
}

export function releasePackageReservation(packageId: string, held: number) {
  const amount = Math.max(0, Math.floor(Number(held) || 0))
  if (!packageId || amount <= 0) return
  db.prepare(
    `UPDATE token_package_purchases
     SET tokens_reserved = MAX(0, tokens_reserved - ?), updated_at = ?
     WHERE id = ?`,
  ).run(amount, nowIso(), packageId)
}

/**
 * Charge actual usage against a package hold. Must run inside a transaction.
 * Any usage above the package quota is debited from the wallet as overflow cost.
 */
export function settlePackageReservation(input: {
  packageId: string
  userId: string
  held: number
  actualTokens: number
  overflowCostTokens: number
  restrictedCreditsAllowed?: boolean
}): { chargedFromPackage: number; overflowTokens: number } {
  const actual = Math.max(0, Math.floor(Number(input.actualTokens) || 0))
  const row = input.packageId
    ? (db.prepare('SELECT * FROM token_package_purchases WHERE id = ?').get(input.packageId) as
        | TokenPackagePurchaseRow
        | undefined)
    : undefined
  if (!row) return { chargedFromPackage: 0, overflowTokens: actual }

  const held = Math.min(Math.max(0, row.tokens_reserved), Math.max(0, Math.floor(Number(input.held) || 0)))
  const reservedAfter = Math.max(0, row.tokens_reserved - held)
  const available = Math.max(0, row.token_quota - row.tokens_used - reservedAfter)
  const chargedFromPackage = Math.min(actual, available)
  const overflow = Math.max(0, actual - chargedFromPackage)
  const when = nowIso()
  const depleted = row.token_quota - (row.tokens_used + chargedFromPackage) - reservedAfter <= 0

  db.prepare(
    `UPDATE token_package_purchases
     SET tokens_used = tokens_used + ?,
         tokens_reserved = ?,
         depleted_at = CASE WHEN ? THEN COALESCE(depleted_at, ?) ELSE NULL END,
         updated_at = ?
     WHERE id = ?`,
  ).run(chargedFromPackage, reservedAfter, depleted ? 1 : 0, when, when, row.id)

  if (overflow > 0) {
    const grossCost = Math.max(0, Math.floor(Number(input.overflowCostTokens) || 0))
    const overflowCost =
      actual > 0 ? Math.min(grossCost, Math.max(1, Math.ceil((grossCost * overflow) / actual))) : grossCost
    const debit = input.restrictedCreditsAllowed === false
      ? debitRegularTokens(row.user_id, overflowCost)
      : debitApiTokens(row.user_id, overflowCost)
    if (!debit.ok) {
      db.prepare(`UPDATE users SET balance_tokens = balance_tokens - ? WHERE id = ?`).run(
        overflowCost,
        row.user_id,
      )
    }
  }

  return { chargedFromPackage, overflowTokens: overflow }
}
