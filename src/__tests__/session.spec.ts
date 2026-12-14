import { describe, expect, it } from 'vitest'
import { betLevels, createSession, deposit, eurosToCents, formatEuros, settle, stepBet } from '../game/session'
import { clusterWin, payoutHundredths } from '../game/symbols'

describe('payouts', () => {
  it('pays the low and high bands in whole credits', () => {
    expect(payoutHundredths('L1', 4)).toBe(0)
    expect(payoutHundredths('L2', 5)).toBe(180)
    expect(payoutHundredths('L3', 12)).toBe(4370)
    expect(payoutHundredths('H1', 5)).toBe(690)
    expect(payoutHundredths('H4', 30)).toBe(17470)
    expect(clusterWin('L1', 5, 10)).toBe(18)
    expect(clusterWin('H1', 5, 40)).toBe(276)
  })
})

describe('session', () => {
  it('starts broke, on the smallest bet, until the player deposits', () => {
    expect(createSession()).toEqual({ balance: 0, bet: betLevels[0] })
  })

  it('reads euro amounts as cents and shows them with cents', () => {
    expect(betLevels[0]).toBe(20)
    expect(formatEuros(betLevels[0])).toBe('€0.20')
    expect(formatEuros(100_000)).toBe('€1,000.00')
    expect(eurosToCents('0.2')).toBe(20)
    expect(eurosToCents('0,20')).toBe(20)
    expect(eurosToCents('10')).toBe(1_000)
    expect(eurosToCents('0')).toBeNull()
  })

  it('adds a chosen deposit and ignores an empty one', () => {
    const opened = createSession()
    expect(deposit(opened, 250).balance).toBe(250)
    expect(deposit(opened, 0)).toBe(opened)
    expect(deposit(opened, 1.5)).toBe(opened)
  })

  it('steps the bet and stops at either end', () => {
    const opened = createSession()
    const raised = stepBet(opened, 1)
    expect(raised.bet).toBe(betLevels[1])
    expect(stepBet(opened, -1)).toBe(opened)

    let highest = opened
    for (let step = 0; step < betLevels.length + 2; step++) highest = stepBet(highest, 1)
    expect(highest.bet).toBe(betLevels[betLevels.length - 1])
  })

  it('subtracts the stake and adds the win', () => {
    const next = settle(createSession(1000), { bet: 10, totalWin: 25 })
    expect(next.balance).toBe(1000 - 10 + 25)
  })
})
