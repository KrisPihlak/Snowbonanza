import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleContact, type ContactEnv } from '../../worker/contact'
import { sqliteDb } from './helpers/database'

const origin = 'https://krismas.dev'
const endpoint = 'https://snowbonanza.krismas.dev/api/contact'
const dispose: (() => void)[] = []

function fixture() {
  const { db, sqlite } = sqliteDb()
  dispose.push(() => sqlite.close())
  const send = vi.fn(async (_email: object) => undefined)
  const env: ContactEnv = { EMAIL: { send }, CONTACT_EMAIL_FROM: 'portfolio@krismas.dev' }
  return { db, sqlite, send, env }
}

const inquiry = { name: 'A visitor', email: 'visitor@example.test', message: 'Hello, I have a question.\nCan we talk?', website: '' }
function post(body: unknown = inquiry, ip = '203.0.113.1', from = origin) {
  return new Request(endpoint, { method: 'POST',
    headers: { origin: from, 'content-type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify(body),
  })
}

describe('portfolio inquiries', () => {
  afterEach(() => {
    dispose.splice(0).forEach(close => close())
    vi.useRealTimers()
  })

  it('sends only to the owner, with a fixed sender and the visitor as Reply-To', async () => {
    const f = fixture()
    const response = await handleContact(post({ ...inquiry, to: 'someone@example.test', from: 'fake@example.test' }), f.db, f.env)
    expect(await response.json()).toEqual({ ok: true })
    expect(response.headers.get('access-control-allow-origin')).toBe(origin)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(f.send).toHaveBeenCalledWith({
      from: 'portfolio@krismas.dev', to: 'krispihlak56@gmail.com',
      replyTo: inquiry.email, subject: 'Portfolio inquiry · krismas.dev',
      text: `Name: ${inquiry.name}\nEmail: ${inquiry.email}\n\n${inquiry.message}`,
    })
    const stored = JSON.stringify(f.sqlite.prepare('SELECT * FROM contact_rate_limits').all())
    expect(stored).not.toContain(inquiry.email)
    expect(stored).not.toContain(inquiry.message)
    expect(stored).not.toContain('203.0.113.1')
  })

  it('handles CORS preflights for the portfolio origins and rejects other or missing origins', async () => {
    const f = fixture()
    for (const from of [origin, 'https://www.krismas.dev']) {
      const response = await handleContact(new Request(endpoint, { method: 'OPTIONS', headers: { origin: from } }), f.db, f.env)
      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe(from)
      expect(response.headers.get('access-control-allow-methods')).toContain('POST')
      expect(response.headers.get('access-control-allow-headers')).toBe('Content-Type')
    }
    for (const from of ['', 'null', 'https://other.example', 'https://krismas.dev.example']) {
      const response = await handleContact(post(inquiry, '203.0.113.1', from), f.db, f.env)
      expect(response.status).toBe(403)
      expect(response.headers.get('access-control-allow-origin')).toBeNull()
    }
    expect(f.send).not.toHaveBeenCalled()
  })

  it('validates input and rejects header injection and oversized fields without sending', async () => {
    const f = fixture()
    for (const input of [null, {}, { ...inquiry, name: '' }, { ...inquiry, name: 'x'.repeat(81) },
      { ...inquiry, name: 'name\r\nBcc: other@example.test' }, { ...inquiry, email: 'invalid' },
      { ...inquiry, email: 'visitor@example.test\nBcc: other@example.test' },
      { ...inquiry, message: ' ' }, { ...inquiry, message: 'x'.repeat(3001) }, { ...inquiry, website: 1 }]) {
      expect((await handleContact(post(input), f.db, f.env)).status).toBe(400)
    }
    expect(f.send).not.toHaveBeenCalled()
    expect((await handleContact(post({ ...inquiry, message: 'õ'.repeat(3000) }), f.db, f.env)).status).toBe(200)
  })

  it('bounds the streamed body and requires JSON POSTs', async () => {
    const f = fixture()
    const oversized = new Request(endpoint, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: ' '.repeat(16_385) })
    expect((await handleContact(oversized, f.db, f.env)).status).toBe(413)
    const invalid = new Request(endpoint, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{invalid' })
    expect((await handleContact(invalid, f.db, f.env)).status).toBe(400)
    const form = new Request(endpoint, { method: 'POST', headers: { origin }, body: new URLSearchParams({ message: 'hi' }) })
    expect((await handleContact(form, f.db, f.env)).status).toBe(415)
    expect((await handleContact(new Request(endpoint, { headers: { origin } }), f.db, f.env)).status).toBe(405)
    expect(f.send).not.toHaveBeenCalled()
  })

  it('quietly ignores the honeypot without sending email', async () => {
    const f = fixture()
    const response = await handleContact(post({ ...inquiry, website: 'https://spam.example' }), f.db, f.env)
    expect(await response.json()).toEqual({ ok: true })
    expect(f.send).not.toHaveBeenCalled()
  })

  it('limits concurrent requests to three per IP per hour and allows the next hour', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T12:15:00Z'))
    const f = fixture()
    const responses = await Promise.all(Array.from({ length: 6 }, () => handleContact(post(), f.db, f.env)))
    expect(responses.filter(response => response.status === 200)).toHaveLength(3)
    expect(responses.filter(response => response.status === 429)).toHaveLength(3)
    expect(f.send).toHaveBeenCalledTimes(3)
    expect(responses.find(response => response.status === 429)?.headers.get('retry-after')).toBe('2700')
    vi.setSystemTime(new Date('2026-12-15T13:00:00Z'))
    expect((await handleContact(post(), f.db, f.env)).status).toBe(200)
  })

  it('enforces the overall daily mail budget and resets on the next UTC day', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'))
    const f = fixture()
    for (let index = 1; index <= 50; index++) {
      expect((await handleContact(post(inquiry, `203.0.113.${index}`), f.db, f.env)).status).toBe(200)
    }
    expect((await handleContact(post(inquiry, '203.0.113.100'), f.db, f.env)).status).toBe(429)
    expect(f.send).toHaveBeenCalledTimes(50)
    vi.setSystemTime(new Date('2026-12-16T00:00:00Z'))
    expect((await handleContact(post(), f.db, f.env)).status).toBe(200)
  })

  it('reports mail or database failures without exposing errors and supports retry', async () => {
    const f = fixture()
    f.send.mockRejectedValueOnce(new Error('private upstream details'))
    const failed = await handleContact(post(), f.db, f.env)
    expect(failed.status).toBe(503)
    expect(await failed.text()).not.toContain('private upstream details')
    expect((await handleContact(post(), f.db, f.env)).status).toBe(200)
    expect((await handleContact(post(), undefined, f.env)).status).toBe(503)
    expect((await handleContact(post(), f.db, {})).status).toBe(503)
  })
})
