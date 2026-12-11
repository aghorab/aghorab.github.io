// Seeded pseudo-random number generator and random-digit generator.
// The engines never call Math.random(): every random run is reproducible from its seed.

/**
 * Mulberry32: a small, fast 32-bit generator. Returns a function that yields
 * uniform numbers in [0, 1).
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converts any user-typed seed (number or word) into an unsigned 32-bit integer. */
export function normalizeSeed(seed) {
  const text = String(seed ?? '').trim();
  if (text !== '' && /^-?\d+$/.test(text)) return Math.abs(Math.trunc(Number(text))) >>> 0;
  // Text seeds are hashed (FNV-1a) so that a class can share a word as a seed.
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Derives an independent seed for stream number `index` from a master seed,
 * so that one master seed reproduces every replication of an experiment.
 */
export function deriveSeed(masterSeed, index) {
  let h = (normalizeSeed(masterSeed) ^ Math.imul(index + 1, 0x9E3779B1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Creates a random-digit stream.
 * digits(k) returns an integer from 1 to 10^k, exactly like reading k digits
 * from a table of random digits, where all zeros stand for 10^k
 * (two digits: 01 to 100, with 00 meaning 100; one digit: 1 to 10, with 0 meaning 10).
 */
export function createRng(seed) {
  const s = normalizeSeed(seed);
  const next = mulberry32(s);
  return {
    seed: s,
    next,
    digits(k) {
      return Math.floor(next() * 10 ** k) + 1;
    }
  };
}

/**
 * Formats a random-digit value as it is written by hand:
 * (3, 2) gives "03", (100, 2) gives "00", (10, 1) gives "0", (7, 1) gives "7".
 */
export function formatDigits(value, k) {
  if (value === null || value === undefined) return '';
  return String(value % 10 ** k).padStart(k, '0');
}

/**
 * Parses a random digit typed by a student: "00" is 100 (k = 2) and "0" is 10 (k = 1).
 * Returns null when the text is not a valid k-digit number.
 */
export function parseDigit(text, k) {
  const t = String(text).trim();
  if (!/^\d+$/.test(t) || t.length > k + 1) return null;
  let v = Number(t);
  if (v === 0) v = 10 ** k;
  if (v < 1 || v > 10 ** k) return null;
  return v;
}

/**
 * Parses a list of random digits separated by commas, spaces, semicolons or line breaks.
 * Returns { values, errors }.
 */
export function parseDigitList(text, k) {
  const tokens = String(text).split(/[\s,;]+/).filter((t) => t !== '');
  const values = [];
  const errors = [];
  tokens.forEach((t, i) => {
    const v = parseDigit(t, k);
    if (v === null) errors.push(`Entry ${i + 1} ("${t}") is not a valid ${k === 1 ? 'single-digit' : `${k}-digit`} random number.`);
    else values.push(v);
  });
  return { values, errors };
}
