// Computer experiments with many replications (pure functions, no DOM access).
// The user interface calls one "cell" at a time and yields to the browser between
// cells, so long experiments never freeze the page.
//
// Common random numbers (CRN): with CRN, replication r of every policy uses the same
// random-number streams (seeds derived from the master seed and r only). Differences
// between policies are then caused by the policies, not by different random digits,
// which makes comparisons fairer and less noisy. Without CRN, the seeds also depend on
// the policy, so every policy sees its own independent random digits.

import { deriveSeed } from './rng.js?v=1';
import { simulateInventory, createDigitSource, inventoryCosts } from './inventory.js?v=1';
import { simulateNewspaper, createNewsSource, expectedDailyProfit } from './newspaper.js?v=1';
import { summarize } from './stats.js?v=1';

/** Seed of replication r for policy number `policyIndex`. */
export function replicationSeed(masterSeed, r, policyIndex, crn) {
  const base = crn ? deriveSeed(masterSeed, 7) : deriveSeed(deriveSeed(masterSeed, 1000 + policyIndex), 7);
  return deriveSeed(base, r);
}

/**
 * Runs all replications of one (M, N) policy.
 *   base: { initialInventory, initialOrderQty, initialOrderDays, demandTable, leadTable }
 *   horizon: { type: 'cycles' | 'days', value }
 *   costs: null or { holding, ordering, shortage }
 * Returns summaries of average ending inventory, shortage days, percentage of shortage
 * days, average shortage quantity, number of orders and (optionally) average daily cost.
 */
export function inventoryCell({ base, M, N, reps, seed, crn, policyIndex, horizon, costs }) {
  const avgEnd = [], shortDays = [], pctShort = [], avgShort = [], orders = [], cost = [];
  const p = { ...base, M, N };
  if (horizon.type === 'days') { p.days = horizon.value; p.cycles = null; } else { p.cycles = horizon.value; p.days = null; }
  for (let r = 0; r < reps; r++) {
    const source = createDigitSource({ seed: replicationSeed(seed, r, policyIndex, crn) });
    const { totals } = simulateInventory(p, source, { summaryOnly: true });
    avgEnd.push(totals.avgEnd);
    shortDays.push(totals.shortageDays);
    pctShort.push(totals.pctShortageDays);
    avgShort.push(totals.avgShortage);
    orders.push(totals.orders);
    if (costs) cost.push(inventoryCosts(totals, costs).avgDaily);
  }
  return {
    M, N,
    days: horizon.type === 'days' ? horizon.value : horizon.value * N,
    avgEnd: summarize(avgEnd),
    shortageDays: summarize(shortDays),
    pctShortage: summarize(pctShort),
    avgShortage: summarize(avgShort),
    orders: summarize(orders),
    cost: costs ? summarize(cost) : null
  };
}

/** Lists the (M, N) pairs of a grid experiment, in row order (M outer, N inner). */
export function inventoryGrid(mFrom, mTo, mStep, nFrom, nTo, nStep) {
  const list = [];
  for (let M = mFrom; M <= mTo; M += mStep) {
    for (let N = nFrom; N <= nTo; N += nStep) list.push({ M, N });
  }
  return list;
}

/**
 * Runs all replications of one purchase quantity of the newspaper seller.
 *   base: { days, costCents, priceCents, scrapCents, typeTable, demandTables }
 * Returns the summary of total profit (cents) and the exact expected total profit.
 */
export function newspaperCell({ base, purchased, reps, seed, crn, policyIndex }) {
  const p = { ...base, purchased };
  const profits = [];
  for (let r = 0; r < reps; r++) {
    const source = createNewsSource({ seed: replicationSeed(seed, r, policyIndex, crn) });
    profits.push(simulateNewspaper(p, source, { summaryOnly: true }).totals.profit);
  }
  return {
    purchased,
    profit: summarize(profits),
    expectedTotal: expectedDailyProfit(p) * p.days
  };
}
