import { describe, expect, it } from 'vitest'
import { freeSpinsAwarded, maxFreeSpins, playRound } from '../game/bonus'
import { gridSize, type Grid } from '../game/grid'
import type { SymbolSource } from '../game/random'
import { clusterWin, type SymbolId } from '../game/symbols'
import { resolve } from '../game/spin'

function gridFrom(symbolAt: (column: number, row: number) => SymbolId): Grid {
  return Array.from({ length: gridSize.columns }, (_, column) =>
    Array.from({ length: gridSize.rows }, (_, row) => symbolAt(column, row)),
  )
}

function checker(column: number, row: number): SymbolId {
  return (column + row) % 2 === 0 ? 'L1' : 'L2'
}

function scripted(symbols: SymbolId[]): SymbolSource {
  const queue = [...symbols]
  return () => {
    const next = queue.shift()
    if (next === undefined) throw new Error('The scripted source ran out of symbols.')
    return next
  }
}

function fillOrder(symbolAt: (column: number, row: number) => SymbolId): SymbolId[] {
  const symbols: SymbolId[] = []
  for (let column = 0; column < gridSize.columns; column++) {
    for (let row = 0; row < gridSize.rows; row++) symbols.push(symbolAt(column, row))
  }
  return symbols
}

describe('free spins', () => {
  it('awards spins from the auroras left after the tumble', () => {
    expect(freeSpinsAwarded(3)).toBe(0)
    expect(freeSpinsAwarded(4)).toBe(20)
    expect(freeSpinsAwarded(5)).toBe(25)
    expect(freeSpinsAwarded(8)).toBe(30)
  })

  it('plays the awarded free spins and does not retrigger a quiet grid', () => {
    const opening = fillOrder((column, row) => {
      if ((column === 0 && row === 0) || (column === 2 && row === 1)) return 'S'
      if ((column === 4 && row === 2) || (column === 5 && row === 4)) return 'S'
      return checker(column, row)
    })
    let index = 0
    const source: SymbolSource = () => {
      const symbol = opening[index]
      index += 1
      if (symbol !== undefined) return symbol
      return index % 2 === 0 ? 'L1' : 'L2'
    }

    const round = playRound(source, 10)
    expect(round.bet).toBe(10)
    expect(round.base.scatterCount).toBe(4)
    expect(round.base.totalWin).toBe(0)
    expect(round.freeSpins).toHaveLength(20)
    expect(round.freeSpins[0]?.multiplierStart).toBe(5)
    expect(round.freeSpins[0]?.nextMultiplier).toBe(5)
    expect(round.freeSpins.every((spin) => spin.scatterCount < 4)).toBe(true)
  })

  it('raises the multiplier on each winning cascade of a free spin', () => {
    const start = gridFrom(checker)
    for (let column = 0; column < 5; column++) start[column]![0] = 'H3'

    const result = resolve(
      start,
      scripted(['H1', 'H1', 'H1', 'H1', 'H1', 'L3', 'L4', 'H2', 'H4', 'H3']),
      10,
      { growMultiplier: true },
    )

    expect(result.cascades.map((cascade) => cascade.multiplier)).toEqual([1, 2])
    expect(result.totalWin).toBe(clusterWin('H3', 5, 10) + clusterWin('H1', 5, 10) * 2)
  })

  it('keeps the raised multiplier for the next free spin', () => {
    const scatters = (column: number, row: number): SymbolId => {
      if ((column === 0 && row === 0) || (column === 2 && row === 1)) return 'S'
      if ((column === 4 && row === 2) || (column === 5 && row === 4)) return 'S'
      return checker(column, row)
    }
    const winning = fillOrder((column, row) => (row === 0 && column < 5 ? 'H3' : checker(column, row)))
    const queued: SymbolId[] = [
      ...fillOrder(scatters),
      ...winning,
      'L3',
      'L4',
      'H2',
      'H4',
      'H1',
      ...winning,
      'L3',
      'L4',
      'H2',
      'H4',
      'H1',
    ]
    let index = 0
    const source: SymbolSource = () => {
      const next = queued[index]
      index += 1
      if (next !== undefined) return next
      return index % 2 === 0 ? 'L1' : 'L2'
    }

    const round = playRound(source, 10)
    expect(round.freeSpins[0]?.cascades.map((cascade) => cascade.multiplier)).toEqual([5])
    expect(round.freeSpins[1]?.multiplierStart).toBe(6)
    expect(round.freeSpins[1]?.cascades[0]?.multiplier).toBe(6)
  })

  it('stops retriggers at the free-spin cap', () => {
    const round = playRound(() => 'S', 10)
    expect(round.freeSpins).toHaveLength(maxFreeSpins)
  })
})
