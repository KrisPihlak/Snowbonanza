import { maxBalance } from './session'

export const codeMinLength = 4
export const codeMaxLength = 32

export interface AccountSession {
  name: string
  token: string
  balance: number
}

export type AccountFailure = 'taken' | 'rejected' | 'invalid' | 'offline'

export type AccountResult = { status: 'ok'; session: AccountSession } | { status: AccountFailure }

export function validAccountName(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length >= 1 && trimmed.length <= 16
}

export function validAccountCode(code: string): boolean {
  const trimmed = code.trim()
  return trimmed.length >= codeMinLength && trimmed.length <= codeMaxLength
}

export function validAccountBalance(balance: number): boolean {
  return Number.isInteger(balance) && balance >= 0 && balance <= maxBalance
}

export async function hashCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.trim()))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** True only when the account API itself answers. A static host returns the game page instead. */
export async function probeAccount(): Promise<boolean> {
  try {
    const response = await fetch('/api/account')
    return response.status === 204
  } catch {
    return false
  }
}

export async function createAccount(name: string, code: string, balance: number): Promise<AccountResult> {
  return postAccount({ action: 'create', name, code, balance })
}

export async function loginAccount(name: string, code: string): Promise<AccountResult> {
  return postAccount({ action: 'login', name, code })
}

export async function resumeAccount(token: string): Promise<AccountSession | null> {
  const result = await postAccount({ action: 'resume', token })
  return result.status === 'ok' ? result.session : null
}

export async function pushAccountBalance(token: string, balance: number): Promise<boolean> {
  const result = await postAccount({ action: 'balance', token, balance })
  return result.status === 'ok'
}

function parseSession(body: unknown): AccountSession | null {
  if (!body || typeof body !== 'object') return null
  const record = body as { name?: unknown; token?: unknown; balance?: unknown }
  if (typeof record.name !== 'string' || !validAccountName(record.name)) return null
  if (typeof record.token !== 'string' || record.token.length < 16) return null
  if (typeof record.balance !== 'number' || !validAccountBalance(record.balance)) return null
  return { name: record.name.trim(), token: record.token, balance: record.balance }
}

async function postAccount(body: unknown): Promise<AccountResult> {
  try {
    const response = await fetch('/api/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 409) return { status: 'taken' }
    if (response.status === 401) return { status: 'rejected' }
    if (!response.ok) return { status: 'invalid' }
    const session = parseSession(await response.json())
    return session ? { status: 'ok', session } : { status: 'invalid' }
  } catch {
    return { status: 'offline' }
  }
}
