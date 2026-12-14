import { describe, expect, it } from 'vitest'
import { betLevels, createSession, settle, startingBalance, stepBet } from '../game/session'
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
  it('starts with the opening balance and the smallest bet', () => {
    expect(createSession()).toEqual({ balance: startingBalance, bet: betLevels[0] })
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
    const next = settle(createSession(), { bet: 10, totalWin: 25 })
    expect(next.balance).toBe(startingBalance - 10 + 25)
  })
})
