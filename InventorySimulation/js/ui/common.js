// Shared user-interface helpers: page chrome, tabs, number formatting, tables,
// CSV export, copy to clipboard, charts, PNG export and the distribution editors.
// This module touches the DOM; the engines never do.

import { CONFIG } from '../config.js?v=1';
import { buildAssignment, validateProbabilities, intervalText, cloneDef } from '../engine/distributions.js?v=1';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Number with d decimals; '' for null. */
export function fmt(x, d = 2) {
  if (x === null || x === undefined || Number.isNaN(x)) return '';
  return Number(x).toFixed(d);
}

/** Percentage with d decimals: 0.08 gives "8.0%". */
export function pct(x, d = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return '';
  return `${(x * 100).toFixed(d)}%`;
}

export const store = {
  get(key, fallback = null) {
    try {
      const v = window.localStorage.getItem(`invsim.${key}`);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try { window.localStorage.setItem(`invsim.${key}`, String(value)); } catch (e) { /* storage unavailable */ }
  }
};

export function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A new random seed for "New seed" buttons (the engines themselves never use Math.random). */
export function newSeed() {
  if (window.crypto && window.crypto.getRandomValues) {
    return window.crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  }
  return Math.floor(Math.random() * 1000000);
}

/** Lets the browser paint between chunks of a long calculation. */
export const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Reads an integer input; returns NaN when the text is not a whole number. */
export function intValue(el) {
  const t = String(el.value).trim();
  return /^-?\d+$/.test(t) ? Number(t) : NaN;
}

/** Reads a decimal input; returns NaN when empty or invalid. */
export function numValue(el) {
  const t = String(el.value).trim();
  return t === '' ? NaN : Number(t);
}

/** Query-string parameters of the page (for instructor links such as ?practice=1). */
export function urlParams() {
  return new URLSearchParams(window.location.search);
}

/** Updates the query string without reloading the page. */
export function setUrlParam(key, value) {
  const params = urlParams();
  if (value === null || value === undefined || value === '') params.delete(key); else params.set(key, value);
  const q = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
}

// ---------------------------------------------------------------------------
// Page chrome: theme, presentation mode and footer
// ---------------------------------------------------------------------------

const themeListeners = [];
export function onThemeChange(fn) { themeListeners.push(fn); }

export function initChrome() {
  const root = document.documentElement;
  const savedTheme = store.get('theme');
  if (savedTheme === 'light' || savedTheme === 'dark') root.dataset.theme = savedTheme;

  const footer = $('#site-credit');
  if (footer) footer.textContent = CONFIG.credit;

  const themeBtn = $('#theme-toggle');
  if (themeBtn) {
    const label = () => {
      const dark = currentThemeIsDark();
      themeBtn.textContent = dark ? 'Light theme' : 'Dark theme';
      themeBtn.setAttribute('aria-label', dark ? 'Switch to the light theme' : 'Switch to the dark theme');
    };
    label();
    themeBtn.addEventListener('click', () => {
      root.dataset.theme = currentThemeIsDark() ? 'light' : 'dark';
      store.set('theme', root.dataset.theme);
      label();
      themeListeners.forEach((fn) => fn());
    });
  }

  const presBtn = $('#presentation-toggle');
  if (presBtn) {
    const apply = (on) => {
      document.body.classList.toggle('presentation', on);
      presBtn.setAttribute('aria-pressed', String(on));
    };
    apply(store.get('presentation') === '1');
    presBtn.addEventListener('click', () => {
      const on = !document.body.classList.contains('presentation');
      apply(on);
      store.set('presentation', on ? '1' : '0');
      themeListeners.forEach((fn) => fn());
    });
  }
}

function currentThemeIsDark() {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ---------------------------------------------------------------------------
// Tabs (WAI-ARIA tab pattern with arrow-key navigation)
// ---------------------------------------------------------------------------

export function setupTabs(tablist, onSelect) {
  const tabs = () => $$('[role="tab"]', tablist);
  function select(tab, focus = false) {
    for (const t of tabs()) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
    if (focus) tab.focus();
    if (onSelect) onSelect(tab.dataset.tab);
  }
  tablist.addEventListener('click', (ev) => {
    const tab = ev.target.closest('[role="tab"]');
    if (tab) select(tab);
  });
  tablist.addEventListener('keydown', (ev) => {
    const list = tabs();
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (ev.key === 'ArrowRight') j = (i + 1) % list.length;
    if (ev.key === 'ArrowLeft') j = (i - 1 + list.length) % list.length;
    if (ev.key === 'Home') j = 0;
    if (ev.key === 'End') j = list.length - 1;
    if (j !== null) { ev.preventDefault(); select(list[j], true); }
  });
  return { select: (name) => select($(`[data-tab="${name}"]`, tablist)) };
}

// ---------------------------------------------------------------------------
// Tables, CSV and clipboard
// ---------------------------------------------------------------------------

/** Marks one table row as current and scrolls it into view inside its scroll box. */
export function markCurrentRow(table, index) {
  const prev = $('tr.current', table);
  if (prev) prev.classList.remove('current');
  if (index === null || index < 0) return;
  const row = $(`tbody tr[data-i="${index}"]`, table);
  if (!row) return;
  row.classList.add('current');
  const box = table.closest('.table-scroll');
  if (box && box.scrollHeight > box.clientHeight) {
    const top = row.offsetTop - box.clientHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Builds CSV text from a header and rows (arrays). */
export function toCSV(header, rows) {
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) lines.push(r.map(csvCell).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Offers a file as a download. */
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCSV(filename, header, rows) {
  downloadBlob(filename, new Blob(['﻿' + toCSV(header, rows)], { type: 'text/csv;charset=utf-8' }));
}

/** Copies tab-separated text (pastes into Excel as a table). Returns true on success. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    return ok;
  }
}

export function toTSV(header, rows) {
  return [header, ...rows].map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))).join('\t')).join('\n');
}

/** Shows a short message in a status element for a few seconds. */
export function flash(el, text) {
  el.textContent = text;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = ''; }, 4000);
}

// ---------------------------------------------------------------------------
// Charts (Chart.js 4; the page still works when the library cannot load)
// ---------------------------------------------------------------------------

const charts = new Map();

export function chartAvailable() {
  return typeof window.Chart === 'function';
}

/** Paints the chart background so that a downloaded PNG is not transparent. */
const backgroundPlugin = {
  id: 'pageBackground',
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = cssVar('--surface') || '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
};

/**
 * Draws a chart in `box` (a .chart-box element). `build(colors)` returns the
 * Chart.js configuration. If Chart.js is missing, a short message replaces the chart.
 */
export function drawChart(box, build) {
  const old = charts.get(box);
  if (old) { old.destroy(); charts.delete(box); }
  if (!chartAvailable()) {
    box.innerHTML = '<div class="chart-fallback">The chart library could not be loaded, so this chart is not shown. The same values appear in the data table below the chart.</div>';
    return null;
  }
  box.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', box.dataset.label || 'Chart');
  box.appendChild(canvas);
  const colors = {
    c1: cssVar('--chart-1'), c2: cssVar('--chart-2'), c3: cssVar('--chart-3'),
    stock: cssVar('--stock'), short: cssVar('--short'), review: cssVar('--review'), receipt: cssVar('--receipt'),
    ok: cssVar('--ok'), bad: cssVar('--bad'), focus: cssVar('--focus'),
    text: cssVar('--text'), muted: cssVar('--muted'), grid: cssVar('--border'), surface: cssVar('--surface')
  };
  const cfg = build(colors);
  const big = document.body.classList.contains('presentation');
  cfg.plugins = [backgroundPlugin, ...(cfg.plugins || [])];
  cfg.options = cfg.options || {};
  cfg.options.responsive = true;
  cfg.options.maintainAspectRatio = false;
  // No animation: charts are redrawn often, and a PNG export must never capture a half-drawn chart.
  cfg.options.animation = false;
  cfg.options.plugins = { ...(cfg.options.plugins || {}) };
  cfg.options.plugins.legend = { ...(cfg.options.plugins.legend || {}), labels: { color: colors.text, font: { size: big ? 16 : 12 }, ...((cfg.options.plugins.legend || {}).labels || {}) } };
  for (const axis of Object.values(cfg.options.scales || {})) {
    axis.ticks = { color: colors.muted, font: { size: big ? 15 : 12 }, ...(axis.ticks || {}) };
    axis.grid = { color: colors.grid, ...(axis.grid || {}) };
    if (axis.title) axis.title = { display: true, color: colors.text, font: { size: big ? 15 : 12 }, ...axis.title };
  }
  const chart = new window.Chart(canvas, cfg);
  charts.set(box, chart);
  return chart;
}

/** Downloads the chart in `box` as a PNG image. Returns false when there is no chart. */
export function downloadChartPNG(box, filename) {
  const chart = charts.get(box);
  if (!chart) return false;
  const a = document.createElement('a');
  a.href = chart.toBase64Image('image/png', 1);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

// ---------------------------------------------------------------------------
// Distribution editors
// ---------------------------------------------------------------------------

const allowEdit = () => CONFIG.enableProbabilityEditing;

function parseProb(text) {
  const t = String(text).trim();
  return t === '' ? NaN : Number(t);
}

/**
 * Editor of one distribution: value, probability, cumulative probability and the
 * random-digit assignment. The table is regenerated after every edit.
 *   opts: { id, def: { name, values, probs, k }, valueLabel, numericValues (values editable),
 *           onChange(def, ok) }
 * Returns { get() -> def, ok() -> bool, reset() }.
 */
export function createDistEditor(container, opts) {
  const original = cloneDef(opts.def);
  let def = cloneDef(opts.def);
  let valid = true;

  function build(focusId = null) {
    const check = validateProbabilities(def.probs, def.k, def.values);
    const valueErrors = [];
    if (opts.numericValues) {
      def.values.forEach((v, i) => {
        if (!Number.isInteger(v) || v < (opts.minValue ?? 0)) valueErrors.push(`Row ${i + 1}: the value must be a whole number of at least ${opts.minValue ?? 0}.`);
      });
    }
    valid = check.ok && valueErrors.length === 0;
    const table = valid ? buildAssignment(def.values, def.probs, def.k) : null;
    const edit = allowEdit();
    let cum = 0;
    const rows = def.values.map((v, i) => {
      cum += Number.isFinite(def.probs[i]) ? def.probs[i] : 0;
      const valueCell = edit && opts.numericValues
        ? `<label class="visually-hidden" for="${opts.id}-v-${i}">${esc(opts.valueLabel)} in row ${i + 1}</label><input class="prob-input" type="number" step="1" id="${opts.id}-v-${i}" data-row="${i}" data-kind="value" value="${esc(v)}">`
        : esc(v);
      const probCell = edit
        ? `<label class="visually-hidden" for="${opts.id}-p-${i}">Probability of ${esc(v)}</label><input class="prob-input" type="number" min="0" max="1" step="${1 / 10 ** def.k}" id="${opts.id}-p-${i}" data-row="${i}" data-kind="prob" value="${Number.isFinite(def.probs[i]) ? def.probs[i] : ''}">`
        : fmt(def.probs[i], def.k);
      return `<tr><td>${valueCell}</td><td>${probCell}</td><td>${valid ? fmt(table.rows[i].cum, def.k) : fmt(cum, def.k)}</td><td class="mono">${valid ? intervalText(table.rows[i], def.k) : '-'}</td></tr>`;
    }).join('');
    const sum = def.probs.reduce((s, p) => s + (Number.isFinite(p) ? p : 0), 0);
    container.innerHTML = `
      <h3 id="${opts.id}-title">${esc(def.name)} <span class="muted small">(${def.k === 1 ? 'single-digit random numbers, 1 to 10, where 0 represents 10' : `${def.k}-digit random numbers, ${'0'.repeat(def.k - 1)}1 to ${10 ** def.k}, where ${'0'.repeat(def.k)} represents ${10 ** def.k}`})</span></h3>
      <div class="table-scroll"><table class="plain dist-table" aria-labelledby="${opts.id}-title">
        <thead><tr><th scope="col">${esc(opts.valueLabel)}</th><th scope="col">Probability</th><th scope="col">Cumulative probability</th><th scope="col">Random-digit assignment</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th scope="row">Sum</th><td>${fmt(sum, def.k)}</td><td colspan="2"></td></tr></tfoot>
      </table></div>
      ${edit ? `<div class="button-row">
        ${opts.numericValues ? `<button type="button" data-act="add">Add a row</button><button type="button" data-act="remove" ${def.values.length <= 1 ? 'disabled' : ''}>Remove the last row</button>` : ''}
        <button type="button" data-act="reset">Restore the lecture values</button></div>` : ''}
      <div class="error" role="alert">${[...check.errors, ...valueErrors].map(esc).join('<br>')}</div>`;
    $$('input', container).forEach((inp) => inp.addEventListener('change', () => {
      const i = Number(inp.dataset.row);
      if (inp.dataset.kind === 'prob') def.probs[i] = parseProb(inp.value);
      else def.values[i] = parseProb(inp.value);
      build(inp.id);
      opts.onChange(cloneDef(def), valid);
    }));
    $$('button[data-act]', container).forEach((btn) => btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'add') {
        const last = def.values.length ? def.values[def.values.length - 1] : 0;
        def.values.push(Number.isFinite(last) ? last + 1 : 0);
        def.probs.push(0);
      } else if (act === 'remove') {
        def.values.pop();
        def.probs.pop();
      } else {
        def = cloneDef(original);
      }
      build();
      opts.onChange(cloneDef(def), valid);
    }));
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) el.focus();
    }
  }

  build();
  return {
    get: () => cloneDef(def),
    ok: () => valid,
    reset() { def = cloneDef(original); build(); }
  };
}

