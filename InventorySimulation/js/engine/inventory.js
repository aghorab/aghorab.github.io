// Model A: the (M, N) periodic review inventory system (pure functions, no DOM access).
//
// Conventions (they reproduce the lecture table exactly):
//  1. Start of day t: every order due today is added to the inventory. Outstanding
//     shortage (backorder) is filled first. The result is the Beginning Inventory.
//  2. Demand is read from a two-digit random number.
//  3. If demand <= beginning inventory, Ending = Beginning - Demand. Otherwise Ending = 0
//     and the unmet demand is added to the cumulative Shortage Quantity (backlogged).
//  4. A shortage day is a day whose Shortage Quantity at the end of the day is above 0.
//  5. Review at the end of day N, 2N, 3N, ...: Q = M - Ending Inventory + Shortage Quantity.
//     A single-digit random number gives the lead time L, and the order is received at
//     the start of day t + L + 1.
//  6. Days Until Order Arrives = receipt day - t - 1: L on the review day, 0 on the day
//     before receipt, blank when no order is outstanding.
//  7. Several orders may be outstanding at the same time (for example when L >= N);
//     each one is kept in a list and received on its own day.

import { createRng, deriveSeed } from './rng.js?v=1';
import { buildAssignment, lookup, intervalText, formatBound } from './distributions.js?v=1';

/** Random digits of the lecture example (days 1 to 25 and the reviews of cycles 1 to 4). */
export const LECTURE_INVENTORY = Object.freeze({
  demandDigits: Object.freeze([24, 35, 65, 81, 54, 3, 87, 27, 73, 70, 47, 45, 48, 17, 9, 42, 87, 26, 36, 40, 7, 63, 19, 88, 94]),
  leadDigits: Object.freeze([5, 10, 3, 4])
});

/** Default parameters of the lecture example. */
export const DEFAULT_INVENTORY_PARAMS = Object.freeze({
  M: 11,
  N: 5,
  cycles: 5,
  initialInventory: 3,
  initialOrderQty: 8,
  initialOrderDays: 2    // "arrives in 2 days' time": received at the start of day 3
});

/**
 * A source of random digits for one run.
 *   demand, lead:       given digits used first (lecture or manual digits)
 *   demandOrigin, leadOrigin: label of the given digits ('lecture' or 'manual')
 *   seed:               when given, digits beyond the lists are generated from two
 *                       independent seeded streams (one for demand, one for lead time)
 *   drawFinalLead:      whether a lead time is drawn for an order placed on the last day
 *                       when no given digit remains (false in Textbook mode)
 */
export function createDigitSource({
  demand = [], lead = [], demandOrigin = 'lecture', leadOrigin = 'lecture',
  seed = null, drawFinalLead = true
} = {}) {
  const demandRng = seed === null ? null : createRng(deriveSeed(seed, 0));
  const leadRng = seed === null ? null : createRng(deriveSeed(seed, 1));
  let di = 0;
  let li = 0;
  return {
    nextDemand(k) {
      if (di < demand.length) return { value: demand[di++], origin: demandOrigin };
      di++;
      if (demandRng) return { value: demandRng.digits(k), origin: 'generated' };
      throw new Error(`Not enough random digits for demand: day ${di} needs a digit, but only ${demand.length} were given.`);
    },
    nextLead(k, isLastDay) {
      if (li < lead.length) return { value: lead[li++], origin: leadOrigin };
      if (isLastDay && !drawFinalLead) return null;
      li++;
      if (leadRng) return { value: leadRng.digits(k), origin: 'generated' };
      if (isLastDay) return null;
      throw new Error(`Not enough random digits for lead time: order ${li} needs a digit, but only ${lead.length} were given.`);
    }
  };
}

/** Builds the two random-digit assignment tables from distribution definitions. */
export function buildInventoryTables(demandDef, leadDef) {
  return {
    demandTable: buildAssignment(demandDef.values, demandDef.probs, demandDef.k),
    leadTable: buildAssignment(leadDef.values, leadDef.probs, leadDef.k)
  };
}

/** Checks the numeric parameters. Returns a list of error messages (empty when valid). */
export function validateInventoryParams(p) {
  const errors = [];
  const int = (v, name, min, max) => {
    if (!Number.isInteger(v) || v < min || v > max) errors.push(`${name} must be a whole number from ${min} to ${max}.`);
  };
  int(p.M, 'M (maximum inventory level)', 1, 10000);
  int(p.N, 'N (review period)', 1, 365);
  if (p.days !== undefined && p.days !== null) int(p.days, 'The number of days', 1, 100000);
  else int(p.cycles, 'The number of cycles', 1, 100000);
  int(p.initialInventory, 'The initial inventory', 0, 100000);
  int(p.initialOrderQty, 'The initial order quantity', 0, 100000);
  int(p.initialOrderDays, 'The days until the initial order arrives', 0, 1000);
  return errors;
}

