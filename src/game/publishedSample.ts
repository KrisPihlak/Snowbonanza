/**
 * Five seeds of 200,000 rounds at a €1 bet, after the reindeer, the smaller
 * cluster pays, and the 2000× cap. Regenerated with `npx vite-node scripts/measure.ts`.
 *
 * Against mathBaseline, the same million rounds moved like this:
 * return 92.9% → 98.2% (base 39.2% → 29.1%, bonus 53.8% → 69.1%)
 * hit rate 9.6% → 27.6%
 * mean win on a winning spin 9.73× → 3.55×
 * mean base tumble 4.15× → 0.87×
 * spins with two or more tumbles 0.53% → 5.13%
 * bonus about 1 in 116 → 1 in 103
 * volatility 9.31 → 9.68
 * largest observed win 1,100× → 719×, with a declared ceiling of 2,000×
 */
export const publishedSample = {
  rounds: 1_000_000,
  seeds: 5,
  roundsPerSeed: 200_000,
  bet: 100,
  averageReturn: 0.9818157,
  lowestReturn: 0.9692656,
  highestReturn: 0.9908853,
  baseReturn: 0.290777,
  bonusReturn: 0.6910386,
  hitFrequency: 0.27623,
  averageWinningMultiplier: 3.5543407,
  averageBaseCascadeMultiplier: 0.8738495,
  averageCascades: 0.413566,
  multiCascadeFrequency: 0.051275,
  bonusFrequency: 0.009718,
  volatility: 9.6792366,
  maxWinMultiplier: 719.48,
  declaredMaxWin: 2000,
} as const
