<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import GameCanvas from './components/GameCanvas.vue'
import { createGameAudio, readSoundEnabled } from './audio/gameAudio'
import { freeSpinsAwarded, maxFreeSpins, maxWinMultiplier, playRound, type RoundResult } from './game/bonus'
import { minimumClusterSize } from './game/clusters'
import { gridSize } from './game/grid'
import { createRandom, createSymbolSource, type SymbolSource } from './game/random'
import {
  bestPlayerWins,
  clearToken,
  filterTopWins,
  readBalance,
  readPlayerName,
  readToken,
  readTopWins,
  rememberWin,
  saveBalance,
  savePlayerName,
  saveToken,
  saveTopWins,
  type TopWin,
} from './game/player'
import {
  creditMessageLimit,
  enterAccount,
  probeAccount,
  pushAccountBalance,
  requestCredits,
  resumeAccount,
  validAccountCode,
  validAccountName,
  type AccountSession,
} from './game/account'
import { betLevels, createSession, deposit, eurosToCents, formatEuros, settle, stepBet, type Session } from './game/session'
import { publishedSample } from './game/publishedSample'
import { fetchPlayerWins, fetchTopWins, submitTopWin } from './game/sharedWins'
import { fillGrid, finalGrid, scatterCells, type Cascade } from './game/spin'
import {
  clusterWin,
  payingSymbolIds,
  payoutHundredths,
  symbolIds,
  symbolTier,
  symbolWeight,
  type SymbolId,
} from './game/symbols'
import { symbolStyle } from './rendering/symbolStyle'
import { locale, locales, setLocale, t } from './i18n'

const props = defineProps<{
  /** Test seam. The opening grid uses its own random source. */
  source?: SymbolSource
}>()

const canvas = useTemplateRef('canvas')
const soundEnabled = ref(readSoundEnabled())
const audio = createGameAudio(soundEnabled.value)
let cascadeSoundStep = 0

function toggleSound() {
  soundEnabled.value = !soundEnabled.value
  audio.setEnabled(soundEnabled.value)
  if (soundEnabled.value) audio.play('click')
}

function onControlClick(event: MouseEvent) {
  audio.unlock()
  const button = event.target instanceof Element ? event.target.closest('button') : null
  if (!button || button.disabled || ['sound-toggle', 'spin', 'feature-continue'].includes(button.dataset.testid ?? '')) return
  audio.play('click')
}

const session = ref(createSession(readBalance()))
const accountToken = ref(readToken())

const accountSynced = ref(false)
const accountCredits = ref(0)
const creditRequestPending = ref(false)
const creditRequestBusy = ref(false)
const creditMessage = ref('')
let knownCredits = 0
let balanceVersion = 0
let balanceSync: Promise<void> = Promise.resolve()
let accountRefreshing = false

watch(
  () => session.value.balance,
  (balance) => {
    balanceVersion++
    saveBalance(balance)
    if (accountToken.value && accountSynced.value) {
      const token = accountToken.value
      const credits = accountCredits.value
      // Save in order, carrying only the grants already reflected in this balance snapshot.
      balanceSync = balanceSync.then(async () => {
        const result = await pushAccountBalance(token, balance, credits)
        if (result.status === 'ok' && token === accountToken.value) {
          knownCredits = Math.max(knownCredits, result.session.credits)
          creditRequestPending.value = result.session.creditRequestPending
          applyIssuedCredits()
        }
      })
    }
  },
  { flush: 'sync' },
)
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
const guideOpen = ref(false)
const guideTab = ref<'paytable' | 'rules' | 'controls'>('paytable')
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
  count?: number
  multiplier?: number
  left?: number
  win?: number
}

const freeSpinsLeft = computed(() => {
  if (!feature.value) return 0
  return feature.value.announced - feature.value.index
})

const playerName = ref(readPlayerName())
const topWins = ref<TopWin[]>(readTopWins())
const boardRows = ref<TopWin[]>([])
const playerRows = ref<TopWin[]>([])
const boardBet = ref('all')
const winsTab = ref<'wins' | 'players'>('wins')
const winsTabs = useTemplateRef('winsTabs')
const accountGate = ref<'checking' | 'local' | 'server'>('checking')
const accountReady = ref(false)
const depositOpen = ref(readPlayerName() !== '' && readBalance() === 0)
const winsOpen = ref(false)
const nameDraft = ref('')
const codeDraft = ref('')
const depositDraft = ref('')
const bankError = ref('')
let creditPoll: ReturnType<typeof setInterval> | undefined

watch(
  () => depositOpen.value && creditRequestPending.value && Boolean(accountToken.value),
  (waiting) => {
    clearInterval(creditPoll)
    if (waiting) creditPoll = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshAccount()
    }, 10_000)
  },
)
onBeforeUnmount(() => clearInterval(creditPoll))

const needsName = computed(() => playerName.value.trim() === '')
const needsAccount = computed(() => accountReady.value && accountGate.value === 'server' && accountToken.value === '')
const signingIn = computed(() => !accountReady.value || needsAccount.value)

const canSpin = computed(() => {
  if (
    signingIn.value ||
    needsName.value ||
    depositOpen.value ||
    winsOpen.value ||
    autoMode.value !== 'off' ||
    notice.value ||
    guideOpen.value ||
    phase.value === 'spinning'
  ) {
    return false
  }
  if (phase.value === 'feature') return true
  return session.value.balance >= session.value.bet
})

const panelsClear = computed(
  () =>
    !signingIn.value &&
    !needsName.value &&
    !depositOpen.value &&
    autoMode.value === 'off' &&
    !notice.value &&
    scatterFind.value === null &&
    phase.value !== 'spinning',
)

const canOpenGuide = computed(() => panelsClear.value && !winsOpen.value)
const canOpenWins = computed(() => panelsClear.value && !guideOpen.value)
const belowMinimumBet = computed(() => session.value.balance < betLevels[0])
const canDeposit = computed(() =>
  panelsClear.value && !winsOpen.value && !guideOpen.value && phase.value === 'idle' &&
  (accountGate.value !== 'server' || belowMinimumBet.value),
)

watch([phase, notice], applyIssuedCredits, { flush: 'post' })

function applyIssuedCredits() {
  // Round settlement uses its opening balance; apply incoming grants after it finishes.
  if (phase.value !== 'idle' || notice.value) return
  const added = knownCredits - accountCredits.value
  if (added <= 0) return
  accountSynced.value = false
  accountCredits.value = knownCredits
  session.value = { ...session.value, balance: session.value.balance + added }
  accountSynced.value = true
  creditRequestPending.value = false
  depositOpen.value = false
}

