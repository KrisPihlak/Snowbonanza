import { describe, expect, it } from 'vitest'
import { createRandom, createUnbiasedRandom } from '../game/random'

describe('cryptographic draw', () => {
  it('gives every remainder the same count across a full set of words', () => {
    let word = 0
    const random = createUnbiasedRandom(() => word++)
    const counts = [0, 0, 0]

    for (let draw = 0; draw < 300; draw += 1) {
      const remainder = random.int(3)
      counts[remainder] = (counts[remainder] ?? 0) + 1
    }

    expect(counts).toEqual([100, 100, 100])
  })

  it('discards the leftover word instead of handing it to the low remainders', () => {
    const max = 3
    const rejected = 0x1_0000_0000 - (0x1_0000_0000 % max)
    const words = [0, 1, 2, rejected, 3]
    let index = 0
    const random = createUnbiasedRandom(() => {
      const word = words[index]
      index += 1
      if (word === undefined) throw new Error('The word source ran dry.')
      return word
    })

    expect([random.int(max), random.int(max), random.int(max), random.int(max)]).toEqual([
      0, 1, 2, 0,
    ])
    expect(index).toBe(words.length)
  })

  it('stays inside the requested range when the source is Web Crypto', () => {
    const random = createRandom()
    const max = 74

    for (let draw = 0; draw < 2_000; draw += 1) {
      const value = random.int(max)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(max)
    }
  })
})
