import { describe, expect, it } from 'vitest'
import { gridSize, type Grid } from '../game/grid'
import type { SymbolSource } from '../game/random'
import { type SymbolId, clusterWin } from '../game/symbols'
import { dropGrid, resolve } from '../game/spin'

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

describe('resolve', () => {
  it('returns the dealt grid when nothing connects', () => {
    const start = gridFrom(checker)
    const result = resolve(start, scripted([]), 10)

    expect(result.cascades).toHaveLength(0)
    expect(result.totalWin).toBe(0)
    expect(result.initialGrid).toEqual(start)
  })

  it('removes a cluster, drops the column, and can cascade once more', () => {
    const start = gridFrom(checker)
    for (let column = 0; column < 5; column++) start[column]![0] = 'H3'

    const result = resolve(
      start,
      scripted(['H1', 'H1', 'H1', 'H1', 'H1', 'L3', 'L4', 'H2', 'H4', 'H3']),
      10,
    )

    expect(result.cascades).toHaveLength(2)
    expect(result.cascades.map((cascade) => cascade.multiplier)).toEqual([1, 1])
    expect(result.cascades[0]?.clusters.map((cluster) => cluster.symbol)).toEqual(['H3'])
    expect(result.cascades[1]?.clusters.map((cluster) => cluster.symbol)).toEqual(['H1'])
    expect(result.totalWin).toBe(clusterWin('H3', 5, 10) + clusterWin('H1', 5, 10))
    expect(result.cascades[1]?.gridAfter[0]?.[0]).toBe('L3')
    expect(result.cascades[1]?.gridAfter[0]?.[1]).toBe(checker(0, 1))
  })

  it('stops when refills keep creating wins', () => {
    expect(() => resolve(gridFrom(() => 'L1'), () => 'L1', 10)).toThrow(/Cascade limit/)
  })
})

describe('dropGrid', () => {
  it('inserts new symbols at the top and keeps the survivors below them', () => {
    const start = gridFrom(checker)
    for (let column = 0; column < 5; column++) start[column]![0] = 'H3'

    const next = dropGrid(
      start,
      [
        {
          symbol: 'H3',
          cells: Array.from({ length: 5 }, (_, column) => ({ column, row: 0 })),
        },
      ],
      scripted(['H4', 'H3', 'H2', 'H1', 'L4']),
    )

    expect(next[0]?.[0]).toBe('H4')
    expect(next[0]?.[1]).toBe(checker(0, 1))
    expect(next[4]?.[0]).toBe('L4')
    expect(next[5]).toEqual(start[5])
  })
})