const lowSymbols = payingSymbolIds.filter((id) => symbolTier(id) === 'low')
const highSymbols = payingSymbolIds.filter((id) => symbolTier(id) === 'high')
const premiumSymbols = payingSymbolIds.filter((id) => symbolTier(id) === 'premium')
const maxCluster = gridSize.columns * gridSize.rows

function payLines(symbol: SymbolId, bet: number) {
  const lines: { count: string; amount: string }[] = []
  let count = minimumClusterSize
  while (count <= maxCluster) {
    const hundredths = payoutHundredths(symbol, count)
    if (hundredths <= 0) {
      count += 1
      continue
    }
    let end = count
    while (end < maxCluster && payoutHundredths(symbol, end + 1) === hundredths) end += 1
    const countLabel = end >= maxCluster ? `${count}+` : end === count ? `${count}` : `${count}–${end}`
    lines.push({ count: countLabel, amount: money(clusterWin(symbol, count, bet)) })
    count = end + 1
  }
  return lines
}

const lowPays = computed(() => payLines('L1', session.value.bet))
const highPays = computed(() => payLines('H1', session.value.bet))
const premiumPays = computed(() => payLines('P1', session.value.bet))
const featureLook = ref(false)
const hitMaxWin = ref(false)
let featureLookTimer: ReturnType<typeof setTimeout> | undefined

watch(feature, (value) => {
  canvas.value?.setFeature(value !== null)
  if (value) {
    if (featureLookTimer !== undefined) clearTimeout(featureLookTimer)
    featureLook.value = true
    return
  }
  if (!featureLook.value) return
  featureLookTimer = setTimeout(() => {
    featureLook.value = false
  }, 700)
})
const scatterAwards = [4, 5, 6].map((count) => ({
  count: count === 6 ? '6+' : String(count),
  spins: freeSpinsAwarded(count),
}))

function openGuide() {
  if (!canOpenGuide.value) return
  guideTab.value = 'paytable'
  guideOpen.value = true
}

function closeGuide() {
  guideOpen.value = false
}

const betsOpen = computed(() => autoMode.value === 'off' && phase.value === 'idle')
const canLowerBet = computed(() => betsOpen.value && session.value.bet !== betLevels[0])
const canRaiseBet = computed(
  () => betsOpen.value && session.value.bet !== betLevels[betLevels.length - 1],
)

function credits(value: number) {
  return value.toLocaleString('en-US')
}

function money(cents: number) {
  return formatEuros(cents)
}

function winMultiplier(entry: TopWin) {
  return `${(entry.win / entry.bet).toLocaleString(locale.value, { maximumFractionDigits: 2 })}×`
}

function percent(rate: number) {
  return `${(rate * 100).toFixed(1)}%`
}

const weightTotal = symbolIds.reduce((sum, id) => sum + symbolWeight[id], 0)

function symbolShare(id: SymbolId) {
  return percent(symbolWeight[id] / weightTotal)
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
  // The feature result stays up until Collect, even if autoplay is switched on.
  if (notice.value?.kind === 'collect') return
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
    offerDepositIfBroke()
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
  audio.dispose()
  clearAutoTimer()
  stopFinale()
  if (featureLookTimer !== undefined) clearTimeout(featureLookTimer)
  document.removeEventListener('visibilitychange', onAccountVisible)
  window.removeEventListener('pageshow', onAccountVisible)
})

function showCascade(cascade: Cascade) {
  const before = stake.value
  if (!before || cascade.win <= 0) return
  const room = before.bet * maxWinMultiplier - shownWin.value
  if (room <= 0) {
    hitMaxWin.value = true
    return
  }
  const paid = Math.min(cascade.win, room)
  shownWin.value += paid
  if (paid < cascade.win) hitMaxWin.value = true
  lastWin.value = shownWin.value
  multiplier.value = cascade.multiplier
  winSerial += 1
  winPop.value = { id: winSerial, win: paid, multiplier: cascade.multiplier }
  audio.play('cascade', cascadeSoundStep++)
  session.value = { ...before, balance: before.balance - before.bet + shownWin.value }
}

/** Count the auroras on the settled grid before telling the player what they won. */
async function presentScatters(cells: ReturnType<typeof scatterCells>) {
  if (!canvas.value) return
  winPop.value = null
  await canvas.value.revealScatters(cells, (found) => {
    scatterFind.value = found
    audio.play('scatter', found - 1)
  })
  scatterFind.value = null
}

function dismissNotice() {
  const current = notice.value
  if (!current) return
  clearAutoTimer()
  stopFinale()
  notice.value = null
  if (current.kind === 'collect') {
    audio.play('collect')
    finishFeature()
  } else audio.play('click')
}

async function onSpin() {
  if (notice.value || guideOpen.value || phase.value === 'spinning' || !canvas.value) return
  if (phase.value === 'feature') {
    await playFreeSpin()
    return
  }
  if (session.value.balance < session.value.bet) return

  cascadeSoundStep = 0
  audio.play('spin')
  phase.value = 'spinning'
  winPop.value = null
  hitMaxWin.value = false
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
      noteWin(round.totalWin, round.bet)
      stake.value = null
      phase.value = 'idle'
      if (round.maxWin) audio.play('maxWin')
      continueAuto()
      offerDepositIfBroke()
      return
    }

    pendingRound.value = round
    await presentScatters(scatterCells(finalGrid(round.base)))
    audio.play('bonus')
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
      count: feature.value.announced,
      multiplier: openingMultiplier,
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
    offerCollect(round)
    return
  }

  phase.value = 'spinning'
  cascadeSoundStep = 0
  audio.play('spin')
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
      audio.play('retrigger')
      current.announced = next
      phase.value = 'feature'
      if (autoMode.value !== 'off') {
        continueAuto()
        return
      }
      notice.value = {
        kind: 'more',
        count: gained,
        left: current.announced - current.index,
      }
      return
    }
  }

  if (current.index >= current.announced) {
    offerCollect(round)
    return
  }

  phase.value = 'feature'
  continueAuto()
}

const noticeKicker = computed(() => {
  if (notice.value?.kind === 'collect' && hitMaxWin.value) return t('notice.maxWinKicker')
  if (notice.value?.kind === 'collect') return t('notice.collectKicker')
  return t('notice.bonus')
})

const noticeTitle = computed(() => {
  const current = notice.value
  if (!current) return ''
  if (current.kind === 'start') return t('notice.startTitle', { count: current.count ?? 0 })
  if (current.kind === 'more') return t('notice.moreTitle', { count: current.count ?? 0 })
  if (hitMaxWin.value) return t('notice.maxWinTitle')
  return t('notice.collectTitle')
})

