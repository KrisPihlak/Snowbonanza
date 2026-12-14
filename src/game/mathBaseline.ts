/**
 * The model before the reindeer, the smaller cluster pays, and the 2000× cap.
 * Five seeds of 200,000 rounds at bet 10. Measured with scripts/measure.ts
 * and kept so the later sample can be compared with the same definitions.
 */
export const mathBaseline = {
  rounds: 1_000_000,
  seeds: 5,
  roundsPerSeed: 200_000,
  bet: 10,
  averageReturn: 0.9292522,
  baseReturn: 0.3916571,
  bonusReturn: 0.5375951,
  hitFrequency: 0.095532,
  averageWinningMultiplier: 9.7268882,
  averageBaseCascadeMultiplier: 4.1455697,
  averageCascades: 0.11473,
  multiCascadeFrequency: 0.005346,
  /** Share of paid spins with 0, 1, 2, 3, 4, 5, or 6+ base tumbles. */
  cascadeShare: [0.911243, 0.083411, 0.005002, 0.000318, 0.000025, 0.000001],
  bonusFrequency: 0.008655,
  volatility: 9.3137911,
  winShare: {
    zero: 0.904468,
    under1: 0,
    under5: 0.055391,
    under20: 0.032879,
    under100: 0.005616,
    under500: 0.001625,
    under2000: 0.000021,
    atLeast2000: 0,
  },
  maxWinMultiplier: 1100.4,
  /** This model had no declared ceiling. */
  declaredMaxWin: null,
} as const
