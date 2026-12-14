import { describe, expect, it } from 'vitest'
import { hashCode } from '../game/account'
import { handleAccount } from '../../worker/account'
import type { WinsDatabase } from '../../worker/wins'

interface AccountRow {
  name: string
  code_hash: string
  token: string
  balance: number
}

function memoryDb() {
  const rows: AccountRow[] = []
  return {
    rows,
    prepare(query: string) {
      const run = async (values: unknown[]) => {
        if (query.startsWith('INSERT')) {
          rows.push({
            name: String(values[0]),
            code_hash: String(values[1]),
            token: String(values[2]),
            balance: Number(values[3]),
          })
        }
        if (query.startsWith('UPDATE')) {
          const row = rows.find((item) => item.token === String(values[1]))
          if (row) row.balance = Number(values[0])
        }
      }
      const all = async (values: unknown[]) => {
        if (query.includes('WHERE name = ?')) {
          const wanted = String(values[0]).toLowerCase()
          return { results: rows.filter((row) => row.name.toLowerCase() === wanted).slice(0, 1) }
        }
        if (query.includes('WHERE token = ?')) {
          return { results: rows.filter((row) => row.token === String(values[0])) }
        }
        return { results: [] }
      }
      const statement = (values: unknown[]) => ({
        bind(...next: unknown[]) {
          return statement(next)
        },
        run: () => run(values),
        all: () => all(values),
      })
      return statement([])
    },
  } as unknown as WinsDatabase & { rows: AccountRow[] }
}

function post(body: unknown) {
  return new Request('https://snowbonanza.test/api/account', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

describe('accounts', () => {
  it('creates an account, logs in with the code, and stores the balance', async () => {
    const db = memoryDb()
    const probe = await handleAccount(new Request('https://snowbonanza.test/api/account'), db)
    expect(probe.status).toBe(204)

    const created = await handleAccount(post({ action: 'enter', name: 'Kris', code: '1234', balance: 25000 }), db)
    expect(created.status).toBe(200)
    const session = (await created.json()) as { name: string; token: string; balance: number }
    expect(session).toMatchObject({ name: 'Kris', balance: 25000 })
    expect(session.token.length).toBeGreaterThanOrEqual(16)
    expect(db.rows[0]?.code_hash).toBe(await hashCode('1234'))
    expect(db.rows[0]?.code_hash).not.toContain('1234')

    const wrong = await handleAccount(post({ action: 'enter', name: 'Kris', code: 'nope', balance: 1 }), db)
    expect(wrong.status).toBe(401)
    expect(db.rows).toHaveLength(1)

    const loggedIn = await handleAccount(post({ action: 'enter', name: 'Kris', code: '1234', balance: 1 }), db)
    expect(await loggedIn.json()).toEqual(session)

    const otherCase = await handleAccount(post({ action: 'enter', name: 'kris', code: '1234', balance: 1 }), db)
    expect(await otherCase.json()).toEqual(session)
    expect(db.rows).toHaveLength(1)

    const saved = await handleAccount(post({ action: 'balance', token: session.token, balance: 18000 }), db)
    expect(await saved.json()).toMatchObject({ name: 'Kris', balance: 18000 })
    const resumed = await handleAccount(post({ action: 'resume', token: session.token }), db)
    expect(await resumed.json()).toMatchObject({ balance: 18000 })
  })

  it('rejects a short code and stays quiet when the database is missing', async () => {
    const db = memoryDb()
    const rejected = await handleAccount(post({ action: 'enter', name: 'Kris', code: '123', balance: 0 }), db)
    expect(rejected.status).toBe(400)
    expect(db.rows).toHaveLength(0)

    const missing = await handleAccount(new Request('https://snowbonanza.test/api/account'), undefined)
    expect(missing.status).toBe(503)
  })
})
