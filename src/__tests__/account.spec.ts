import { afterEach, describe, expect, it, vi } from 'vitest'
import { hashCode, type AccountSession } from '../game/account'
import { dailyDay, handleAccount } from '../../worker/account'
import { sqliteDb } from './helpers/database'

function post(body: unknown) {
  return new Request('https://snowbonanza.test/api/account', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

describe('accounts', () => {
  afterEach(() => vi.useRealTimers())

  it('creates an account, logs in with the code, and stores the balance', async () => {
    const { db, sqlite } = sqliteDb()
    const probe = await handleAccount(new Request('https://snowbonanza.test/api/account'), db)
    expect(probe.status).toBe(204)

    const created = await handleAccount(post({ action: 'enter', name: 'Kris', code: '1234', balance: 25000 }), db)
    expect(created.status).toBe(200)
    const session = (await created.json()) as AccountSession
    expect(session).toMatchObject({ name: 'Kris', balance: 5000, credits: 5000 })
    expect(session.token.length).toBeGreaterThanOrEqual(16)
    expect(sqlite.prepare('SELECT code_hash FROM accounts').get()?.code_hash).toBe(await hashCode('1234'))

    const wrong = await handleAccount(post({ action: 'enter', name: 'Kris', code: 'nope', balance: 1 }), db)
    expect(wrong.status).toBe(401)
    expect(sqlite.prepare('SELECT * FROM accounts').all()).toHaveLength(1)

    const loggedIn = await handleAccount(post({ action: 'enter', name: 'Kris', code: '1234', balance: 1 }), db)
    expect(await loggedIn.json()).toEqual(session)

    const otherCase = await handleAccount(post({ action: 'enter', name: 'kris', code: '1234', balance: 1 }), db)
    expect(await otherCase.json()).toEqual(session)
    expect(sqlite.prepare('SELECT * FROM accounts').all()).toHaveLength(1)

    const saved = await handleAccount(post({ action: 'balance', token: session.token, balance: 18000, credits: session.credits }), db)
    expect(await saved.json()).toMatchObject({ name: 'Kris', balance: 18000 })
    const resumed = await handleAccount(post({ action: 'resume', token: session.token }), db)
    expect(await resumed.json()).toMatchObject({ balance: 18000 })
    sqlite.close()
  })

  it('rejects a short code and stays quiet when the database is missing', async () => {
    const { db, sqlite } = sqliteDb()
    const rejected = await handleAccount(post({ action: 'enter', name: 'Kris', code: '123', balance: 0 }), db)
    expect(rejected.status).toBe(400)
    expect(sqlite.prepare('SELECT * FROM accounts').all()).toHaveLength(0)

    const missing = await handleAccount(new Request('https://snowbonanza.test/api/account'), undefined)
    expect(missing.status).toBe(503)
    sqlite.close()
  })

  it('grants once per visited Estonian day, preserves winnings and skips absent days', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T21:59:00Z'))
    const { db, sqlite } = sqliteDb()
    const created = await handleAccount(post({ action: 'enter', name: 'Ada', code: '1234', balance: 999999 }), db)
    const session = await created.json() as AccountSession
    expect(session.balance).toBe(5000)
    await handleAccount(post({ action: 'balance', token: session.token, balance: 12345, credits: session.credits }), db)
    const sameDay = await handleAccount(post({ action: 'resume', token: session.token }), db)
    expect(await sameDay.json()).toMatchObject({ balance: 12345 })
    vi.setSystemTime(new Date('2026-12-15T22:00:00Z'))
    const visits = await Promise.all(Array.from({ length: 5 }, () => handleAccount(post({ action: 'resume', token: session.token }), db)))
    for (const visit of visits) expect(await visit.json()).toMatchObject({ balance: 17345, credits: 10000 })
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'))
    const returned = await handleAccount(post({ action: 'resume', token: session.token }), db)
    expect(await returned.json()).toMatchObject({ balance: 22345, credits: 15000 })
    expect(dailyDay(new Date('2026-07-01T21:00:00Z'))).toBe('2026-07-02')
    sqlite.close()
  })

  it('preserves existing balances and keeps new grants when an older game save arrives', async () => {
    const { db, sqlite } = sqliteDb()
    sqlite.exec('CREATE TABLE accounts (name TEXT PRIMARY KEY, code_hash TEXT, token TEXT, balance INTEGER)')
    sqlite.prepare('INSERT INTO accounts VALUES (?, ?, ?, ?)').run('Ada', await hashCode('1234'), 'token-token-token', 25000)
    const resumed = await handleAccount(post({ action: 'resume', token: 'token-token-token' }), db)
    expect(await resumed.json()).toMatchObject({ balance: 30000, credits: 5000 })
    const olderSave = await handleAccount(post({ action: 'balance', token: 'token-token-token', balance: 24000, credits: 0 }), db)
    expect(await olderSave.json()).toMatchObject({ balance: 29000, credits: 5000 })
    const invalid = await handleAccount(post({ action: 'balance', token: 'token-token-token', balance: 999, credits: 999999 }), db)
    expect(invalid.status).toBe(400)
    sqlite.close()
  })
})
