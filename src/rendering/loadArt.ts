import { Assets } from 'pixi.js'
import { symbolIds } from '../game/symbols'
import { symbolStyle } from './symbolStyle'

const sceneAlias = 'scene'

let ready = false
let sceneLoaded = false

export function artReady(): boolean {
  return ready
}

export function sceneReady(): boolean {
  return sceneLoaded
}

export async function loadSymbolArt(): Promise<void> {
  if (ready) return

  for (const id of symbolIds) {
    Assets.add({ alias: id, src: symbolStyle[id].src })
  }
  Assets.add({ alias: sceneAlias, src: '/scene/background.jpg?v=2' })

  await Assets.load([...symbolIds, sceneAlias])
  ready = true
  sceneLoaded = true
}
