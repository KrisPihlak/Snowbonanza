<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import GameCanvas from './components/GameCanvas.vue'
import { freeSpinsAwarded, playRound, type RoundResult } from './game/bonus'
import { createRandom, createSymbolSource, type SymbolSource } from './game/random'
import { betLevels, createSession, settle, stepBet, type Session } from './game/session'
import { fillGrid, finalGrid, scatterCells, type Cascade } from './game/spin'

const props = defineProps<{
  /** Test seam. The opening grid uses its own random source. */
  source?: SymbolSource
}>()

const canvas = useTemplateRef('canvas')
const session = ref(createSession())
const lastWin = ref(0)
const autoMode = ref<'off' | 'auto' | 'turbo'>('off')
const phase = ref<'idle' | 'spinning' | 'feature'>('idle')
const autoGapMs = 1000
let autoTimer: ReturnType<typeof setTimeout> | undefined
const multiplier = ref(1)
const symbols = props.source ?? createSymbolSource(createRandom())
const opening = createSymbolSource(createRandom())

const stake = ref<Session | null>(null)
const shownWin = ref(0)
const pendingRound = ref<RoundResult | null>(null)
const feature = ref<{ index: number; announced: number } | null>(null)
const notice = ref<Notice | null>(null)
const scatterFind = ref<number | null>(null)
const winPop = ref<{ id: number; win: number; multiplier: number } | null>(null)
const finaleShown = ref(0)
let winSerial = 0
let finaleTimer: ReturnType<typeof setInterval> | undefined

const flakes = Array.from({ length: 36 }, (_, id) => {
  const hero = id % 8 === 0
  const size = hero ? 11 + (id % 3) * 3 : 3 + (id % 4)
  return {
    id,
    style: {
      left: `${(id * 47) % 100}%`,
      width: `${size}px`,
      height: `${size}px`,
      animationDuration: `${hero ? 16 : 11 + (id % 8) * 1.3}s`,
      animationDelay: `${-(id % 14) * 0.85}s`,
      opacity: `${hero ? 0.55 : 0.28 + (id % 5) * 0.1}`,
    },
  }
})

interface Notice {
  kind: 'start' | 'more' | 'collect'
  kicker: string
  title: string
  detail: string
  action: string
}

const freeSpinsLeft = computed(() => {
  if (!feature.value) return 0
  return feature.value.announced - feature.value.index
})

const canSpin = computed(() => {
  if (autoMode.value !== 'off' || notice.value || phase.value === 'spinning') return false
  if (phase.value === 'feature') return true
  return session.value.balance >= session.value.bet
})

const betsOpen = computed(() => autoMode.value === 'off' && phase.value === 'idle')
const canLowerBet = computed(() => betsOpen.value && session.value.bet !== betLevels[0])
const canRaiseBet = computed(
  () => betsOpen.value && session.value.bet !== betLevels[betLevels.length - 1],
)

function credits(value: number) {
  return value.toLocaleString('en-US')
}

function showOpeningGrid() {
  canvas.value?.showGrid(fillGrid(opening))
}

function changeBet(direction: -1 | 1) {
  if (phase.value !== 'idle') return
  session.value = stepBet(session.value, direction)
}

function clearAutoTimer() {
  if (autoTimer === undefined) return
  clearTimeout(autoTimer)
  autoTimer = undefined
}

function setAutoMode(mode: 'auto' | 'turbo') {
  const broke = phase.value === 'idle' && session.value.balance < session.value.bet
  if (autoMode.value === 'off' && broke) return
  if (autoMode.value === mode) {
    autoMode.value = 'off'
    clearAutoTimer()
    return
  }
  autoMode.value = mode
  clearAutoTimer()
  if (notice.value?.kind === 'collect') {
    dismissNotice()
    return
  }
  if (notice.value) notice.value = null
  continueAuto(true)
}

/**
 * Turbo starts the next spin immediately. Auto waits so the last result can be read.
 * The first spin after pressing the button does not wait.
 */
