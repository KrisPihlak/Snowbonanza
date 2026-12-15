import { Assets, Container, Graphics, Sprite, Text, type Texture, type Ticker } from 'pixi.js'
import type { Cluster } from '../game/clusters'
import { cellKey, gridSize, type Cell, type Grid } from '../game/grid'
import type { Cascade, SpinResult } from '../game/spin'
import { scatterId, type SymbolId } from '../game/symbols'
import { artReady } from './loadArt'
import { designSize, gridBounds, symbolGap, symbolSize } from './layout'
import { symbolStyle } from './symbolStyle'

const stride = symbolSize + symbolGap
/** How long a win amount stays readable before the tumble. */
const winReadTime = 700

function lerpColor(from: number, to: number, t: number) {
  const channel = (shift: number) => {
    const start = (from >> shift) & 255
    const end = (to >> shift) & 255
    return Math.round(start + (end - start) * t)
  }
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

function fieldColor(t: number) {
  if (t < 0.42) return lerpColor(0x8ec8ea, 0x4d72b0, t / 0.42)
  return lerpColor(0x4d72b0, 0x243764, (t - 0.42) / 0.58)
}

function createHalo(bounds: { x: number; y: number; width: number; height: number }): Graphics {
  const pad = 40
  return new Graphics()
    .roundRect(bounds.x - pad, bounds.y - pad, bounds.width + pad * 2, bounds.height + pad * 2, 46)
    .stroke({ width: 8, color: 0xb7e9ff, alpha: 0.14 })
}

/** One icy sheet. No cells, no rules — just a wash the symbols sit on. */
function createField(bounds: { x: number; y: number; width: number; height: number }): Container {
  const pad = 28
  const x = bounds.x - pad
  const y = bounds.y - pad
  const width = bounds.width + pad * 2
  const height = bounds.height + pad * 2
  const field = new Container()
  const mask = new Graphics().roundRect(x, y, width, height, 34).fill(0xffffff)
  const wash = new Graphics()
  const steps = 40
  const band = height / steps
  for (let step = 0; step < steps; step += 1) {
    wash
      .rect(x, y + band * step, width, band + 1)
      .fill({ color: fieldColor(step / (steps - 1)), alpha: 0.94 })
  }
  wash
    .roundRect(x + width * 0.16, y + height * 0.06, width * 0.68, height * 0.34, height * 0.17)
    .fill({ color: 0xf4fbff, alpha: 0.1 })
  wash.mask = mask
  const rim = new Graphics()
    .roundRect(x, y, width, height, 34)
    .stroke({ width: 1.5, color: 0xe7f6ff, alpha: 0.4 })
  field.addChild(wash, mask, rim)
  return field
}

function createFeatureWash(bounds: { x: number; y: number; width: number; height: number }): Graphics {
  const pad = 28
  const x = bounds.x - pad
  const y = bounds.y - pad
  const width = bounds.width + pad * 2
  const height = bounds.height + pad * 2
  return new Graphics()
    .roundRect(x, y, width, height, 34)
    .fill({ color: 0x3a1468, alpha: 0.28 })
    .roundRect(x + 10, y + 10, width - 20, height - 20, 28)
    .stroke({ width: 3, color: 0xffd56a, alpha: 0.85 })
    .roundRect(x - 8, y - 8, width + 16, height + 16, 40)
    .stroke({ width: 10, color: 0x7d6bff, alpha: 0.35 })
}

function createShadow(): Graphics {
  const shadow = new Graphics()
  const layers = [
    { x: 18, y: 76, width: 56, height: 16, alpha: 0.1 },
    { x: 24, y: 80, width: 44, height: 10, alpha: 0.16 },
    { x: 30, y: 83, width: 32, height: 6, alpha: 0.2 },
  ]
  for (const layer of layers) {
    shadow
      .roundRect(layer.x, layer.y, layer.width, layer.height, layer.height / 2)
      .fill({ color: 0x06101c, alpha: layer.alpha })
  }
  return shadow
}

function createTitleRule(): Graphics {
  const center = designSize.width / 2
  return new Graphics()
    .roundRect(center - 168, 112, 336, 3, 2)
    .fill({ color: 0xffe7a8, alpha: 0.9 })
    .roundRect(center - 72, 120, 144, 2, 1)
    .fill({ color: 0x9af6ff, alpha: 0.8 })
}

function createTitle(): Text {
  const title = new Text({
    text: 'SNOWBONANZA',
    style: {
      fill: 0xffd56a,
      fontFamily: 'Cinzel, Georgia, serif',
      fontSize: 58,
      fontWeight: '900',
      stroke: { color: 0x1d6dff, width: 8 },
      dropShadow: { alpha: 0.9, blur: 16, color: 0x7ee7ff, distance: 0 },
    },
    anchor: 0.5,
  })
  title.position.set(designSize.width / 2, 74)
  return title
}

function cellCenter(column: number, row: number) {
  const bounds = gridBounds()
  return {
    x: bounds.x + column * stride + symbolSize / 2,
    y: bounds.y + row * stride + symbolSize / 2,
  }
}

function createScatterMark(): Container {
  const mark = new Container()
  const plate = new Graphics()
    .roundRect(4, symbolSize - 22, symbolSize - 8, 18, 9)
    .fill({ color: 0x1c0b46, alpha: 0.94 })
  const label = new Text({
    text: 'SCATTER',
    resolution: 2,
    style: {
      fill: 0xffe7a8,
      fontFamily: 'Outfit, Arial, sans-serif',
      fontSize: 13,
      fontWeight: '800',
      letterSpacing: 0.4,
    },
    anchor: 0.5,
  })
  label.position.set(symbolSize / 2, symbolSize - 12.5)
  mark.addChild(plate, label)
  return mark
}

function createSymbolView(symbol: SymbolId): Container {
  const style = symbolStyle[symbol]
  const view = new Container()
  view.addChild(createShadow())

  if (artReady()) {
    const sprite = new Sprite(Assets.get<Texture>(symbol))
    sprite.width = symbolSize
    sprite.height = symbolSize
    view.addChild(sprite)
    if (symbol === scatterId) view.addChild(createScatterMark())
  } else {
    const body = new Graphics().roundRect(10, 10, symbolSize - 20, symbolSize - 20, 24).fill(style.color)
    const label = new Text({
      text: style.label,
      style: {
        fill: 0x14202b,
        fontFamily: 'Arial',
        fontSize: 22,
        fontWeight: '700',
      },
      anchor: 0.5,
    })
    label.position.set(symbolSize / 2, symbolSize / 2)
    view.addChild(body, label)
  }

  view.pivot.set(symbolSize / 2, symbolSize / 2)
  return view
}

function place(view: Container, column: number, row: number) {
  const center = cellCenter(column, row)
  view.position.set(center.x, center.y)
}

export class BoardView {
  readonly root = new Container()

  private readonly symbols = new Container()
  private readonly halo: Graphics
  private readonly featureWash: Graphics
  private featureOn = false
  private cells: Container[][] = []
  private token = 0
  private stops: Array<() => void> = []
  private glowTime = 0

  constructor() {
    const bounds = gridBounds()
    const mask = new Graphics().rect(bounds.x, bounds.y, bounds.width, bounds.height).fill(0xffffff)
    this.symbols.mask = mask
    this.symbols.addChild(mask)
    this.halo = createHalo(bounds)
    this.featureWash = createFeatureWash(bounds)
    this.featureWash.alpha = 0
    this.root.addChild(this.halo, createField(bounds), this.featureWash, createTitle(), createTitleRule(), this.symbols)
  }

  /** Aurora light on the sheet while free spins are running. The base look returns when this is off. */
  setFeature(active: boolean) {
    this.featureOn = active
    this.featureWash.alpha = active ? 1 : 0
  }

  /** A slow breath on the ice frame so the cabinet never sits still. */
  pulseFrame(deltaMS: number) {
    this.glowTime += deltaMS
    const wave = 0.5 + 0.5 * Math.sin(this.glowTime / (this.featureOn ? 520 : 900))
    this.halo.alpha = this.featureOn ? 0.75 + wave * 0.25 : 0.45 + wave * 0.55
  }

  showGrid(grid: Grid) {
    this.clearCells()
    this.cells = grid.map((column, columnIndex) =>
      column.map((symbol, rowIndex) => {
        const view = createSymbolView(symbol)
        place(view, columnIndex, rowIndex)
        this.symbols.addChild(view)
        return view
      }),
    )
  }

  async playSpin(
    ticker: Ticker,
    result: SpinResult,
    onCascade?: (cascade: Cascade) => void,
    onLand?: () => void,
  ) {
    const token = this.token
    if (this.cells.length === 0) this.showGrid(result.initialGrid)
    else await this.transition(ticker, result.initialGrid, this.everyCell())
    if (this.token !== token) return
    onLand?.()

    for (const cascade of result.cascades) {
      if (this.token !== token) return
      onCascade?.(cascade)
      await this.pulse(ticker, cascade.clusters)
      if (this.token !== token) return
      await this.tween(ticker, winReadTime, () => {})
      if (this.token !== token) return
      await this.transition(ticker, cascade.gridAfter, clustersToKeys(cascade.clusters))
      if (this.token !== token) return
      onLand?.()
    }
  }

  /**
   * After the reels settle, mark each aurora in reading order.
   * The fourth one holds longer — that is the moment the bonus locks.
   * `onHit` receives how many have been found so far, starting at 1.
   */
  async revealScatters(ticker: Ticker, cells: Cell[], onHit?: (found: number) => void) {
    const token = this.token
    const ordered = [...cells].sort((a, b) => a.row - b.row || a.column - b.column)
    const keys = new Set(ordered.map((cell) => cellKey(cell.column, cell.row)))
    const dimmed: Container[] = []

    for (const [column, views] of this.cells.entries()) {
      if (views === undefined) continue
      for (const [row, view] of views.entries()) {
        if (view !== undefined && !keys.has(cellKey(column, row))) dimmed.push(view)
      }
    }

    try {
      await this.tween(ticker, 480, () => {})
      if (this.token !== token) return

      await this.tween(ticker, 280, (progress) => {
        for (const view of dimmed) view.alpha = 1 - 0.62 * progress
      })

      for (let index = 0; index < ordered.length; index++) {
        if (this.token !== token) return
        const cell = ordered[index]
        if (cell === undefined) continue
        const view = this.cells[cell.column]?.[cell.row]
        onHit?.(index + 1)

        const triggering = index === 3
        const extra = index > 3
        await this.tween(ticker, triggering ? 520 : extra ? 200 : 360, (progress) => {
          const punch = triggering ? 0.5 : 0.3
          view?.scale.set(1 + punch * Math.sin(progress * Math.PI))
        })
        if (this.token !== token) return
        view?.scale.set(triggering ? 1.16 : 1.08)
        await this.tween(ticker, triggering ? 460 : extra ? 90 : 240, () => {})
      }

      if (this.token !== token) return
      await this.tween(ticker, 640, () => {})
    } finally {
      if (this.token === token) {
        await this.tween(ticker, 220, (progress) => {
          for (const view of dimmed) view.alpha = 0.38 + 0.62 * progress
        })
      }
    }
  }

  /** Resolves an in-flight spin so callers are not left waiting. */
  cancel() {
    this.token += 1
    for (const stop of this.stops) stop()
    this.stops = []
  }

  private clearCells() {
    for (const column of this.cells) {
      for (const view of column) view.destroy({ children: true })
    }
    this.cells = []
  }

  private everyCell(): Set<string> {
    const keys = new Set<string>()
    for (let column = 0; column < gridSize.columns; column++) {
      for (let row = 0; row < gridSize.rows; row++) keys.add(cellKey(column, row))
    }
    return keys
  }

  private async pulse(ticker: Ticker, clusters: Cluster[]) {
    const views = clusters.flatMap((cluster) =>
      cluster.cells.map((cell) => this.cells[cell.column]?.[cell.row]),
    )

    await this.tween(ticker, 220, (progress) => {
      const scale = 1 + 0.12 * Math.sin(progress * Math.PI)
      for (const view of views) view?.scale.set(scale)
    })

    for (const view of views) view?.scale.set(1)
  }

  private async transition(ticker: Ticker, next: Grid, removed: Set<string>) {
    const token = this.token
    const outgoing: Array<Promise<void>> = []
    const drops: Array<() => Promise<void>> = []
    const arrivals: Container[][] = []

    for (let column = 0; column < gridSize.columns; column++) {
      const previous = this.cells[column] ?? []
      const survivors: Container[] = []

      for (let row = 0; row < previous.length; row++) {
        const view = previous[row]
        if (view === undefined) continue
        if (!removed.has(cellKey(column, row))) {
          survivors.push(view)
          continue
        }

        const startY = view.position.y
        outgoing.push(
          this.tween(ticker, 180, (progress) => {
            view.alpha = 1 - progress
            view.position.y = startY + stride * progress
          }).then(() => {
            if (token === this.token) view.destroy({ children: true })
          }),
        )
      }

      const symbols = next[column]
      if (symbols === undefined) throw new Error(`Column ${column} is missing from the next grid.`)

      const spawned: Container[] = []
      const missing = symbols.length - survivors.length
      for (let index = 0; index < missing; index++) {
        const symbol = symbols[index]
        if (symbol === undefined) throw new Error(`Column ${column} is missing a new symbol.`)
        const view = createSymbolView(symbol)
        place(view, column, index - missing)
        this.symbols.addChild(view)
        spawned.push(view)
      }

      const arranged = [...spawned, ...survivors]
      arrivals.push(arranged)
      for (let row = 0; row < arranged.length; row++) {
        const view = arranged[row]
        if (view === undefined) continue
        const destination = cellCenter(column, row)
        const startY = view.position.y
        drops.push(() =>
          this.tween(ticker, 380, (progress) => {
            view.position.y = startY + (destination.y - startY) * progress
          }),
        )
      }
    }

    await Promise.all(outgoing)
    if (token !== this.token) return
    await Promise.all(drops.map((start) => start()))
    if (token !== this.token) return
    this.cells = arrivals
  }

  private tween(ticker: Ticker, duration: number, apply: (progress: number) => void) {
    const token = this.token

    return new Promise<void>((resolve) => {
      let elapsed = 0
      const tick = () => {
        if (token !== this.token) {
          ticker.remove(tick)
          resolve()
          return
        }

        elapsed += ticker.deltaMS
        const progress = duration <= 0 ? 1 : Math.min(1, elapsed / duration)
        const eased = progress * progress * (3 - 2 * progress)
        apply(eased)

        if (progress === 1) {
          ticker.remove(tick)
          resolve()
        }
      }

      const stop = () => {
        ticker.remove(tick)
        resolve()
      }
      this.stops.push(stop)
      ticker.add(tick)
    })
  }
}

function clustersToKeys(clusters: Cluster[]): Set<string> {
  return new Set(
    clusters.flatMap((cluster) => cluster.cells.map((cell) => cellKey(cell.column, cell.row))),
  )
}
