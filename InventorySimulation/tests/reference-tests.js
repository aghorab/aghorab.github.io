// Reference tests of the simulation engines. The same definitions run in the
// browser (tests.html) and in Node (tests/engine.test.mjs, `node --test`).
// runAllTests() returns [{ id, title, checks: [{ name, pass, detail }] }].

import { createRng, normalizeSeed, formatDigits, parseDigit, parseDigitList } from '../js/engine/rng.js?v=1';
import {
  buildAssignment, validateProbabilities, lookup, intervalText,
  DEFAULT_DEMAND, DEFAULT_LEAD, DEFAULT_NEWSDAY, DEFAULT_NEWS_DEMAND
} from '../js/engine/distributions.js?v=1';
import {
  simulateInventory, createDigitSource, buildInventoryTables, LECTURE_INVENTORY,
  DEFAULT_INVENTORY_PARAMS, daysUntilText, validateInventoryParams, explainInventoryDay
} from '../js/engine/inventory.js?v=1';
import {
  simulateNewspaper, createNewsSource, buildNewspaperTables, LECTURE_NEWSPAPER,
  DEFAULT_NEWSPAPER_PARAMS, centsToDollars, expectedDailyProfit, validateNewspaperParams,
  explainNewspaperDay
} from '../js/engine/newspaper.js?v=1';
import { mean, stdev, tCritical975, summarize } from '../js/engine/stats.js?v=1';
import { inventoryCell, newspaperCell, inventoryGrid } from '../js/engine/experiment.js?v=1';