function continueAuto(immediate = false) {
  if (
    autoMode.value === 'off' ||
    phase.value === 'spinning' ||
    notice.value ||
    scatterFind.value !== null
  ) {
    return
  }
  if (phase.value !== 'feature' && phase.value !== 'idle') return
  if (phase.value === 'idle' && session.value.balance < session.value.bet) {
    autoMode.value = 'off'
    clearAutoTimer()
    return
  }
  if (autoMode.value === 'turbo' || immediate) {
    void onSpin()
    return
  }
  clearAutoTimer()
  autoTimer = setTimeout(() => {
    autoTimer = undefined
    if (autoMode.value === 'off' || phase.value === 'spinning' || notice.value) return
    void onSpin()
  }, autoGapMs)
}

function stopFinale() {
  if (finaleTimer === undefined) return
  clearInterval(finaleTimer)
  finaleTimer = undefined
}

/** Count the bonus total up so the ending reads as a payoff, not a form. */
function startFinale(total: number) {
  stopFinale()
  finaleShown.value = 0
  if (total <= 0) return
  const started = performance.now()
  const duration = 900
  finaleTimer = setInterval(() => {
    const t = Math.min(1, (performance.now() - started) / duration)
    const eased = 1 - (1 - t) ** 3
    finaleShown.value = Math.round(total * eased)
    if (t >= 1) stopFinale()
  }, 30)
}

onBeforeUnmount(() => {
  clearAutoTimer()
  stopFinale()
})

function showCascade(cascade: Cascade) {
  const before = stake.value
  if (!before || cascade.win <= 0) return
  shownWin.value += cascade.win
  lastWin.value = shownWin.value
  multiplier.value = cascade.multiplier
  winSerial += 1
  winPop.value = { id: winSerial, win: cascade.win, multiplier: cascade.multiplier }
  session.value = { ...before, balance: before.balance - before.bet + shownWin.value }
}

/** Count the auroras on the settled grid before telling the player what they won. */
async function presentScatters(cells: ReturnType<typeof scatterCells>) {
  if (!canvas.value) return
  winPop.value = null
  await canvas.value.revealScatters(cells, (found) => {
    scatterFind.value = found
  })
  scatterFind.value = null
}

function dismissNotice() {
  const current = notice.value
  if (!current) return
  clearAutoTimer()
  stopFinale()
  notice.value = null
  if (current.kind === 'collect') finishFeature()
}

async function onSpin() {
  if (notice.value || phase.value === 'spinning' || !canvas.value) return
  if (phase.value === 'feature') {
    await playFreeSpin()
    return
  }
  if (session.value.balance < session.value.bet) return

  phase.value = 'spinning'
  winPop.value = null
  lastWin.value = 0
  multiplier.value = 1
  const before = session.value
  stake.value = before
  shownWin.value = 0
  session.value = { ...before, balance: before.balance - before.bet }

  try {
    const round = playRound(symbols, before.bet)
    await canvas.value.playSpin(round.base, showCascade)
    if (round.freeSpins.length === 0) {
      session.value = settle(before, round)
      lastWin.value = round.totalWin
      stake.value = null
      phase.value = 'idle'
      continueAuto()
      return
    }

    pendingRound.value = round
    await presentScatters(scatterCells(finalGrid(round.base)))
    feature.value = { index: 0, announced: freeSpinsAwarded(round.base.scatterCount) }
    phase.value = 'feature'
    const openingMultiplier = round.freeSpins[0]?.multiplierStart ?? 1
    multiplier.value = openingMultiplier
    if (autoMode.value !== 'off') {
      continueAuto()
      return
    }
    notice.value = {
      kind: 'start',
      kicker: 'Bonus',
      title: `${feature.value.announced} free spins`,
      detail: `Starts at ${openingMultiplier}× and climbs. Press Free spin for each one.`,
      action: 'Start',
    }
  } catch (error) {
    recover(before)
    throw error
  }
}

