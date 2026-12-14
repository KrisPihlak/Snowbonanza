import { describe, expect, it } from 'vitest'
import { filterTopWins, rememberWin, topWinLimit, type TopWin } from '../game/player'

function win(name: string, amount: number, bet: number): TopWin {
  return { name, win: amount, bet }
}

describe('rememberWin', () => {
  it('keeps the largest wins and the bet that produced them', () => {
    const entries = [win('Ada', 40, 10), win('Bo', 18, 20)]
    const next = rememberWin(entries, win('Ada', 90, 40))

    expect(next.map((entry) => entry.win)).toEqual([90, 40, 18])
    expect(next[0]).toEqual({ name: 'Ada', win: 90, bet: 40 })
  })

  it('drops the smallest win past the limit and ignores a blank result', () => {
    const entries = Array.from({ length: topWinLimit }, (_, index) => win('Ada', index + 1, 10))
    const next = rememberWin(entries, win('Bo', 50, 80))

    expect(next).toHaveLength(topWinLimit)
    expect(next[0]).toEqual({ name: 'Bo', win: 50, bet: 80 })
    expect(next.some((entry) => entry.win === 1)).toBe(false)
    expect(rememberWin(next, win('  ', 100, 10))).toEqual(next)
    expect(rememberWin(next, win('Ada', 0, 10))).toEqual(next)
  })

  it('keeps one bet when the board is filtered', () => {
    const entries = [win('Ada', 90, 20), win('Bo', 40, 1_000)]
    expect(filterTopWins(entries, 20)).toEqual([win('Ada', 90, 20)])
    expect(filterTopWins(entries, null)).toEqual(entries)
  })
})
