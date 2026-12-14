/** Print a fresh million-round sample. Copy the totals into publishedSample.ts. */
import { createSeededRandom } from '../src/game/random'
import { simulate } from '../src/game/simulate'

const spins = 200_000
const bet = 100
const reports = [1, 2, 3, 4, 5].map((seed) => {
  const started = Date.now()
  const report = simulate(spins, createSeededRandom(seed), bet)
  console.log(
    JSON.stringify({
      seed,
      seconds: Math.round((Date.now() - started) / 1000),
      rtp: report.rtp,
      baseRtp: report.baseRtp,
      bonusRtp: report.bonusRtp,
      hit: report.hitFrequency,
      averageWin: report.averageWinningMultiplier,
      averageCascade: report.averageBaseCascadeMultiplier,
      tumbles: report.averageCascades,
      tumbleShare: report.cascadeHistogram,
      multi: report.multiCascadeFrequency,
      bonus: report.bonusFrequency,
      volatility: report.volatility,
      winShare: report.winShare,
      max: report.maxWinMultiplier,
    }),
  )
  return report
})

const average = (pick: (report: (typeof reports)[number]) => number) =>
  reports.reduce((sum, report) => sum + pick(report), 0) / reports.length

console.log(
  JSON.stringify({
    rounds: spins * reports.length,
    rtp: average((report) => report.rtp),
    baseRtp: average((report) => report.baseRtp),
    bonusRtp: average((report) => report.bonusRtp),
    hit: average((report) => report.hitFrequency),
    averageWin: average((report) => report.averageWinningMultiplier),
    averageCascade: average((report) => report.averageBaseCascadeMultiplier),
    tumbles: average((report) => report.averageCascades),
    multi: average((report) => report.multiCascadeFrequency),
    bonus: average((report) => report.bonusFrequency),
    volatility: average((report) => report.volatility),
    max: Math.max(...reports.map((report) => report.maxWinMultiplier)),
  }),
)
