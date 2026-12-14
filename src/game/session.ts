/** Bets and balances are integer cents, so €0.20 is 20. */
export const betLevels = [20, 50, 100, 200, 500, 1_000, 2_000, 4_000, 8_000, 16_000] as const

/** One deposit cannot add more than €1,000,000. */
export const maxDeposit = 100_000_000

/** A stored balance cannot grow past €10 billion. */
export const maxBalance = 1_000_000_000_000

export function formatEuros(cents: number): string {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const euros = Math.floor(abs / 100)
  const rest = abs % 100
  return `${negative ? '-' : ''}€${euros.toLocaleString('en-US')}.${String(rest).padStart(2, '0')}`
}

/** Accepts `0.2`, `0,20`, and `10`. Returns cents, or null when the amount is not usable. */
export function eurosToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const [whole, frac = ''] = cleaned.split('.')
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2))
  if (!Number.isInteger(cents) || cents <= 0 || cents > maxDeposit) return null
  return cents
}

export interface Session {
  balance: number
  bet: number
}

export function createSession(balance = 0): Session {
  return { balance, bet: betLevels[0] }
}

export function deposit(session: Session, amount: number): Session {
  if (!Number.isInteger(amount) || amount <= 0 || amount > maxDeposit) return session
  return { ...session, balance: session.balance + amount }
}

export function stepBet(session: Session, direction: -1 | 1): Session {
  const index = betLevels.findIndex((level) => level === session.bet)
  const next = betLevels[index + direction]
  if (index < 0 || next === undefined) return session
  return { ...session, bet: next }
}

export function settle(session: Session, outcome: { bet: number; totalWin: number }): Session {
  return {
    ...session,
    balance: session.balance - outcome.bet + outcome.totalWin,
  }
}
