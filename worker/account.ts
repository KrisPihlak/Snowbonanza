import {
  hashCode,
  validAccountBalance,
  validAccountCode,
  validAccountName,
  type AccountSession,
} from '../src/game/account'
import type { WinsDatabase } from './wins'

interface AccountRow {
  name: string
  code_hash: string
  token: string
  balance: number
}

let tableReady: Promise<void> | undefined

function ensureTable(db: WinsDatabase) {
  tableReady ??= db
    .prepare(
      `CREATE TABLE IF NOT EXISTS accounts (
        name TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL,
        token TEXT NOT NULL,
        balance INTEGER NOT NULL
      )`,
    )
    .run()
    .then(() => undefined)
    .catch((error: unknown) => {
      tableReady = undefined
      throw error
    })
  return tableReady
}

function newToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function json(body: AccountSession, status = 200) {
  return Response.json(body, { status })
}

async function findByName(db: WinsDatabase, name: string) {
  const { results } = await db
    .prepare('SELECT name, code_hash, token, balance FROM accounts WHERE name = ?')
    .bind(name)
    .all<AccountRow>()
  return results?.[0]
}

async function findByToken(db: WinsDatabase, token: string) {
  const { results } = await db
    .prepare('SELECT name, code_hash, token, balance FROM accounts WHERE token = ?')
    .bind(token)
    .all<AccountRow>()
  return results?.[0]
}

export async function handleAccount(request: Request, db: WinsDatabase | undefined): Promise<Response> {
  if (!db) return Response.json({ error: 'database unavailable' }, { status: 503 })

  try {
    await ensureTable(db)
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

  const record = body as { action?: unknown; name?: unknown; code?: unknown; token?: unknown; balance?: unknown }
  if (record.action === 'create') return create(db, record)
  if (record.action === 'login') return login(db, record)
  if (record.action === 'resume') return resume(db, record.token)
  if (record.action === 'balance') return updateBalance(db, record.token, record.balance)
  return Response.json({ error: 'invalid account' }, { status: 400 })
}

async function create(
  db: WinsDatabase,
  record: { name?: unknown; code?: unknown; balance?: unknown },
): Promise<Response> {
  if (typeof record.name !== 'string' || !validAccountName(record.name)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  if (typeof record.code !== 'string' || !validAccountCode(record.code)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  if (typeof record.balance !== 'number' || !validAccountBalance(record.balance)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }

  const name = record.name.trim()
  if (await findByName(db, name)) return Response.json({ error: 'name taken' }, { status: 409 })

  const session = { name, token: newToken(), balance: record.balance }
  await db
    .prepare('INSERT INTO accounts (name, code_hash, token, balance) VALUES (?, ?, ?, ?)')
    .bind(name, await hashCode(record.code), session.token, session.balance)
    .run()
  return json(session)
}

async function login(
  db: WinsDatabase,
  record: { name?: unknown; code?: unknown },
): Promise<Response> {
  if (typeof record.name !== 'string' || !validAccountName(record.name)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  if (typeof record.code !== 'string' || !validAccountCode(record.code)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }

  const row = await findByName(db, record.name.trim())
  if (!row || row.code_hash !== (await hashCode(record.code))) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  return json({ name: row.name, token: row.token, balance: row.balance })
}

async function resume(db: WinsDatabase, token: unknown): Promise<Response> {
  if (typeof token !== 'string' || token.length < 16) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  const row = await findByToken(db, token)
  if (!row) return Response.json({ error: 'rejected' }, { status: 401 })
  return json({ name: row.name, token: row.token, balance: row.balance })
}

async function updateBalance(db: WinsDatabase, token: unknown, balance: unknown): Promise<Response> {
  if (typeof token !== 'string' || token.length < 16) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  if (typeof balance !== 'number' || !validAccountBalance(balance)) {
    return Response.json({ error: 'invalid account' }, { status: 400 })
  }
  const row = await findByToken(db, token)
  if (!row) return Response.json({ error: 'rejected' }, { status: 401 })
  await db.prepare('UPDATE accounts SET balance = ? WHERE token = ?').bind(balance, token).run()
  return json({ name: row.name, token: row.token, balance })
}