function group(id, title) {
  const checks = [];
  return {
    id, title, checks,
    check(name, pass, detail = '') { checks.push({ name, pass: Boolean(pass), detail: pass ? '' : detail }); },
    eq(name, actual, expected) {
      const pass = JSON.stringify(actual) === JSON.stringify(expected);
      checks.push({ name, pass, detail: pass ? '' : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}` });
    }
  };
}

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

/** Model A lecture run (M = 11, N = 5, 5 cycles) with the lecture digits. */
export function lectureInventoryRun(extra = {}) {
  const tables = buildInventoryTables(DEFAULT_DEMAND, DEFAULT_LEAD);
  const p = { ...DEFAULT_INVENTORY_PARAMS, ...tables, ...extra };
  const source = createDigitSource({
    demand: LECTURE_INVENTORY.demandDigits,
    lead: LECTURE_INVENTORY.leadDigits,
    seed: extra.seed ?? null,
    drawFinalLead: extra.seed !== undefined
  });
  return { p, ...simulateInventory(p, source) };
}

/** Model B lecture run (70 newspapers, 20 days) with the lecture digits. */
export function lectureNewspaperRun(extra = {}) {
  const tables = buildNewspaperTables(DEFAULT_NEWSDAY, DEFAULT_NEWS_DEMAND);
  const p = { ...DEFAULT_NEWSPAPER_PARAMS, ...tables, ...extra };
  const source = createNewsSource({ typeDigits: LECTURE_NEWSPAPER.typeDigits, demandDigits: LECTURE_NEWSPAPER.demandDigits });
  return { p, ...simulateNewspaper(p, source) };
}

// Section 5.4: [day, begin, digit, demand, end, shortage]
const INVENTORY_EXPECTED = [
  [1, 3, 24, 1, 2, 0], [2, 2, 35, 1, 1, 0], [3, 9, 65, 2, 7, 0], [4, 7, 81, 3, 4, 0], [5, 4, 54, 2, 2, 0],
  [6, 2, 3, 0, 2, 0], [7, 11, 87, 3, 8, 0], [8, 8, 27, 1, 7, 0], [9, 7, 73, 3, 4, 0], [10, 4, 70, 2, 2, 0],
  [11, 2, 47, 2, 0, 0], [12, 0, 45, 2, 0, 2], [13, 0, 48, 2, 0, 4], [14, 5, 17, 1, 4, 0], [15, 4, 9, 0, 4, 0],
  [16, 4, 42, 2, 2, 0], [17, 9, 87, 3, 6, 0], [18, 6, 26, 1, 5, 0], [19, 5, 36, 2, 3, 0], [20, 3, 40, 2, 1, 0],
  [21, 1, 7, 0, 1, 0], [22, 11, 63, 2, 9, 0], [23, 9, 19, 1, 8, 0], [24, 8, 88, 3, 5, 0], [25, 5, 94, 4, 1, 0]
];
// Reviews: day -> [Q, lead digit, L, receipt day]
const INVENTORY_REVIEWS = {
  5: [9, 5, 1, 7], 10: [9, 10, 3, 14], 15: [7, 3, 1, 17], 20: [10, 4, 1, 22], 25: [10, null, null, null]
};
// Days until order arrives (blank = '')
const INVENTORY_DAYS_UNTIL = ['1', '0', '', '', '1', '0', '', '', '', '3', '2', '1', '0', '', '1', '0', '', '', '', '1', '0', '', '', '', ''];
// Receipts: day -> units received
const INVENTORY_RECEIPTS = { 3: 8, 7: 9, 14: 9, 17: 7, 22: 10 };

// Section 6.4: [day, type, demand, revenue, lost, salvage, profit] (cents)
const NEWS_EXPECTED = [
  [1, 'Poor', 60, 3000, 0, 50, 740], [2, 'Fair', 50, 2500, 0, 100, 290], [3, 'Fair', 50, 2500, 0, 100, 290],
  [4, 'Fair', 70, 3500, 0, 0, 1190], [5, 'Fair', 90, 3500, 340, 0, 850], [6, 'Good', 80, 3500, 170, 0, 1020],
  [7, 'Fair', 70, 3500, 0, 0, 1190], [8, 'Poor', 60, 3000, 0, 50, 740], [9, 'Good', 70, 3500, 0, 0, 1190],
  [10, 'Good', 80, 3500, 170, 0, 1020], [11, 'Good', 80, 3500, 170, 0, 1020], [12, 'Good', 70, 3500, 0, 0, 1190],
  [13, 'Fair', 50, 2500, 0, 100, 290], [14, 'Fair', 80, 3500, 170, 0, 1020], [15, 'Poor', 70, 3500, 0, 0, 1190],
  [16, 'Good', 80, 3500, 170, 0, 1020], [17, 'Good', 60, 3000, 0, 50, 740], [18, 'Poor', 50, 2500, 0, 100, 290],
  [19, 'Fair', 70, 3500, 0, 0, 1190], [20, 'Fair', 80, 3500, 170, 0, 1020]
];

function testDistributions() {
  const g = group(1, 'Random-digit assignment tables (Sections 5.2 and 6.2)');
  const dem = buildAssignment(DEFAULT_DEMAND.values, DEFAULT_DEMAND.probs, 2);
  g.eq('Demand intervals', dem.rows.map((r) => intervalText(r, 2)), ['01 to 10', '11 to 35', '36 to 70', '71 to 91', '92 to 00']);
  g.eq('Demand cumulative probabilities', dem.rows.map((r) => r.cum), [0.10, 0.35, 0.70, 0.91, 1.00]);
  const lead = buildAssignment(DEFAULT_LEAD.values, DEFAULT_LEAD.probs, 1);
  g.eq('Lead-time intervals', lead.rows.map((r) => intervalText(r, 1)), ['1 to 6', '7 to 9', '0']);
  g.eq('Lead-time cumulative probabilities', lead.rows.map((r) => r.cum), [0.6, 0.9, 1.0]);
  const type = buildAssignment(DEFAULT_NEWSDAY.values, DEFAULT_NEWSDAY.probs, 2);
  g.eq('Newsday intervals', type.rows.map((r) => intervalText(r, 2)), ['01 to 35', '36 to 80', '81 to 00']);
  const expected = {
    Good: ['01 to 03', '04 to 08', '09 to 23', '24 to 43', '44 to 78', '79 to 93', '94 to 00'],
    Fair: ['01 to 10', '11 to 28', '29 to 68', '69 to 88', '89 to 96', '97 to 00', ''],
    Poor: ['01 to 44', '45 to 66', '67 to 82', '83 to 94', '95 to 00', '', '']
  };
  for (const t of ['Good', 'Fair', 'Poor']) {
    const tab = buildAssignment(DEFAULT_NEWS_DEMAND.values, DEFAULT_NEWS_DEMAND.probs[t], 2);
    g.eq(`Newspapers demanded, ${t} intervals`, tab.rows.map((r) => intervalText(r, 2)), expected[t]);
  }
  g.eq('Two-digit 00 (100) maps to the last interval (demand 4)', lookup(dem, 100), 4);
  g.eq('Two-digit 0 typed as 0 also maps to 100 (demand 4)', lookup(dem, 0), 4);
  g.eq('Two-digit 01 maps to demand 0', lookup(dem, 1), 0);
  g.eq('Boundary 35 maps to demand 1 and 36 to demand 2', [lookup(dem, 35), lookup(dem, 36)], [1, 2]);
  g.eq('Single-digit 0 (10) maps to lead time 3', lookup(lead, 10), 3);
  g.eq('Formatting: 100 with two digits is "00", 3 is "03"', [formatDigits(100, 2), formatDigits(3, 2)], ['00', '03']);
  g.eq('Formatting: 10 with one digit is "0"', formatDigits(10, 1), '0');
  g.eq('Parsing: "00" is 100 and "0" is 10', [parseDigit('00', 2), parseDigit('0', 1)], [100, 10]);
  g.eq('Parsing a list with commas and spaces', parseDigitList('24, 35 65;00', 2).values, [24, 35, 65, 100]);
  g.check('Parsing rejects a three-digit entry for two-digit numbers', parseDigitList('245', 2).errors.length === 1);
  return g;
}

function testInventoryLecture() {
  const g = group(2, 'Model A: lecture example, M = 11, N = 5, 5 cycles (Section 5.4)');
  const { rows, totals } = lectureInventoryRun();
  g.eq('Number of days', rows.length, 25);
  for (const [day, begin, digit, demand, end, shortage] of INVENTORY_EXPECTED) {
    const r = rows[day - 1];
    g.eq(`Day ${day}: begin, digit, demand, end, shortage`, [r.begin, r.demandDigit, r.demand, r.end, r.shortage], [begin, digit, demand, end, shortage]);
  }
  for (const [day, [Q, ld, L, receipt]] of Object.entries(INVENTORY_REVIEWS)) {
    const r = rows[day - 1];
    g.eq(`Day ${day} review: Q, lead digit, L, receipt day`, [r.Q, r.leadDigit, r.lead, r.receiptDay], [Q, ld, L, receipt]);
  }
  g.eq('Only days 5, 10, 15, 20 and 25 are review days', rows.filter((r) => r.review).map((r) => r.day), [5, 10, 15, 20, 25]);
  g.eq('Days Until Order Arrives column', rows.map(daysUntilText), INVENTORY_DAYS_UNTIL);
  g.eq('Receipt days and quantities', Object.fromEntries(rows.filter((r) => r.received > 0).map((r) => [r.day, r.received])), INVENTORY_RECEIPTS);
  g.eq('Day 14: 4 backordered units filled from the 9 received', [rows[13].received, rows[13].filled, rows[13].begin], [9, 4, 5]);
  g.eq('Cycle and day-within-cycle of day 12', [rows[11].cycle, rows[11].dayInCycle], [3, 2]);
  g.eq('Sum of ending inventory', totals.sumEnd, 88);
  g.check('Average ending inventory = 3.52', close(totals.avgEnd, 3.52), `got ${totals.avgEnd}`);
  g.eq('Shortage days', totals.shortageDays, 2);
  g.eq('Shortage days are days 12 and 13', rows.filter((r) => r.shortageDay).map((r) => r.day), [12, 13]);
  g.eq('Orders placed', totals.orders, 5);
  g.check('No overlapping orders in the lecture example', !totals.overlapping);
  const ex = explainInventoryDay(rows[2], lectureInventoryRun().p).join(' ');
  g.check('Explanation of day 3 shows "Beginning inventory = 1 + 8 received = 9"', ex.includes('Beginning inventory = 1 + 8 received = 9'), ex);
  const ex5 = explainInventoryDay(rows[4], lectureInventoryRun().p).join(' ');
  g.check('Explanation of day 5 shows "Q = M − Ending Inventory + Shortage = 11 − 2 + 0 = 9"', ex5.includes('11 − 2 + 0 = 9'), ex5);
  return g;
}

function testInventoryTenCycles() {
  const g = group(3, 'Model A: 10-cycle assignment preset (lecture digits, then seeded digits)');
  const a = lectureInventoryRun({ cycles: 10, seed: 2024 });
  const b = lectureInventoryRun({ cycles: 10, seed: 2024 });
  g.eq('50 days are simulated', a.rows.length, 50);
  g.check('Days 1 to 25 equal the lecture table', a.rows.slice(0, 25).every((r, i) => r.begin === INVENTORY_EXPECTED[i][1] && r.end === INVENTORY_EXPECTED[i][4] && r.shortage === INVENTORY_EXPECTED[i][5]));
  g.check('Days 1 to 25 use lecture demand digits', a.rows.slice(0, 25).every((r) => r.demandOrigin === 'lecture'));
  g.check('Days 26 to 50 use generated demand digits', a.rows.slice(25).every((r) => r.demandOrigin === 'generated'));
  g.check('Reviews of cycles 1 to 4 use lecture lead digits and later reviews generated ones',
    a.rows.filter((r) => r.orderPlaced).every((r) => r.leadOrigin === (r.day <= 20 ? 'lecture' : 'generated')));
  g.check('The same seed reproduces the same 50 days', JSON.stringify(a.rows) === JSON.stringify(b.rows));
  g.check('The order of cycle 5 now has a lead time', a.rows[24].lead !== null);
  return g;
}

function testNewspaperLecture() {
  const g = group(4, 'Model B: lecture example, 70 newspapers, 20 days (Section 6.4)');
  const { rows, totals } = lectureNewspaperRun();
  g.eq('Number of days', rows.length, 20);
  for (const [day, type, demand, rev, lost, salv, profit] of NEWS_EXPECTED) {
    const r = rows[day - 1];
    g.eq(`Day ${day}: type, demand, revenue, lost profit, salvage, profit (cents)`, [r.type, r.demand, r.revenue, r.lostProfit, r.salvage, r.profit], [type, demand, rev, lost, salv, profit]);
  }
  g.eq('Total revenue $645.00', centsToDollars(totals.revenue), '645.00');
  g.eq('Total cost $462.00', centsToDollars(totals.cost), '462.00');
  g.eq('Total lost profit $13.60', centsToDollars(totals.lostProfit), '13.60');
  g.eq('Total salvage $5.50', centsToDollars(totals.salvage), '5.50');
  g.eq('Total profit $174.90', centsToDollars(totals.profit), '174.90');
  g.eq('Total profit is exactly 17490 cents (integer arithmetic)', totals.profit, 17490);
  const five = lectureNewspaperRun({ days: 5 });
  g.eq('Five-day preset: profits of days 1 and 5', [five.rows[0].profit, five.rows[4].profit], [740, 850]);
  const ex = explainNewspaperDay(rows[4], five.p).join(' ');
  g.check('Explanation of day 5 shows "lost profit = 20 × $0.17 = $3.40"', ex.includes('lost profit = 20 × $0.17 = $3.40'), ex);
  g.eq('Cents formatting of negative values', centsToDollars(-340), '-3.40');
  return g;
}

function testRng() {
  const g = group(5, 'Seeded random-number generator');
  const a = createRng(12345), b = createRng(12345), c = createRng(54321);
  const sa = Array.from({ length: 20 }, () => a.digits(2));
  const sb = Array.from({ length: 20 }, () => b.digits(2));
  const sc = Array.from({ length: 20 }, () => c.digits(2));
  g.eq('The same seed gives the same sequence', sa, sb);
  g.check('A different seed gives a different sequence', JSON.stringify(sa) !== JSON.stringify(sc));
  g.eq('Text seeds are accepted and reproducible', normalizeSeed('inventory'), normalizeSeed('inventory'));
  for (const k of [1, 2]) {
    const rng = createRng(777 + k);
    const scale = 10 ** k;
    const counts = new Array(scale + 1).fill(0);
    const n = 100000;
    let outside = 0;
    for (let i = 0; i < n; i++) {
      const d = rng.digits(k);
      if (d < 1 || d > scale) outside++; else counts[d]++;
    }
    const e = n / scale;
    const chi = counts.slice(1).reduce((s, c) => s + (c - e) ** 2 / e, 0);
    // Critical chi-square values at the 0.001 level: df 9 gives 27.88, df 99 gives 148.23.
    const crit = k === 1 ? 27.88 : 148.23;
    g.check(`${k}-digit numbers stay in 1 to ${scale}`, outside === 0, `${outside} values outside`);
    g.check(`${k}-digit frequencies: every value within 10% of ${e} over 100,000 draws`, counts.slice(1).every((c) => Math.abs(c - e) <= 0.1 * e), `counts ${counts.slice(1).join(',')}`);
    g.check(`${k}-digit chi-square statistic ${chi.toFixed(1)} is below ${crit}`, chi < crit, `chi-square ${chi}`);
  }
  return g;
}

function testEdgeCases() {
  const g = group(6, 'Edge cases');
  const tables = buildInventoryTables(DEFAULT_DEMAND, DEFAULT_LEAD);

  // Demand larger than all stock for several days: backorders accumulate.
  {
    const p = { M: 5, N: 5, cycles: 1, initialInventory: 1, initialOrderQty: 0, initialOrderDays: 0, ...tables };
    const { rows, totals } = simulateInventory(p, createDigitSource({ demand: [100, 100, 100, 100, 100], lead: [1] }));
    g.eq('Backorders accumulate: shortage 3, 7, 11, 15, 19', rows.map((r) => r.shortage), [3, 7, 11, 15, 19]);
    g.eq('Ending inventory stays 0', rows.map((r) => r.end), [0, 0, 0, 0, 0]);
    g.eq('Q = M − 0 + 19 = 24', rows[4].Q, 24);
    g.eq('Five shortage days', totals.shortageDays, 5);
  }

  // Lead time >= N: overlapping orders.
  {
    const leadDef = { values: [1, 2, 3], probs: [0, 0, 1], k: 1 };
    const t = buildInventoryTables(DEFAULT_DEMAND, leadDef);
    const p = { M: 6, N: 2, cycles: 6, initialInventory: 4, initialOrderQty: 0, initialOrderDays: 0, ...t };
    const { rows, totals } = simulateInventory(p, createDigitSource({ seed: 99 }));
    g.check('Lead time 3 with N = 2 creates overlapping orders', totals.overlapping && totals.maxOutstanding >= 2);
    g.check('Every order is received on day placed + 3 + 1', rows.filter((r) => r.orderPlaced).every((r) => r.receiptDay === r.day + 4));
    let ok = true;
    const placed = {};
    rows.forEach((r) => { if (r.orderPlaced) placed[r.receiptDay] = (placed[r.receiptDay] || 0) + r.Q; });
    rows.forEach((r) => { if ((placed[r.day] || 0) !== r.received) ok = false; });
    g.check('Each order is received exactly once, on its own receipt day', ok);
    let prevNet = 4, bal = true;
    rows.forEach((r) => { const net = r.end - r.shortage; if (net !== prevNet + r.received - r.demand) bal = false; prevNet = net; });
    g.check('Inventory balance: net stock = previous net stock + received − demand, every day', bal);
    g.check('Two orders appear in "Days Until Order Arrives" when they overlap', rows.some((r) => daysUntilText(r).includes(';')));
  }

  // N = 1: a review every day.
  {
    const p = { M: 4, N: 1, cycles: 10, initialInventory: 4, initialOrderQty: 0, initialOrderDays: 0, ...tables };
    const { rows } = simulateInventory(p, createDigitSource({ seed: 5 }));
    g.check('N = 1: every day is a review day', rows.every((r) => r.review));
    g.check('N = 1: cycle number equals the day', rows.every((r) => r.cycle === r.day && r.dayInCycle === 1));
  }

  // Zero-probability entries.
  {
    const def = { values: [0, 1, 2], probs: [0.5, 0, 0.5], k: 2 };
    const tab = buildAssignment(def.values, def.probs, 2);
    g.eq('A zero-probability value has no interval', intervalText(tab.rows[1], 2), '');
    let never = true;
    for (let d = 1; d <= 100; d++) if (lookup(tab, d) === 1) never = false;
    g.check('A zero-probability value is never drawn', never);
  }

  // Invalid probability sums and values.
  g.check('Sum 0.90 is rejected', !validateProbabilities([0.5, 0.4], 2).ok);
  g.check('Sum 1.10 is rejected', !validateProbabilities([0.6, 0.5], 2).ok);
  g.check('A negative probability is rejected', !validateProbabilities([1.2, -0.2], 2).ok);
  g.check('0.25 is rejected for single-digit random numbers', !validateProbabilities([0.25, 0.75], 1).ok);
  g.check('0.1 + 0.2 + 0.7 is accepted despite floating-point rounding', validateProbabilities([0.1, 0.2, 0.7], 1).ok);
  g.check('Duplicate values are rejected', !validateProbabilities([0.5, 0.5], 1, [1, 1]).ok);
  let threw = false;
  try { buildAssignment([1, 2], [0.3, 0.3], 1); } catch (e) { threw = true; }
  g.check('Building a table from invalid probabilities throws an error', threw);
  g.check('Invalid parameters are reported (N = 0)', validateInventoryParams({ ...DEFAULT_INVENTORY_PARAMS, N: 0 }).length === 1);
  g.check('Newspapers must be bought in bundles (75 is rejected)', validateNewspaperParams({ ...DEFAULT_NEWSPAPER_PARAMS, purchased: 75 }).length === 1);
  let manualErr = false;
  try {
    simulateInventory({ ...DEFAULT_INVENTORY_PARAMS, ...tables }, createDigitSource({ demand: [1, 2, 3], lead: [], demandOrigin: 'manual' }));
  } catch (e) { manualErr = /Not enough random digits/.test(e.message); }
  g.check('Manual digits: too few demand digits gives a clear error', manualErr);
  return g;
}

function testStatsAndExperiments() {
  const g = group(7, 'Statistics and experiment labs');
  const x = [2, 4, 4, 4, 5, 5, 7, 9];
  g.check('Mean of 2, 4, 4, 4, 5, 5, 7, 9 is 5', close(mean(x), 5));
  g.check('Sample standard deviation is 2.138', close(stdev(x), 2.138089935, 1e-6));
  g.check('t(0.975, 10) = 2.2281', close(tCritical975(10), 2.2281, 1e-4));
  g.check('t(0.975, 99) = 1.9842', close(tCritical975(99), 1.9842, 1e-4));
  g.check('t(0.975, 999) = 1.9623', close(tCritical975(999), 1.9623, 1e-4));
  const s = summarize(x);
  g.check('95% confidence interval half-width = 2.365 × 2.138 / √8', close(s.half, 2.3646 * stdev(x) / Math.sqrt(8), 1e-6));

  const tables = buildInventoryTables(DEFAULT_DEMAND, DEFAULT_LEAD);
  const base = { initialInventory: 3, initialOrderQty: 8, initialOrderDays: 2, ...tables };
  const cellA = inventoryCell({ base, M: 11, N: 5, reps: 30, seed: 1, crn: true, policyIndex: 0, horizon: { type: 'cycles', value: 10 }, costs: null });
  const cellB = inventoryCell({ base, M: 11, N: 5, reps: 30, seed: 1, crn: true, policyIndex: 7, horizon: { type: 'cycles', value: 10 }, costs: null });
  const cellC = inventoryCell({ base, M: 11, N: 5, reps: 30, seed: 1, crn: false, policyIndex: 7, horizon: { type: 'cycles', value: 10 }, costs: null });
  g.check('With common random numbers, the same policy gives identical results in any grid position', close(cellA.avgEnd.mean, cellB.avgEnd.mean));
  g.check('Without common random numbers, each grid position has its own streams', !close(cellA.avgEnd.mean, cellC.avgEnd.mean));
  g.eq('Grid 8 to 16 by 2 to 8 has 63 policies', inventoryGrid(8, 16, 1, 2, 8, 1).length, 63);
  const costCell = inventoryCell({ base, M: 11, N: 5, reps: 5, seed: 1, crn: true, policyIndex: 0, horizon: { type: 'days', value: 40 }, costs: { holding: 1, ordering: 0, shortage: 0 } });
  g.check('Holding cost 1 per unit-day equals the average ending inventory', close(costCell.cost.mean, costCell.avgEnd.mean, 1e-9));

  const nt = buildNewspaperTables(DEFAULT_NEWSDAY, DEFAULT_NEWS_DEMAND);
  const nbase = { ...DEFAULT_NEWSPAPER_PARAMS, ...nt };
  const exact = expectedDailyProfit({ ...nbase, purchased: 70 });
  const long = simulateNewspaper({ ...nbase, purchased: 70, days: 200000 }, createNewsSource({ seed: 3 }), { summaryOnly: true });
  const simDaily = long.totals.profit / 200000;
  g.check(`Simulated daily profit over 200,000 days (${(simDaily / 100).toFixed(3)}) is within 1% of the exact expected value (${(exact / 100).toFixed(3)})`, Math.abs(simDaily - exact) / exact < 0.01, `simulated ${simDaily}, exact ${exact}`);
  const ncell = newspaperCell({ base: nbase, purchased: 70, reps: 50, seed: 9, crn: true, policyIndex: 0 });
  g.check('Newspaper experiment cell returns 50 replications with a confidence interval', ncell.profit.n === 50 && ncell.profit.low < ncell.profit.mean && ncell.profit.high > ncell.profit.mean);
  return g;
}

export function runAllTests() {
  return [
    testDistributions(),
    testInventoryLecture(),
    testInventoryTenCycles(),
    testNewspaperLecture(),
    testRng(),
    testEdgeCases(),
    testStatsAndExperiments()
  ];
}
