import {
  hashCode,
  validAccountBalance,
  validAccountCode,
  validAccountName,
  type AccountSession,
} from '../src/game/account'
import type { WinsDatabase } from './wins'
import { ensureAccounts, expireRequests, newToken } from './database'

export const dailyCredits = 5_000

/** A visit earns one grant for the current Estonian calendar day, never missed days. */
export function dailyDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

interface AccountRow {
  name: string
  code_hash: string
  token: string
  balance: number
  credits: number
  creditRequestPending: number
}

function json(row: AccountRow) {
  const body: AccountSession = {
    name: row.name, token: row.token, balance: row.balance, credits: row.credits,
    creditRequestPending: Boolean(row.creditRequestPending),
  }
  return Response.json(body)
}

const accountColumns = `a.name, a.code_hash, a.token,
  a.balance + COALESCE(c.issued, 0) AS balance, COALESCE(c.issued, 0) AS credits,
  EXISTS(SELECT 1 FROM credit_requests r WHERE r.account_token = a.token
    AND r.status = 'pending') AS creditRequestPending`

async function findByName(db: WinsDatabase, name: string) {
  const { results } = await db
    .prepare(
      `SELECT ${accountColumns} FROM accounts a LEFT JOIN account_credits c ON c.token = a.token
       WHERE a.name = ? COLLATE NOCASE
       ORDER BY a.rowid ASC
       LIMIT 1`,
    )
    .bind(name)
    .all<AccountRow>()
  return results?.[0]
}

async function findByToken(db: WinsDatabase, token: string) {
  const { results } = await db
    .prepare(`SELECT ${accountColumns} FROM accounts a
      LEFT JOIN account_credits c ON c.token = a.token WHERE a.token = ?`)
    .bind(token)
    .all<AccountRow>()
  return results?.[0]
}

async function visit(db: WinsDatabase, row: AccountRow) {
  await expireRequests(db, row.token)
  await db.prepare(`INSERT INTO account_credits (token, daily_day, issued) VALUES (?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET daily_day = excluded.daily_day,
      issued = account_credits.issued + excluded.issued
    WHERE account_credits.daily_day < excluded.daily_day`)
    .bind(row.token, dailyDay(), dailyCredits).run()
  return json((await findByToken(db, row.token))!)
}

export async function handleAccount(request: Request, db: WinsDatabase | undefined): Promise<Response> {
  if (!db) return Response.json({ error: 'database unavailable' }, { status: 503 })

  try {
    await ensureAccounts(db)
  } catch {
    return Response.json({ error: 'database unavailable' }, { status: 503 })
  }

  if (request.method === 'GET') return new Response(null, { status: 204 })
  if (request.method !== 'POST') return new Response(null, { status: 405 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  if (!body || typeof body !== 'object') return Response.json({ error: 'invalid account' }, { status: 400 })

  const record = body as { action?: unknown; name?: unknown; code?: unknown; token?: unknown; balance?: unknown; credits?: unknown }
  if (record.action === 'enter') return enter(db, record)
  if (record.action === 'resume') return resume(db, record.token)
  if (record.action === 'balance') return updateBalance(db, record.token, record.balance, record.credits)
  return Response.json({ error: 'invalid account' }, { status: 400 })
}

async function enter(
  db: WinsDatabase,
  record: { name?: unknown; code?: unknown },
): Promise<Response> {
  if (typeof record.name !== 'string' || !validAccountName(record.name)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  if (typeof record.code !== 'string' || !validAccountCode(record.code)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  const name = record.name.trim()
  const codeHash = await hashCode(record.code)
  const existing = await findByName(db, name)
  if (existing) {
    if (existing.code_hash !== codeHash) return Response.json({ error: 'rejected' }, { status: 401 })
    return visit(db, existing)
  }

  const session = { name, token: newToken(), balance: 0 }
  await db
    .prepare('INSERT INTO accounts (name, code_hash, token, balance) VALUES (?, ?, ?, ?)')
    .bind(name, codeHash, session.token, session.balance)
    .run()
  return visit(db, (await findByToken(db, session.token))!)
}

async function resume(db: WinsDatabase, token: unknown): Promise<Response> {
  if (typeof token !== 'string' || token.length < 16) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  const row = await findByToken(db, token)
  if (!row) return Response.json({ error: 'rejected' }, { status: 401 })
  return visit(db, row)
}

async function updateBalance(db: WinsDatabase, token: unknown, balance: unknown, credits: unknown): Promise<Response> {
  if (typeof token !== 'string' || token.length < 16) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  if (typeof balance !== 'number' || !validAccountBalance(balance)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  const row = await findByToken(db, token)
  if (!row) return Response.json({ error: 'rejected' }, { status: 401 })
  if (typeof credits !== 'number' || !Number.isSafeInteger(credits) || credits < 0 || credits > row.credits) {
    return Response.json({ error: 'invalid credits' }, { status: 400 })
  }
  // Store gameplay separately from grants so an older browser save cannot erase an approval.
  await db.prepare('UPDATE accounts SET balance = ? - ? WHERE token = ?').bind(balance, credits, token).run()
  return json((await findByToken(db, token))!)
}
