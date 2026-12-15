export const effectNames = ['click', 'spin', 'land', 'cascade', 'scatter', 'bonus', 'retrigger', 'finish', 'maxWin', 'collect'] as const
export type SoundEffect = (typeof effectNames)[number]

export const effectSampleRate = 22_050
const steps = [0, 2, 4, 7, 9, 12]
const durations: Record<SoundEffect, number> = {
  click: 0.06, spin: 0.24, land: 0.13, cascade: 0.48, scatter: 0.65,
  bonus: 1.25, retrigger: 0.85, finish: 1.35, maxWin: 2.1, collect: 0.45,
}

/** Original, deterministic PCM effects. Audio randomness never touches the game RNG. */
export function synthesizeEffect(effect: SoundEffect, step = 0): Float32Array {
  const rate = effectSampleRate
  const samples = new Float32Array(Math.ceil(durations[effect] * rate))
  const level = Math.max(0, Math.min(steps.length - 1, Math.floor(step)))
  const pitch = 2 ** (steps[level]! / 12)

  function tone(at: number, duration: number, frequency: number, volume: number, bell = true, slide = 1) {
    let phase = 0
    const offset = Math.round(at * rate)
    const length = Math.min(Math.ceil(duration * rate), samples.length - offset)
    for (let i = 0; i < length; i++) {
      const progress = i / length
      phase += 2 * Math.PI * frequency * (1 + (slide - 1) * progress) / rate
      const attack = Math.min(1, i / (rate * 0.004))
      const release = Math.min(1, (length - 1 - i) / (rate * 0.02))
      const envelope = attack * release * Math.exp(-progress * (bell ? 5 : 3))
      const wave = bell
        ? Math.sin(phase) + 0.3 * Math.sin(phase * 2.003) * Math.exp(-progress * 5) + 0.1 * Math.sin(phase * 4.01) * Math.exp(-progress * 10)
        : Math.sin(phase) - Math.sin(phase * 3) / 9 + Math.sin(phase * 5) / 25
      samples[offset + i]! += wave * envelope * volume
    }
  }

  function snow(at: number, duration: number, volume: number, cutoff = 0.15) {
    let seed = 0x6d2b79f5
    let filtered = 0
    const offset = Math.round(at * rate)
    const length = Math.min(Math.ceil(duration * rate), samples.length - offset)
    for (let i = 0; i < length; i++) {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      const progress = i / length
      filtered += (((seed >>> 0) / 0x80000000 - 1) - filtered) * cutoff
      samples[offset + i]! += filtered * Math.sin(Math.PI * progress) ** 2 * volume
    }
  }

  function chime(notes: number[], spacing: number, volume = 0.17, at = 0, duration = 0.5) {
    notes.forEach((note, index) => tone(at + index * spacing, duration, note, volume))
  }

  switch (effect) {
    case 'click':
      tone(0, 0.045, 880, 0.09, false, 0.75)
      break
    case 'spin':
      tone(0, 0.18, 196, 0.045, false, 0.8)
      tone(0.025, 0.16, 293.66, 0.018, false, 0.9)
      snow(0.01, 0.14, 0.055, 0.025)
      break
    case 'land':
      tone(0, 0.1, 180, 0.17, false, 0.6)
      tone(0.008, 0.08, 1174.66, 0.06)
      snow(0, 0.045, 0.16, 0.35)
      break
    case 'cascade':
      chime([587.33 * pitch, 880 * pitch, 1174.66 * pitch], 0.055, 0.14, 0, 0.35)
      break
    case 'scatter':
      tone(0, 0.62, 587.33 * pitch, 0.24)
      if (level >= 3) chime([293.66, 369.99, 440], 0.02, 0.09)
      break
    case 'bonus':
      chime([587.33, 739.99, 880, 1174.66], 0.13, 0.2, 0, 0.65)
      chime([293.66, 369.99, 440], 0, 0.08, 0.35, 0.85)
      snow(0.15, 0.55, 0.1, 0.08)
      break
    case 'retrigger':
      chime([739.99, 880, 1174.66, 1479.98], 0.08, 0.16)
      break
    case 'finish':
      for (let i = 0; i < 10; i++) {
        tone(i * 0.075, 0.16, [1174.66, 1479.98, 1760][i % 3]!, 0.07 + i * 0.005)
      }
      chime([587.33, 739.99, 880, 1174.66], 0.025, 0.14, 0.72, 0.58)
      break
    case 'maxWin':
      chime([293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66], 0.12, 0.2, 0, 0.7)
      chime([293.66, 440, 587.33], 0, 0.13, 0.85, 1.15)
      chime([1174.66, 1479.98, 1760, 2349.32], 0.1, 0.11, 1.1, 0.65)
      snow(0.3, 0.8, 0.14, 0.08)
      break
    case 'collect':
      chime([1174.66, 880, 587.33], 0.04, 0.14, 0, 0.35)
      break
  }

  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  if (peak > 0.8) {
    for (let i = 0; i < samples.length; i++) samples[i]! *= 0.8 / peak
  }
  return samples
}
