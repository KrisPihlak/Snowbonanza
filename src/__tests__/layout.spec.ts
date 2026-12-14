import { describe, expect, it } from 'vitest'
import { designSize, fitDesign, gridBounds } from '../rendering/layout'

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

describe('gridBounds', () => {
  it('keeps the grid inside the design', () => {
    const bounds = gridBounds()

    expect(bounds.x).toBeGreaterThan(0)
    expect(bounds.y).toBeGreaterThan(0)
    expect(bounds.x + bounds.width).toBeLessThan(designSize.width)
    expect(bounds.y + bounds.height).toBeLessThan(designSize.height)
  })
})
