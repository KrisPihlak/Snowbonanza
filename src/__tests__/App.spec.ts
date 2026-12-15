import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import App from '../App.vue'
import { gridSize } from '../game/grid'
import type { SymbolSource } from '../game/random'
import { clusterWin, type SymbolId } from '../game/symbols'
import { betLevels, formatEuros } from '../game/session'
import { setLocale } from '../i18n'
import { handleAccount } from '../../worker/account'
import { handleCreditApproval, handleCreditRequest, type CreditEmailEnv } from '../../worker/credits'
import type { AccountSession } from '../game/account'
import { sqliteDb } from './helpers/database'
import * as gameAudio from '../audio/gameAudio'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
    unobserve() {}
  },
)

vi.mock('pixi.js', () => {
  class Container {
    alpha = 1
    mask: unknown = null
    scale = { set() {} }
    position = {
      x: 0,
      y: 0,
      set(x: number, y: number) {
        this.x = x
        this.y = y
      },
    }
    pivot = { set() {} }

    addChild() {
      return this
    }

    addChildAt() {
      return this
    }

    destroy() {}
  }

  class Graphics {
    rect() {
      return this
    }

    roundRect() {
      return this
    }

    fill() {
      return this
    }

    stroke() {
      return this
    }
  }

  class Text {
    position = { set() {} }
  }

  class Sprite {
    width = 0
    height = 0
    tint = 0xffffff
  }

  const Assets = {
    add() {},
    async load() {
      return {}
    },
    get() {
      return {}
    },
  }

  class Ticker {
    deltaMS = 10_000

    add(listener: (ticker: Ticker) => void) {
      listener(this)
    }

    remove() {}
  }

  class Application {
    canvas = document.createElement('canvas')
    stage = new Container()
    screen = { width: 1280, height: 720 }
    renderer = { on() {}, off() {} }
    ticker = new Ticker()

    async init() {}

    destroy() {}

    queueResize() {}
  }

  return { Application, Assets, Container, Graphics, Sprite, Text }
})

function checker(column: number, row: number): SymbolId {
  return (column + row) % 2 === 0 ? 'L1' : 'L2'
}

function fillOrder(symbolAt: (column: number, row: number) => SymbolId): SymbolId[] {
  const symbols: SymbolId[] = []
  for (let column = 0; column < gridSize.columns; column++) {
    for (let row = 0; row < gridSize.rows; row++) symbols.push(symbolAt(column, row))
  }
  return symbols
}

function fromScript(symbols: SymbolId[]): SymbolSource {
  let index = 0
  return () => {
    const next = symbols[index]
    index += 1
    if (next !== undefined) return next
    return index % 2 === 0 ? 'L1' : 'L2'
  }
}

function quiet(): SymbolSource {
  let index = 0
  return () => (index++ % 2 === 0 ? 'L1' : 'L2')
}

function scatters(column: number, row: number): SymbolId {
  if ((column === 0 && row === 0) || (column === 2 && row === 1)) return 'S'
  if ((column === 4 && row === 2) || (column === 5 && row === 4)) return 'S'
  return checker(column, row)
}

function mountWith(source: SymbolSource) {
  return mount(App, { props: { source } })
}

function mockAudio() {
  const audio = { unlock: vi.fn(), play: vi.fn(), stop: vi.fn(), dispose: vi.fn(), setEnabled: vi.fn() }
  vi.spyOn(gameAudio, 'createGameAudio').mockReturnValue(audio)
  return audio
}

function mockAccount(initialBalance: number) {
  const account = {
    name: 'Ada', token: 'token-token-token', balance: initialBalance,
    credits: 0, creditRequestPending: false,
  }
  localStorage.setItem('snowbonanza-token', account.token)
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) !== '/api/account') return Response.json([])
    if (init?.method !== 'POST') return new Response(null, { status: 204 })
    const body = JSON.parse(String(init.body)) as { action: string; balance?: number }
    if (body.action === 'balance') account.balance = body.balance!
    return Response.json(account)
  })
}

