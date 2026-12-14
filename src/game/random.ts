import { symbolIds, symbolWeight, type SymbolId } from './symbols'

export interface RandomSource {
  /** Integer in the range [0, max). */
  int(max: number): number
}

export type SymbolSource = () => SymbolId

const uint32Range = 0x1_0000_0000

/**
 * Live play draws from Web Crypto, which is a cryptographic generator.
 * Rejection sampling drops the leftover tail so a bag size that is not a
 * power of two does not favor the low remainders.
 * This is not a gaming-lab certificate. A certificate is a report from a lab.
 */
export function createRandom(): RandomSource {
  const buffer = new Uint32Array(1)
  return createUnbiasedRandom(() => {
    crypto.getRandomValues(buffer)
    return buffer[0] ?? 0
  })
}

/** Map uniform 32-bit words onto [0, max) without modulo bias. */
export function createUnbiasedRandom(nextUint32: () => number): RandomSource {
  return {
    int(max: number) {
      if (!Number.isInteger(max) || max <= 0 || max > uint32Range) {
        throw new Error('max must be a positive integer up to 2^32.')
      }
      if (max === 1) return 0

      const limit = uint32Range - (uint32Range % max)
      let value = nextUint32() >>> 0
      while (value >= limit) value = nextUint32() >>> 0
      return value % max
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
