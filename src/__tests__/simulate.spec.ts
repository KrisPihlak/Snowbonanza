import { describe, expect, it } from 'vitest'
import { createSeededRandom } from '../game/random'
import { simulate } from '../game/simulate'

describe('simulate', () => {
  it('repeats a seeded sample exactly', () => {
    const report = simulate(2000, createSeededRandom(1), 10)

    expect(report.totalBet).toBe(20_000)
    expect(report.totalWin).toBe(15_442)
    expect(report.rtp).toBe(report.totalWin / report.totalBet)
    expect(report.bonusFrequency).toBeGreaterThanOrEqual(0)
    expect(report.hitFrequency).toBeGreaterThan(0)
    expect(report.hitFrequency).toBeLessThanOrEqual(1)
  })
})