/**
 * Editor of a conditional distribution with several columns (newspapers demanded
 * for good, fair and poor newsdays). Shows the probability table, the cumulative
 * probabilities and the random-digit assignment of every column.
 *   opts: { id, def: { name, values, probs: { col: [...] }, k }, columns, valueLabel, onChange(def, ok) }
 */
export function createMultiDistEditor(container, opts) {
  const original = cloneDef(opts.def);
  let def = cloneDef(opts.def);
  let valid = true;
  const cols = opts.columns;

  function build(focusId = null) {
    const errors = [];
    const tables = {};
    def.values.forEach((v, i) => {
      if (!Number.isInteger(v) || v < 0) errors.push(`Row ${i + 1}: the demand must be a whole number of at least 0.`);
    });
    for (const c of cols) {
      const chk = validateProbabilities(def.probs[c], def.k, def.values);
      if (!chk.ok) chk.errors.forEach((e) => errors.push(`${c} column: ${e}`));
      else tables[c] = buildAssignment(def.values, def.probs[c], def.k);
    }
    valid = errors.length === 0;
    const edit = allowEdit();
    const probRows = def.values.map((v, i) => `<tr><td>${edit
      ? `<label class="visually-hidden" for="${opts.id}-v-${i}">Demand in row ${i + 1}</label><input class="prob-input" type="number" step="1" min="0" id="${opts.id}-v-${i}" data-row="${i}" data-kind="value" value="${esc(v)}">`
      : esc(v)}</td>${cols.map((c, j) => `<td>${edit
      ? `<label class="visually-hidden" for="${opts.id}-p-${j}-${i}">Probability of demand ${esc(v)} on a ${esc(c.toLowerCase())} day</label><input class="prob-input" type="number" min="0" max="1" step="0.01" id="${opts.id}-p-${j}-${i}" data-row="${i}" data-col="${esc(c)}" data-kind="prob" value="${Number.isFinite(def.probs[c][i]) ? def.probs[c][i] : ''}">`
      : fmt(def.probs[c][i], def.k)}</td>`).join('')}</tr>`).join('');
    const sums = cols.map((c) => fmt(def.probs[c].reduce((s, p) => s + (Number.isFinite(p) ? p : 0), 0), def.k));
    const cumRows = def.values.map((v, i) => `<tr><td>${esc(v)}</td>${cols.map((c) => `<td>${tables[c] ? fmt(tables[c].rows[i].cum, def.k) : '-'}</td>`).join('')}</tr>`).join('');
    const asgRows = def.values.map((v, i) => `<tr><td>${esc(v)}</td>${cols.map((c) => `<td class="mono">${tables[c] ? intervalText(tables[c].rows[i], def.k) : '-'}</td>`).join('')}</tr>`).join('');
    const head = (first) => `<thead><tr><th scope="col">${esc(first)}</th>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>`;
    container.innerHTML = `
      <h3>${esc(def.name)} <span class="muted small">(two-digit random numbers, 01 to 100, where 00 represents 100)</span></h3>
      <div class="dist-grid">
        <div><h4 id="${opts.id}-t1">Distribution of newspapers demanded</h4>
          <div class="table-scroll"><table class="plain dist-table" aria-labelledby="${opts.id}-t1">${head(opts.valueLabel)}<tbody>${probRows}</tbody>
          <tfoot><tr><th scope="row">Sum</th>${sums.map((s) => `<td>${s}</td>`).join('')}</tr></tfoot></table></div></div>
        <div><h4 id="${opts.id}-t2">Cumulative probabilities</h4>
          <div class="table-scroll"><table class="plain dist-table" aria-labelledby="${opts.id}-t2">${head(opts.valueLabel)}<tbody>${cumRows}</tbody></table></div></div>
        <div><h4 id="${opts.id}-t3">Random-digit assignment for newspapers demanded</h4>
          <div class="table-scroll"><table class="plain dist-table" aria-labelledby="${opts.id}-t3">${head(opts.valueLabel)}<tbody>${asgRows}</tbody></table></div></div>
      </div>
      ${edit ? `<div class="button-row"><button type="button" data-act="add">Add a row</button><button type="button" data-act="remove" ${def.values.length <= 1 ? 'disabled' : ''}>Remove the last row</button><button type="button" data-act="reset">Restore the lecture values</button></div>` : ''}
      <div class="error" role="alert">${errors.map(esc).join('<br>')}</div>`;
    $$('input', container).forEach((inp) => inp.addEventListener('change', () => {
      const i = Number(inp.dataset.row);
      if (inp.dataset.kind === 'prob') def.probs[inp.dataset.col][i] = parseProb(inp.value);
      else def.values[i] = parseProb(inp.value);
      build(inp.id);
      opts.onChange(cloneDef(def), valid);
    }));
    $$('button[data-act]', container).forEach((btn) => btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'add') {
        const last = def.values[def.values.length - 1];
        def.values.push(Number.isFinite(last) ? last + 10 : 0);
        cols.forEach((c) => def.probs[c].push(0));
      } else if (act === 'remove') {
        def.values.pop();
        cols.forEach((c) => def.probs[c].pop());
      } else {
        def = cloneDef(original);
      }
      build();
      opts.onChange(cloneDef(def), valid);
    }));
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) el.focus();
    }
  }

  build();
  return {
    get: () => cloneDef(def),
    ok: () => valid,
    reset() { def = cloneDef(original); build(); }
  };
}

