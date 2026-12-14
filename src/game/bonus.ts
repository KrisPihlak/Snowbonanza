import type { SymbolSource } from './random'
import { countScatters, fillGrid, finalGrid, resolve, spin, type SpinResult } from './spin'

/** Safety cap so retriggers cannot run forever. */
export const maxFreeSpins = 50

/**
 * Auroras left on the grid after the tumbles finish.
 * 4 awards 20 free spins, 5 awards 25, 6 or more awards 30.
 * The same awards can retrigger during the feature.
 */
export function freeSpinsAwarded(scatterCount: number): number {
  if (scatterCount >= 6) return 30
  if (scatterCount >= 5) return 25
  if (scatterCount >= 4) return 20
  return 0
}

/** The feature opens at 5×. Winning cascades raise it, and it does not reset between spins. */
const featureMultiplierStart = 5

/** A round pays at most this many times the bet. The cap is part of the model. */
export const maxWinMultiplier = 2000

export interface RoundResult {
  bet: number
  base: SpinResult
  freeSpins: SpinResult[]
  totalWin: number
  /** True when the round reached the declared ceiling. */
  maxWin: boolean
}

/**
 * One paid spin, then free spins when enough auroras remain.
 * The feature multiplier starts at 5×, climbs after every winning cascade,
 * and carries into the next free spin.
 */
export function playRound(source: SymbolSource, bet: number): RoundResult {
  const base = spin(source, bet)
  const freeSpins: SpinResult[] = []
  let scheduled = freeSpinsAwarded(countScatters(finalGrid(base)))
  let multiplier = featureMultiplierStart

  while (freeSpins.length < scheduled && freeSpins.length < maxFreeSpins) {
    const next = resolve(fillGrid(source), source, bet, {
      growMultiplier: true,
      multiplierStart: multiplier,
    })
    freeSpins.push(next)
    multiplier = next.nextMultiplier
    scheduled = Math.min(
      maxFreeSpins,
      scheduled + freeSpinsAwarded(countScatters(finalGrid(next))),
    )
  }

  const raw = freeSpins.reduce((sum, result) => sum + result.totalWin, base.totalWin)
  const ceiling = bet * maxWinMultiplier
  return { bet, base, freeSpins, totalWin: Math.min(raw, ceiling), maxWin: raw >= ceiling }
}
