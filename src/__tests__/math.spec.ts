import { describe, expect, it } from 'vitest'
import { createSeededRandom, createSymbolSource } from '../game/random'
import { simulate } from '../game/simulate'
import { symbolIds, symbolWeight, type SymbolId } from '../game/symbols'

function chiSquare(observed: number[], expected: number[]) {
  return observed.reduce((sum, count, index) => {
    const mean = expected[index] ?? 0
    return sum + (count - mean) ** 2 / mean
  }, 0)
}

describe('math model', () => {
  it('draws symbols in proportion to their weights', () => {
    const source = createSymbolSource(createSeededRandom(1))
    const draws = 74_000
    const counts = new Map<SymbolId, number>(symbolIds.map((id) => [id, 0]))
    const totalWeight = symbolIds.reduce((sum, id) => sum + symbolWeight[id], 0)

    for (let draw = 0; draw < draws; draw += 1) {
      const symbol = source()
      counts.set(symbol, (counts.get(symbol) ?? 0) + 1)
    }

    const observed = symbolIds.map((id) => counts.get(id) ?? 0)
    const expected = symbolIds.map((id) => (draws * symbolWeight[id]) / totalWeight)
    // Nine symbols, eight degrees of freedom. 26.1 is the 0.001 critical value.
    expect(chiSquare(observed, expected)).toBeLessThan(26.1)
  })

  it(
    'keeps return and bonus rate inside the tuned band across seeds',
    () => {
      const spins = 40_000
      const reports = [1, 2, 3, 4, 5].map((seed) => simulate(spins, createSeededRandom(seed), 10))
      const average = (pick: (report: (typeof reports)[number]) => number) =>
        reports.reduce((sum, report) => sum + pick(report), 0) / reports.length

      expect(average((report) => report.rtp)).toBeGreaterThan(0.9)
      expect(average((report) => report.rtp)).toBeLessThan(0.97)
      expect(average((report) => report.bonusFrequency)).toBeGreaterThan(0.007)
      expect(average((report) => report.bonusFrequency)).toBeLessThan(0.011)
      for (const report of reports) {
        expect(report.rtp).toBeGreaterThan(0.84)
        expect(report.rtp).toBeLessThan(1.08)
        expect(report.hitFrequency).toBeGreaterThan(0.08)
        expect(report.hitFrequency).toBeLessThan(0.12)
      }
    },
    30_000,
  )
})
