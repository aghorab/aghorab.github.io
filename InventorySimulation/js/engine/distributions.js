// Random-digit assignment tables built from probabilities (pure functions, no DOM access).
//
// A distribution has values, probabilities and a number of random digits k.
// The cumulative probability times 10^k gives the upper limit of each interval:
// cumulative 0.35 with k = 2 gives the upper limit 35. The interval of the next
// value starts one above the previous upper limit. The value 10^k is written as
// all zeros (00 for two digits, 0 for one digit).

const EPS = 1e-9;

/**
 * Checks a list of probabilities. Returns { ok, errors }.
 * Rules: every probability is a number from 0 to 1, the sum is 1.00, and each
 * probability is a multiple of 10^-k so that it maps to whole random digits.
 */
export function validateProbabilities(probs, k, values = null) {
  const errors = [];
  if (!Array.isArray(probs) || probs.length === 0) {
    return { ok: false, errors: ['The table needs at least one row.'] };
  }
  const scale = 10 ** k;
  probs.forEach((p, i) => {
    const label = values ? `"${values[i]}"` : `row ${i + 1}`;
    if (typeof p !== 'number' || !Number.isFinite(p)) {
      errors.push(`The probability of ${label} is not a number.`);
    } else if (p < 0) {
      errors.push(`The probability of ${label} is negative; probabilities cannot be negative.`);
    } else if (p > 1 + EPS) {
      errors.push(`The probability of ${label} is greater than 1.`);
    } else if (Math.abs(p * scale - Math.round(p * scale)) > 1e-6) {
      errors.push(`The probability of ${label} (${p}) has more than ${k} decimal place${k === 1 ? '' : 's'}, so it cannot be represented with ${k}-digit random numbers.`);
    }
  });
  if (errors.length === 0) {
    const units = probs.reduce((s, p) => s + Math.round(p * scale), 0);
    if (units !== scale) {
      const sum = probs.reduce((s, p) => s + p, 0);
      errors.push(`The probabilities sum to ${sum.toFixed(k)}, but they must sum to 1.00.`);
    }
  }
  if (values) {
    const seen = new Set();
    values.forEach((v) => {
      const key = String(v);
      if (seen.has(key)) errors.push(`The value "${v}" appears more than once.`);
      seen.add(key);
    });
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Builds the random-digit assignment table.
 *   values: the possible values (numbers or labels)
 *   probs:  their probabilities
 *   k:      number of random digits (1 for 1 to 10, 2 for 01 to 100)
 * Returns { values, probs, k, scale, rows: [{ value, p, cum, count, lower, upper }] }.
 * A row with probability 0 has count 0 and no interval (lower > upper).
 * Throws an Error when the probabilities are invalid.
 */
export function buildAssignment(values, probs, k) {
  const check = validateProbabilities(probs, k, values);
  if (!check.ok) throw new Error(check.errors.join(' '));
  const scale = 10 ** k;
  const rows = [];
  let cumUnits = 0;
  values.forEach((value, i) => {
    const count = Math.round(probs[i] * scale);
    const lower = cumUnits + 1;
    cumUnits += count;
    rows.push({ value, p: probs[i], cum: cumUnits / scale, count, lower, upper: cumUnits });
  });
  return { values: values.slice(), probs: probs.slice(), k, scale, rows };
}

/** Returns the value whose interval contains the random digit (1 to 10^k). */
export function lookup(table, digit) {
  const d = digit === 0 ? table.scale : digit;
  if (!Number.isInteger(d) || d < 1 || d > table.scale) {
    throw new Error(`The random number ${digit} is outside 1 to ${table.scale}.`);
  }
  for (const row of table.rows) {
    if (row.count > 0 && d >= row.lower && d <= row.upper) return row.value;
  }
  throw new Error(`No interval contains the random number ${digit}.`);
}

/** Formats one interval bound as written by hand (100 with k = 2 gives "00"). */
export function formatBound(v, k) {
  return String(v % 10 ** k).padStart(k, '0');
}

/**
 * Formats the random-digit interval of one row: "01 to 10", "92 to 00", "0",
 * or an empty string for a zero-probability row.
 */
export function intervalText(row, k) {
  if (row.count === 0) return '';
  if (row.lower === row.upper) return formatBound(row.lower, k);
  return `${formatBound(row.lower, k)} to ${formatBound(row.upper, k)}`;
}

/** Expected value of a numeric distribution. */
export function expectedValue(table) {
  return table.rows.reduce((s, r) => s + r.value * r.count, 0) / table.scale;
}

// ---------------------------------------------------------------------------
// Default distributions of the lecture
// ---------------------------------------------------------------------------

/** Model A: daily demand (two-digit random numbers). */
export const DEFAULT_DEMAND = {
  name: 'Daily demand',
  values: [0, 1, 2, 3, 4],
  probs: [0.10, 0.25, 0.35, 0.21, 0.09],
  k: 2
};

/** Model A: lead time in days (single-digit random numbers). */
export const DEFAULT_LEAD = {
  name: 'Lead time (days)',
  values: [1, 2, 3],
  probs: [0.6, 0.3, 0.1],
  k: 1
};

/** Model B: type of newsday (two-digit random numbers). */
export const DEFAULT_NEWSDAY = {
  name: 'Type of newsday',
  values: ['Good', 'Fair', 'Poor'],
  probs: [0.35, 0.45, 0.20],
  k: 2
};

/** Model B: newspapers demanded for each type of newsday (two-digit random numbers). */
export const DEFAULT_NEWS_DEMAND = {
  name: 'Newspapers demanded',
  values: [40, 50, 60, 70, 80, 90, 100],
  probs: {
    Good: [0.03, 0.05, 0.15, 0.20, 0.35, 0.15, 0.07],
    Fair: [0.10, 0.18, 0.40, 0.20, 0.08, 0.04, 0.00],
    Poor: [0.44, 0.22, 0.16, 0.12, 0.06, 0.00, 0.00]
  },
  k: 2
};

/** Deep copy of a distribution definition (so that edits never change the defaults). */
export function cloneDef(def) {
  return JSON.parse(JSON.stringify(def));
}
