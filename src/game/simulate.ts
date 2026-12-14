import { playRound } from './bonus'
import { createSymbolSource, type RandomSource } from './random'

export interface SimulationReport {
  spins: number
  totalBet: number
  totalWin: number
  /** Total win divided by total bet. */
  rtp: number
  /** Share of spins that paid anything. */
  hitFrequency: number
  /** Share of spins with two or more cascades. */
  multiCascadeFrequency: number
  averageCascades: number
  maxWinMultiplier: number
  /** Share of paid spins that awarded free spins. */
  bonusFrequency: number
}

export function simulate(spins: number, random: RandomSource, bet: number): SimulationReport {
  const source = createSymbolSource(random)
  let totalWin = 0
  let winningSpins = 0
  let multiCascades = 0
  let cascadeCount = 0
  let maxWin = 0
  let bonuses = 0

  for (let index = 0; index < spins; index++) {
    const result = playRound(source, bet)
    totalWin += result.totalWin
    cascadeCount += result.base.cascades.length
    for (const freeSpin of result.freeSpins) cascadeCount += freeSpin.cascades.length
    if (result.totalWin > 0) winningSpins += 1
    if (result.base.cascades.length > 1) multiCascades += 1
    if (result.freeSpins.length > 0) bonuses += 1
    if (result.totalWin > maxWin) maxWin = result.totalWin
  }

  const totalBet = spins * bet
  return {
    spins,
    totalBet,
    totalWin,
    rtp: totalWin / totalBet,
    hitFrequency: winningSpins / spins,
    multiCascadeFrequency: multiCascades / spins,
    averageCascades: cascadeCount / spins,
    maxWinMultiplier: maxWin / bet,
    bonusFrequency: bonuses / spins,
  }
}
