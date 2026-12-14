import { gridSize } from '../game/grid'

/** Logical pixels. The board is scaled to fit the window. */
export const designSize = {
  width: 1280,
  height: 720,
} as const

export const symbolSize = 92
export const symbolGap = 10

/** Space kept clear above the grid for the title. */
const header = 150
const footer = 28

export interface DesignFrame {
  scale: number
  x: number
  y: number
}

export function fitDesign(screenWidth: number, screenHeight: number): DesignFrame {
  const scale = Math.min(screenWidth / designSize.width, screenHeight / designSize.height)

  return {
    scale,
    x: (screenWidth - designSize.width * scale) / 2,
    y: (screenHeight - designSize.height * scale) / 2,
  }
}

export function gridBounds() {
  const width = gridSize.columns * symbolSize + (gridSize.columns - 1) * symbolGap
  const height = gridSize.rows * symbolSize + (gridSize.rows - 1) * symbolGap

  const available = designSize.height - header - footer

  return {
    x: (designSize.width - width) / 2,
    y: header + (available - height) / 2,
    width,
    height,
  }
}
