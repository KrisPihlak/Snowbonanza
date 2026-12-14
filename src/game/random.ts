import { symbolIds, symbolWeight, type SymbolId } from './symbols'

export interface RandomSource {
  /** Integer in the range [0, max). */
  int(max: number): number
}

export type SymbolSource = () => SymbolId

export function createRandom(): RandomSource {
  return {
    int(max: number) {
      return Math.floor(Math.random() * max)
    },
  }
}

/** Mulberry32. The same seed always produces the same sequence. */
export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0

  return {
    int(max: number) {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      const unit = ((t ^ (t >>> 14)) >>> 0) / 4294967296
      return Math.floor(unit * max)
    },
  }
}

export function createSymbolSource(random: RandomSource): SymbolSource {
  const bag = symbolIds.flatMap((symbol) => Array.from({ length: symbolWeight[symbol] }, () => symbol))
  if (bag.length === 0) throw new Error('The symbol list is empty.')

  return () => {
    const symbol = bag[random.int(bag.length)]
    if (symbol === undefined) throw new Error('The symbol draw missed the bag.')
    return symbol
  }
}
