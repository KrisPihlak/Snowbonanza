import { playRound } from './bonus'
import { createSymbolSource, type RandomSource } from './random'

/** Share of paid spins whose win, in multiples of the bet, falls in each band. */
export interface WinShare {
  zero: number
  under1: number
  under5: number
  under20: number
  under100: number
  under500: number
  under2000: number
  atLeast2000: number
}

export interface SimulationReport {
  spins: number
  totalBet: number
  totalWin: number
  /** Total win divided by total bet, after the round cap. */
  rtp: number
  /** Base-game win divided by total bet, before the round cap. */
  baseRtp: number
  /** Free-spin win divided by total bet, before the round cap. */
  bonusRtp: number
  /** Share of spins that paid anything. */
  hitFrequency: number
  /** Mean win, in multiples of the bet, on spins that paid. */
  averageWinningMultiplier: number
  /** Mean size of one base-game tumble win, in multiples of the bet. */
  averageBaseCascadeMultiplier: number
  /** Share of spins with two or more cascades. */
  multiCascadeFrequency: number
  averageCascades: number
  /** Share of paid spins by base-spin tumbles. Index 10 means 10 or more. */
  cascadeHistogram: readonly number[]
  winShare: WinShare
  /** Standard deviation of the round win, in multiples of the bet. */
  volatility: number
  maxWinMultiplier: number
  /** Share of paid spins that awarded free spins. */
  bonusFrequency: number
}

export function simulate(spins: number, random: RandomSource, bet: number): SimulationReport {
  const source = createSymbolSource(random)
  let totalWin = 0
  let baseWin = 0
  let bonusWin = 0
  let winningSpins = 0
  let multiCascades = 0
  let cascadeCount = 0
  let baseCascadeWin = 0
  let baseCascadeHits = 0
  let maxWin = 0
  let bonuses = 0
  let sumSquares = 0
  const cascadeCounts: [number, number, number, number, number, number, number, number, number, number, number] = [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]
  const winCounts = { zero: 0, under1: 0, under5: 0, under20: 0, under100: 0, under500: 0, under2000: 0, atLeast2000: 0 }

  for (let index = 0; index < spins; index++) {
    const result = playRound(source, bet)
    const featureWin = result.freeSpins.reduce((sum, spin) => sum + spin.totalWin, 0)
    totalWin += result.totalWin
    baseWin += result.base.totalWin
    bonusWin += featureWin
    cascadeCount += result.base.cascades.length
    for (const cascade of result.base.cascades) {
      if (cascade.win <= 0) continue
      baseCascadeWin += cascade.win
      baseCascadeHits += 1
    }
    for (const freeSpin of result.freeSpins) cascadeCount += freeSpin.cascades.length
    const tumbles = Math.min(result.base.cascades.length, cascadeCounts.length - 1)
    cascadeCounts[tumbles] = (cascadeCounts[tumbles] ?? 0) + 1
    if (result.totalWin > 0) winningSpins += 1
    if (result.base.cascades.length > 1) multiCascades += 1
    if (result.freeSpins.length > 0) bonuses += 1
    if (result.totalWin > maxWin) maxWin = result.totalWin
    const multiple = result.totalWin / bet
    sumSquares += multiple * multiple
    if (multiple <= 0) winCounts.zero += 1
    else if (multiple < 1) winCounts.under1 += 1
    else if (multiple < 5) winCounts.under5 += 1
    else if (multiple < 20) winCounts.under20 += 1
    else if (multiple < 100) winCounts.under100 += 1
    else if (multiple < 500) winCounts.under500 += 1
    else if (multiple < 2000) winCounts.under2000 += 1
    else winCounts.atLeast2000 += 1
  }

  const totalBet = spins * bet
  const mean = totalWin / totalBet
  const variance = sumSquares / spins - mean * mean
  const share = (count: number) => count / spins
  return {
    spins,
    totalBet,
    totalWin,
    rtp: mean,
    baseRtp: baseWin / totalBet,
    bonusRtp: bonusWin / totalBet,
    hitFrequency: share(winningSpins),
    averageWinningMultiplier: winningSpins === 0 ? 0 : totalWin / (winningSpins * bet),
    averageBaseCascadeMultiplier: baseCascadeHits === 0 ? 0 : baseCascadeWin / (baseCascadeHits * bet),
    multiCascadeFrequency: share(multiCascades),
    averageCascades: cascadeCount / spins,
    cascadeHistogram: cascadeCounts.map((count) => count / spins),
    winShare: {
      zero: share(winCounts.zero),
      under1: share(winCounts.under1),
      under5: share(winCounts.under5),
      under20: share(winCounts.under20),
      under100: share(winCounts.under100),
      under500: share(winCounts.under500),
      under2000: share(winCounts.under2000),
      atLeast2000: share(winCounts.atLeast2000),
    },
    volatility: Math.sqrt(Math.max(0, variance)),
    maxWinMultiplier: maxWin / bet,
    bonusFrequency: share(bonuses),
  }
}
