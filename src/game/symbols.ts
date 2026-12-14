export const payingSymbolIds = ['L1', 'L2', 'L3', 'L4', 'H1', 'H2', 'H3', 'H4'] as const

export const scatterId = 'S'

export const symbolIds = [...payingSymbolIds, scatterId] as const

export type SymbolId = (typeof symbolIds)[number]

/** Draw weight. The aurora is rarer than the paying symbols. */
export const symbolWeight: Record<SymbolId, number> = {
  L1: 10,
  L2: 10,
  L3: 10,
  L4: 10,
  H1: 8,
  H2: 8,
  H3: 8,
  H4: 8,
  S: 2,
}

export function isScatter(symbol: SymbolId): boolean {
  return symbol === scatterId
}

interface PayBand {
  minCount: number
  /** Hundredths of the bet. 50 pays half the stake. */
  hundredths: number
}

/**
 * Bands are listed from the largest cluster downward. The first matching band wins.
 * A 20,000-round sample with seed 1, including free spins, returns 95.4%.
 * Bonuses land about once per 112 spins and average about 63× the bet.
 */
const lowBands: readonly PayBand[] = [
  { minCount: 12, hundredths: 4370 },
  { minCount: 9, hundredths: 1750 },
  { minCount: 7, hundredths: 690 },
  { minCount: 5, hundredths: 180 },
]

const highBands: readonly PayBand[] = [
  { minCount: 12, hundredths: 17470 },
  { minCount: 9, hundredths: 6990 },
  { minCount: 7, hundredths: 2620 },
  { minCount: 5, hundredths: 690 },
]

export function symbolTier(symbol: SymbolId): 'low' | 'high' | 'scatter' {
  if (isScatter(symbol)) return 'scatter'
  return symbol.startsWith('H') ? 'high' : 'low'
}

export function payoutHundredths(symbol: SymbolId, count: number): number {
  if (isScatter(symbol)) return 0
  const bands = symbolTier(symbol) === 'high' ? highBands : lowBands
  for (const band of bands) {
    if (count >= band.minCount) return band.hundredths
  }
  return 0
}

/** Nearest cent. Bet levels are multiples of 10 cents and bands are multiples of 10, so this stays whole. */
export function clusterWin(symbol: SymbolId, count: number, bet: number): number {
  return Math.round((bet * payoutHundredths(symbol, count)) / 100)
}
