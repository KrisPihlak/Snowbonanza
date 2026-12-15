import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleAccount } from '../../worker/account'
import { creditApprover, handleCreditApproval, handleCreditRequest, type CreditEmailEnv } from '../../worker/credits'
import type { AccountSession } from '../game/account'
import { sqliteDb } from './helpers/database'

const origin = 'https://snowbonanza.test'
const close: (() => void)[] = []

async function fixture() {
  const { db, sqlite } = sqliteDb()
  close.push(() => sqlite.close())
  const account = await handleAccount(new Request(`${origin}/api/account`, {
    method: 'POST', body: JSON.stringify({ action: 'enter', name: 'Ada', code: '1234' }),
  }), db)
  const session = await account.json() as AccountSession
  sqlite.prepare('UPDATE accounts SET balance = ? WHERE token = ?').run(-session.credits, session.token)
  const send = vi.fn(async (_message: { text: string }) => undefined)
  const env: CreditEmailEnv = { EMAIL: { send }, EMAIL_FROM: 'bank@snowbonanza.test', APP_ORIGIN: origin }
  const request = (message?: unknown) => handleCreditRequest(new Request(`${origin}/api/credits`, {
    method: 'POST', body: JSON.stringify({ token: session.token, message }),
  }), db, env)
  const link = () => send.mock.calls[0]![0].text.match(/https:\/\/\S+/)![0]
  const balance = async () => {
    const response = await handleAccount(new Request(`${origin}/api/account`, {
      method: 'POST', body: JSON.stringify({ action: 'resume', token: session.token }),
    }), db)
    return await response.json() as AccountSession
  }
  return { db, sqlite, session, send, env, request, link, balance }
}

function approve(link: string, amount: string, requestOrigin = origin) {
  return new Request(link, {
    method: 'POST', headers: { origin: requestOrigin }, body: new URLSearchParams({ amount }),
  })
}

