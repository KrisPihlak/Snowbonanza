import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGameAudio, readSoundEnabled } from '../audio/gameAudio'
import { effectNames, effectSampleRate, synthesizeEffect } from '../audio/effects'

function audioParam() {
  return { value: 1, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }
}

function sourceNode() {
  return { buffer: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null }
}

class FakeContext {
  static instances: FakeContext[] = []
  state: AudioContextState = 'running'
  currentTime = 0
  destination = {}
  sources: ReturnType<typeof sourceNode>[] = []
  createGain = vi.fn(() => ({ gain: audioParam(), connect: vi.fn(), disconnect: vi.fn() }))
  createDynamicsCompressor = vi.fn(() => ({
    threshold: audioParam(), knee: audioParam(), ratio: audioParam(), attack: audioParam(), release: audioParam(),
    connect: vi.fn(),
  }))
  createBuffer = vi.fn((_channels: number, length: number, sampleRate: number) => ({
    getChannelData: () => new Float32Array(length), length, sampleRate,
  }))
  resume = vi.fn(async () => { this.state = 'running' })
  suspend = vi.fn(async () => { this.state = 'suspended' })
  close = vi.fn(async () => { this.state = 'closed' })
  constructor() { FakeContext.instances.push(this) }
  createBufferSource() {
    const source = sourceNode()
    this.sources.push(source)
    return source
  }
}

const engines: ReturnType<typeof createGameAudio>[] = []
function engine(enabled = true) {
  const instance = createGameAudio(enabled)
  engines.push(instance)
  return instance
}

beforeEach(() => {
  FakeContext.instances = []
  vi.stubGlobal('AudioContext', FakeContext)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  localStorage.clear()
})

afterEach(() => {
  engines.splice(0).forEach(audio => audio.dispose())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('synthesized effects', () => {
  it.each(effectNames)('%s has finite, audible, bounded samples with quiet endpoints', effect => {
    for (const step of [0, 5]) {
      const samples = synthesizeEffect(effect, step)
      expect(samples.length).toBeGreaterThan(effectSampleRate * 0.02)
      expect(samples.length).toBeLessThan(effectSampleRate * 2.2)
      let peak = 0
      let energy = 0
      let finite = true
      for (const sample of samples) {
        finite &&= Number.isFinite(sample)
        peak = Math.max(peak, Math.abs(sample))
        energy += sample * sample
      }
      expect(finite).toBe(true)
      expect(peak).toBeGreaterThan(0.03)
      expect(peak).toBeLessThanOrEqual(0.801)
      expect(Math.sqrt(energy / samples.length)).toBeGreaterThan(0.005)
      expect(Math.abs(samples[0]!)).toBeLessThan(0.001)
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.001)
    }
  })
})

describe('game audio lifecycle', () => {
  it('creates no context on load, unlocks on interaction, and caches buffers', () => {
    const audio = engine()
    audio.play('spin')
    expect(FakeContext.instances).toHaveLength(0)
    audio.unlock()
    const context = FakeContext.instances[0]!
    audio.play('spin')
    audio.play('spin')
    expect(context.sources).toHaveLength(2)
    expect(context.sources[0]!.stop).toHaveBeenCalledWith(0.015)
    expect(context.createBuffer).toHaveBeenCalledTimes(1)
    expect(context.sources[1]!.start).toHaveBeenCalledOnce()
  })

  it('persists mute, stops sound, and cannot start more effects while muted', () => {
    expect(readSoundEnabled()).toBe(true)
    const audio = engine()
    audio.unlock()
    audio.play('bonus')
    const context = FakeContext.instances[0]!
    audio.setEnabled(false)
    expect(context.sources[0]!.stop).toHaveBeenCalled()
    expect(readSoundEnabled()).toBe(false)
    audio.play('spin')
    expect(context.sources).toHaveLength(1)
    audio.setEnabled(true)
    audio.play('spin')
    expect(readSoundEnabled()).toBe(true)
    expect(context.sources).toHaveLength(2)
  })

  it('does not unlock audio when the saved setting is off', () => {
    localStorage.setItem('snowbonanza-sound', 'off')
    const audio = engine(readSoundEnabled())
    audio.unlock()
    expect(FakeContext.instances).toHaveLength(0)
  })

  it('silences active and fading effects in a hidden tab without queuing a replay', async () => {
    const audio = engine()
    audio.unlock()
    audio.play('spin')
    audio.play('spin')
    const context = FakeContext.instances[0]!
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(context.suspend).toHaveBeenCalledOnce()
    expect(context.sources.every(source => source.disconnect.mock.calls.length > 0)).toBe(true)
    audio.play('bonus')
    expect(context.sources).toHaveLength(2)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
    expect(context.resume).toHaveBeenCalledOnce()
    expect(context.sources).toHaveLength(2)
  })

  it('retries a rejected browser resume without playing missed cues later', async () => {
    const audio = engine()
    audio.unlock()
    const context = FakeContext.instances[0]!
    context.state = 'suspended'
    context.resume.mockRejectedValueOnce(new Error('Gesture required'))
    audio.unlock()
    audio.play('bonus')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(context.sources).toHaveLength(0)
    audio.unlock()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(context.state).toBe('running')
    expect(context.sources).toHaveLength(0)
    audio.play('click')
    expect(context.sources).toHaveLength(1)
  })

  it('closes on disposal, removes its listener, and ignores later calls', () => {
    const audio = engine()
    audio.unlock()
    audio.play('spin')
    const context = FakeContext.instances[0]!
    audio.dispose()
    audio.unlock()
    audio.play('bonus')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(context.close).toHaveBeenCalledOnce()
    expect(context.sources).toHaveLength(1)
    expect(context.sources[0]!.disconnect).toHaveBeenCalled()
  })

  it('remains harmless when audio or browser storage is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked') })
    expect(readSoundEnabled()).toBe(true)
    const audio = engine()
    expect(() => {
      audio.unlock()
      audio.play('spin')
      audio.setEnabled(false)
      audio.dispose()
    }).not.toThrow()
  })
})
