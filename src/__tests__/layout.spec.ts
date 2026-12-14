import { describe, expect, it } from 'vitest'
import { designSize, fitBoard, fitDesign, gridBounds } from '../rendering/layout'

describe('fitDesign', () => {
  it('fills a viewport with the same aspect ratio', () => {
    expect(fitDesign(designSize.width * 2, designSize.height * 2)).toEqual({
      scale: 2,
      x: 0,
      y: 0,
    })
  })

  it('letterboxes a wider viewport', () => {
    const frame = fitDesign(2000, designSize.height)

    expect(frame.scale).toBe(1)
    expect(frame.y).toBe(0)
    expect(frame.x).toBe((2000 - designSize.width) / 2)
  })

  it('letterboxes a taller viewport', () => {
    const frame = fitDesign(designSize.width, 1000)

    expect(frame.scale).toBe(1)
    expect(frame.x).toBe(0)
    expect(frame.y).toBe((1000 - designSize.height) / 2)
  })
})

describe('fitBoard', () => {
  it('keeps the desktop letterbox', () => {
    const reserved = 108
    const screen = { width: designSize.width * 2, height: designSize.height * 2 }
    expect(fitBoard(screen.width, screen.height, reserved)).toEqual(
      fitDesign(screen.width, screen.height - reserved),
    )
  })

  it('fills a phone with the grid and keeps it above the console', () => {
    const reserved = 150
    const frame = fitBoard(390, 700, reserved)
    const bounds = gridBounds()
    const gridTop = frame.y + bounds.y * frame.scale
    const gridBottom = frame.y + (bounds.y + bounds.height) * frame.scale

    expect(bounds.width * frame.scale).toBeGreaterThan(390 * 0.75)
    expect(gridTop).toBeGreaterThan(80)
    expect(gridBottom).toBeLessThanOrEqual(700 - reserved + 1)
  })
})

describe('gridBounds', () => {
  it('keeps the grid inside the design', () => {
    const bounds = gridBounds()

    expect(bounds.x).toBeGreaterThan(0)
    expect(bounds.y).toBeGreaterThan(0)
    expect(bounds.x + bounds.width).toBeLessThan(designSize.width)
    expect(bounds.y + bounds.height).toBeLessThan(designSize.height)
  })
})
