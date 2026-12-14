/** Print a fresh million-round sample. Copy the totals into publishedSample.ts. */
import { createSeededRandom } from '../src/game/random'
import { simulate } from '../src/game/simulate'

const spins = 200_000
const bet = 10
const reports = [1, 2, 3, 4, 5].map((seed) => {
  const started = Date.now()
  const report = simulate(spins, createSeededRandom(seed), bet)
  console.log(
    JSON.stringify({
      seed,
      seconds: Math.round((Date.now() - started) / 1000),
      rtp: report.rtp,
      hit: report.hitFrequency,
      bonus: report.bonusFrequency,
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
    hit: average((report) => report.hitFrequency),
    bonus: average((report) => report.bonusFrequency),
    max: Math.max(...reports.map((report) => report.maxWinMultiplier)),
  }),
)
