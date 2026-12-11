// Model B: the newspaper seller's problem (pure functions, no DOM access).
// All money values are integers in cents, so totals are exact (no 174.89999).
//
// Daily profit = Revenue from sales − Cost of newspapers − Lost profit from excess demand
//                + Salvage from sale of scrap papers

import { createRng, deriveSeed } from './rng.js?v=1';
import { buildAssignment, lookup, intervalText, formatBound } from './distributions.js?v=1';

/** Random-digit pairs of the lecture example (newsday digits, demand digits), days 1 to 20. */
export const LECTURE_NEWSPAPER = Object.freeze({
  typeDigits: Object.freeze([94, 77, 49, 45, 43, 32, 49, 100, 16, 24, 31, 14, 41, 61, 85, 8, 15, 97, 52, 78]),
  demandDigits: Object.freeze([80, 20, 15, 88, 98, 65, 86, 73, 24, 60, 60, 29, 18, 90, 93, 73, 21, 45, 76, 96])
});

/** Default economic parameters (in cents). */
export const DEFAULT_NEWSPAPER_PARAMS = Object.freeze({
  purchased: 70,
  days: 20,
  costCents: 33,
  priceCents: 50,
  scrapCents: 5,
  bundle: 10
});

/**
 * Builds the assignment tables: one for the type of newsday and one demand table
 * for each type. newsdayDef: { values: types, probs, k }; demandDef: { values, probs: { type: [...] }, k }.
 */
export function buildNewspaperTables(newsdayDef, demandDef) {
  const typeTable = buildAssignment(newsdayDef.values, newsdayDef.probs, newsdayDef.k);
  const demandTables = {};
  for (const type of newsdayDef.values) {
    demandTables[type] = buildAssignment(demandDef.values, demandDef.probs[type], demandDef.k);
  }
  return { typeTable, demandTables };
}

/** Checks the numeric parameters. Returns a list of error messages (empty when valid). */
export function validateNewspaperParams(p) {
  const errors = [];
  const int = (v, name, min, max) => {
    if (!Number.isInteger(v) || v < min || v > max) errors.push(`${name} must be a whole number from ${min} to ${max}.`);
  };
  int(p.bundle, 'The bundle size', 1, 1000);
  int(p.purchased, 'The number of newspapers purchased', 0, 100000);
  if (errors.length === 0 && p.purchased % p.bundle !== 0) {
    errors.push(`Newspapers are purchased in bundles of ${p.bundle}, so the number purchased must be a multiple of ${p.bundle}.`);
  }
  int(p.days, 'The number of days', 1, 100000);
  int(p.costCents, 'The purchase price (cents)', 0, 100000);
  int(p.priceCents, 'The selling price (cents)', 0, 100000);
  int(p.scrapCents, 'The scrap value (cents)', 0, 100000);
  return errors;
}

/** The four money components and the profit of one day, in cents. */
export function dayEconomics(demand, p) {
  const sold = Math.min(demand, p.purchased);
  const excess = Math.max(demand - p.purchased, 0);
  const scrap = Math.max(p.purchased - demand, 0);
  const revenue = sold * p.priceCents;
  const cost = p.purchased * p.costCents;
  const lostProfit = excess * (p.priceCents - p.costCents);
  const salvage = scrap * p.scrapCents;
  return { sold, excess, scrap, revenue, cost, lostProfit, salvage, profit: revenue - cost - lostProfit + salvage };
}

/**
 * A source of random-digit pairs. Given digits are used first; the rest are generated
 * from a seeded stream (two draws per day: newsday type, then demand).
 */
export function createNewsSource({ typeDigits = [], demandDigits = [], origin = 'lecture', seed = null } = {}) {
  const rng = seed === null ? null : createRng(deriveSeed(seed, 0));
  let i = 0;
  return {
    nextPair(kType, kDemand) {
      const day = i++;
      if (day < typeDigits.length && day < demandDigits.length) {
        return { type: typeDigits[day], demand: demandDigits[day], origin };
      }
      if (rng) return { type: rng.digits(kType), demand: rng.digits(kDemand), origin: 'generated' };
      throw new Error(`Not enough random digits: day ${day + 1} needs a pair, but only ${Math.min(typeDigits.length, demandDigits.length)} pairs were given.`);
    }
  };
}