const noticeDetail = computed(() => {
  const current = notice.value
  if (!current) return ''
  if (current.kind === 'start') {
    return t('notice.startDetail', { multiplier: current.multiplier ?? 1 })
  }
  if (current.kind === 'more') return t('notice.moreDetail', { count: current.left ?? 0 })
  return t('notice.collectDetail', { amount: money(current.win ?? 0) })
})

const noticeAction = computed(() => {
  if (notice.value?.kind === 'start') return t('notice.start')
  if (notice.value?.kind === 'more') return t('notice.more')
  return t('notice.collect')
})

function offerCollect(round: RoundResult) {
  if (round.maxWin) hitMaxWin.value = true
  notice.value = {
    kind: 'collect',
    win: round.totalWin,
  }
  phase.value = 'feature'
  clearAutoTimer()
  if (round.totalWin > 0) audio.play(hitMaxWin.value ? 'maxWin' : 'finish')
  startFinale(round.totalWin)
}

function finishFeature() {
  const before = stake.value
  const round = pendingRound.value
  if (before && round) {
    session.value = settle(before, round)
    lastWin.value = round.totalWin
    noteWin(round.totalWin, round.bet)
  }
  clearFeature()
  continueAuto()
  offerDepositIfBroke()
}

async function noteWin(win: number, bet: number) {
  const entry = { name: playerName.value, win, bet }
  const shared = await submitTopWin(entry)
  const next = shared ?? rememberWin(topWins.value, entry)
  topWins.value = next
  saveTopWins(next)
}

function offerDepositIfBroke() {
  if (signingIn.value || needsName.value || notice.value || phase.value !== 'idle') return
  const needsMoney = accountGate.value === 'server' ? belowMinimumBet.value : session.value.balance < session.value.bet
  if (needsMoney) depositOpen.value = true
}

function applyAccount(next: AccountSession) {
  accountSynced.value = false
  accountCredits.value = next.credits
  knownCredits = next.credits
  creditRequestPending.value = next.creditRequestPending
  accountToken.value = next.token
  saveToken(next.token)
  playerName.value = next.name
  savePlayerName(next.name)
  session.value = { ...session.value, balance: next.balance }
  depositOpen.value = belowMinimumBet.value
  bankError.value = ''
  codeDraft.value = ''
  accountSynced.value = true
}

async function refreshAccount() {
  if (accountRefreshing || !accountToken.value || phase.value !== 'idle' || notice.value) return
  accountRefreshing = true
  try {
    await balanceSync
    if (phase.value !== 'idle' || notice.value) return
    const token = accountToken.value
    const version = balanceVersion
    const result = await resumeAccount(token)
    if (token !== accountToken.value) return
    if (result.status === 'ok') {
      knownCredits = Math.max(knownCredits, result.session.credits)
      if (version === balanceVersion && phase.value === 'idle' && !notice.value) applyAccount(result.session)
      else applyIssuedCredits()
    } else if (result.status === 'rejected') {
      accountToken.value = ''
      clearToken()
      accountSynced.value = true
    }
  } finally {
    accountRefreshing = false
  }
}

async function requestMoreCredits() {
  if (creditRequestBusy.value || creditRequestPending.value || !belowMinimumBet.value || creditMessage.value.length > creditMessageLimit) return
  creditRequestBusy.value = true
  bankError.value = ''
  try {
    await balanceSync
    if (await requestCredits(accountToken.value, creditMessage.value)) {
      creditRequestPending.value = true
      creditMessage.value = ''
    } else bankError.value = t('bank.requestFailed')
  } finally {
    creditRequestBusy.value = false
  }
}

function accountDraft() {
  if (!validAccountName(nameDraft.value)) {
    bankError.value = t('bank.invalidName')
    return null
  }
  if (!validAccountCode(codeDraft.value)) {
    bankError.value = t('bank.invalidCode')
    return null
  }
  bankError.value = ''
  return { name: nameDraft.value.trim(), code: codeDraft.value.trim() }
}

function showAccountError(status: 'taken' | 'rejected' | 'invalid' | 'offline') {
  if (status === 'offline') {
    accountGate.value = 'local'
    accountToken.value = ''
    clearToken()
    return
  }
  if (status === 'rejected' || status === 'taken') bankError.value = t('bank.rejected')
  else bankError.value = t('bank.invalidCode')
}

async function submitAccount() {
  const draft = accountDraft()
  if (!draft) return
  const result = await enterAccount(draft.name, draft.code)
  if (result.status === 'ok') applyAccount(result.session)
  else showAccountError(result.status)
}

async function detectAccount() {
  const online = await probeAccount()
  accountGate.value = online ? 'server' : 'local'
  nameDraft.value = playerName.value
  if (accountToken.value) await refreshAccount()
  else accountSynced.value = true
  accountReady.value = true
}

function onAccountVisible() {
  if (document.visibilityState === 'hidden') return
  void refreshAccount()
}

function takenAmount(raw: string) {
  return eurosToCents(raw)
}

function submitName() {
  const name = nameDraft.value.trim()
  if (name.length < 1 || name.length > 16) {
    bankError.value = t('bank.invalidName')
    return
  }
  playerName.value = name
  savePlayerName(name)
  nameDraft.value = ''
  depositDraft.value = ''
  bankError.value = ''
  depositOpen.value = true
}

function submitDeposit() {
  const amount = takenAmount(depositDraft.value)
  if (amount === null) {
    bankError.value = t('bank.invalidAmount')
    return
  }
  session.value = deposit(session.value, amount)
  depositDraft.value = ''
  bankError.value = ''
  depositOpen.value = false
}

function closeDeposit() {
  depositOpen.value = false
  bankError.value = ''
}

function openDeposit() {
  if (!canDeposit.value) return
  bankError.value = ''
  depositOpen.value = true
  if (accountGate.value === 'server') void refreshAccount()
}

async function loadBoard() {
  const bet = boardBet.value === 'all' ? null : Number(boardBet.value)
  const shared = await fetchTopWins(bet)
  if (shared) {
    boardRows.value = shared
    if (bet === null) {
      topWins.value = shared
      saveTopWins(shared)
    }
    return
  }
  boardRows.value = filterTopWins(topWins.value, bet)
}

async function openWins() {
  if (!canOpenWins.value) return
  const [, players] = await Promise.all([loadBoard(), fetchPlayerWins()])
  playerRows.value = players ?? bestPlayerWins(topWins.value)
  winsOpen.value = true
}

function closeWins() {
  winsOpen.value = false
}

function navigateWinsTabs(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  winsTab.value = event.key === 'Home' ? 'wins'
    : event.key === 'End' ? 'players'
    : winsTab.value === 'wins' ? 'players' : 'wins'
  winsTabs.value?.querySelector<HTMLButtonElement>(`#wins-tab-${winsTab.value}`)?.focus()
}

