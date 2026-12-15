export interface TopWin {
  name: string
  win: number
  bet: number
}

const nameKey = 'snowbonanza-name'
const balanceKey = 'snowbonanza-balance'
const winsKey = 'snowbonanza-wins'
const tokenKey = 'snowbonanza-token'

function bestByPlayerAndBet(entries: readonly TopWin[]): TopWin[] {
  const best = new Map<string, TopWin>()
  for (const entry of entries) {
    const key = `${entry.name}\0${entry.bet}`
    const current = best.get(key)
    if (!current || entry.win > current.win) best.set(key, { ...entry })
  }
  return [...best.values()].sort((a, b) => b.win - a.win || b.bet - a.bet)
}

export function rememberWin(entries: readonly TopWin[], entry: TopWin): TopWin[] {
  const name = entry.name.trim()
  if (name === '' || !Number.isInteger(entry.win) || entry.win <= 0) return [...entries]
  if (!Number.isInteger(entry.bet) || entry.bet <= 0) return [...entries]

  return bestByPlayerAndBet([...entries, { name, win: entry.win, bet: entry.bet }])
}

export function readPlayerName(): string {
  try {
    return localStorage.getItem(nameKey)?.trim() ?? ''
  } catch {
    return ''
  }
}

export function savePlayerName(name: string) {
  try {
    localStorage.setItem(nameKey, name.trim())
  } catch {
    // The name still applies for this visit.
  }
}

export function readBalance(): number {
  try {
    const raw = localStorage.getItem(balanceKey)
    if (raw === null) return 0
    const value = Number(raw)
    if (!Number.isInteger(value) || value < 0) return 0
    return value
  } catch {
    return 0
  }
}

export function saveBalance(balance: number) {
  try {
    localStorage.setItem(balanceKey, String(balance))
  } catch {
    // The balance still applies for this visit.
  }
}

export function readTopWins(): TopWin[] {
  try {
    const raw = localStorage.getItem(winsKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const entry = item as Partial<TopWin>
      if (typeof entry.name !== 'string' || typeof entry.win !== 'number' || typeof entry.bet !== 'number') {
        return []
      }
      return [{ name: entry.name, win: entry.win, bet: entry.bet }]
    })
  } catch {
    return []
  }
}

export function filterTopWins(entries: readonly TopWin[], bet: number | null): TopWin[] {
  const best = new Map<number, TopWin>()
  for (const entry of entries) {
    if (bet !== null && entry.bet !== bet) continue
    const current = best.get(entry.bet)
    if (!current || entry.win > current.win) best.set(entry.bet, { ...entry })
  }
  return [...best.values()].sort((a, b) => b.win / b.bet - a.win / a.bet || b.win - a.win)
}

export function bestPlayerWins(entries: readonly TopWin[]): TopWin[] {
  const best = new Map<string, TopWin>()
  for (const entry of bestByPlayerAndBet(entries)) {
    const key = entry.name.toLowerCase()
    if (!best.has(key)) best.set(key, entry)
  }
  return [...best.values()]
}

export function readToken(): string {
  try {
    return localStorage.getItem(tokenKey) ?? ''
  } catch {
    return ''
  }
}

export function saveToken(token: string) {
  try {
    localStorage.setItem(tokenKey, token)
  } catch {
    // The visit can continue, but the next visit has to sign in again.
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(tokenKey)
  } catch {
    // The in-memory token is already gone.
  }
}

export function saveTopWins(entries: readonly TopWin[]) {
  try {
    localStorage.setItem(winsKey, JSON.stringify(entries))
  } catch {
    // The board still applies for this visit.
  }
}
