// Statistics engine. All values are "ranking values" (ms, Infinity = DNF), see format.solveValue.
import { solveValue } from './format.js';

export const DNF = Infinity;

// Number of results trimmed from EACH side for an average of n (WCA for 5; 5% rule for larger, as csTimer/Prisma)
export function trimCount(n) {
  if (n <= 3) return 0;
  if (n === 5) return 1;
  return Math.ceil(n * 0.05);
}

// Average of a window. trim=0 -> mean (any DNF makes it DNF).
export function average(values, trim = trimCount(values.length)) {
  const n = values.length;
  if (!n) return null;
  const dnfs = values.reduce((c, v) => c + (v === DNF ? 1 : 0), 0);
  if (dnfs > trim) return DNF;
  const sorted = [...values].sort((a, b) => a - b);
  const kept = sorted.slice(trim, n - trim);
  return kept.reduce((s, v) => s + v, 0) / kept.length;
}

export const mean = (values) => average(values, 0);

// Rolling average of size n; result[i] = average of values[i-n+1..i] or null
export function rolling(values, n, trim = n === 3 ? 0 : trimCount(n)) {
  const out = new Array(values.length).fill(null);
  if (values.length < n) return out;
  if (trim === 0) {
    let sum = 0; let dnf = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v === DNF) dnf++; else sum += v;
      if (i >= n) { const o = values[i - n]; if (o === DNF) dnf--; else sum -= o; }
      if (i >= n - 1) out[i] = dnf ? DNF : sum / n;
    }
    return out;
  }
  // sorted window maintained by binary insertion: O(n * N)
  const win = [];
  const insert = (v) => { let lo = 0, hi = win.length; while (lo < hi) { const m = (lo + hi) >> 1; if (win[m] < v) lo = m + 1; else hi = m; } win.splice(lo, 0, v); };
  const remove = (v) => { let lo = 0, hi = win.length; while (lo < hi) { const m = (lo + hi) >> 1; if (win[m] < v) lo = m + 1; else hi = m; } win.splice(lo, 1); };
  for (let i = 0; i < values.length; i++) {
    insert(values[i]);
    if (i >= n) remove(values[i - n]);
    if (i >= n - 1) {
      if (win[n - 1 - trim] === DNF) { out[i] = DNF; continue; }
      let s = 0; for (let k = trim; k < n - trim; k++) s += win[k];
      out[i] = s / (n - 2 * trim);
    }
  }
  return out;
}

export function bestOf(arr) {
  let best = null; let idx = -1;
  arr.forEach((v, i) => { if (v != null && (best == null || v < best)) { best = v; idx = i; } });
  return { value: best, index: idx };
}

export function median(sorted) {
  if (!sorted.length) return null;
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function stdev(vals) {
  if (vals.length < 2) return vals.length ? 0 : null;
  const m = vals.reduce((s, v) => s + v, 0) / vals.length;
  return Math.sqrt(vals.reduce((s, v) => s + (v - m) ** 2, 0) / (vals.length - 1));
}

/** Full summary for a chronologically ordered list of solves */
export function summarize(solves, sizes = [5, 12, 50, 100]) {
  const values = solves.map(solveValue);
  const ok = values.filter((v) => v !== DNF);
  const sorted = [...ok].sort((a, b) => a - b);
  const res = {
    count: solves.length,
    dnf: values.length - ok.length,
    plus2: solves.filter((s) => s.penalty === 2000).length,
    best: sorted.length ? sorted[0] : (values.length ? DNF : null),
    bestIndex: values.indexOf(sorted[0]),
    worst: sorted.length ? sorted[sorted.length - 1] : null,
    worstIndex: values.lastIndexOf(sorted[sorted.length - 1]),
    mean: ok.length ? ok.reduce((s, v) => s + v, 0) / ok.length : null,
    average: values.length >= 3 ? average(values) : null,
    median: median(sorted),
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
    stdev: stdev(ok),
    totalTime: solves.reduce((s, x) => s + (x.time_ms || 0), 0),
    successRate: values.length ? ok.length / values.length : null,
    windows: {},
  };
  res.iqm = sorted.length >= 4 ? mean(sorted.slice(Math.floor(sorted.length / 4), Math.ceil(sorted.length * 3 / 4))) : res.mean;
  res.cv = res.mean ? res.stdev / res.mean : null;
  for (const n of sizes) {
    const r = rolling(values, n, n === 3 ? 0 : trimCount(n));
    const b = bestOf(r);
    res.windows[n] = { current: r[r.length - 1] ?? null, best: b.value, bestIndex: b.index, series: r };
  }
  return res;
}

/** Indices where a new personal best single was set */
export function pbTimeline(values) {
  const out = []; let best = Infinity;
  values.forEach((v, i) => { if (v !== DNF && v < best) { best = v; out.push({ index: i, value: v }); } });
  return out;
}

export function pbAverageTimeline(series) {
  const out = []; let best = Infinity;
  series.forEach((v, i) => { if (v != null && v !== DNF && v < best) { best = v; out.push({ index: i, value: v }); } });
  return out;
}

export function histogram(values, binCount = 24) {
  const ok = values.filter((v) => v !== DNF && v != null).sort((a, b) => a - b);
  if (!ok.length) return { bins: [], min: 0, max: 0, width: 0 };
  // ignore extreme outliers (beyond 1.5 IQR) when choosing the range, but keep their count in the edge bins
  const q1 = quantile(ok, 0.25); const q3 = quantile(ok, 0.75); const iqr = q3 - q1;
  const lo = Math.max(ok[0], q1 - 2 * iqr); const hi = Math.min(ok[ok.length - 1], q3 + 2 * iqr);
  const span = Math.max(hi - lo, 1);
  const width = span / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, count: 0 }));
  for (const v of ok) {
    let i = Math.floor((v - lo) / width);
    i = Math.max(0, Math.min(binCount - 1, i));
    bins[i].count++;
  }
  return { bins, min: lo, max: hi, width };
}

