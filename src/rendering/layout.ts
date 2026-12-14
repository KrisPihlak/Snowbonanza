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

/** Matches the icy sheet drawn around the symbols. */
const fieldPad = 28
const narrowWidth = 720

/**
 * On a phone the 1280×720 design is much wider than the screen, so letterboxing
 * leaves a tiny grid. Fit the title and the sheet to the space above the console instead.
 */
export function fitBoard(screenWidth: number, screenHeight: number, reservedBottom: number): DesignFrame {
  const playHeight = Math.max(screenHeight - reservedBottom, 1)
  if (screenWidth >= narrowWidth) return fitDesign(screenWidth, playHeight)

  const bounds = gridBounds()
  const content = {
    x: bounds.x - fieldPad,
    y: 28,
    width: bounds.width + fieldPad * 2,
    height: bounds.y + bounds.height + fieldPad - 28,
  }
  const marginX = 8
  const marginTop = 76
  const scale = Math.min(
    (screenWidth - marginX * 2) / content.width,
    (playHeight - marginTop) / content.height,
  )
  const contentHeight = content.height * scale
  const top = marginTop + Math.max(0, (playHeight - marginTop - contentHeight) / 2)

  return {
    scale,
    x: (screenWidth - content.width * scale) / 2 - content.x * scale,
    y: top - content.y * scale,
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
