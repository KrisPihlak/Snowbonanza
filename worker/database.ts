import type { WinsDatabase } from './wins'

const ready = new WeakMap<WinsDatabase, Promise<void>>()
export const requestLifetimeMs = 7 * 24 * 60 * 60 * 1_000

export async function expireRequests(db: WinsDatabase, token: string) {
  await db.prepare(`UPDATE credit_requests SET status = 'expired'
    WHERE account_token = ? AND status = 'pending' AND created_at < ?`)
    .bind(token, Date.now() - requestLifetimeMs).run()
}

/** Additional tables preserve existing account balances without a destructive migration. */
export function ensureAccounts(db: WinsDatabase): Promise<void> {
  const pending = ready.get(db)
  if (pending) return pending
  const created = (async () => {
    await db.prepare(`CREATE TABLE IF NOT EXISTS accounts (
      name TEXT PRIMARY KEY, code_hash TEXT NOT NULL, token TEXT NOT NULL, balance INTEGER NOT NULL
    )`).run()
    await db.prepare(`CREATE TABLE IF NOT EXISTS account_credits (
      token TEXT PRIMARY KEY, daily_day TEXT NOT NULL DEFAULT '', issued INTEGER NOT NULL DEFAULT 0
    )`).run()
    await db.prepare(`CREATE TABLE IF NOT EXISTS credit_requests (
      id TEXT PRIMARY KEY, account_token TEXT NOT NULL, approval_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      amount INTEGER, approved_id TEXT
    )`).run()
    await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS one_pending_credit_request
      ON credit_requests(account_token) WHERE status = 'pending'`).run()
  })().catch((error: unknown) => {
    ready.delete(db)
    throw error
  })
  ready.set(db, created)
  return created
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