async function spin(wrapper: VueWrapper) {
  await wrapper.get('[data-testid="spin"]').trigger('click')
  await flushPromises()
}

/** Turbo stops on every bonus result. Collect until the credits are gone. */
async function collectUntilBroke(wrapper: VueWrapper) {
  for (let step = 0; step < 400; step++) {
    await flushPromises()
    const notice = wrapper.find('[data-testid="feature-notice"]')
    if (notice.exists()) {
      expect(notice.text()).toContain('Free spins complete')
      await wrapper.get('[data-testid="feature-continue"]').trigger('click')
      continue
    }
    const credit = wrapper.get('[data-testid="balance"]').text().replace(/\s+/g, ' ').trim()
    if (credit === 'Balance €0.00') return
  }
  throw new Error('turbo did not reach Balance €0.00')
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('snowbonanza-name', 'Ada')
    localStorage.setItem('snowbonanza-balance', '1000')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    setLocale('en')
    localStorage.clear()
  })

  it('asks for a name and a deposit, then remembers both', async () => {
    localStorage.clear()
    const wrapper = mountWith(quiet())
    await flushPromises()

    expect(wrapper.get('[data-testid="bank"]').text()).toContain('What should we call you?')
    expect(wrapper.find('[data-testid="account-code"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="deposit-amount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="player-name"]').setValue('Kris')
    await wrapper.get('[data-testid="bank"] form').trigger('submit')
    expect(wrapper.find('[data-testid="player-name"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="bank"]').text()).toContain('Deposit')

    await wrapper.get('[data-testid="deposit-amount"]').setValue('250')
    await wrapper.get('[data-testid="bank"] form').trigger('submit')

    expect(wrapper.find('[data-testid="bank"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="balance"]').text()).toContain('€250')
    expect(localStorage.getItem('snowbonanza-name')).toBe('Kris')
    wrapper.unmount()

    const again = mountWith(quiet())
    await flushPromises()
    expect(again.find('[data-testid="player-name"]').exists()).toBe(false)
    expect(again.get('[data-testid="balance"]').text()).toContain('€250')

    await again.get('[data-testid="deposit-open"]').trigger('click')
    await again.get('[data-testid="deposit-amount"]').setValue('50')
    await again.get('[data-testid="bank"] form').trigger('submit')
    expect(again.get('[data-testid="balance"]').text()).toContain('€300')
  })

  it('mounts the board and settles a spin', async () => {
    const wrapper = mountWith(quiet())
    await flushPromises()

    expect(wrapper.get('[data-testid="balance"]').text()).toContain('€10.00')
    expect(wrapper.find('.game-canvas canvas').exists()).toBe(true)

    await wrapper.get('[data-testid="bet-up"]').trigger('click')
    expect(wrapper.get('[data-testid="bet"]').text()).toContain(formatEuros(betLevels[1]))

    await spin(wrapper)

    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[1]))
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="win-pop"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
  })

  it('opens the game guide at the current bet', async () => {
    const wrapper = mountWith(quiet())
    await flushPromises()

    expect(wrapper.find('[data-testid="game-guide"]').exists()).toBe(false)
    await wrapper.get('[data-testid="guide-open"]').trigger('click')

    const guide = wrapper.get('[data-testid="game-guide"]')
    expect(guide.text()).toContain(formatEuros(clusterWin('L1', 5, betLevels[0])))
    expect(guide.text()).toContain(formatEuros(clusterWin('H1', 5, betLevels[0])))
    expect(guide.text()).toContain('20 free spins')
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="guide-tab-rules"]').trigger('click')
    expect(guide.text()).toContain('5 or more')
    expect(guide.text()).toContain('play money')
    expect(guide.text()).toContain('98.2%')
    expect(guide.text()).toContain('once every 103')
    expect(guide.text()).toContain('Volatility is 9.7')
    expect(guide.text()).toContain('19.5%')
    expect(guide.text()).toContain('1.8%')

    await wrapper.get('[data-testid="guide-tab-controls"]').trigger('click')
    expect(guide.text()).toContain('Turbo')
    expect(guide.text()).toContain('Collect')

    await wrapper.get('[data-testid="guide-close"]').trigger('click')
    expect(wrapper.find('[data-testid="game-guide"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeUndefined()
  })

  it('switches the interface between English and Finnish', async () => {
    const wrapper = mountWith(quiet())
    await flushPromises()

    await wrapper.get('[data-testid="locale-fi"]').trigger('click')
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Pyöräytä')
    expect(wrapper.get('[data-testid="balance"]').text()).toContain('Saldo')
    expect(wrapper.get('[data-testid="deposit-open"]').text()).toBe('Lisää')

    await wrapper.get('[data-testid="locale-et"]').trigger('click')
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Keeruta')
    expect(wrapper.get('[data-testid="deposit-open"]').text()).toBe('Lisa')

    await wrapper.get('[data-testid="locale-en"]').trigger('click')
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Spin')
  })

  it('remembers the sound setting and translates its accessible control', async () => {
    const wrapper = mountWith(quiet())
    await flushPromises()
    const toggle = wrapper.get('[data-testid="sound-toggle"]')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.attributes('title')).toBe('Mute sound')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(localStorage.getItem('snowbonanza-sound')).toBe('off')
    await wrapper.get('[data-testid="locale-et"]').trigger('click')
    expect(toggle.attributes('aria-label')).toBe('Heliefektid')
    expect(toggle.attributes('title')).toBe('Lülita heli sisse')
    wrapper.unmount()

    const again = mountWith(quiet())
    await flushPromises()
    expect(again.get('[data-testid="sound-toggle"]').attributes('aria-pressed')).toBe('false')
    await again.get('[data-testid="sound-toggle"]').trigger('click')
    expect(localStorage.getItem('snowbonanza-sound')).toBe('on')
    again.unmount()
  })

  it('uses the maximum-win cue when a paid round reaches the cap', async () => {
    const audio = mockAudio()
    const wrapper = mountWith(fromScript([
      ...Array<SymbolId>(gridSize.columns * gridSize.rows * 14).fill('P1'),
      ...fillOrder(checker),
    ]))
    await flushPromises()
    await spin(wrapper)
    expect(audio.play).toHaveBeenCalledWith('maxWin')
    expect(wrapper.get('[data-testid="win"]').text()).toContain(formatEuros(betLevels[0] * 2_000))
    wrapper.unmount()
  })

  it('plays the bonus completion cue once for a winning feature', async () => {
    const audio = mockAudio()
    const wrapper = mountWith(fromScript([
      ...fillOrder(scatters),
      ...Array<SymbolId>(gridSize.columns * gridSize.rows).fill('P1'),
      ...fillOrder(checker),
    ]))
    await flushPromises()
    await spin(wrapper)
    await wrapper.get('[data-testid="feature-continue"]').trigger('click')
    for (let played = 0; played < 20; played++) await spin(wrapper)
    expect(audio.play.mock.calls.filter(([name]) => name === 'finish')).toHaveLength(1)
    expect(audio.play).not.toHaveBeenCalledWith('maxWin')
    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('Free spins complete')
    wrapper.unmount()
  })

  it('shows the amount of a winning cascade', async () => {
    const audio = mockAudio()
    const source = fromScript([
      ...fillOrder((column, row) => {
        if (row === 0 && column < 5) return 'L1'
        if (row === 1 && (column === 1 || column === 3)) return 'H4'
        return checker(column, row)
      }),
      'H1',
      'H2',
      'H3',
      'L3',
      'L4',
    ])
    const wrapper = mountWith(source)
    await flushPromises()
    await spin(wrapper)

    expect(audio.play).toHaveBeenCalledWith('spin')
    expect(audio.play).toHaveBeenCalledWith('cascade', 0)
    expect(audio.play).toHaveBeenCalledWith('land')

    expect(wrapper.get('[data-testid="win-pop"]').text()).toContain(
      `+${formatEuros(clusterWin('L1', 5, betLevels[0]))}`,
    )
    expect(wrapper.find('[data-testid="win-multiplier"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="win"]').text()).toContain(formatEuros(clusterWin('L1', 5, betLevels[0])))
    expect(wrapper.get('[data-testid="balance"]').text()).toContain(
      formatEuros(1_000 - betLevels[0] + clusterWin('L1', 5, betLevels[0])),
    )

    await wrapper.get('[data-testid="wins-open"]').trigger('click')
    await flushPromises()
    const board = wrapper.get('[data-testid="leaderboard"]')
    expect(board.text()).toContain('Ada')
    expect(board.text()).toContain(formatEuros(clusterWin('L1', 5, betLevels[0])))
    expect(board.text()).toContain(formatEuros(betLevels[0]))

    const won = formatEuros(clusterWin('L1', 5, betLevels[0]))
    await board.get('[data-testid="leaderboard-bet"]').setValue(String(betLevels[1]))
    await flushPromises()
    expect(board.text()).toContain('No wins yet.')
    expect(board.find('[data-testid="top-wins-table"]').exists()).toBe(false)
    expect(board.find('[data-testid="player-leaderboard"]').exists()).toBe(false)
    await board.get('[data-testid="wins-tab-players"]').trigger('click')
    expect(board.get('[data-testid="player-leaderboard"]').text()).toContain(won)
  })

  it.each(['shared', 'local'])('shows one win per bet with a payout multiplier on the %s board', async (mode) => {
    const entries = [
      { name: 'Big stake', win: 200_000, bet: 500 },
      { name: 'Small stake', win: 100_000, bet: 20 },
      { name: 'Other player', win: 90_000, bet: 20 },
      { name: 'Fraction', win: 77, bet: 50 },
    ]
    if (mode === 'local') localStorage.setItem('snowbonanza-wins', JSON.stringify(entries))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      if (mode === 'shared') {
        if (path === '/api/wins') return Response.json(entries)
        if (path === '/api/wins?view=players') return Response.json([])
        if (path.startsWith('/api/wins?bet=')) {
          return Response.json(entries.filter(entry => entry.bet === Number(new URL(path, 'https://test').searchParams.get('bet'))))
        }
      }
      return new Response(null, { status: 503 })
    })
    const wrapper = mountWith(quiet())
    await flushPromises()
    await wrapper.get('[data-testid="wins-open"]').trigger('click')
    await flushPromises()
    const table = wrapper.get('[data-testid="top-wins-table"]')
    const rows = table.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.get('td').text()).toContain('Small stake')
    expect(rows[0]!.findAll('td').slice(1).map(cell => cell.text())).toEqual([
      formatEuros(100_000), formatEuros(20), '5,000×',
    ])
    expect(rows[1]!.get('td').text()).toContain('Big stake')
    expect(rows[1]!.findAll('td')[3]!.text()).toBe('400×')
    expect(rows[2]!.findAll('td')[3]!.text()).toBe('1.54×')
    expect(table.get('[aria-sort="descending"]').text()).toBe('Multiplier')

    await wrapper.get('[data-testid="locale-et"]').trigger('click')
    expect(table.get('[aria-sort="descending"]').text()).toBe('Kordaja')
    expect(table.findAll('tbody tr')[2]!.findAll('td')[3]!.text()).toBe('1,54×')
    await wrapper.get('[data-testid="locale-fi"]').trigger('click')
    expect(table.get('[aria-sort="descending"]').text()).toBe('Kerroin')

    await wrapper.get('[data-testid="leaderboard-bet"]').setValue('20')
    await flushPromises()
    expect(table.findAll('tbody tr')).toHaveLength(1)
    expect(table.get('tbody tr').text()).toContain('Small stake')
    wrapper.unmount()
  })

  it('shows all players independently of the scoreboard bet filter', async () => {
    const players = Array.from({ length: 35 }, (_, index) => ({
      name: `Player ${index}`,
      win: 900 - index,
      bet: betLevels[0],
    }))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = String(input)
      if (path === '/api/wins?view=players') return Response.json(players)
      if (path === '/api/wins') return Response.json([players[0]])
      if (path.startsWith('/api/wins?bet=')) return Response.json([])
      return new Response(null, { status: 503 })
    })
    const wrapper = mountWith(quiet())
    await flushPromises()
    await wrapper.get('[data-testid="wins-open"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="player-leaderboard"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="wins-tab-wins"]').attributes('aria-selected')).toBe('true')
    await wrapper.get('[data-testid="wins-tab-players"]').trigger('click')
    expect(wrapper.get('[data-testid="wins-tab-players"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.find('[data-testid="leaderboard-bet"]').exists()).toBe(false)
    const leaderboard = wrapper.get('[data-testid="player-leaderboard"]')
    expect(leaderboard.findAll('tbody tr')).toHaveLength(35)
    expect(leaderboard.get('tbody tr').text()).toContain('Player 0')
    expect(leaderboard.get('tbody tr').text()).toContain(formatEuros(900))
    expect(leaderboard.get('tbody tr').text()).toContain(formatEuros(betLevels[0]))
    expect(leaderboard.text()).toContain('Player 34')

    await wrapper.get('[data-testid="wins-tab-wins"]').trigger('click')
    await wrapper.get('[data-testid="leaderboard-bet"]').setValue(String(betLevels[1]))
    await flushPromises()
    expect(wrapper.find('[data-testid="top-wins-table"]').exists()).toBe(false)
    await wrapper.get('[data-testid="wins-tab-wins"]').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('[data-testid="wins-tab-players"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.get('[data-testid="player-leaderboard"]').findAll('tbody tr')).toHaveLength(35)
    await wrapper.get('[role="tabpanel"]').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[data-testid="leaderboard"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows a free-spin multiplier and waits for the next spin', async () => {
    const audio = mockAudio()
    const source = fromScript([
      ...fillOrder(scatters),
      ...fillOrder((column, row) => (row === 0 && column < 5 ? 'H3' : checker(column, row))),
      'H1',
      'H1',
      'H1',
      'H1',
      'H1',
      'L3',
      'L4',
      'H2',
      'H4',
      'H3',
    ])
    const wrapper = mountWith(source)
    await flushPromises()
    await spin(wrapper)

    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('20 free spins')
    expect(audio.play).toHaveBeenCalledWith('bonus')
    expect(audio.play.mock.calls.filter(([name]) => name === 'scatter')).toEqual([
      ['scatter', 0], ['scatter', 1], ['scatter', 2], ['scatter', 3],
    ])
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="bet-up"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="free-spins"]').text()).toContain('20 left')
    expect(wrapper.get('[data-testid="multiplier"]').text()).toContain('5×')
    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[0]))

    await wrapper.get('[data-testid="feature-continue"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Free spin')
    expect(wrapper.get('[data-testid="free-spins"]').text()).toContain('20 left')

    await spin(wrapper)

    const paid = clusterWin('H1', 5, betLevels[0]) * 6
    expect(wrapper.get('[data-testid="win-multiplier"]').text()).toContain('×6')
    expect(wrapper.get('[data-testid="win-pop"]').text()).toContain(`+${formatEuros(paid)}`)
    expect(wrapper.get('[data-testid="free-spins"]').text()).toContain('19 left')
    expect(audio.play.mock.calls.filter(([name]) => name === 'spin')).toHaveLength(2)
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Free spin')
    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
  })

  it('announces extra free spins and does not play them on its own', async () => {
    const audio = mockAudio()
    const source = fromScript([...fillOrder(scatters), ...fillOrder(scatters)])
    const wrapper = mountWith(source)
    await flushPromises()
    await spin(wrapper)
    await wrapper.get('[data-testid="feature-continue"]').trigger('click')
    await spin(wrapper)

    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('+20 free spins')
    expect(audio.play).toHaveBeenCalledWith('retrigger')
    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('39 left')
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[0]))

    await wrapper.get('[data-testid="feature-continue"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="free-spins"]').text()).toContain('39 left')
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeUndefined()
  })

  it('returns to the paid game when the bonus is collected', async () => {
    const audio = mockAudio()
    const wrapper = mountWith(fromScript(fillOrder(scatters)))
    await flushPromises()
    await spin(wrapper)
    await wrapper.get('[data-testid="feature-continue"]').trigger('click')

    for (let played = 0; played < 20; played++) await spin(wrapper)

    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('Free spins complete')
    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('Win €0')
    expect(audio.play).not.toHaveBeenCalledWith('finish')
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="feature-continue"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="free-spins"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="spin"]').text()).toBe('Spin')
    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[0]))
    expect(wrapper.get('[data-testid="bet-up"]').attributes('disabled')).toBeUndefined()
    expect(audio.play).toHaveBeenCalledWith('collect')
    wrapper.unmount()
    expect(audio.dispose).toHaveBeenCalledOnce()
  })

  it('auto-spins paid spins until the bet no longer fits', async () => {
    const audio = mockAudio()
    const wrapper = mountWith(quiet())
    await flushPromises()

    expect(wrapper.get('[data-testid="turbo-spin"]').attributes('aria-pressed')).toBe('false')
    await wrapper.get('[data-testid="turbo-spin"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="balance"]').text().replace(/\s+/g, ' ').trim()).toBe('Balance €0.00')
    expect(wrapper.get('[data-testid="turbo-spin"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(audio.play.mock.calls.filter(([name]) => name === 'spin')).toHaveLength(50)
  })

  it('stops when free spins end until the win is collected', async () => {
    const wrapper = mountWith(fromScript(fillOrder(scatters)))
    await flushPromises()
    await wrapper.get('[data-testid="turbo-spin"]').trigger('click')
    await flushPromises()

    const notice = wrapper.get('[data-testid="feature-notice"]')
    expect(notice.text()).toContain('Free spins complete')
    expect(notice.text()).toContain('Win €0')
    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[0]))

    await collectUntilBroke(wrapper)

    expect(wrapper.get('[data-testid="balance"]').text().replace(/\s+/g, ' ').trim()).toBe('Balance €0.00')
    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="free-spins"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="turbo-spin"]').attributes('aria-pressed')).toBe('false')
  })

  it('waits between spins in the slower auto mode', async () => {
    const wrapper = mountWith(quiet())
    await flushPromises()
    await wrapper.get('[data-testid="auto-spin"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="balance"]').text()).toContain(formatEuros(1_000 - betLevels[0]))
    expect(wrapper.get('[data-testid="auto-spin"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-testid="turbo-spin"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeDefined()
  })

  it('starts the free spins when turbo is turned on from the bonus card', async () => {
    const wrapper = mountWith(fromScript(fillOrder(scatters)))
    await flushPromises()
    await spin(wrapper)

    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('20 free spins')
    await wrapper.get('[data-testid="turbo-spin"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('Free spins complete')
    expect(wrapper.get('[data-testid="feature-notice"]').text()).toContain('Win €0')

    await collectUntilBroke(wrapper)

    expect(wrapper.get('[data-testid="balance"]').text().replace(/\s+/g, ' ').trim()).toBe('Balance €0.00')
    expect(wrapper.find('[data-testid="feature-notice"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="free-spins"]').exists()).toBe(false)
  })

  it.each([20, 100_000_000])('keeps the money request closed with a sufficient balance of %i cents', async (balance) => {
    const fetch = mockAccount(balance)
    const wrapper = mountWith(quiet())
    try {
      await flushPromises()
      const requestButton = wrapper.get('[data-testid="deposit-open"]')
      expect(requestButton.attributes('disabled')).toBeDefined()
      const requestsBeforeClick = fetch.mock.calls.length
      await requestButton.trigger('click')
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(false)
      await flushPromises()
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(false)
      expect(fetch).toHaveBeenCalledTimes(requestsBeforeClick)
    } finally {
      wrapper.unmount()
    }
  })

  it.each([0, 19])('lets a player request money below the minimum bet with %i cents', async (balance) => {
    mockAccount(balance)
    const wrapper = mountWith(quiet())
    try {
      await flushPromises()
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(true)
      await wrapper.get('[data-testid="deposit-close"]').trigger('click')
      expect(wrapper.get('[data-testid="deposit-open"]').attributes('disabled')).toBeUndefined()
      await wrapper.get('[data-testid="deposit-open"]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(true)
      expect(wrapper.get('[data-testid="request-credits"]').attributes('disabled')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })

  it('does not open a money request after a spin if the player can still afford the minimum bet', async () => {
    mockAccount(70)
    const wrapper = mountWith(quiet())
    try {
      await flushPromises()
      await wrapper.get('[data-testid="bet-up"]').trigger('click')
      await spin(wrapper)
      expect(wrapper.get('[data-testid="balance"]').text()).toContain('€0.20')
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="deposit-open"]').attributes('disabled')).toBeDefined()
      await wrapper.get('[data-testid="bet-down"]').trigger('click')
      expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeUndefined()
    } finally {
      wrapper.unmount()
    }
  })

  it('requests play money, allows retry after email failure, and receives the chosen grant while waiting', async () => {
    const { db, sqlite } = sqliteDb()
    const origin = 'https://snowbonanza.test'
    const response = await handleAccount(new Request(`${origin}/api/account`, {
      method: 'POST', body: JSON.stringify({ action: 'enter', name: 'Ada', code: '1234' }),
    }), db)
    const account = await response.json() as AccountSession
    sqlite.prepare('UPDATE accounts SET balance = ? WHERE token = ?').run(-account.credits, account.token)
    localStorage.setItem('snowbonanza-token', account.token)
    const messages: string[] = []
    const env: CreditEmailEnv = { EMAIL_FROM: 'bank@snowbonanza.test' }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const request = new Request(`${origin}${String(input)}`, init)
      if (String(input) === '/api/account') return handleAccount(request, db)
      if (String(input) === '/api/credits') return handleCreditRequest(request, db, env)
      return Response.json([])
    })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const wrapper = mountWith(quiet())
    try {
      await flushPromises()
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="deposit-amount"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="credit-request"]').text()).toContain('€50')
      const message = 'Palun veel üks võimalus!\nTäna õnn ei soosinud.'
      const messageField = wrapper.get<HTMLTextAreaElement>('[data-testid="credit-message"]')
      expect(messageField.attributes('maxlength')).toBe('200')
      await messageField.setValue(message)
      expect(wrapper.get('#credit-message-count').text()).toBe(`${message.length}/200`)
      await wrapper.get('[data-testid="request-credits"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-testid="credit-request"]').text()).toContain('could not be sent')
      expect(messageField.element.value).toBe(message)

      vi.useFakeTimers()
      env.EMAIL = { async send(message) { messages.push(message.text) } }
      await wrapper.get('[data-testid="request-credits"]').trigger('click')
      // Hashing the approval token uses asynchronous Web Crypto.
      await vi.waitFor(() => expect(messages).toHaveLength(1))
      expect(messages[0]).toContain(`Sõnum mängijalt:\n${message}`)
      await flushPromises()
      expect(wrapper.get('[data-testid="credit-request"]').text()).toContain('sent to Kris')
      expect(wrapper.find('[data-testid="request-credits"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="credit-message"]').exists()).toBe(false)
      const link = messages[0]!.match(/https:\/\/\S+/)![0]
      await handleCreditApproval(new Request(link, {
        method: 'POST', headers: { origin }, body: new URLSearchParams({ amount: '76,54' }),
      }), db)
      await vi.advanceTimersByTimeAsync(10_000)
      await flushPromises()
      expect(wrapper.find('[data-testid="credit-request"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="balance"]').text()).toContain('€76.54')
      expect(wrapper.get('[data-testid="spin"]').attributes('disabled')).toBeUndefined()
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
      sqlite.close()
    }
  })

  it('keeps the balance on an account when the server answers', async () => {
    const accounts = new Map<string, { name: string; code: string; token: string; balance: number }>()
    const pushedBalances: number[] = []
    const original = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/account') && init?.method !== 'POST') return new Response(null, { status: 204 })
      if (url.endsWith('/api/account') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          action: string
          name?: string
          code?: string
          token?: string
          balance?: number
        }
        if (body.action === 'enter' && body.name && body.code) {
          const saved = accounts.get(body.name)
          if (saved && saved.code !== body.code) return Response.json({ error: 'rejected' }, { status: 401 })
          if (saved) return Response.json({ name: saved.name, token: saved.token, balance: saved.balance })
          const session = { name: body.name, code: body.code, token: 'token-token-token', balance: 5000 }
          accounts.set(body.name, session)
          return Response.json({ name: session.name, token: session.token, balance: session.balance })
        }
        if (body.action === 'resume' && body.token) {
          const saved = [...accounts.values()].find((account) => account.token === body.token)
          if (!saved) return Response.json({ error: 'rejected' }, { status: 401 })
          return Response.json({ name: saved.name, token: saved.token, balance: saved.balance })
        }
        if (body.action === 'balance' && body.token && body.balance !== undefined) {
          const saved = [...accounts.values()].find((account) => account.token === body.token)
          if (!saved) return Response.json({ error: 'rejected' }, { status: 401 })
          pushedBalances.push(body.balance)
          saved.balance = body.balance
          return Response.json({ name: saved.name, token: saved.token, balance: saved.balance })
        }
      }
      return new Response(null, { status: 404 })
    })

    try {
      localStorage.clear()
      localStorage.setItem('snowbonanza-balance', '25000')
      const wrapper = mountWith(quiet())
      await flushPromises()

      expect(wrapper.find('[data-testid="account-code"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="account-continue"]').text()).toBe('Continue')
      await wrapper.get('[data-testid="player-name"]').setValue('Kris')
      await wrapper.get('[data-testid="account-code"]').setValue('1234')
      await wrapper.get('[data-testid="bank"] form').trigger('submit')
      await flushPromises()

      expect(wrapper.find('[data-testid="bank"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="balance"]').text()).toContain('€50.00')
      expect(localStorage.getItem('snowbonanza-token')).toBe('token-token-token')
      wrapper.unmount()

      localStorage.removeItem('snowbonanza-token')
      localStorage.setItem('snowbonanza-balance', '0')
      const returning = mountWith(quiet())
      await flushPromises()
      await returning.get('[data-testid="player-name"]').setValue('Kris')
      await returning.get('[data-testid="account-code"]').setValue('nope')
      await returning.get('[data-testid="bank"] form').trigger('submit')
      await flushPromises()
      expect(returning.get('[data-testid="bank-error"]').text()).toContain('do not match')

      await returning.get('[data-testid="account-code"]').setValue('1234')
      await returning.get('[data-testid="bank"] form').trigger('submit')
      await flushPromises()
      expect(returning.find('[data-testid="bank"]').exists()).toBe(false)
      expect(returning.get('[data-testid="balance"]').text()).toContain('€50.00')
      returning.unmount()

      localStorage.setItem('snowbonanza-balance', '100')
      const again = mountWith(quiet())
      await flushPromises()
      expect(again.find('[data-testid="account-code"]').exists()).toBe(false)
      expect(again.get('[data-testid="balance"]').text()).toContain('€50.00')
      expect(pushedBalances).not.toContain(100)
    } finally {
      vi.stubGlobal('fetch', original)
    }
  })
})
