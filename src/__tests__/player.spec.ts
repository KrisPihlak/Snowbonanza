import { describe, expect, it } from 'vitest'
import { bestPlayerWins, filterTopWins, rememberWin, type TopWin } from '../game/player'

function win(name: string, amount: number, bet: number): TopWin {
  return { name, win: amount, bet }
}

describe('rememberWin', () => {
  it('lists each player once across bets without limiting the number of players', () => {
    const entries = Array.from({ length: 12 }, (_, index) => win(`Player ${index}`, index + 1, 10))
    expect(
      bestPlayerWins([...entries, win('Ada', 900, 20), win('Ada', 100, 160), win('ada', 900, 40)]),
    ).toEqual([win('ada', 900, 40), ...entries.toReversed()])
  })

  it('keeps the largest wins and the bet that produced them', () => {
    const entries = [win('Ada', 40, 10), win('Bo', 18, 20)]
    const next = rememberWin(entries, win('Ada', 90, 40))

    expect(next.map((entry) => entry.win)).toEqual([90, 40, 18])
    expect(next[0]).toEqual({ name: 'Ada', win: 90, bet: 40 })
  })

  it('keeps each player’s best win at a bet and ignores a smaller repeat', () => {
    const first = rememberWin([win('Ada', 40, 20), win('Ada', 18, 20)], win('Ada', 90, 20))
    expect(first).toEqual([win('Ada', 90, 20)])
    expect(rememberWin(first, win('Ada', 12, 20))).toEqual(first)

    const bothBets = rememberWin(first, win('Ada', 30, 1_000))
    expect(bothBets).toEqual([win('Ada', 90, 20), win('Ada', 30, 1_000)])
    expect(rememberWin(bothBets, win('  ', 100, 10))).toEqual(bothBets)
    expect(rememberWin(bothBets, win('Ada', 0, 10))).toEqual(bothBets)
  })

  it('keeps one bet when the board is filtered', () => {
    const entries = [win('Ada', 90, 20), win('Bo', 40, 1_000)]
    expect(filterTopWins(entries, 20)).toEqual([win('Ada', 90, 20)])
    expect(filterTopWins(entries, null)).toEqual(entries)
  })

  it('keeps one winner per bet and ranks by the full multiplier', () => {
    const entries = [
      win('Big bet', 200_000, 500),
      win('Small bet', 100_000, 20),
      win('Lower win', 90_000, 20),
      win('Later tie', 100_000, 20),
      win('Same multiplier', 20_000, 50),
    ]
    expect(filterTopWins(entries, null)).toEqual([
      win('Small bet', 100_000, 20),
      win('Big bet', 200_000, 500),
      win('Same multiplier', 20_000, 50),
    ])
    expect(filterTopWins(entries, 20)).toEqual([win('Small bet', 100_000, 20)])
    expect(filterTopWins([win('Higher payout', 77, 50), win('Higher ratio', 31, 20)], null)).toEqual([
      win('Higher ratio', 31, 20), win('Higher payout', 77, 50),
    ])
  })

  it('retains local player records so crowded bets do not hide other bets or players', () => {
    const entries = Array.from({ length: 30 }, (_, index) => win(`Player ${index}`, 1_000 + index, 500))
    const next = rememberWin(entries, win('Small bet', 20, 20))
    expect(filterTopWins(next, null)).toEqual([win('Player 29', 1_029, 500), win('Small bet', 20, 20)])
    expect(bestPlayerWins(next)).toHaveLength(31)
  })
})