const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export { dayKey };

export function dailyCounts(solves) {
  const map = new Map();
  for (const s of solves) { const k = dayKey(s.created_at); map.set(k, (map.get(k) || 0) + 1); }
  return map;
}

export function streaks(solves, now = Date.now()) {
  const days = dailyCounts(solves);
  let current = 0;
  const d = new Date(now); d.setHours(12, 0, 0, 0);
  // today may not have solves yet; streak still alive if yesterday has solves
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d.getTime()))) { current++; d.setDate(d.getDate() - 1); }
  const keys = [...days.keys()].sort();
  let longest = 0; let run = 0; let prev = null;
  for (const k of keys) {
    const t = new Date(`${k}T12:00:00`).getTime();
    run = prev != null && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run); prev = t;
  }
  return { current, longest, activeDays: days.size };
}

/** Group solves by period ('week' | 'month' | 'day') → [{key, start, solves, mean, best, count}] */
export function groupByPeriod(solves, period = 'month') {
  const map = new Map();
  for (const s of solves) {
    const d = new Date(s.created_at);
    let key; let start;
    if (period === 'day') { key = dayKey(s.created_at); start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
    else if (period === 'week') {
      const m = new Date(d.getFullYear(), d.getMonth(), d.getDate()); m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
      key = dayKey(m.getTime()); start = m.getTime();
    } else { key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; start = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
    if (!map.has(key)) map.set(key, { key, start, solves: [] });
    map.get(key).solves.push(s);
  }
  return [...map.values()].sort((a, b) => a.start - b.start).map((g) => {
    const vals = g.solves.map(solveValue);
    const ok = vals.filter((v) => v !== DNF);
    return { ...g, count: g.solves.length, mean: ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null, best: ok.length ? Math.min(...ok) : null, stdev: stdev(ok), average: vals.length >= 5 ? average(vals) : null };
  });
}

/** Improvement: compare mean of the first chunk vs the last chunk of results */
export function improvement(values, chunk = null) {
  const ok = values.filter((v) => v !== DNF);
  if (ok.length < 10) return null;
  const n = chunk || Math.max(5, Math.floor(ok.length * 0.2));
  const first = ok.slice(0, n); const last = ok.slice(-n);
  const a = first.reduce((s, v) => s + v, 0) / first.length;
  const b = last.reduce((s, v) => s + v, 0) / last.length;
  return { from: a, to: b, percent: ((a - b) / a) * 100 };
}

/** Linear regression on (index, value) for trend lines */
export function linearTrend(values) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null && v !== DNF);
  const n = pts.length; if (n < 2) return null;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sx += x; sy += y; sxy += x * y; sxx += x * x; }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1);
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept, at: (x) => intercept + slope * x };
}

/** Rolling standard deviation (consistency) over window n, DNFs excluded */
export function rollingStdev(values, n = 12) {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    const w = values.slice(i - n + 1, i + 1).filter((v) => v !== DNF);
    return w.length >= 3 ? stdev(w) : null;
  });
}

/** Sub-X counts, e.g. how many solves under each threshold */
export function subXCounts(values, thresholds) {
  return thresholds.map((t) => ({ threshold: t, count: values.filter((v) => v !== DNF && v < t).length }));
}

/** Pick sensible sub-X thresholds around the user's level */
export function autoThresholds(values) {
  const ok = values.slice(-200).filter((v) => v !== DNF).sort((a, b) => a - b);
  if (!ok.length) return [];
  const med = median(ok);
  const step = med > 120000 ? 30000 : med > 60000 ? 10000 : med > 20000 ? 5000 : med > 8000 ? 1000 : 500;
  const base = Math.ceil(med / step) * step;
  return [base + step, base, base - step, base - 2 * step, base - 3 * step].filter((t) => t > 0);
}