async function playFreeSpin() {
  const round = pendingRound.value
  const current = feature.value
  const before = stake.value
  if (!round || !current || !before || !canvas.value) return

  const spin = round.freeSpins[current.index]
  if (spin === undefined) {
    if (autoMode.value !== 'off') finishFeature()
    else offerCollect(round)
    return
  }

  phase.value = 'spinning'
  winPop.value = null
  multiplier.value = spin.multiplierStart
  current.index += 1

  try {
    await canvas.value.playSpin(spin, showCascade)
  } catch (error) {
    recover(before)
    throw error
  }

  const extra = freeSpinsAwarded(spin.scatterCount)
  if (extra > 0) {
    const next = Math.min(round.freeSpins.length, current.announced + extra)
    const gained = next - current.announced
    if (gained > 0) {
      await presentScatters(scatterCells(finalGrid(spin)))
      current.announced = next
      phase.value = 'feature'
      if (autoMode.value !== 'off') {
        continueAuto()
        return
      }
      notice.value = {
        kind: 'more',
        kicker: 'Bonus',
        title: `+${gained} free spins`,
        detail: `${current.announced - current.index} left`,
        action: 'Continue',
      }
      return
    }
  }

  if (current.index >= current.announced) {
    if (autoMode.value !== 'off') finishFeature()
    else offerCollect(round)
    return
  }

  phase.value = 'feature'
  continueAuto()
}

function offerCollect(round: RoundResult) {
  notice.value = {
    kind: 'collect',
    kicker: 'Bonus complete',
    title: 'Free spins complete',
    detail: `Win ${credits(round.totalWin)}`,
    action: 'Collect',
  }
  phase.value = 'feature'
  startFinale(round.totalWin)
  if (autoMode.value === 'off') return
  clearAutoTimer()
  autoTimer = setTimeout(() => {
    autoTimer = undefined
    if (notice.value?.kind === 'collect') dismissNotice()
  }, 1600)
}

function finishFeature() {
  const before = stake.value
  const round = pendingRound.value
  if (before && round) {
    session.value = settle(before, round)
    lastWin.value = round.totalWin
  }
  clearFeature()
  continueAuto()
}

function recover(before: Session) {
  session.value = settle(before, { bet: before.bet, totalWin: shownWin.value })
  lastWin.value = shownWin.value
  autoMode.value = 'off'
  clearAutoTimer()
  clearFeature()
}

function clearFeature() {
  pendingRound.value = null
  feature.value = null
  notice.value = null
  scatterFind.value = null
  stake.value = null
  multiplier.value = 1
  phase.value = 'idle'
}
</script>

