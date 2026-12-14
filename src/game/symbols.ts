export const payingSymbolIds = ['L1', 'L2', 'L3', 'L4', 'H1', 'H2', 'H3', 'H4', 'P1'] as const

export const scatterId = 'S'

export const symbolIds = [...payingSymbolIds, scatterId] as const

export type SymbolId = (typeof symbolIds)[number]

/**
 * Draw weight. Lows are heavy so small clusters and tumbles are common.
 * The reindeer is rarer than the other animals. The aurora stays rare.
 * These weights do not change with the balance or with earlier spins.
 */
export const symbolWeight: Record<SymbolId, number> = {
  L1: 22,
  L2: 22,
  L3: 22,
  L4: 22,
  H1: 5,
  H2: 5,
  H3: 5,
  H4: 5,
  P1: 2,
  S: 3,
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
 * A five-of-a-kind low pays 0.52×, so a common win is smaller than the stake.
 * The reindeer pays more than the other animals at every size.
 */
const lowBands: readonly PayBand[] = [
  { minCount: 12, hundredths: 1288 },
  { minCount: 9, hundredths: 409 },
  { minCount: 7, hundredths: 164 },
  { minCount: 5, hundredths: 52 },
]

const highBands: readonly PayBand[] = [
  { minCount: 12, hundredths: 4417 },
  { minCount: 9, hundredths: 1472 },
  { minCount: 7, hundredths: 512 },
  { minCount: 5, hundredths: 164 },
]

const premiumBands: readonly PayBand[] = [
  { minCount: 12, hundredths: 14723 },
  { minCount: 9, hundredths: 4417 },
  { minCount: 7, hundredths: 1472 },
  { minCount: 5, hundredths: 460 },
]

export function symbolTier(symbol: SymbolId): 'low' | 'high' | 'premium' | 'scatter' {
  if (isScatter(symbol)) return 'scatter'
  if (symbol.startsWith('P')) return 'premium'
  return symbol.startsWith('H') ? 'high' : 'low'
}

export function payoutHundredths(symbol: SymbolId, count: number): number {
  if (isScatter(symbol)) return 0
  const tier = symbolTier(symbol)
  const bands = tier === 'premium' ? premiumBands : tier === 'high' ? highBands : lowBands
  for (const band of bands) {
    if (count >= band.minCount) return band.hundredths
  }
  return 0
}

/** Nearest cent. A bet that does not divide the band can round by one cent. */
export function clusterWin(symbol: SymbolId, count: number, bet: number): number {
  return Math.round((bet * payoutHundredths(symbol, count)) / 100)
}