/**
 * Simulates the (M, N) system.
 *   p: { M, N, cycles or days, initialInventory, initialOrderQty, initialOrderDays,
 *        demandTable, leadTable }
 *   source: from createDigitSource
 *   opts.summaryOnly: skip the row objects (faster for experiments)
 * Returns { rows, totals, horizon }.
 */
export function simulateInventory(p, source, opts = {}) {
  const T = p.days ?? p.N * p.cycles;
  const dk = p.demandTable.k;
  const lk = p.leadTable.k;
  const rows = [];
  let inv = p.initialInventory;
  let shortage = 0;
  let orders = [];
  let nextId = 1;
  if (p.initialOrderQty > 0) {
    orders.push({ id: 0, qty: p.initialOrderQty, placedDay: 0, lead: p.initialOrderDays, receiptDay: p.initialOrderDays + 1, initial: true });
  }
  let sumEnd = 0, shortageDays = 0, sumShortage = 0, sumUnmet = 0, placed = 0, sumQ = 0, maxOutstanding = orders.length;

  for (let t = 1; t <= T; t++) {
    // 1. Receipt at the start of the day, then backorders are filled first.
    const prevEnd = inv;
    const prevShortage = shortage;
    let received = 0;
    const receivedOrders = [];
    if (orders.length) {
      const keep = [];
      for (const o of orders) {
        if (o.receiptDay === t) { received += o.qty; receivedOrders.push(o); } else keep.push(o);
      }
      orders = keep;
    }
    let avail = inv + received;
    const filled = Math.min(avail, shortage);
    avail -= filled;
    shortage -= filled;
    const begin = avail;

    // 2. Demand.
    const dd = source.nextDemand(dk);
    const demand = lookup(p.demandTable, dd.value);

    // 3. Ending inventory and shortage (backlogged).
    let end, unmet;
    if (demand <= begin) { end = begin - demand; unmet = 0; } else { end = 0; unmet = demand - begin; }
    shortage += unmet;
    inv = end;
    const shortageDay = shortage > 0;

    // 5. Review at the end of each cycle.
    const review = t % p.N === 0;
    let Q = null, ld = null, lead = null, receiptDay = null, orderPlaced = false;
    if (review) {
      Q = Math.max(0, p.M - end + shortage);
      if (Q > 0) {
        orderPlaced = true;
        ld = source.nextLead(lk, t === T);
        if (ld) {
          lead = lookup(p.leadTable, ld.value);
          receiptDay = t + lead + 1;
        }
        orders.push({ id: nextId++, qty: Q, placedDay: t, lead, receiptDay, initial: false });
        placed++;
        sumQ += Q;
      }
    }

    sumEnd += end;
    sumShortage += shortage;
    sumUnmet += unmet;
    if (shortageDay) shortageDays++;
    if (orders.length > maxOutstanding) maxOutstanding = orders.length;

    if (!opts.summaryOnly) {
      // 6. Days until each outstanding order arrives (null when its lead time is unknown).
      const outstanding = orders
        .slice()
        .sort((a, b) => (a.receiptDay ?? Infinity) - (b.receiptDay ?? Infinity))
        .map((o) => ({ qty: o.qty, receiptDay: o.receiptDay, daysUntil: o.receiptDay === null ? null : o.receiptDay - t - 1, initial: o.initial }));
      rows.push({
        day: t,
        cycle: Math.ceil(t / p.N),
        dayInCycle: ((t - 1) % p.N) + 1,
        prevEnd,
        prevShortage,
        received,
        receivedOrders: receivedOrders.map((o) => ({ qty: o.qty, placedDay: o.placedDay, initial: o.initial })),
        filled,
        begin,
        demandDigit: dd.value,
        demandOrigin: dd.origin,
        demand,
        end,
        unmet,
        shortage,
        shortageDay,
        review,
        Q,
        orderPlaced,
        leadDigit: ld ? ld.value : null,
        leadOrigin: ld ? ld.origin : null,
        lead,
        receiptDay,
        outstanding
      });
    }
  }

  const totals = {
    days: T,
    sumEnd,
    avgEnd: T ? sumEnd / T : 0,
    shortageDays,
    pctShortageDays: T ? shortageDays / T : 0,
    sumShortage,
    avgShortage: T ? sumShortage / T : 0,
    sumUnmet,
    orders: placed,
    sumQ,
    avgQ: placed ? sumQ / placed : 0,
    maxOutstanding,
    overlapping: maxOutstanding > 1
  };
  return { rows, totals, horizon: T };
}

