import { cellKey, type Cell, type Grid } from './grid'
import { isScatter, type SymbolId } from './symbols'

/** Shared sides connect. Corners do not. */
export const minimumClusterSize = 5

const directions = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

export interface Cluster {
  symbol: SymbolId
  cells: Cell[]
}

export function findClusters(grid: Grid): Cluster[] {
  const columns = grid.length
  const rows = grid[0]?.length ?? 0
  const seen = new Set<string>()
  const clusters: Cluster[] = []

  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const startKey = cellKey(column, row)
      if (seen.has(startKey)) continue

      const symbol = grid[column]?.[row]
      if (symbol === undefined || isScatter(symbol)) {
        seen.add(startKey)
        continue
      }

      const cells: Cell[] = []
      const stack: Cell[] = [{ column, row }]
      seen.add(startKey)

      while (stack.length > 0) {
        const current = stack.pop()
        if (current === undefined) break
        cells.push(current)

        for (const [columnStep, rowStep] of directions) {
          const nextColumn = current.column + columnStep
          const nextRow = current.row + rowStep
          if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) continue

          const nextKey = cellKey(nextColumn, nextRow)
          if (seen.has(nextKey)) continue
          if (grid[nextColumn]?.[nextRow] !== symbol) continue

          seen.add(nextKey)
          stack.push({ column: nextColumn, row: nextRow })
        }
      }

      if (cells.length >= minimumClusterSize) clusters.push({ symbol, cells })
    }
  }

  return clusters
}
