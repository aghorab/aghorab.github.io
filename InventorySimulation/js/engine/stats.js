// Summary statistics for replications: mean, sample standard deviation and
// 95% confidence interval based on the Student t distribution.

export function mean(values) {
  if (values.length === 0) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

/** Sample standard deviation (divisor n - 1). Returns 0 for fewer than two values. */
export function stdev(values) {
  const n = values.length;
  if (n < 2) return 0;
  const m = mean(values);
  let s = 0;
  for (const v of values) s += (v - m) ** 2;
  return Math.sqrt(s / (n - 1));
}

// Two-sided 95% critical values t(0.975, df) for df = 1 to 30.
const T975 = [
  12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.3060, 2.2622, 2.2281,
  2.2010, 2.1788, 2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.0930, 2.0860,
  2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484, 2.0452, 2.0423
];

/**
 * Critical value t(0.975, df). Exact table values for df up to 30; for larger df,
 * the Cornish-Fisher expansion around z = 1.959964 (error below 0.0001).
 */
export function tCritical975(df) {
  if (!Number.isFinite(df) || df < 1) return NaN;
  if (df <= 30) return T975[Math.round(df) - 1];
  const z = 1.959963985;
  const z3 = z ** 3, z5 = z ** 5, z7 = z ** 7;
  return z
    + (z3 + z) / (4 * df)
    + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2)
    + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3);
}

/**
 * Mean, standard deviation, half-width and 95% confidence interval of a sample.
 * With one value, the interval cannot be computed (half-width NaN).
 */
export function summarize(values) {
  const n = values.length;
  const m = mean(values);
  const sd = stdev(values);
  const half = n >= 2 ? tCritical975(n - 1) * sd / Math.sqrt(n) : NaN;
  return {
    n,
    mean: m,
    sd,
    half,
    low: m - half,
    high: m + half,
    min: n ? Math.min(...values) : 0,
    max: n ? Math.max(...values) : 0
  };
}