/** Text of the "Days Until Order Arrives" cell: "1", "2; 5" for overlapping orders, or "". */
export function daysUntilText(row) {
  return row.outstanding.filter((o) => o.daysUntil !== null).map((o) => o.daysUntil).join('; ');
}

/**
 * Optional cost extension (beyond the lecture example).
 *   costs: { holding (per unit per day), ordering (per order), shortage (per unit per day) }
 */
export function inventoryCosts(totals, costs) {
  const holding = costs.holding * totals.sumEnd;
  const ordering = costs.ordering * totals.orders;
  const shortage = costs.shortage * totals.sumShortage;
  const total = holding + ordering + shortage;
  return { holding, ordering, shortage, total, avgDaily: totals.days ? total / totals.days : 0 };
}

/**
 * Plain-language explanation of one simulated day (an array of sentences).
 * Used by the step-by-step mode.
 */
export function explainInventoryDay(row, p) {
  const out = [];
  out.push(`Day ${row.day} (cycle ${row.cycle}, day ${row.dayInCycle} of ${p.N}).`);
  if (row.received > 0) {
    const what = row.receivedOrders.map((o) => (o.initial ? `the initial order of ${o.qty} units` : `the order of ${o.qty} units placed on day ${o.placedDay}`)).join(' and ');
    out.push(`Start of the day: ${what} ${row.receivedOrders.length > 1 ? 'are' : 'is'} received.`);
    if (row.filled > 0) {
      out.push(`The outstanding shortage of ${row.prevShortage} units is filled first. Beginning inventory = ${row.prevEnd} + ${row.received} received − ${row.filled} backordered units filled = ${row.begin}.`);
    } else {
      out.push(`Beginning inventory = ${row.prevEnd} + ${row.received} received = ${row.begin}.`);
    }
  } else {
    out.push(`No order is received, so beginning inventory = ending inventory of the previous day = ${row.begin}.`);
  }
  const drow = p.demandTable.rows.find((r) => r.value === row.demand);
  const k = p.demandTable.k;
  out.push(`Random digits ${formatBound(row.demandDigit, k)} fall in the interval ${intervalText(drow, k)}, so demand = ${row.demand}.`);
  if (row.unmet === 0) {
    out.push(`Demand ${row.demand} ≤ ${row.begin} available: ending inventory = ${row.begin} − ${row.demand} = ${row.end}.`);
    if (row.shortage > 0) out.push(`The shortage of ${row.shortage} units is still outstanding, so this is a shortage day.`);
  } else {
    out.push(`Demand ${row.demand} > ${row.begin} available: ending inventory = 0, and the ${row.unmet} unmet unit${row.unmet === 1 ? ' is' : 's are'} backordered. Shortage quantity = ${row.shortage - row.unmet} + ${row.unmet} = ${row.shortage}. This is a shortage day.`);
  }
  if (row.review) {
    if (!row.orderPlaced) {
      out.push(`End of cycle ${row.cycle} (review): Q = M − Ending Inventory + Shortage = ${p.M} − ${row.end} + ${row.shortage} = ${p.M - row.end + row.shortage}, so no order is placed.`);
    } else {
      out.push(`End of cycle ${row.cycle} (review): Q = M − Ending Inventory + Shortage = ${p.M} − ${row.end} + ${row.shortage} = ${row.Q}.`);
      if (row.lead !== null) {
        const lrow = p.leadTable.rows.find((r) => r.value === row.lead);
        const lk = p.leadTable.k;
        out.push(`Lead-time random digit ${formatBound(row.leadDigit, lk)} falls in the interval ${intervalText(lrow, lk)}, so L = ${row.lead} day${row.lead === 1 ? '' : 's'}; the order is received at the start of day ${row.day} + ${row.lead} + 1 = ${row.receiptDay}.`);
      } else {
        out.push('The order would arrive after the last simulated day, so its lead time is not drawn.');
      }
    }
  }
  const pending = row.outstanding.filter((o) => o.daysUntil !== null);
  if (pending.length === 1) out.push(`Days until the order arrives: ${pending[0].daysUntil}.`);
  if (pending.length > 1) out.push(`${pending.length} orders are outstanding at the same time; days until they arrive: ${pending.map((o) => o.daysUntil).join(' and ')}.`);
  return out;
}
