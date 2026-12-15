import type { CreditEmailEnv } from './credits'
import type { WinsDatabase } from './wins'

export interface ContactEnv extends CreditEmailEnv {
  CONTACT_EMAIL_FROM?: string
}

const recipient = 'krispihlak56@gmail.com'
const allowedOrigins = new Set(['https://krismas.dev', 'https://www.krismas.dev'])
const maxBodyBytes = 16_384
const hourMs = 60 * 60 * 1_000
const dayMs = 24 * hourMs
const ready = new WeakMap<WinsDatabase, Promise<void>>()

async function ensureLimits(db: WinsDatabase) {
  let pending = ready.get(db)
  if (!pending) {
    pending = db.prepare(`CREATE TABLE IF NOT EXISTS contact_rate_limits (
      key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL
    )`).run().then(() => undefined).catch((error: unknown) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  await pending
}

/** Bound the body while reading it, including requests without Content-Length. */
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const bytes = new Uint8Array(maxBodyBytes)
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return new TextDecoder().decode(bytes.subarray(0, length))
      if (length + value.byteLength > maxBodyBytes) {
        await reader.cancel()
        return null
      }
      bytes.set(value, length)
      length += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
}

async function reserve(db: WinsDatabase, key: string, limit: number, expires: number): Promise<boolean> {
  const { results } = await db.prepare(`INSERT INTO contact_rate_limits (key, count, expires_at)
    VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1
    WHERE count < ? RETURNING count`).bind(key, expires, limit).all<{ count: number }>()
  return Boolean(results?.length)
}

export async function handleContact(request: Request, db: WinsDatabase | undefined, env: ContactEnv): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  const headers: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin' }
  const json = (body: object, status = 200, extra: Record<string, string> = {}) =>
    Response.json(body, { status, headers: { ...headers, ...extra } })
  if (!allowedOrigins.has(origin)) return json({ error: 'origin not allowed' }, 403)
  headers['Access-Control-Allow-Origin'] = origin
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' },
    })
  }
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, { Allow: 'POST, OPTIONS' })
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return json({ error: 'expected JSON' }, 415)
  }
  let body: unknown
  try {
    const text = await readBody(request)
    if (text === null) return json({ error: 'message too large' }, 413)
    body = JSON.parse(text)
  } catch {
    return json({ error: 'invalid message' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'invalid message' }, 400)
  const input = body as { name?: unknown; email?: unknown; message?: unknown; website?: unknown }
  if (input.website !== undefined && typeof input.website !== 'string') return json({ error: 'invalid message' }, 400)
  // Quietly discard the hidden field filled by simple form bots.
  if (input.website) return json({ ok: true })
  if (typeof input.name !== 'string' || typeof input.email !== 'string' || typeof input.message !== 'string') {
    return json({ error: 'invalid message' }, 400)
  }
  const name = input.name.trim()
  const email = input.email.trim()
  const message = input.message.trim()
  if (!name || name.length > 80 || /[\r\n]/.test(name) || email.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || !message || message.length > 3_000) {
    return json({ error: 'invalid message' }, 400)
  }
  const from = env.CONTACT_EMAIL_FROM
  if (!db || !env.EMAIL || !from) return json({ error: 'sending unavailable' }, 503)
  try {
    await ensureLimits(db)
    const now = Date.now()
    const hour = Math.floor(now / hourMs)
    const day = Math.floor(now / dayMs)
    // Store only a time-bucketed hash of the connecting IP, never the message or address.
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${hour}:${ip}`))
    const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
    await db.prepare('DELETE FROM contact_rate_limits WHERE expires_at <= ?').bind(now).run()
    if (!await reserve(db, `ip:${hash}`, 3, (hour + 1) * hourMs)) {
      return json({ error: 'too many messages' }, 429, { 'Retry-After': String(Math.ceil(((hour + 1) * hourMs - now) / 1_000)) })
    }
    if (!await reserve(db, `day:${day}`, 50, (day + 1) * dayMs)) {
      return json({ error: 'too many messages' }, 429, { 'Retry-After': String(Math.ceil(((day + 1) * dayMs - now) / 1_000)) })
    }
    await env.EMAIL.send({
      from, to: recipient, replyTo: email,
      subject: 'Portfolio inquiry · krismas.dev',
      text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
    })
    return json({ ok: true })
  } catch {
    return json({ error: 'sending unavailable' }, 503)
  }
}