// ---------------------------------------------------------------------------
// Step-by-step player
// ---------------------------------------------------------------------------

/**
 * A small player for step-by-step mode. `step()` must return false when there is
 * nothing more to show. Speed 1 (slow) to 10 (fast).
 */
export function createPlayer({ step, onStateChange }) {
  let timer = null;
  let speed = 5;
  const delay = () => Math.round(2600 / speed);
  function tick() {
    if (!step()) { pause(); return; }
    timer = setTimeout(tick, delay());
  }
  function play() {
    if (timer) return;
    timer = setTimeout(tick, 0);
    onStateChange(true);
  }
  function pause() {
    if (timer) clearTimeout(timer);
    timer = null;
    onStateChange(false);
  }
  return {
    play, pause,
    playing: () => timer !== null,
    setSpeed(s) { speed = s; }
  };
}

/** Runs `tasks` (functions) in chunks so that the page stays responsive. */
export async function runChunked(tasks, { onProgress, isCancelled, budgetMs = 40 }) {
  const results = [];
  let last = performance.now();
  for (let i = 0; i < tasks.length; i++) {
    if (isCancelled()) return null;
    results.push(tasks[i]());
    if (performance.now() - last > budgetMs) {
      onProgress(i + 1, tasks.length);
      await nextFrame();
      last = performance.now();
    }
  }
  onProgress(tasks.length, tasks.length);
  return results;
}

/** Colour for a heat-map cell: t from 0 (low) to 1 (high), blue to yellow to orange, always readable with dark text. */
export function heatColor(t) {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const stops = [[198, 224, 248], [250, 240, 190], [253, 190, 135]];  // light blue, light yellow, light orange
  const [a, b, y] = x < 0.5 ? [stops[0], stops[1], x * 2] : [stops[1], stops[2], (x - 0.5) * 2];
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * y));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
