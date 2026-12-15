import { creditMessageLimit, hashCode } from '../src/game/account'
import { betLevels, eurosToCents, formatEuros } from '../src/game/session'
import { ensureAccounts, expireRequests, newToken, requestLifetimeMs } from './database'
import type { WinsDatabase } from './wins'

export const creditApprover = 'krispihlak56@gmail.com'

export interface CreditEmailEnv {
  EMAIL?: { send(message: { from: string; to: string; subject: string; text: string; replyTo?: string }): Promise<unknown> }
  EMAIL_FROM?: string
  APP_ORIGIN?: string
}

interface CreditRequest {
  id: string
  name: string
  account_token: string
  status: string
  created_at: number
  amount: number | null
  approved_id: string | null
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!)
}

function page(title: string, content: string, status = 200): Response {
  return new Response(`<!doctype html><html lang="et"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)} · Snowbonanza</title><style>
    body{margin:0;padding:24px;background:#091628;color:#f8e4ae;font:18px system-ui}
    main{max-width:480px;margin:8vh auto}input,button{box-sizing:border-box;width:100%;
    padding:14px;margin:12px 0;font:inherit;border-radius:12px}button{cursor:pointer}
    p{line-height:1.6}label{display:block}</style></head>
    <body><main><h1>${escapeHtml(title)}</h1>${content}</main></body></html>`, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
      // Form POSTs need their real Origin; no-referrer makes browsers send Origin: null.
      'referrer-policy': 'same-origin',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    },
  })
}

async function findRequest(db: WinsDatabase, hash: string): Promise<CreditRequest | undefined> {
  const { results } = await db.prepare(`SELECT r.*, a.name FROM credit_requests r
    JOIN accounts a ON a.token = r.account_token WHERE r.approval_hash = ?`)
    .bind(hash).all<CreditRequest>()
  return results?.[0]
}

export async function handleCreditRequest(request: Request, db: WinsDatabase | undefined, env: CreditEmailEnv): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (!db || !env.EMAIL || !env.EMAIL_FROM) {
    return Response.json({ error: 'email unavailable' }, { status: 503 })
  }
  let token: unknown
  let message: unknown
  try {
    const body = await request.json() as { token?: unknown; message?: unknown }
    token = body?.token
    message = body?.message === undefined ? '' : body.message
  } catch {
    return Response.json({ error: 'invalid request' }, { status: 400 })
  }
  if (typeof token !== 'string' || token.length < 16) {
    return Response.json({ error: 'rejected' }, { status: 401 })
  }
  if (typeof message !== 'string' || message.length > creditMessageLimit) {
    return Response.json({ error: 'invalid message' }, { status: 400 })
  }
  const note = message.trim()
  await ensureAccounts(db)
  const { results } = await db.prepare(`SELECT a.name, a.balance + c.issued AS balance
    FROM accounts a JOIN account_credits c ON c.token = a.token WHERE a.token = ?`)
    .bind(token).all<{ name: string; balance: number }>()
  const account = results?.[0]
  if (!account) return Response.json({ error: 'rejected' }, { status: 401 })
  if (account.balance >= betLevels[0]) {
    return Response.json({ error: 'balance remaining' }, { status: 409 })
  }
  await expireRequests(db, token)
  const key = newToken()
  const id = crypto.randomUUID()
  const { results: inserted } = await db.prepare(`INSERT INTO credit_requests
    (id, account_token, approval_hash, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT DO NOTHING RETURNING id`)
    .bind(id, token, await hashCode(key), Date.now()).all<{ id: string }>()
  if (!inserted?.length) return Response.json({ status: 'pending' })

  try {
    const link = new URL('/api/credits/approve', env.APP_ORIGIN || request.url)
    link.searchParams.set('key', key)
    await env.EMAIL.send({
      from: env.EMAIL_FROM, to: creditApprover,
      subject: 'Snowbonanza: mängija küsib mänguraha juurde',
      text: `${account.name} küsib mänguraha juurde. Saldo: ${formatEuros(account.balance)}.\n\n` +
        (note ? `Sõnum mängijalt:\n${note}\n\n` : '') +
        `Vali summa ja kinnita siin:\n${link.href}\n\nLink kehtib 7 päeva. Tegemist on ainult mängurahaga.`,
    })
  } catch {
    await db.prepare("DELETE FROM credit_requests WHERE id = ? AND status = 'pending'").bind(id).run()
    return Response.json({ error: 'email unavailable' }, { status: 503 })
  }
  return Response.json({ status: 'pending' })
}