/**
 * Simulates the newspaper seller for p.days days.
 *   p: { purchased, days, costCents, priceCents, scrapCents, typeTable, demandTables }
 * Returns { rows, totals } (all money in cents).
 */
export function simulateNewspaper(p, source, opts = {}) {
  const rows = [];
  const kT = p.typeTable.k;
  let revenue = 0, cost = 0, lostProfit = 0, salvage = 0, profit = 0;
  for (let d = 1; d <= p.days; d++) {
    const pair = source.nextPair(kT, p.demandTables[p.typeTable.values[0]].k);
    const type = lookup(p.typeTable, pair.type);
    const demand = lookup(p.demandTables[type], pair.demand);
    const e = dayEconomics(demand, p);
    revenue += e.revenue;
    cost += e.cost;
    lostProfit += e.lostProfit;
    salvage += e.salvage;
    profit += e.profit;
    if (!opts.summaryOnly) {
      rows.push({ day: d, typeDigit: pair.type, type, demandDigit: pair.demand, demand, origin: pair.origin, ...e, cumProfit: profit });
    }
  }
  return { rows, totals: { days: p.days, revenue, cost, lostProfit, salvage, profit } };
}

/**
 * Exact expected daily profit (analytical, in cents, as a fraction of 10^(kT + kD))
 * from the random-digit counts. Returns the expected daily profit in cents (a number
 * that may have decimals) for a purchase quantity.
 */
export function expectedDailyProfit(p) {
  const { typeTable, demandTables } = p;
  let num = 0;
  let den = 0;
  for (const tr of typeTable.rows) {
    if (tr.count === 0) continue;
    const dt = demandTables[tr.value];
    for (const dr of dt.rows) {
      if (dr.count === 0) continue;
      num += tr.count * dr.count * dayEconomics(dr.value, p).profit;
    }
    den = typeTable.scale * dt.scale;
  }
  return den ? num / den : 0;
}

/** Formats cents as dollars with two decimals: 17490 gives "174.90", -340 gives "-3.40". */
export function centsToDollars(cents, withSign = false) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return `${neg ? '-' : ''}${withSign ? '$' : ''}${s}`;
}

/** Plain-language explanation of one simulated day (an array of sentences). */
export function explainNewspaperDay(row, p) {
  const out = [];
  const tk = p.typeTable.k;
  const trow = p.typeTable.rows.find((r) => r.value === row.type);
  const dt = p.demandTables[row.type];
  const drow = dt.rows.find((r) => r.value === row.demand);
  const $ = (c) => `$${centsToDollars(c)}`;
  out.push(`Day ${row.day}.`);
  out.push(`Newsday random digits ${formatBound(row.typeDigit, tk)} fall in ${intervalText(trow, tk)}, so the day is ${row.type.toLowerCase()}.`);
  out.push(`Demand random digits ${formatBound(row.demandDigit, dt.k)} fall in ${intervalText(drow, dt.k)} of the ${row.type.toLowerCase()} column, so demand = ${row.demand} newspapers.`);
  out.push(`Revenue = min(${row.demand}, ${p.purchased}) × ${$(p.priceCents)} = ${row.sold} × ${$(p.priceCents)} = ${$(row.revenue)}. Cost = ${p.purchased} × ${$(p.costCents)} = ${$(row.cost)}.`);
  if (row.excess > 0) {
    out.push(`Demand ${row.demand} > ${p.purchased} purchased: lost profit = ${row.excess} × ${$(p.priceCents - p.costCents)} = ${$(row.lostProfit)}; no papers are left for scrap.`);
  } else if (row.scrap > 0) {
    out.push(`Demand ${row.demand} < ${p.purchased} purchased: ${row.scrap} papers are sold as scrap, salvage = ${row.scrap} × ${$(p.scrapCents)} = ${$(row.salvage)}; no lost profit.`);
  } else {
    out.push(`Demand equals the ${p.purchased} papers purchased: no lost profit and no scrap.`);
  }
  out.push(`Daily profit = ${$(row.revenue)} − ${$(row.cost)} − ${$(row.lostProfit)} + ${$(row.salvage)} = ${$(row.profit)}.`);
  return out;
}
