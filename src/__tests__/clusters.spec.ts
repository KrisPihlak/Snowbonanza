import { describe, expect, it } from 'vitest'
import { findClusters } from '../game/clusters'
import { gridSize, type Grid } from '../game/grid'
import { type SymbolId } from '../game/symbols'

function gridFrom(symbolAt: (column: number, row: number) => SymbolId): Grid {
  return Array.from({ length: gridSize.columns }, (_, column) =>
    Array.from({ length: gridSize.rows }, (_, row) => symbolAt(column, row)),
  )
}

/** A checkerboard has no orthogonal group larger than one cell. */
function checker(column: number, row: number): SymbolId {
  return (column + row) % 2 === 0 ? 'L1' : 'L2'
}

describe('findClusters', () => {
  it('ignores a group of four', () => {
    const grid = gridFrom(checker)
    for (let column = 0; column < 4; column++) grid[column]![0] = 'H1'

    expect(findClusters(grid)).toHaveLength(0)
  })

  it('pays a horizontal group of five and stops at a different neighbour', () => {
    const grid = gridFrom(checker)
    for (let column = 0; column < 5; column++) grid[column]![0] = 'H1'

    const clusters = findClusters(grid)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]).toMatchObject({ symbol: 'H1' })
    expect(clusters[0]?.cells).toHaveLength(5)
  })

  it('pays a vertical group of five', () => {
    const grid = gridFrom(checker)
    const column = grid[0]
    if (column === undefined) throw new Error('missing column')
    for (let row = 0; row < gridSize.rows; row++) column[row] = 'H1'

    const clusters = findClusters(grid)
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.cells).toHaveLength(5)
  })

  it('does not connect symbols that only share a corner', () => {
    const grid = gridFrom(checker)
    for (let index = 0; index < gridSize.rows; index++) grid[index]![index] = 'H4'

    expect(findClusters(grid)).toHaveLength(0)
  })

  it('keeps two separate groups of the same symbol', () => {
    const grid = gridFrom(checker)
    for (let column = 0; column < 5; column++) grid[column]![0] = 'H2'
    for (let column = 0; column < 5; column++) grid[column]![3] = 'H2'

    const clusters = findClusters(grid)
    expect(clusters).toHaveLength(2)
    expect(clusters.every((cluster) => cluster.symbol === 'H2' && cluster.cells.length === 5)).toBe(
      true,
    )
  })

  it('does not pay a connected group of auroras', () => {
    const grid = gridFrom(checker)
    for (let column = 0; column < gridSize.columns; column++) grid[column]![0] = 'S'

    expect(findClusters(grid)).toHaveLength(0)
  })

  it('treats a board of one symbol as a single cluster', () => {
    const clusters = findClusters(gridFrom(() => 'L1'))
    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.cells).toHaveLength(gridSize.columns * gridSize.rows)
  })
})