<template>
  <div class="app">
    <div class="stage">
      <GameCanvas ref="canvas" @ready="showOpeningGrid" />
      <div class="drift" aria-hidden="true">
        <i v-for="flake in flakes" :key="flake.id" class="flake" :style="flake.style" />
      </div>
      <div
        v-if="winPop && !notice && scatterFind === null"
        :key="winPop.id"
        class="win-pop"
        data-testid="win-pop"
      >
        <p v-if="winPop.multiplier > 1" class="win-mult" data-testid="win-multiplier">
          ×{{ winPop.multiplier }}
        </p>
        <p class="win-amount">+{{ credits(winPop.win) }}</p>
      </div>
      <div
        v-if="scatterFind !== null"
        :key="scatterFind"
        class="scatter-find"
        data-testid="scatter-find"
        aria-live="polite"
      >
        <p class="scatter-num">{{ scatterFind }}</p>
        <p v-if="freeSpinsAwarded(scatterFind) > 0" class="scatter-lock">Bonus</p>
      </div>
      <footer class="hud">
        <p class="readout" data-testid="balance" aria-live="polite">
          Credit <strong>{{ credits(session.balance) }}</strong>
        </p>
        <p class="readout" data-testid="win" aria-live="polite">
          Win <strong :key="lastWin">{{ credits(lastWin) }}</strong>
        </p>
        <p v-if="feature" class="readout" data-testid="free-spins">
          Free spins <strong>{{ freeSpinsLeft }} left</strong>
        </p>
        <p v-if="feature" class="readout" data-testid="multiplier">
          Multiplier <strong>{{ multiplier }}×</strong>
        </p>
        <div class="bet">
          <button type="button" data-testid="bet-down" :disabled="!canLowerBet" @click="changeBet(-1)">
            −
          </button>
          <p class="readout" data-testid="bet">
            Bet <strong>{{ credits(session.bet) }}</strong>
          </p>
          <button type="button" data-testid="bet-up" :disabled="!canRaiseBet" @click="changeBet(1)">
            +
          </button>
        </div>
        <div class="play">
          <div class="speeds" role="group" aria-label="Autoplay speed">
            <button
              type="button"
              class="speed"
              :class="{ 'speed-auto': autoMode === 'auto' }"
              data-testid="auto-spin"
              :aria-pressed="autoMode === 'auto'"
              @click="setAutoMode('auto')"
            >
              Auto
            </button>
            <button
              type="button"
              class="speed"
              :class="{ 'speed-turbo': autoMode === 'turbo' }"
              data-testid="turbo-spin"
              :aria-pressed="autoMode === 'turbo'"
              @click="setAutoMode('turbo')"
            >
              Turbo
            </button>
          </div>
          <button
            type="button"
            class="spin"
            :class="{ 'spin-free': feature && !notice }"
            data-testid="spin"
            :disabled="!canSpin"
            @click="onSpin"
          >
            {{ feature && !notice ? 'Free spin' : 'Spin' }}
          </button>
        </div>
      </footer>
      <div
        v-if="notice"
        class="notice"
        :class="{ 'notice-finale': notice.kind === 'collect' }"
        data-testid="feature-notice"
        role="dialog"
        aria-modal="true"
      >
        <div v-if="notice.kind === 'collect'" class="finale-burst" aria-hidden="true" />
        <div class="notice-card" :class="{ 'finale-card': notice.kind === 'collect' }">
          <p class="notice-kicker">{{ notice.kicker }}</p>
          <h2>{{ notice.title }}</h2>
          <p v-if="notice.kind === 'collect' && multiplier > 1" class="finale-mult">
            {{ multiplier }}×
          </p>
          <p v-if="notice.kind === 'collect'" class="finale-win">{{ credits(finaleShown) }}</p>
          <p class="notice-detail">{{ notice.detail }}</p>
          <button type="button" class="spin" data-testid="feature-continue" @click="dismissNotice">
            {{ notice.action }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
html,
body,
#app {
  margin: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #07111e;
  color: #e7f2fb;
  font-family: Outfit, 'Segoe UI', sans-serif;
}
</style>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.stage {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.win-pop {
  position: absolute;
  top: 30%;
  left: 50%;
  z-index: 2;
  margin: 0;
  text-align: center;
  pointer-events: none;
  transform: translate(-50%, -50%);
  animation: win-pop 0.45s ease-out;
}

.win-mult,
.win-amount {
  margin: 0;
}

.win-mult {
  color: #bff6ff;
  font-family: Cinzel, Georgia, serif;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-shadow: 0 0 18px rgba(126, 231, 255, 0.95);
}

.win-amount {
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 72px;
  font-weight: 900;
  letter-spacing: 0.03em;
  -webkit-text-stroke: 6px #12315f;
  paint-order: stroke fill;
  text-shadow:
    0 0 18px rgba(255, 214, 120, 0.9),
    0 10px 24px rgba(0, 0, 0, 0.35);
}

.scatter-find {
  position: absolute;
  top: 46%;
  left: 50%;
  z-index: 2;
  text-align: center;
  pointer-events: none;
  transform: translate(-50%, -50%);
}

.scatter-num,
.scatter-lock {
  margin: 0;
}

.scatter-num {
  color: #f7e8ff;
  font-family: Cinzel, Georgia, serif;
  font-size: 96px;
  font-weight: 900;
  line-height: 0.9;
  -webkit-text-stroke: 7px #3a1570;
  paint-order: stroke fill;
  text-shadow: 0 0 28px rgba(196, 120, 255, 0.95);
  animation: scatter-num 0.28s ease-out;
}

.scatter-lock {
  margin-top: 4px;
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 26px;
  font-weight: 900;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  text-shadow: 0 0 16px rgba(255, 213, 106, 0.8);
}

.notice {
  position: absolute;
  inset: 0 0 120px;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(4, 10, 20, 0.55);
}

.notice-card {
  width: min(440px, calc(100% - 32px));
  padding: 32px 28px 28px;
  text-align: center;
  background:
    radial-gradient(120% 80% at 50% 0%, rgba(120, 196, 230, 0.28), transparent 46%),
    linear-gradient(180deg, rgba(16, 40, 68, 0.96), rgba(5, 14, 28, 0.96));
  border: 1px solid rgba(226, 246, 255, 0.72);
  border-radius: 28px;
  box-shadow:
    0 0 0 6px rgba(90, 170, 210, 0.18),
    0 0 48px rgba(90, 190, 230, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.notice-kicker,
.notice-detail {
  margin: 0;
}

.notice-kicker {
  color: #b7e7ff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.28em;
  text-transform: uppercase;
}

.notice-card h2 {
  margin: 8px 0 10px;
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 40px;
  font-weight: 900;
  text-shadow: 0 0 18px rgba(255, 210, 110, 0.35);
}

.notice-detail {
  color: #d5e4f2;
  font-size: 16px;
  line-height: 1.4;
}

.notice-card .spin {
  margin-top: 18px;
}

.notice-finale {
  background:
    radial-gradient(circle at 50% 46%, rgba(255, 214, 120, 0.34), transparent 28%),
    rgba(4, 10, 24, 0.66);
}

.finale-burst {
  position: absolute;
  width: 560px;
  height: 560px;
  border-radius: 50%;
  background: repeating-conic-gradient(
    from 0deg,
    rgba(255, 226, 150, 0.55) 0deg 8deg,
    transparent 8deg 24deg
  );
  filter: blur(1px);
  animation: finale-spin 14s linear infinite;
  pointer-events: none;
}

.finale-card {
  position: relative;
  z-index: 1;
  animation: finale-in 0.55s cubic-bezier(0.16, 0.84, 0.28, 1);
  border-color: rgba(255, 228, 160, 0.85);
  box-shadow:
    0 0 0 6px rgba(240, 190, 80, 0.16),
    0 0 64px rgba(255, 196, 90, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.finale-card h2 {
  font-size: 30px;
}

.finale-mult,
.finale-win {
  margin: 0;
  font-family: Cinzel, Georgia, serif;
  font-weight: 900;
}

.finale-mult {
  color: #bff6ff;
  font-size: 28px;
  letter-spacing: 0.08em;
  text-shadow: 0 0 18px rgba(126, 231, 255, 0.95);
}

.finale-win {
  color: #ffe7a8;
  font-size: 76px;
  line-height: 1;
  letter-spacing: 0.03em;
  -webkit-text-stroke: 6px #12315f;
  paint-order: stroke fill;
  text-shadow: 0 0 22px rgba(255, 214, 120, 0.85);
  animation: finale-amount 0.7s cubic-bezier(0.16, 0.84, 0.28, 1);
}

.finale-card .notice-detail {
  margin-top: 6px;
  color: rgba(255, 236, 190, 0.8);
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.drift {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
}

.flake {
  position: absolute;
  top: -8%;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 8px rgba(255, 255, 255, 0.85);
  animation-name: fall;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

.hud {
  position: absolute;
  bottom: 16px;
  left: 50%;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px 16px;
  width: max-content;
  max-width: calc(100% - 24px);
  padding: 10px 14px 10px 16px;
  border: 1px solid rgba(226, 246, 255, 0.55);
  border-radius: 28px;
  background: linear-gradient(180deg, rgba(22, 48, 74, 0.72), rgba(6, 14, 28, 0.78));
  box-shadow:
    0 16px 40px rgba(0, 0, 0, 0.35),
    0 0 0 5px rgba(120, 190, 220, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.32);
  backdrop-filter: blur(16px);
  transform: translateX(-50%);
}

.readout {
  margin: 0;
  min-width: 6.5rem;
  padding: 6px 14px 7px;
  border: 1px solid rgba(186, 224, 255, 0.22);
  border-radius: 16px;
  background: linear-gradient(180deg, rgba(16, 36, 62, 0.35), rgba(5, 14, 28, 0.55));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.14),
    0 8px 18px rgba(0, 0, 0, 0.22);
  color: rgba(190, 220, 240, 0.78);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.readout strong {
  display: block;
  margin-top: 1px;
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-shadow: 0 0 12px rgba(255, 206, 110, 0.28);
  text-transform: none;
  animation: credit-pop 0.3s ease-out;
}

.bet {
  display: flex;
  align-items: center;
  gap: 8px;
}

button {
  border: 0;
  border-radius: 8px;
  background: #243140;
  color: #e8eef5;
  font: inherit;
  cursor: pointer;
}

button:disabled {
  cursor: default;
  opacity: 0.4;
}

.bet button {
  width: 34px;
  height: 34px;
  border: 1px solid rgba(190, 230, 255, 0.35);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f7fdff, #7ec8ea 55%, #2e6f99);
  color: #082033;
  font-size: 18px;
  font-weight: 800;
  box-shadow: inset 0 1px 0 #fff, 0 4px 10px rgba(0, 0, 0, 0.25);
}

.play {
  display: flex;
  align-items: center;
  gap: 10px;
}

.speeds {
  display: flex;
  padding: 3px;
  border: 1px solid rgba(190, 224, 255, 0.28);
  border-radius: 999px;
  background: rgba(6, 16, 32, 0.55);
  box-shadow: inset 0 0 12px rgba(120, 190, 230, 0.12);
}

.speed {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  background: transparent;
  color: rgba(214, 232, 248, 0.62);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.speed::before {
  content: '↻';
  font-size: 13px;
  letter-spacing: 0;
  line-height: 1;
}

.speed:last-child::before {
  content: '»';
  font-size: 14px;
}

.speed-auto {
  background: linear-gradient(180deg, #fff6d4, #e7b44c);
  color: #3a2a08;
  box-shadow: 0 0 12px rgba(255, 210, 120, 0.45);
}

.speed-turbo {
  background: linear-gradient(180deg, #ffe4cc, #ff9a45);
  color: #3a1c08;
  box-shadow: 0 0 12px rgba(255, 150, 70, 0.5);
}

.spin {
  position: relative;
  min-width: 138px;
  height: 52px;
  padding: 0 28px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.75);
  border-radius: 999px;
  background: linear-gradient(180deg, #f8feff 0%, #b7f1ff 38%, #3ec8f0 100%);
  color: #06263a;
  box-shadow:
    0 0 0 4px rgba(90, 180, 220, 0.22),
    0 10px 24px rgba(40, 160, 210, 0.35),
    inset 0 1px 0 #fff;
  font-family: Cinzel, Georgia, serif;
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.spin::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 32%, rgba(255, 255, 255, 0.75) 50%, transparent 68%);
  transform: translateX(-130%);
  animation: sheen 3.2s ease-in-out infinite;
}

.spin-free {
  background: linear-gradient(180deg, #fff8df 0%, #ffe08a 42%, #f0b43a 100%);
  color: #3a2a08;
  box-shadow:
    0 0 0 4px rgba(240, 190, 80, 0.22),
    0 10px 24px rgba(210, 150, 40, 0.3),
    inset 0 1px 0 #fff;
}

@keyframes scatter-num {
  from {
    transform: scale(0.55);
  }

  to {
    transform: scale(1);
  }
}

@keyframes win-pop {
  0% {
    opacity: 0;
    transform: translate(-50%, -20%) scale(0.6);
  }

  55% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.08);
  }

  100% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

@keyframes finale-spin {
  to {
    transform: rotate(1turn);
  }
}

@keyframes finale-in {
  from {
    opacity: 0;
    transform: scale(0.82) translateY(18px);
  }

  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@keyframes finale-amount {
  0% {
    opacity: 0;
    transform: scale(0.6);
  }

  70% {
    transform: scale(1.08);
  }

  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes fall {
  0% {
    transform: translate3d(0, 0, 0);
  }

  100% {
    transform: translate3d(18px, 115vh, 0);
  }
}

@keyframes sheen {
  0%,
  58% {
    transform: translateX(-130%);
  }

  100% {
    transform: translateX(130%);
  }
}

@keyframes credit-pop {
  from {
    transform: scale(1.18);
  }

  to {
    transform: scale(1);
  }
}
</style>
