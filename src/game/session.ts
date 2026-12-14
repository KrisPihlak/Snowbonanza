export const startingBalance = 1000

export const betLevels = [10, 20, 40, 80, 160] as const

export interface Session {
  balance: number
  bet: number
}

export function createSession(): Session {
  return { balance: startingBalance, bet: betLevels[0] }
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