describe('play money requests', () => {
  afterEach(() => {
    close.splice(0).forEach(dispose => dispose())
    vi.useRealTimers()
  })

  it('emails only the owner once, and opening the approval page does not grant anything', async () => {
    const f = await fixture()
    const responses = await Promise.all([f.request(), f.request(), f.request()])
    responses.forEach(response => expect(response.status).toBe(200))
    expect(f.send).toHaveBeenCalledTimes(1)
    expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ to: creditApprover }))
    expect(f.send.mock.calls[0]![0].text).not.toContain('Sõnum mängijalt:')
    const stored = f.sqlite.prepare('SELECT * FROM credit_requests').get()!
    expect(stored.approval_hash).not.toBe(new URL(f.link()).searchParams.get('key'))
    const page = await handleCreditApproval(new Request(f.link()), f.db)
    expect(await page.text()).toContain('name="amount"')
    expect(page.headers.get('cache-control')).toBe('no-store')
    expect(page.headers.get('referrer-policy')).toBe('same-origin')
    expect((await f.balance()).balance).toBe(0)
    expect((await f.balance()).creditRequestPending).toBe(true)
  })

  it('includes the optional player message as plain text in the email', async () => {
    const f = await fixture()
    const message = 'Õnn sai otsa!\n<b>Palun veel üks võimalus & aitäh.</b>'
    expect((await f.request(`  ${message}  `)).status).toBe(200)
    expect(f.send.mock.calls[0]![0].text).toContain(`Sõnum mängijalt:\n${message}\n\nVali summa`)
  })

  it('accepts 200 characters and rejects oversized or non-text messages before creating a request', async () => {
    const f = await fixture()
    for (const message of ['a'.repeat(201), null, 123, {}, ['message']]) {
      expect((await f.request(message)).status).toBe(400)
    }
    expect(f.send).not.toHaveBeenCalled()
    expect(f.sqlite.prepare('SELECT * FROM credit_requests').all()).toHaveLength(0)
    expect((await f.request('õ'.repeat(200))).status).toBe(200)
    expect(f.send.mock.calls[0]![0].text).toContain('õ'.repeat(200))
  })

  it('grants the owner-selected amount once even with concurrent submissions and later game saves', async () => {
    const f = await fixture()
    await f.request()
    await Promise.all([
      handleCreditApproval(approve(f.link(), '12,34'), f.db),
      handleCreditApproval(approve(f.link(), '99'), f.db),
    ])
    const stored = f.sqlite.prepare('SELECT amount FROM credit_requests').get()!
    expect([1234, 9900]).toContain(stored.amount)
    expect((await f.balance()).balance).toBe(stored.amount)
    expect((await f.balance()).creditRequestPending).toBe(false)
    await handleCreditApproval(approve(f.link(), '1000'), f.db)
    expect((await f.balance()).balance).toBe(stored.amount)
    const saved = await handleAccount(new Request(`${origin}/api/account`, {
      method: 'POST', body: JSON.stringify({ action: 'balance', token: f.session.token, balance: 0, credits: 5000 }),
    }), f.db)
    expect((await saved.json() as AccountSession).balance).toBe(stored.amount)
  })

  it('rejects invalid amounts, unknown links and cross-origin approval attempts', async () => {
    const f = await fixture()
    await f.request()
    for (const amount of ['0', '-1', 'NaN', '1.001', '1000001']) {
      const response = await handleCreditApproval(approve(f.link(), amount), f.db)
      expect(await response.text()).toContain('Sisesta sobiv summa')
    }
    expect((await handleCreditApproval(approve(f.link(), '50', 'https://another.test'), f.db)).status).toBe(403)
    expect((await handleCreditApproval(approve(f.link(), '50', 'null'), f.db)).status).toBe(403)
    const noOrigin = new Request(f.link(), { method: 'POST', body: new URLSearchParams({ amount: '50' }) })
    expect((await handleCreditApproval(noOrigin, f.db)).status).toBe(403)
    expect((await handleCreditApproval(new Request(`${origin}/api/credits/approve?key=${'a'.repeat(64)}`), f.db)).status).toBe(404)
    expect((await f.balance()).balance).toBe(0)
  })

  it('allows retry after a mail failure, without leaving a stuck pending request', async () => {
    const f = await fixture()
    f.send.mockRejectedValueOnce(new Error('mail failed'))
    expect((await f.request()).status).toBe(503)
    expect((await f.balance()).creditRequestPending).toBe(false)
    expect((await f.request()).status).toBe(200)
    expect(f.send).toHaveBeenCalledTimes(2)
  })

  it('expires old links and lets the player request again after spending the next daily grant', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'))
    const f = await fixture()
    await f.request()
    const oldLink = f.link()
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'))
    expect((await handleCreditApproval(new Request(oldLink), f.db)).status).toBe(410)
    const returned = await f.balance()
    expect(returned).toMatchObject({ balance: 5000, creditRequestPending: false })
    f.sqlite.prepare('UPDATE accounts SET balance = ? WHERE token = ?').run(-returned.credits, f.session.token)
    expect((await f.request()).status).toBe(200)
    expect(f.send).toHaveBeenCalledTimes(2)
  })

  it('requires an authenticated, depleted account and an available email service', async () => {
    const f = await fixture()
    f.sqlite.prepare('UPDATE accounts SET balance = 0').run()
    expect((await f.request()).status).toBe(409)
    expect(f.send).not.toHaveBeenCalled()
    const request = new Request(`${origin}/api/credits`, { method: 'POST', body: JSON.stringify({ token: 'unknown-unknown-token' }) })
    expect((await handleCreditRequest(request, f.db, f.env)).status).toBe(401)
    expect((await handleCreditRequest(new Request(`${origin}/api/credits`, { method: 'POST' }), f.db, {})).status).toBe(503)
  })

  it('rolls back the approval if crediting the balance fails, so a retry remains possible', async () => {
    const f = await fixture()
    await f.request()
    f.sqlite.exec(`CREATE TRIGGER fail_grant BEFORE UPDATE ON account_credits
      BEGIN SELECT RAISE(ABORT, 'grant failed'); END`)
    await expect(handleCreditApproval(approve(f.link(), '50'), f.db)).rejects.toThrow('grant failed')
    expect(f.sqlite.prepare('SELECT status FROM credit_requests').get()?.status).toBe('pending')
    f.sqlite.exec('DROP TRIGGER fail_grant')
    await handleCreditApproval(approve(f.link(), '50'), f.db)
    expect((await f.balance()).balance).toBe(5000)
  })
})