export async function handleCreditApproval(request: Request, db: WinsDatabase | undefined): Promise<Response> {
  if (!db) return page('Teenus pole saadaval', '<p>Proovi hiljem uuesti.</p>', 503)
  if (request.method !== 'GET' && request.method !== 'POST') return new Response(null, { status: 405 })
  const url = new URL(request.url)
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin) {
    return page('Kinnitamine ebaõnnestus', '<p>Ava uuesti meilis olev link.</p>', 403)
  }
  const key = url.searchParams.get('key') ?? ''
  if (!/^[a-f0-9]{64}$/.test(key)) return page('Vigane link', '<p>Kontrolli meilis olevat linki.</p>', 404)
  await ensureAccounts(db)
  const hash = await hashCode(key)
  const row = await findRequest(db, hash)
  if (!row) return page('Vigane link', '<p>Seda taotlust ei leitud.</p>', 404)
  if (row.status === 'approved') {
    return page('Juba kinnitatud', `<p>${escapeHtml(row.name)} sai ${formatEuros(row.amount!)} mänguraha. Teist korda raha ei lisandu.</p>`)
  }
  if (row.status !== 'pending' || row.created_at < Date.now() - requestLifetimeMs) {
    return page('Link on aegunud', '<p>Mängija saab saata uue taotluse.</p>', 410)
  }
  const form = (error = '') => page('Lisa mänguraha', `<p>Mängija: <strong>${escapeHtml(row.name)}</strong></p>
    ${error ? `<p role="alert">${escapeHtml(error)}</p>` : ''}
    <form method="post"><label for="amount">Summa eurodes (mänguraha)</label>
    <input id="amount" name="amount" inputmode="decimal" required autofocus placeholder="50,00">
    <button type="submit">Kinnita ja lisa mänguraha</button></form>`)
  // GET is read-only: mail preview/scanning must never grant money.
  if (request.method === 'GET') return form()
  let amount: number | null
  try {
    const body = await request.formData()
    amount = eurosToCents(String(body.get('amount') ?? ''))
  } catch {
    amount = null
  }
  if (amount === null) return form('Sisesta sobiv summa (kuni 1 000 000 €).')
  if (!db.batch) return page('Teenus pole saadaval', '<p>Proovi hiljem uuesti.</p>', 503)
  const approvedId = crypto.randomUUID()
  // D1 batches are transactional. Each attempt has its own ID, so concurrent clicks grant once.
  await db.batch([
    db.prepare(`UPDATE credit_requests SET status = 'approved', amount = ?, approved_id = ?
      WHERE approval_hash = ? AND status = 'pending' AND created_at >= ?`)
      .bind(amount, approvedId, hash, Date.now() - requestLifetimeMs),
    db.prepare(`UPDATE account_credits SET issued = issued + ? WHERE token = (
      SELECT account_token FROM credit_requests WHERE approved_id = ? AND approval_hash = ?
    )`).bind(amount, approvedId, hash),
  ])
  const approved = (await findRequest(db, hash))!
  if (approved.status !== 'approved') {
    return page('Link on aegunud', '<p>Mängija saab saata uue taotluse.</p>', 410)
  }
  return page('Mänguraha lisatud', `<p>${escapeHtml(approved.name)} sai ${formatEuros(approved.amount!)} mänguraha.
    Avatud mängus uueneb saldo automaatselt.</p>`)
}