function recover(before: Session) {
  audio.stop()
  session.value = settle(before, { bet: before.bet, totalWin: shownWin.value })
  lastWin.value = shownWin.value
  autoMode.value = 'off'
  clearAutoTimer()
  clearFeature()
}

function clearFeature() {
  pendingRound.value = null
  feature.value = null
  hitMaxWin.value = false
  notice.value = null
  scatterFind.value = null
  stake.value = null
  multiplier.value = 1
  phase.value = 'idle'
}

onMounted(() => {
  void detectAccount()
  document.addEventListener('visibilitychange', onAccountVisible)
  window.addEventListener('pageshow', onAccountVisible)
})
</script>

<template>
  <div
    class="app"
    :class="{ 'feature-on': featureLook, 'feature-out': featureLook && !feature }"
    @pointerdown.capture="audio.unlock"
    @keydown.capture="audio.unlock"
    @click.capture="onControlClick"
  >
    <div class="stage">
      <div v-if="featureLook" class="feature-sky" data-testid="feature-sky" aria-hidden="true"></div>
      <button
        type="button"
        v-show="!guideOpen"
        class="guide-open"
        data-testid="guide-open"
        :disabled="!canOpenGuide"
        @click="openGuide"
      >
        i
      </button>
      <button
        type="button"
        v-show="!guideOpen && !winsOpen"
        class="wins-open"
        data-testid="wins-open"
        :disabled="!canOpenWins"
        @click="openWins"
      >
        {{ t('hud.wins') }}
      </button>
      <div class="top-controls">
        <button
          type="button"
          class="sound-toggle"
          data-testid="sound-toggle"
          :class="{ 'sound-on': soundEnabled }"
          :aria-label="t('hud.sound')"
          :aria-pressed="soundEnabled"
          :title="t(soundEnabled ? 'hud.mute' : 'hud.unmute')"
          @click="toggleSound"
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M11 4 5 9H2v6h3l6 5Z" />
            <template v-if="soundEnabled">
              <path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" />
            </template>
            <path v-else d="m16 9 5 6m0-6-5 6" />
          </svg>
        </button>
        <div class="langs" role="group" :aria-label="t('hud.language')">
          <button
            v-for="code in locales"
            :key="code"
            type="button"
            class="lang"
            :class="{ 'lang-on': locale === code }"
            :data-testid="`locale-${code}`"
            :aria-pressed="locale === code"
            @click="setLocale(code)"
          >
            {{ code }}
          </button>
        </div>
      </div>
      <GameCanvas ref="canvas" @ready="showOpeningGrid" @land="audio.play('land')" />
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
        <p class="win-amount">+{{ money(winPop.win) }}</p>
      </div>
      <div
        v-if="scatterFind !== null"
        :key="scatterFind"
        class="scatter-find"
        data-testid="scatter-find"
        aria-live="polite"
      >
        <p class="scatter-num">{{ scatterFind }}</p>
        <p v-if="freeSpinsAwarded(scatterFind) > 0" class="scatter-lock">{{ t('scatter.bonus') }}</p>
      </div>
      <footer class="hud">
        <p class="readout" data-testid="balance" aria-live="polite">
          {{ t('hud.balance') }} <strong>{{ money(session.balance) }}</strong>
        </p>
        <button
          type="button"
          class="deposit"
          data-testid="deposit-open"
          :disabled="!canDeposit"
          @click="openDeposit"
        >
          {{ t(accountGate === 'server' ? 'bank.requestButton' : 'hud.deposit') }}
        </button>
        <p class="readout" data-testid="win" aria-live="polite">
          {{ t('hud.win') }} <strong :key="lastWin">{{ money(lastWin) }}</strong>
        </p>
        <p v-if="feature" class="readout" data-testid="free-spins">
          {{ t('hud.freeSpins') }} <strong>{{ t('hud.left', { count: freeSpinsLeft }) }}</strong>
        </p>
        <p v-if="feature" class="readout" data-testid="multiplier">
          {{ t('hud.multiplier') }} <strong>{{ multiplier }}×</strong>
        </p>
        <div class="bet">
          <button type="button" data-testid="bet-down" :disabled="!canLowerBet" @click="changeBet(-1)">
            −
          </button>
          <p class="readout" data-testid="bet">
            {{ t('hud.bet') }} <strong>{{ money(session.bet) }}</strong>
          </p>
          <button type="button" data-testid="bet-up" :disabled="!canRaiseBet" @click="changeBet(1)">
            +
          </button>
        </div>
        <div class="play">
          <div class="speeds" role="group" :aria-label="t('hud.autoplay')">
            <button
              type="button"
              class="speed"
              :class="{ 'speed-auto': autoMode === 'auto' }"
              data-testid="auto-spin"
              :aria-pressed="autoMode === 'auto'"
              @click="setAutoMode('auto')"
            >
            {{ t('hud.auto') }}
          </button>
          <button
            type="button"
            class="speed"
            :class="{ 'speed-turbo': autoMode === 'turbo' }"
            data-testid="turbo-spin"
            :aria-pressed="autoMode === 'turbo'"
            @click="setAutoMode('turbo')"
          >
            {{ t('hud.turbo') }}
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
            {{ feature && !notice ? t('hud.freeSpin') : t('hud.spin') }}
          </button>
        </div>
      </footer>
      <div
        v-if="notice"
        class="notice"
        :class="{
          'notice-finale': notice.kind === 'collect',
          'notice-max': notice.kind === 'collect' && hitMaxWin,
        }"
        data-testid="feature-notice"
        role="dialog"
        aria-modal="true"
      >
        <div v-if="notice.kind === 'collect'" class="finale-burst" aria-hidden="true" />
        <div class="notice-card" :class="{ 'finale-card': notice.kind === 'collect' }">
          <p class="notice-kicker">{{ noticeKicker }}</p>
          <h2>{{ noticeTitle }}</h2>
          <p v-if="notice.kind === 'collect' && multiplier > 1" class="finale-mult">
            {{ multiplier }}×
          </p>
          <p v-if="notice.kind === 'collect'" class="finale-win">{{ money(finaleShown) }}</p>
          <p class="notice-detail">{{ noticeDetail }}</p>
          <button type="button" class="spin" data-testid="feature-continue" @click="dismissNotice">
            {{ noticeAction }}
          </button>
        </div>
      </div>
      <div
        v-if="guideOpen"
        class="guide"
        data-testid="game-guide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        @keydown.esc.window="closeGuide"
      >
        <div class="guide-sheet">
          <header class="guide-head">
            <div>
              <p class="notice-kicker">Snowbonanza</p>
              <h2 id="guide-title">{{ t('guide.title') }}</h2>
            </div>
            <button type="button" class="guide-close" data-testid="guide-close" @click="closeGuide">
              {{ t('guide.close') }}
            </button>
          </header>
          <div class="guide-tabs" role="tablist" :aria-label="t('guide.sections')">
            <button
              type="button"
              role="tab"
              data-testid="guide-tab-paytable"
              :aria-selected="guideTab === 'paytable'"
              :class="{ 'guide-tab-on': guideTab === 'paytable' }"
              @click="guideTab = 'paytable'"
            >
              {{ t('guide.paytable') }}
            </button>
            <button
              type="button"
              role="tab"
              data-testid="guide-tab-rules"
              :aria-selected="guideTab === 'rules'"
              :class="{ 'guide-tab-on': guideTab === 'rules' }"
              @click="guideTab = 'rules'"
            >
              {{ t('guide.rules') }}
            </button>
            <button
              type="button"
              role="tab"
              data-testid="guide-tab-controls"
              :aria-selected="guideTab === 'controls'"
              :class="{ 'guide-tab-on': guideTab === 'controls' }"
              @click="guideTab = 'controls'"
            >
              {{ t('guide.controls') }}
            </button>
          </div>
          <div class="guide-body">
            <section v-if="guideTab === 'paytable'" class="guide-section">
              <p class="guide-note">{{ t('guide.paysFor', { bet: money(session.bet) }) }}</p>
              <article class="pay-group">
                <div class="pay-icons">
                  <figure v-for="id in lowSymbols" :key="id">
                    <img :src="symbolStyle[id].src" :alt="t(`symbols.${id}`)" />
                    <figcaption>{{ t(`symbols.${id}`) }}</figcaption>
                  </figure>
                </div>
                <table>
                  <tbody>
                    <tr v-for="line in lowPays" :key="line.count">
                      <th scope="row">{{ line.count }}</th>
                      <td>{{ line.amount }}</td>
                    </tr>
                  </tbody>
                </table>
              </article>
              <article class="pay-group">
                <div class="pay-icons">
                  <figure v-for="id in highSymbols" :key="id">
                    <img :src="symbolStyle[id].src" :alt="t(`symbols.${id}`)" />
                    <figcaption>{{ t(`symbols.${id}`) }}</figcaption>
                  </figure>
                </div>
                <table>
                  <tbody>
                    <tr v-for="line in highPays" :key="line.count">
                      <th scope="row">{{ line.count }}</th>
                      <td>{{ line.amount }}</td>
                    </tr>
                  </tbody>
                </table>
              </article>
              <article class="pay-group pay-premium">
                <div class="pay-icons">
                  <figure v-for="id in premiumSymbols" :key="id">
                    <img :src="symbolStyle[id].src" :alt="t(`symbols.${id}`)" />
                    <figcaption>{{ t(`symbols.${id}`) }}</figcaption>
                  </figure>
                </div>
                <table>
                  <tbody>
                    <tr v-for="line in premiumPays" :key="line.count">
                      <th scope="row">{{ line.count }}</th>
                      <td>{{ line.amount }}</td>
                    </tr>
                  </tbody>
                </table>
              </article>
              <article class="pay-group pay-scatter">
                <div class="pay-icons">
                  <figure>
                    <img :src="symbolStyle.S.src" :alt="t('symbols.S')" />
                    <figcaption>{{ t('symbols.S') }}</figcaption>
                  </figure>
                </div>
                <div>
                  <p>{{ t('guide.aurora') }}</p>
                  <table>
                    <tbody>
                      <tr v-for="award in scatterAwards" :key="award.count">
                        <th scope="row">{{ award.count }}</th>
                        <td>{{ t('guide.freeSpinsCount', { count: award.spins }) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </article>
            </section>
            <section v-else-if="guideTab === 'rules'" class="guide-section">
              <h3>{{ t('guide.clusters') }}</h3>
              <p>
                {{
                  t('guide.clustersBody', {
                    columns: gridSize.columns,
                    rows: gridSize.rows,
                    minimum: minimumClusterSize,
                  })
                }}
              </p>
              <h3>{{ t('guide.tumbles') }}</h3>
              <p>{{ t('guide.tumblesBody') }}</p>
              <h3>{{ t('guide.freeSpins') }}</h3>
              <p>{{ t('guide.freeSpinsBody', { max: maxFreeSpins }) }}</p>
              <p>{{ t('guide.multiplierBody') }}</p>
              <h3>{{ t('guide.credits') }}</h3>
              <p>
                {{
                  t('guide.creditsBody', {
                    bets: betLevels.map((level) => money(level)).join(', '),
                  })
                }}
              </p>
              <h3>{{ t('guide.sample') }}</h3>
              <p>
                {{
                  t('guide.sampleBody', {
                    rounds: credits(publishedSample.rounds),
                    seeds: publishedSample.seeds,
                    perSeed: credits(publishedSample.roundsPerSeed),
                    bet: money(publishedSample.bet),
                    rtp: percent(publishedSample.averageReturn),
                    low: percent(publishedSample.lowestReturn),
                    high: percent(publishedSample.highestReturn),
                    hit: percent(publishedSample.hitFrequency),
                    payout: publishedSample.averageWinningMultiplier.toFixed(1),
                    bonus: Math.round(1 / publishedSample.bonusFrequency),
                    volatility: publishedSample.volatility.toFixed(1),
                    max: credits(Math.round(publishedSample.maxWinMultiplier)),
                  })
                }}
              </p>
              <h3>{{ t('guide.odds') }}</h3>
              <p>
                {{
                  t('guide.oddsBody', {
                    total: weightTotal,
                    low: symbolShare('L1'),
                    high: symbolShare('H1'),
                    premium: symbolShare('P1'),
                    scatter: symbolShare('S'),
                  })
                }}
              </p>
            </section>
            <section v-else class="guide-section">
              <h3>{{ t('guide.spin') }}</h3>
              <p>{{ t('guide.spinBody') }}</p>
              <h3>{{ t('guide.bet') }}</h3>
              <p>{{ t('guide.betBody') }}</p>
              <h3>{{ t('guide.autoTurbo') }}</h3>
              <p>{{ t('guide.autoBody') }}</p>
              <h3>{{ t('guide.collect') }}</h3>
              <p>{{ t('guide.collectBody') }}</p>
            </section>
          </div>
        </div>
      </div>
      <div
        v-if="winsOpen"
        class="guide wins-dialog"
        data-testid="leaderboard"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wins-title"
        @keydown.esc="closeWins"
      >
        <div class="guide-sheet">
          <header class="guide-head">
            <div>
              <p class="notice-kicker">{{ playerName }}</p>
              <h2 id="wins-title">{{ t(winsTab === 'wins' ? 'bank.boardTitle' : 'bank.playersTitle') }}</h2>
            </div>
            <button type="button" class="guide-close" data-testid="wins-close" @click="closeWins">
              {{ t('bank.close') }}
            </button>
          </header>
          <div
            ref="winsTabs"
            class="guide-tabs"
            role="tablist"
            :aria-label="t('hud.wins')"
            @keydown="navigateWinsTabs"
          >
            <button
              v-for="tab in (['wins', 'players'] as const)"
              :id="`wins-tab-${tab}`"
              :key="tab"
              type="button"
              role="tab"
              :data-testid="`wins-tab-${tab}`"
              :aria-selected="winsTab === tab"
              :aria-controls="`wins-panel-${tab}`"
              :tabindex="winsTab === tab ? 0 : -1"
              :class="{ 'guide-tab-on': winsTab === tab }"
              @click="winsTab = tab"
            >
              {{ t(tab === 'wins' ? 'bank.boardTitle' : 'bank.playersTitle') }}
            </button>
          </div>
          <div
            :id="`wins-panel-${winsTab}`"
            :key="winsTab"
            class="guide-body"
            role="tabpanel"
            :aria-labelledby="`wins-tab-${winsTab}`"
            tabindex="0"
          >
            <template v-if="winsTab === 'wins'">
              <p class="guide-note">{{ t('bank.winsHint') }}</p>
              <label class="bank-field board-filter">
                {{ t('bank.filter') }}
                <select data-testid="leaderboard-bet" v-model="boardBet" @change="loadBoard">
                  <option value="all">{{ t('bank.allBets') }}</option>
                  <option v-for="level in betLevels" :key="level" :value="String(level)">
                    {{ money(level) }}
                  </option>
                </select>
              </label>
              <p v-if="boardRows.length === 0" class="guide-note">{{ t('bank.empty') }}</p>
              <table v-else class="wins-table top-wins-table" data-testid="top-wins-table">
                <thead>
                  <tr>
                    <th scope="col">{{ t('bank.player') }}</th>
                    <th scope="col">{{ t('bank.win') }}</th>
                    <th scope="col">{{ t('bank.bet') }}</th>
                    <th scope="col" aria-sort="descending">{{ t('bank.multiplier') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="entry in boardRows"
                    :key="entry.bet"
                    :class="{ 'win-max': entry.bet > 0 && entry.win >= entry.bet * maxWinMultiplier }"
                  >
                    <td>{{ entry.name }}</td>
                    <td>{{ money(entry.win) }}</td>
                    <td>{{ money(entry.bet) }}</td>
                    <td>{{ winMultiplier(entry) }}</td>
                  </tr>
                </tbody>
              </table>
            </template>
            <section v-else data-testid="player-leaderboard">
              <p class="guide-note">{{ t('bank.playersHint') }}</p>
              <p v-if="playerRows.length === 0" class="guide-note">{{ t('bank.empty') }}</p>
              <table v-else class="wins-table">
                <thead>
                  <tr>
                    <th>{{ t('bank.player') }}</th>
                    <th>{{ t('bank.biggestWin') }}</th>
                    <th>{{ t('bank.bet') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="entry in playerRows"
                    :key="entry.name"
                    :class="{ 'win-max': entry.bet > 0 && entry.win >= entry.bet * maxWinMultiplier }"
                  >
                    <td>{{ entry.name }}</td>
                    <td>{{ money(entry.win) }}</td>
                    <td>{{ money(entry.bet) }}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
        </div>
      </div>
      <div v-if="needsAccount" class="notice bank" data-testid="bank">
        <form class="notice-card" @submit.prevent="submitAccount">
          <p class="notice-kicker">Snowbonanza</p>
          <h2>{{ t('bank.accountTitle') }}</h2>
          <label class="bank-field">
            {{ t('bank.nameLabel') }}
            <input v-model="nameDraft" data-testid="player-name" maxlength="16" autocomplete="nickname" />
          </label>
          <label class="bank-field">
            {{ t('bank.codeLabel') }}
            <input
              v-model="codeDraft"
              data-testid="account-code"
              type="password"
              maxlength="32"
              autocomplete="off"
            />
          </label>
          <p class="notice-detail">{{ t('bank.accountHint') }}</p>
          <p v-if="bankError" class="bank-error" data-testid="bank-error">{{ bankError }}</p>
          <button type="submit" class="spin" data-testid="account-continue">{{ t('bank.continue') }}</button>
          <p class="notice-detail">{{ t('bank.dailyHint') }}</p>
        </form>
      </div>
      <div v-else-if="needsName" class="notice bank" data-testid="bank">
        <form class="notice-card" @submit.prevent="submitName">
          <p class="notice-kicker">Snowbonanza</p>
          <h2>{{ t('bank.nameTitle') }}</h2>
          <label class="bank-field">
            {{ t('bank.nameLabel') }}
            <input
              v-model="nameDraft"
              data-testid="player-name"
              maxlength="16"
              autocomplete="nickname"
            />
          </label>
          <p v-if="bankError" class="bank-error" data-testid="bank-error">{{ bankError }}</p>
          <button type="submit" class="spin" data-testid="bank-submit">
            {{ t('bank.continue') }}
          </button>
        </form>
      </div>
      <div v-else-if="accountReady && depositOpen" class="notice bank" data-testid="bank">
        <div v-if="accountGate === 'server'" class="notice-card credit-request-card" data-testid="credit-request">
          <p class="notice-kicker">Snowbonanza</p>
          <h2>{{ t('bank.playMoney') }}</h2>
          <p class="notice-detail">{{ t('bank.dailyHint') }}</p>
          <p class="notice-detail">{{ t(creditRequestPending ? 'bank.requestPending' : 'bank.requestHint') }}</p>
          <label v-if="!creditRequestPending" class="bank-field" for="credit-message">
            {{ t('bank.requestMessage') }}
            <textarea
              id="credit-message"
              v-model="creditMessage"
              data-testid="credit-message"
              :maxlength="creditMessageLimit"
              :disabled="creditRequestBusy"
              rows="3"
              aria-describedby="credit-message-count"
            ></textarea>
            <span id="credit-message-count" class="message-count">{{ creditMessage.length }}/{{ creditMessageLimit }}</span>
          </label>
          <p v-if="bankError" class="bank-error">{{ bankError }}</p>
          <button
            v-if="!creditRequestPending"
            type="button"
            class="spin"
            data-testid="request-credits"
            :disabled="creditRequestBusy || !belowMinimumBet || creditMessage.length > creditMessageLimit"
            @click="requestMoreCredits"
          >
            {{ t(creditRequestBusy ? 'bank.requestSending' : 'bank.requestButton') }}
          </button>
          <button type="button" class="bank-close" data-testid="deposit-close" @click="closeDeposit">
            {{ t('bank.close') }}
          </button>
        </div>
        <form v-else class="notice-card" @submit.prevent="submitDeposit">
          <p class="notice-kicker">Snowbonanza</p>
          <h2>{{ session.balance === 0 ? t('bank.depositTitle') : t('bank.addTitle') }}</h2>
          <label class="bank-field">
            {{ t('bank.depositLabel') }}
            <input v-model="depositDraft" data-testid="deposit-amount" inputmode="decimal" />
          </label>
          <p class="notice-detail">{{ t('bank.depositHint') }}</p>
          <p v-if="bankError" class="bank-error" data-testid="bank-error">{{ bankError }}</p>
          <button type="submit" class="spin" data-testid="bank-submit">
            {{ session.balance === 0 ? t('bank.enter') : t('bank.add') }}
          </button>
          <button type="button" class="bank-close" data-testid="deposit-close" @click="closeDeposit">
            {{ t('bank.close') }}
          </button>
        </form>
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

.feature-on {
  background: #14081f;
}

.feature-sky {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background:
    radial-gradient(ellipse at 50% -10%, rgba(120, 255, 196, 0.42), transparent 46%),
    radial-gradient(ellipse at 12% 80%, rgba(150, 70, 255, 0.38), transparent 42%),
    radial-gradient(ellipse at 88% 72%, rgba(255, 196, 80, 0.28), transparent 36%),
    linear-gradient(180deg, rgba(48, 12, 82, 0.28), rgba(6, 10, 28, 0.05) 42%, rgba(28, 8, 48, 0.34));
  animation: feature-in 700ms ease;
}

.feature-out .feature-sky {
  animation: feature-out 700ms ease forwards;
}

.feature-sky::before,
.feature-sky::after {
  content: '';
  position: absolute;
  width: 18px;
  height: 18px;
  border: 2px solid rgba(255, 236, 170, 0.8);
  transform: rotate(45deg);
  box-shadow: 0 0 18px rgba(160, 255, 220, 0.8);
}

.feature-sky::before {
  top: 18%;
  left: 12%;
}

.feature-sky::after {
  right: 14%;
  bottom: 28%;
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

.notice-max .notice-card {
  background:
    radial-gradient(120% 80% at 50% 0%, rgba(255, 214, 90, 0.45), transparent 48%),
    linear-gradient(180deg, rgba(72, 36, 8, 0.97), rgba(18, 8, 28, 0.97));
  border-color: rgba(255, 220, 120, 0.9);
  box-shadow:
    0 0 0 6px rgba(255, 190, 60, 0.22),
    0 0 64px rgba(255, 196, 70, 0.55);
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

@keyframes feature-in {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes feature-out {
  from {
    opacity: 1;
  }

  to {
    opacity: 0;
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

.top-controls {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 9;
  display: flex;
  align-items: center;
  gap: 8px;
}

.sound-toggle {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid rgba(226, 246, 255, 0.45);
  border-radius: 50%;
  background: linear-gradient(180deg, rgba(22, 48, 74, 0.88), rgba(6, 14, 28, 0.9));
  color: rgba(214, 232, 248, 0.7);
}

.sound-toggle.sound-on {
  color: #ffe7a8;
  border-color: rgba(255, 228, 160, 0.7);
}

.sound-toggle:focus-visible {
  outline: 2px solid #7ee7ff;
  outline-offset: 3px;
}

.langs {
  display: flex;
  padding: 3px;
  border: 1px solid rgba(226, 246, 255, 0.45);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(22, 48, 74, 0.78), rgba(6, 14, 28, 0.82));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
}

.lang {
  height: 28px;
  padding: 0 9px;
  border-radius: 999px;
  background: transparent;
  color: rgba(214, 232, 248, 0.7);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.lang-on {
  background: linear-gradient(180deg, #fff6d4, #e7b44c);
  color: #3a2a08;
}

.wins-open {
  position: absolute;
  top: 16px;
  left: 60px;
  z-index: 4;
  height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(226, 246, 255, 0.55);
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(22, 48, 74, 0.78), rgba(6, 14, 28, 0.82));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
  color: #e7f6ff;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.deposit {
  height: 32px;
  padding: 0 12px;
  border: 1px solid rgba(255, 228, 160, 0.7);
  border-radius: 999px;
  background: linear-gradient(180deg, #fff6d4, #e7b44c);
  color: #3a2a08;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.bank {
  z-index: 8;
}

.bank-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
  color: rgba(214, 232, 248, 0.8);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-align: left;
  text-transform: uppercase;
}

.board-filter {
  margin-top: 0;
  margin-bottom: 16px;
}

.bank-field input,
.bank-field select,
.bank-field textarea {
  height: 44px;
  width: 100%;
  box-sizing: border-box;
  padding: 0 14px;
  border: 1px solid rgba(186, 224, 255, 0.45);
  border-radius: 14px;
  background: rgba(5, 14, 28, 0.65);
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 22px;
  letter-spacing: 0.04em;
  text-transform: none;
}

.bank-field textarea {
  height: auto;
  min-height: 84px;
  padding: 10px 14px;
  resize: vertical;
  font: inherit;
  font-size: 16px;
  line-height: 1.4;
  letter-spacing: normal;
}

.message-count {
  text-align: right;
  letter-spacing: normal;
}

.credit-request-card {
  box-sizing: border-box;
  max-height: calc(100% - 24px);
  overflow-y: auto;
}

.bank-error {
  margin: 10px 0 0;
  color: #ffb4b4;
  font-size: 14px;
}

.bank-close {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 8px;
  background: transparent;
  color: rgba(214, 232, 248, 0.75);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.wins-table {
  width: 100%;
  border-collapse: collapse;
}

.wins-dialog {
  position: fixed;
  box-sizing: border-box;
  padding-top: max(12px, env(safe-area-inset-top));
  padding-bottom: max(12px, env(safe-area-inset-bottom));
}

.wins-dialog .guide-head,
.wins-dialog .guide-tabs {
  flex-shrink: 0;
}

.wins-dialog .guide-body {
  min-height: 0;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.wins-dialog .wins-table {
  table-layout: fixed;
}

.wins-dialog .top-wins-table {
  min-width: 480px;
}

.top-wins-table td:not(:first-child) {
  white-space: nowrap;
}

.wins-dialog .wins-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: #10243b;
}

.wins-dialog .wins-table td {
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}

.wins-dialog .wins-table th:last-child {
  width: 22%;
}

.wins-dialog .guide-tabs button {
  height: auto;
  min-height: 36px;
  padding: 6px 10px;
  letter-spacing: 0.04em;
}

@media (max-width: 480px) {
  .wins-dialog {
    padding-right: 10px;
    padding-left: 10px;
  }

  .wins-dialog .guide-head {
    padding: 14px 12px 8px;
    gap: 8px;
  }

  .wins-dialog .guide-head h2 {
    font-size: 22px;
  }

  .wins-dialog .guide-body {
    padding-right: 10px;
    padding-left: 10px;
  }

  .wins-dialog .wins-table th,
  .wins-dialog .wins-table td {
    padding: 10px 4px;
  }

  .wins-dialog .wins-table td {
    font-size: 14px;
  }

  .wins-dialog .wins-table th {
    font-size: 10px;
    letter-spacing: 0.04em;
  }
}

.wins-table th,
.wins-table td {
  padding: 10px 8px;
  border-bottom: 1px solid rgba(186, 224, 255, 0.16);
  text-align: left;
}

.wins-table th {
  color: rgba(190, 220, 240, 0.7);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.wins-table td {
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 18px;
}

.win-max td {
  background: rgba(255, 196, 70, 0.14);
  color: #fff1c2;
}

.win-max td:first-child::after {
  content: 'MAX';
  margin-left: 8px;
  color: #3a2a08;
  background: linear-gradient(180deg, #fff6d4, #e7b44c);
  border-radius: 999px;
  padding: 2px 6px;
  font-family: Outfit, 'Segoe UI', sans-serif;
  font-size: 10px;
  letter-spacing: 0.12em;
}

.guide-open {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 4;
  width: 36px;
  height: 36px;
  border: 1px solid rgba(226, 246, 255, 0.55);
  border-radius: 50%;
  background: linear-gradient(180deg, rgba(22, 48, 74, 0.78), rgba(6, 14, 28, 0.82));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
  color: #e7f6ff;
  font-family: Cinzel, Georgia, serif;
  font-size: 18px;
  font-style: italic;
  font-weight: 700;
}

.guide {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 16px 24px;
  background: rgba(4, 10, 22, 0.78);
}

.guide-sheet {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: 100%;
  overflow: hidden;
  border: 1px solid rgba(226, 246, 255, 0.55);
  border-radius: 28px;
  background:
    radial-gradient(120% 80% at 50% 0%, rgba(120, 196, 230, 0.22), transparent 42%),
    linear-gradient(180deg, rgba(16, 40, 68, 0.97), rgba(5, 14, 28, 0.97));
  box-shadow:
    0 0 0 6px rgba(90, 170, 210, 0.14),
    0 18px 48px rgba(0, 0, 0, 0.35);
}

.guide-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 18px 8px 22px;
}

.guide-head h2 {
  margin: 2px 0 0;
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 28px;
  font-weight: 900;
}

.guide-close {
  height: 32px;
  padding: 0 14px;
  border: 1px solid rgba(226, 246, 255, 0.4);
  border-radius: 999px;
  background: transparent;
  color: #e7f2fb;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.guide-tabs {
  display: flex;
  gap: 4px;
  margin: 8px 18px 0;
  padding: 4px;
  border-radius: 999px;
  background: rgba(6, 16, 32, 0.55);
}

.guide-tabs button {
  flex: 1;
  height: 30px;
  border-radius: 999px;
  background: transparent;
  color: rgba(214, 232, 248, 0.7);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.guide-tab-on {
  background: linear-gradient(180deg, #f8feff, #7ee7ff) !important;
  color: #06263a !important;
}

.guide-body {
  overflow: auto;
  padding: 16px 22px 22px;
}

.guide-section h3 {
  margin: 14px 0 4px;
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-size: 16px;
}

.guide-section h3:first-child {
  margin-top: 0;
}

.guide-section p,
.guide-note {
  margin: 0 0 8px;
  color: #d5e4f2;
  font-size: 15px;
  line-height: 1.45;
}

.pay-group {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px 18px;
  align-items: center;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(186, 224, 255, 0.16);
}

.pay-group:first-of-type {
  margin-top: 4px;
  padding-top: 0;
  border-top: 0;
}

.pay-icons {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.pay-icons figure {
  width: 64px;
  margin: 0;
  text-align: center;
}

.pay-icons img {
  width: 64px;
  height: 64px;
  object-fit: contain;
}

.pay-icons figcaption {
  color: rgba(214, 232, 248, 0.75);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.guide-section table {
  border-collapse: collapse;
  color: #e7f2fb;
  font-variant-numeric: tabular-nums;
}

.guide-section th,
.guide-section td {
  padding: 3px 0 3px 16px;
  text-align: right;
}

.guide-section th {
  color: rgba(190, 220, 240, 0.7);
  font-weight: 700;
}

.guide-section td {
  color: #ffe7a8;
  font-family: Cinzel, Georgia, serif;
  font-weight: 700;
}

.pay-scatter p {
  margin-bottom: 8px;
}

@media (max-width: 720px) {
  .hud {
    right: 8px;
    bottom: max(8px, env(safe-area-inset-bottom));
    left: 8px;
    gap: 6px;
    width: auto;
    max-width: none;
    padding: 6px;
    border-radius: 18px;
    transform: none;
  }

  .readout {
    flex: 1 1 28%;
    min-width: 0;
    padding: 3px 8px 4px;
    font-size: 9px;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  .readout strong {
    font-size: 17px;
  }

  .deposit {
    flex: 0 0 auto;
    height: 28px;
    padding: 0 10px;
  }

  .bet {
    flex: 1 1 100%;
    justify-content: center;
    gap: 6px;
  }

  .bet .readout {
    flex: 0 0 auto;
  }

  .bet button {
    width: 28px;
    height: 28px;
    font-size: 16px;
  }

  .play {
    flex: 1 1 100%;
    justify-content: center;
    gap: 6px;
  }

  .spin {
    min-width: 0;
    height: 40px;
    padding: 0 16px;
    font-size: 15px;
    letter-spacing: 0.08em;
    box-shadow:
      0 0 0 3px rgba(90, 180, 220, 0.22),
      0 6px 14px rgba(40, 160, 210, 0.3),
      inset 0 1px 0 #fff;
  }

  .notice {
    inset: 0 0 148px;
  }

  .notice-card h2 {
    font-size: 30px;
  }

  .win-amount {
    font-size: 48px;
  }
}

@media (max-width: 360px) {
  .top-controls {
    flex-direction: column-reverse;
    align-items: flex-end;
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
