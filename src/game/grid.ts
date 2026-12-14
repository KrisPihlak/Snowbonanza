import type { SymbolId } from './symbols'

/** Locked grid. Row 0 is the top. Tumbles insert new symbols at row 0. */
export const gridSize = {
  columns: 6,
  rows: 5,
} as const

export interface Cell {
  column: number
  row: number
}

/** `grid[column][row]`. */
export type Grid = SymbolId[][]

export function cellKey(column: number, row: number): string {
  return `${column}:${row}`
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((column) => column.slice())
}
