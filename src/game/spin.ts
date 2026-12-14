import { findClusters, type Cluster } from './clusters'
import { cloneGrid, gridSize, type Cell, type Grid } from './grid'
import type { SymbolSource } from './random'
import { clusterWin, isScatter } from './symbols'

/** A safety stop for a source that refills every win with another win. */
export const maxCascades = 50

export interface Cascade {
  clusters: Cluster[]
  /** Applied to this cascade. Free spins raise it after each winning cascade. */
  multiplier: number
  win: number
  gridAfter: Grid
}

export interface ResolveOptions {
  /** First winning cascade uses this multiplier. */
  multiplierStart?: number
  /** After a winning cascade, the next one pays one step higher. */
  growMultiplier?: boolean
}

export interface SpinResult {
  bet: number
  initialGrid: Grid
  cascades: Cascade[]
  totalWin: number
  scatterCount: number
  /** Multiplier applied to the first winning cascade. Stays put when nothing wins. */
  multiplierStart: number
  /** Multiplier the next cascade, or the next free spin, would use. */
  nextMultiplier: number
}

export function fillGrid(source: SymbolSource): Grid {
  return Array.from({ length: gridSize.columns }, () =>
    Array.from({ length: gridSize.rows }, () => source()),
  )
}

export function dropGrid(grid: Grid, clusters: Cluster[], source: SymbolSource): Grid {
  const removed = new Set(
    clusters.flatMap((cluster) => cluster.cells.map((cell) => `${cell.column}:${cell.row}`)),
  )

  return grid.map((column, columnIndex) => {
    const kept = column.filter((_, row) => !removed.has(`${columnIndex}:${row}`))
    const spawned = Array.from({ length: column.length - kept.length }, () => source())
    return [...spawned, ...kept]
  })
}

export function countScatters(grid: Grid): number {
  return scatterCells(grid).length
}

export function scatterCells(grid: Grid): Cell[] {
  const cells: Cell[] = []
  for (let column = 0; column < grid.length; column++) {
    const symbols = grid[column]
    if (symbols === undefined) continue
    for (let row = 0; row < symbols.length; row++) {
      const symbol = symbols[row]
      if (symbol !== undefined && isScatter(symbol)) cells.push({ column, row })
    }
  }
  return cells
}

export function finalGrid(result: SpinResult): Grid {
  const last = result.cascades[result.cascades.length - 1]
  return last ? last.gridAfter : result.initialGrid
}

/** Evaluate `start`, then tumble until the grid has no cluster. */
export function resolve(
  start: Grid,
  source: SymbolSource,
  bet: number,
  options: ResolveOptions = {},
): SpinResult {
  const initialGrid = cloneGrid(start)
  let grid = cloneGrid(start)
  const cascades: Cascade[] = []
  let totalWin = 0
  const multiplierStart = options.multiplierStart ?? 1
  let multiplier = multiplierStart

  for (let step = 0; step < maxCascades; step++) {
    const clusters = findClusters(grid)
    if (clusters.length === 0) {
      return {
        bet,
        initialGrid,
        cascades,
        totalWin,
        scatterCount: countScatters(grid),
        multiplierStart,
        nextMultiplier: multiplier,
      }
    }

    const raw = clusters.reduce(
      (sum, cluster) => sum + clusterWin(cluster.symbol, cluster.cells.length, bet),
      0,
    )
    const win = raw * multiplier
    totalWin += win
    grid = dropGrid(grid, clusters, source)
    cascades.push({ clusters, multiplier, win, gridAfter: cloneGrid(grid) })
    if (options.growMultiplier) multiplier += 1
  }

  throw new Error(`Cascade limit of ${maxCascades} exceeded.`)
}

export function spin(source: SymbolSource, bet: number): SpinResult {
  return resolve(fillGrid(source), source, bet)
}
