<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import type { Cell, Grid } from '../game/grid'
import type { Cascade, SpinResult } from '../game/spin'
import { BoardView } from '../rendering/boardView'
import { designSize, fitBoard } from '../rendering/layout'
import { loadSymbolArt, sceneReady } from '../rendering/loadArt'

const emit = defineEmits<{ ready: []; land: [] }>()

const host = ref<HTMLElement | null>(null)

let app: Application | null = null
let board: BoardView | null = null
let sceneSprite: Sprite | null = null
let resizeObserver: ResizeObserver | null = null
let onResize: ((width: number, height: number) => void) | null = null
let onIdle: (() => void) | null = null
let disposed = false

function reservedBottom(hostEl: HTMLElement) {
  const footer = hostEl.parentElement?.querySelector('footer')
  if (!(footer instanceof HTMLElement)) return 108
  const footerRect = footer.getBoundingClientRect()
  if (footerRect.height === 0) return 108
  const hostRect = hostEl.getBoundingClientRect()
  return Math.max(72, hostRect.bottom - footerRect.top + 12)
}

function placeBoard(view: Container, hostEl: HTMLElement, width: number, height: number) {
  const frame = fitBoard(width, height, reservedBottom(hostEl))
  view.scale.set(frame.scale)
  view.position.set(frame.x, frame.y)
}

function coverScene(sprite: Sprite, width: number, height: number) {
  const frameWidth = sprite.texture.width || designSize.width
  const frameHeight = sprite.texture.height || designSize.height
  const scale = Math.max(width / frameWidth, height / frameHeight)
  sprite.width = frameWidth * scale
  sprite.height = frameHeight * scale
  sprite.position.set((width - sprite.width) / 2, (height - sprite.height) / 2)
}

function createBackdrop(width: number, height: number): { view: Container; scene: Sprite | null } {
  if (sceneReady()) {
    const texture = Assets.get<Texture>('scene')
    if (texture?.width) {
      const scene = new Sprite(texture)
      coverScene(scene, width, height)
      return { view: scene, scene }
    }
  }

  return {
    view: new Graphics().rect(0, 0, Math.max(width, 1), Math.max(height, 1)).fill(0x07182c),
    scene: null,
  }
}

defineExpose({
  showGrid(grid: Grid) {
    board?.showGrid(grid)
  },
  playSpin(result: SpinResult, onCascade?: (cascade: Cascade) => void) {
    if (!board || !app) return Promise.resolve()
    return board.playSpin(app.ticker, result, onCascade, () => emit('land'))
  },
  revealScatters(cells: Cell[], onHit?: (found: number) => void) {
    if (!board || !app || cells.length === 0) return Promise.resolve()
    return board.revealScatters(app.ticker, cells, onHit)
  },
  setFeature(active: boolean) {
    board?.setFeature(active)
    if (sceneSprite) sceneSprite.tint = active ? 0xb9a6ff : 0xffffff
  },
})

onMounted(async () => {
  const hostEl = host.value
  if (!hostEl) return

  const pixi = new Application()

  await pixi.init({
    resizeTo: hostEl,
    background: '#06101c',
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  })

  // init() is async. If the component unmounted while it was in flight,
  // destroy now — calling destroy() before init() resolves throws.
  if (disposed) {
    pixi.destroy({ removeView: true }, { children: true })
    return
  }

  try {
    await loadSymbolArt()
  } catch (error) {
    console.error(error)
  }

  if (disposed) {
    pixi.destroy({ removeView: true }, { children: true })
    return
  }

  const view = new BoardView()
  const backdrop = createBackdrop(pixi.screen.width, pixi.screen.height)
  sceneSprite = backdrop.scene
  pixi.stage.addChild(backdrop.view, view.root)
  placeBoard(view.root, hostEl, pixi.screen.width, pixi.screen.height)

  onIdle = () => view.pulseFrame(pixi.ticker.deltaMS)
  pixi.ticker.add(onIdle)

  onResize = (width, height) => {
    placeBoard(view.root, hostEl, width, height)
    if (backdrop.scene) coverScene(backdrop.scene, width, height)
  }
  pixi.renderer.on('resize', onResize)

  app = pixi
  board = view
  hostEl.appendChild(pixi.canvas)

  // resizeTo only listens for window resize. Observe the host so a
  // layout change that does not resize the window still updates the canvas.
  resizeObserver = new ResizeObserver(() => {
    pixi.queueResize()
  })
  resizeObserver.observe(hostEl)
  const footer = hostEl.parentElement?.querySelector('footer')
  if (footer) resizeObserver.observe(footer)
  emit('ready')
})

onBeforeUnmount(() => {
  disposed = true
  board?.cancel()
  resizeObserver?.disconnect()
  resizeObserver = null

  if (!app) return

  if (onIdle) {
    app.ticker.remove(onIdle)
    onIdle = null
  }

  if (onResize) {
    app.renderer.off('resize', onResize)
    onResize = null
  }

  app.destroy(
    { removeView: true, releaseGlobalResources: true },
    { children: true },
  )
  app = null
  board = null
})
</script>

<template>
  <div ref="host" class="game-canvas" />
</template>

<style scoped>
.game-canvas {
  flex: 1;
  min-height: 0;
  width: 100%;
}

.game-canvas :deep(canvas) {
  display: block;
}
</style>
