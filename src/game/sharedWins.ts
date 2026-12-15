import { filterTopWins, type TopWin } from './player'

export function normalizeWin(body: unknown): TopWin | null {
  if (!body || typeof body !== 'object') return null
  const record = body as { name?: unknown; win?: unknown; bet?: unknown }
  if (typeof record.name !== 'string') return null
  const name = record.name.trim()
  if (name.length < 1 || name.length > 16) return null
  if (typeof record.win !== 'number' || !Number.isInteger(record.win) || record.win <= 0) return null
  if (typeof record.bet !== 'number' || !Number.isInteger(record.bet) || record.bet <= 0) return null
  return { name, win: record.win, bet: record.bet }
}

function parseWins(body: unknown): TopWin[] | null {
  if (!Array.isArray(body)) return null
  const entries: TopWin[] = []
  for (const item of body) {
    const entry = normalizeWin(item)
    if (!entry) return null
    entries.push(entry)
  }
  return entries
}

export function parseTopWins(body: unknown): TopWin[] | null {
  const entries = parseWins(body)
  return entries ? filterTopWins(entries, null) : null
}

/** One best win per player, independently of the per-bet board. */
export async function fetchPlayerWins(): Promise<TopWin[] | null> {
  try {
    const response = await fetch('/api/wins?view=players')
    if (!response.ok) return null
    return parseWins(await response.json())
  } catch {
    return null
  }
}

/** The shared board. Null means this visit has no database, so the game keeps a local list. */
export async function fetchTopWins(bet: number | null = null): Promise<TopWin[] | null> {
  try {
    const path = bet === null ? '/api/wins' : `/api/wins?bet=${bet}`
    const response = await fetch(path)
    if (!response.ok) return null
    const body = await response.json()
    if (!Array.isArray(body)) return null
    return parseTopWins(body)
  } catch {
    return null
  }
}

/** Sends one win and returns the best win for each bet. Null means the send did not land. */
export async function submitTopWin(entry: TopWin): Promise<TopWin[] | null> {
  const win = normalizeWin(entry)
  if (!win) return null
  try {
    const response = await fetch('/api/wins', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(win),
    })
    if (!response.ok) return null
    return parseTopWins(await response.json())
  } catch {
    return null
  }
}
