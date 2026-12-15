import { effectSampleRate, synthesizeEffect, type SoundEffect } from './effects'

const preferenceKey = 'snowbonanza-sound'
const volume = 0.45

export function readSoundEnabled(): boolean {
  try {
    return localStorage.getItem(preferenceKey) !== 'off'
  } catch {
    return true
  }
}

/** One lazy audio context per game. Sound must never delay or interrupt gameplay. */
export function createGameAudio(initiallyEnabled: boolean) {
  let enabled = initiallyEnabled
  let disposed = false
  let context: AudioContext | undefined
  let master: GainNode | undefined
  let resuming = false
  const buffers = new Map<string, AudioBuffer>()
  type Voice = { source: AudioBufferSourceNode; gain: GainNode; effect: SoundEffect; retiring?: boolean }
  const voices = new Set<Voice>()

  function release(voice: Voice, fade = false) {
    if (fade && context?.state === 'running') {
      if (voice.retiring) return
      voice.retiring = true
      const now = context.currentTime
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now)
      voice.gain.gain.linearRampToValueAtTime(0, now + 0.012)
      voice.source.stop(now + 0.015)
    } else {
      voices.delete(voice)
      voice.source.onended = null
      try { voice.source.stop() } catch { /* The source may have failed to start. */ }
      voice.source.disconnect()
      voice.gain.disconnect()
    }
  }

  function stop(fade = false) {
    for (const voice of [...voices]) release(voice, fade)
  }

  function resume() {
    if (context && context.state !== 'running' && context.state !== 'closed' && !resuming) {
      resuming = true
      void context.resume().then(() => {
        if (disposed || !enabled || document.hidden) {
          stop()
          if (context?.state === 'running') void context.suspend().catch(() => {})
        }
      }).catch(() => { /* An audio permission failure does not affect the game. */ })
        .finally(() => { resuming = false })
    }
  }

  /** Called directly from a pointer, keyboard, or click gesture. */
  function unlock() {
    if (disposed || !enabled || document.hidden) return
    try {
      if (!context) {
        const Audio = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Audio) return
        context = new Audio({ latencyHint: 'interactive' })
        master = context.createGain()
        master.gain.value = volume
        const limiter = context.createDynamicsCompressor()
        limiter.threshold.value = -12
        limiter.knee.value = 12
        limiter.ratio.value = 4
        limiter.attack.value = 0.003
        limiter.release.value = 0.15
        master.connect(limiter)
        limiter.connect(context.destination)
      }
      resume()
    } catch {
      // Unsupported or unavailable audio leaves the game playable.
    }
  }

  function play(effect: SoundEffect, step = 0) {
    if (disposed || !enabled || document.hidden || !context || !master || context.state !== 'running') return
    let pendingVoice: Voice | undefined
    try {
      // Replace repeated cues, rather than stacking them during rapid cascades or turbo.
      for (const voice of [...voices]) {
        if (voice.retiring) continue
        const newSpin = effect === 'spin' && ['spin', 'land', 'cascade'].includes(voice.effect)
        if (voice.effect === effect || newSpin || effect === 'collect' || effect === 'finish' || effect === 'maxWin') {
          release(voice, true)
        }
      }
      const variant = effect === 'cascade' || effect === 'scatter' ? Math.max(0, Math.min(5, Math.floor(step))) : 0
      const key = `${effect}:${variant}`
      let buffer = buffers.get(key)
      if (!buffer) {
        const samples = synthesizeEffect(effect, variant)
        buffer = context.createBuffer(1, samples.length, effectSampleRate)
        buffer.getChannelData(0).set(samples)
        buffers.set(key, buffer)
      }
      const source = context.createBufferSource()
      const gain = context.createGain()
      source.buffer = buffer
      source.connect(gain)
      gain.connect(master)
      const voice = { source, gain, effect }
      pendingVoice = voice
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        voices.delete(voice)
      }
      voices.add(voice)
      source.start()
    } catch {
      if (pendingVoice) release(pendingVoice)
      // Audio errors are isolated from the animation and balance settlement.
    }
  }

  function setEnabled(value: boolean) {
    enabled = value
    try { localStorage.setItem(preferenceKey, value ? 'on' : 'off') } catch { /* Session-only preference. */ }
    if (!value) stop(true)
    else unlock()
  }

  function visibilityChanged() {
    if (document.hidden) {
      stop()
      if (context?.state === 'running') void context.suspend().catch(() => {})
    } else if (enabled && !disposed) resume()
  }
  document.addEventListener('visibilitychange', visibilityChanged)

  function dispose() {
    if (disposed) return
    disposed = true
    document.removeEventListener('visibilitychange', visibilityChanged)
    stop()
    buffers.clear()
    if (context && context.state !== 'closed') void context.close().catch(() => {})
  }

  return { unlock, play, setEnabled, stop, dispose }
}
