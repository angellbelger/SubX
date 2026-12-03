// Advanced analytics: KPIs, progression, distribution, PB timeline, deltas, consistency,
// activity heatmaps, period breakdowns, sub-X tracking and session comparison.
import { store } from '../store.js';
import { h, select, seg, toggle, esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { EVENTS, getEvent, primaryAverages } from '../core/events.js';
import { formatValue, formatTime, formatDate, solveValue, formatDuration, pct } from '../core/format.js';
import { summarize, rolling, histogram, pbTimeline, pbAverageTimeline, streaks, groupByPeriod, improvement, linearTrend, rollingStdev, subXCounts, autoThresholds, dailyCounts, dayKey, quantile, DNF } from '../core/stats.js';
import { Chart, PALETTE, tooltipRows, legend, hexA } from '../ui/charts.js';
import { openSolveDetail, openAverageDetail } from '../ui/shared.js';

const DAY = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function timeTicks(min, max, width) {
  const span = max - min; const target = Math.max(2, Math.floor(width / 90));
  const steps = [DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 91 * DAY, 182 * DAY, 365 * DAY, 730 * DAY];
  const step = steps.find((s) => span / s <= target) || steps[steps.length - 1];
  const out = []; const d = new Date(min);
  if (step >= 30 * DAY) {
    const months = Math.round(step / (30 * DAY));
    d.setDate(1); d.setHours(0, 0, 0, 0);
    while (d.getTime() < min) d.setMonth(d.getMonth() + 1);
    while (d.getTime() <= max) { out.push(d.getTime()); d.setMonth(d.getMonth() + months); }
  } else {
    d.setHours(0, 0, 0, 0); let t = d.getTime(); if (t < min) t += DAY;
    while (t <= max) { out.push(t); t += step; }
  }
  return out;
}
export const fmtDateTick = (span) => (v) => { const d = new Date(v); return span > 300 * DAY ? `${MON[d.getMonth()]} ’${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${MON[d.getMonth()]}`; };

export function calendarHeatmap(container, solves, { weeks = 53, onDay } = {}) {
  const counts = dailyCounts(solves);
  const max = Math.max(1, ...counts.values());
  const end = new Date(); end.setHours(0, 0, 0, 0);
  const start = new Date(end); start.setDate(start.getDate() - (weeks * 7 - 1) - ((end.getDay() + 6) % 7 === 6 ? 0 : 0));
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // align to Monday
  const grid = h('div', { class: 'cal-grid', style: { gridTemplateColumns: `repeat(${weeks + 1}, 1fr)` } });
  const months = h('div', { class: 'cal-months', style: { gridTemplateColumns: `repeat(${weeks + 1}, 1fr)` } });
  const d = new Date(start); let col = 0; let lastMonth = -1;
  while (d <= end) {
    if ((d.getDay() + 6) % 7 === 0) { if (d.getMonth() !== lastMonth) { months.append(h('span', { style: { gridColumn: `${col + 1}` } }, MON[d.getMonth()])); lastMonth = d.getMonth(); } col++; }
    const k = dayKey(d.getTime()); const c = counts.get(k) || 0;
    const lvl = c === 0 ? 0 : Math.min(4, Math.ceil((c / max) * 4));
    const ts = d.getTime();
    grid.append(h('i', { class: `cal-cell l${lvl}`, style: { gridColumn: `${col}`, gridRow: `${((d.getDay() + 6) % 7) + 1}` }, title: `${formatDate(ts, false)} — ${c} solve${c === 1 ? '' : 's'}`, onclick: () => onDay && c && onDay(ts) }));
    d.setDate(d.getDate() + 1);
  }
  container.append(h('div', { class: 'cal-wrap' }, months, h('div', { class: 'cal-body' }, h('div', { class: 'cal-wd' }, ...WD.map((w, i) => h('span', {}, i % 2 ? '' : w))), grid),
    h('div', { class: 'cal-legend dim' }, 'Less', ...[0, 1, 2, 3, 4].map((l) => h('i', { class: `cal-cell l${l}` })), 'More')));
}

function hourHeatmap(container, solves, fv) {
  const cnt = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const sum = Array.from({ length: 7 }, () => new Array(24).fill(0)); const ok = Array.from({ length: 7 }, () => new Array(24).fill(0));
  for (const s of solves) { const d = new Date(s.created_at); const w = (d.getDay() + 6) % 7; const hr = d.getHours(); cnt[w][hr]++; const v = solveValue(s); if (v !== DNF) { sum[w][hr] += v; ok[w][hr]++; } }
  const max = Math.max(1, ...cnt.flat());
  const grid = h('div', { class: 'hh-grid' });
  grid.append(h('span', {}));
  for (let hr = 0; hr < 24; hr++) grid.append(h('span', { class: 'hh-hour dim' }, hr % 3 === 0 ? String(hr).padStart(2, '0') : ''));
  for (let w = 0; w < 7; w++) {
    grid.append(h('span', { class: 'hh-wd dim' }, WD[w]));
    for (let hr = 0; hr < 24; hr++) {
      const c = cnt[w][hr]; const a = c ? 0.12 + 0.88 * (c / max) : 0;
      const mean = ok[w][hr] ? sum[w][hr] / ok[w][hr] : null;
      grid.append(h('i', { class: 'hh-cell', style: { background: c ? `rgba(var(--accent-rgb), ${a.toFixed(3)})` : 'rgba(140,170,255,0.05)' }, title: `${WD[w]} ${String(hr).padStart(2, '0')}:00 — ${c} solves${mean ? ` · mean ${fv(mean)}` : ''}` }));
    }
  }
  container.append(grid);
}

export function mount(root, { topbar }) {
  const st = { event: store.event, session: '', range: 'all', xMode: 'index', warmup: false, windows: [...store.settings.graphs.rollingWindows] };
  const charts = [];
  const filters = h('div', { class: 'toolbar glass stats-filters' });
  const body = h('div', { class: 'stats-body' });
  root.append(filters, body);

  function renderFilters() {
    filters.innerHTML = '';
    const evSel = select(EVENTS.map((e) => ({ value: e.id, label: e.name })), st.event, (v) => { st.event = v; st.session = ''; renderFilters(); render(); }, 'sm');
    const sessSel = select([{ value: '', label: 'All sessions' }, ...store.sessions.filter((s) => s.event === st.event).map((s) => ({ value: s.id, label: s.name }))], st.session, (v) => { st.session = v ? +v : ''; render(); }, 'sm');
    evSel.style.width = '200px'; sessSel.style.width = '200px';
    const rng = seg([{ value: '7', label: '7D' }, { value: '30', label: '30D' }, { value: '90', label: '90D' }, { value: '365', label: '1Y' }, { value: 'all', label: 'All' }], st.range, (v) => { st.range = v; render(); });
    filters.append(h('span', { class: 'tb-ico', html: icon('filter', 16) }), evSel, sessSel, rng, h('div', { class: 'grow' }),
      h('label', { class: 'row dim', style: { gap: '8px', fontSize: '12px' } }, 'Include warm-ups', toggle(st.warmup, (v) => { st.warmup = v; render(); })));
  }

  function data() {
    let solves = st.session ? store.sessionSolves(st.session) : store.eventSolves(st.event, { includeWarmup: st.warmup });
    if (st.range !== 'all') { const since = Date.now() - +st.range * DAY; solves = solves.filter((s) => s.created_at >= since); }
    return solves;
  }

  function card(title, sub, cls = '', extra = null) {
    const content = h('div', { class: 'card-content' });
    const el = h('div', { class: `glass card ${cls}` }, h('div', { class: 'card-head' }, h('h3', {}, title), sub ? h('span', { class: 'sub' }, sub) : null, h('div', { class: 'spacer' }), extra), content);
    return { el, content };
  }

  function render() {
    charts.splice(0).forEach((c) => c.destroy());
    body.innerHTML = '';
    const solves = data(); const ev = getEvent(st.event); const p = store.precisionFor(ev.id);
    const fv = (v) => formatValue(v, ev.id, p);
    const tf = (v) => (ev.result === 'moves' ? String(+(v / 1000).toFixed(1)) : formatTime(v, v < 60000 ? 1 : 0));
    if (!solves.length) { body.append(h('div', { class: 'empty glass', style: { height: '320px' }, html: `${icon('stats', 46)}<div>No ${esc(ev.name)} solves in this range yet.</div>` })); return; }
    const vals = solves.map(solveValue);
    const sizes = [...new Set([5, 12, 50, 100, ...primaryAverages(ev.id)])].sort((a, b) => a - b);
    const sm = summarize(solves, sizes);
    const imp = improvement(vals); const stk = streaks(solves);
    const pal = PALETTE();

    // ---------------- KPI grid
    const kpis = h('div', { class: 'kpi-grid' });
    const tile = (label, value, foot, opts = {}) => h('div', { class: `glass stat ${opts.click ? 'clickable' : ''}`, onclick: opts.click }, h('span', { class: 'label', html: `${opts.icon ? icon(opts.icon, 13) : ''}${esc(label)}` }), h('span', { class: `value ${opts.accent ? 'accent' : ''}` }, value), h('span', { class: 'foot', html: foot || '&nbsp;' }));
    kpis.append(
      tile('Best single', fv(sm.best), sm.bestIndex >= 0 ? formatDate(solves[sm.bestIndex].created_at, false) : '', { accent: true, icon: 'trophy', click: () => sm.bestIndex >= 0 && openSolveDetail(solves[sm.bestIndex], { list: solves }) }),
      ...[5, 12, 100].map((n) => { const w = sm.windows[n]; return tile(`Best ao${n}`, fv(w.best), w.current != null ? `current ${fv(w.current)}` : `needs ${n} solves`, { click: () => w.bestIndex >= 0 && openAverageDetail(solves.slice(w.bestIndex - n + 1, w.bestIndex + 1), n, `Best ao${n}`) }); }),
      tile('Mean', fv(sm.mean), `median ${fv(sm.median)}`),
      tile('Worst single', fv(sm.worst), `IQM ${fv(sm.iqm)}`),
      tile('Std deviation', sm.stdev != null && ev.result === 'time' ? formatTime(sm.stdev, 2) : '—', sm.cv != null ? `CV ${(sm.cv * 100).toFixed(1)}% · lower = steadier` : ''),
      tile('Improvement', imp ? pct(imp.percent) : '—', imp ? `${fv(imp.from)} → ${fv(imp.to)} (first vs last 20%)` : 'needs 10+ solves', { icon: 'bolt' }),
      tile('Total solves', sm.count.toLocaleString(), `${sm.dnf} DNF (${((sm.dnf / sm.count) * 100).toFixed(1)}%) · ${sm.plus2} +2`),
      tile('Time solving', formatDuration(sm.totalTime), `${stk.activeDays} active days`, { icon: 'clock' }),
      tile('Current streak', `${stk.current} day${stk.current === 1 ? '' : 's'}`, `longest ${stk.longest} days`, { icon: 'flame' }),
      tile('Success rate', sm.successRate != null ? `${(sm.successRate * 100).toFixed(1)}%` : '—', 'solves without DNF'));
    body.append(kpis);

    // ---------------- progression
    const xMode = seg([{ value: 'index', label: 'By solve' }, { value: 'date', label: 'By date' }], st.xMode, (v) => { st.xMode = v; render(); });
    const prog = card('Performance progression', 'drag to zoom · double-click to reset · click a point to open it', 'span-2', xMode);
    const progBox = h('div', { class: 'chart-box tall' }); prog.content.append(progBox);
    const X = (i) => (st.xMode === 'date' ? solves[i].created_at : i);
    const wins = st.windows.filter((n) => n <= solves.length);
    const trend = linearTrend(vals);
    const pbIdx = new Set(pbTimeline(vals).map((x) => x.index));
    const progSeries = [
      { name: 'Singles', type: 'scatter', color: 'rgba(190,205,255,0.85)', data: vals.map((y, i) => ({ x: X(i), y: y === DNF ? null : y, i, color: pbIdx.has(i) ? '#ffd24a' : undefined, r: pbIdx.has(i) ? 4 : undefined })) },
      ...wins.map((n, k) => ({ name: `ao${n}`, type: 'line', color: pal[k], width: 2, data: sm.windows[n] ? sm.windows[n].series.map((y, i) => ({ x: X(i), y })) : rolling(vals, n).map((y, i) => ({ x: X(i), y })) })),
    ];
    if (trend && st.xMode === 'index') progSeries.push({ name: 'Trend', type: 'line', color: 'rgba(232,238,255,0.45)', dash: [6, 6], width: 1.5, glow: false, noHover: true, data: [{ x: 0, y: trend.at(0) }, { x: vals.length - 1, y: trend.at(vals.length - 1) }] });
    // keep rare outliers (e.g. a forgotten running timer) from flattening the chart
    const okVals = vals.filter((x) => x !== DNF);
    const cap = sm.q3 != null && okVals.length >= 20 ? sm.q3 + 3 * (sm.q3 - sm.q1) : null;
    const hiddenOutliers = cap ? okVals.filter((x) => x > cap).length : 0;
    if (hiddenOutliers) prog.el.querySelector('.sub').textContent += ` · ${hiddenOutliers} outlier${hiddenOutliers > 1 ? 's' : ''} above ${tf(cap)} not drawn`;
    const progChart = new Chart(progBox, {
      series: progSeries, brush: true, smooth: false, yFormat: tf, yMax: hiddenOutliers ? cap : undefined,
      xFormat: st.xMode === 'date' ? fmtDateTick(solves[solves.length - 1].created_at - solves[0].created_at) : (v) => `#${Math.round(v) + 1}`,
      xTicks: st.xMode === 'date' ? timeTicks : null,
      tooltip: (x, rows) => {
        const r0 = rows.find((r) => r.s.name === 'Singles'); const i = r0?.p.i;
        const title = i != null ? `#${i + 1} · ${formatDate(solves[i].created_at)}${pbIdx.has(i) ? ' · PB' : ''}` : '';
        return tooltipRows(title, rows.map((r) => ({ label: r.s.name === 'Singles' ? 'Single' : r.s.name, color: r.s.color, value: r.s.name === 'Singles' && i != null ? fv(vals[i]) : fv(r.p.y) })));
      },
      onClick: (pt) => { const i = st.xMode === 'date' ? solves.findIndex((s) => s.created_at >= pt.x) : Math.round(pt.x); if (solves[i]) openSolveDetail(solves[i], { list: solves }); },
    });
    progBox.prepend(legend(progChart, [{ name: 'Singles', color: 'rgba(190,205,255,0.85)', dot: true, label: 'Singles (gold = PB)' }, ...wins.map((n, k) => ({ name: `ao${n}`, color: pal[k] })), ...(trend && st.xMode === 'index' ? [{ name: 'Trend', color: 'rgba(232,238,255,0.6)', label: 'Linear trend' }] : [])]));
    charts.push(progChart);

    const row1 = h('div', { class: 'stats-grid' });
    body.append(prog.el, row1);

    // ---------------- distribution
    const hg = histogram(vals, 26);
    const dist = card('Solve-time distribution', `mean ${fv(sm.mean)} · median ${fv(sm.median)} · IQR ${fv(sm.q1)}–${fv(sm.q3)}`);
    const distBox = h('div', { class: 'chart-box' }); dist.content.append(distBox);
    charts.push(new Chart(distBox, {
      yZero: true, hover: 'point', yFormat: (v) => String(Math.round(v)), xFormat: tf,
      series: [{ name: 'Solves', type: 'bar', color: pal[0], barUnit: hg.width, data: hg.bins.map((b) => ({ x: (b.from + b.to) / 2, y: b.count, b, color: (b.from + b.to) / 2 <= sm.median ? pal[0] : hexA(pal[0], 0.55) })) }],
      tooltip: (pt) => tooltipRows(`${fv(pt.b.from)} – ${fv(pt.b.to)}`, [{ label: 'Solves', color: pal[0], value: `${pt.y} (${((pt.y / Math.max(1, vals.length - sm.dnf)) * 100).toFixed(1)}%)` }]),
    }));

    // ---------------- PB timeline
    const pbT = card('Personal-best timeline', 'each step is a new record');
    const pbBox = h('div', { class: 'chart-box' }); pbT.content.append(pbBox);
    const pbSingles = pbTimeline(vals).map((x) => ({ x: solves[x.index].created_at, y: x.value, i: x.index }));
    const pbAo5 = sm.windows[5] ? pbAverageTimeline(sm.windows[5].series).map((x) => ({ x: solves[x.index].created_at, y: x.value, i: x.index })) : [];
    const pbAo12 = sm.windows[12] ? pbAverageTimeline(sm.windows[12].series).map((x) => ({ x: solves[x.index].created_at, y: x.value, i: x.index })) : [];
    const now = Date.now();
    const ext = (arr) => (arr.length ? [...arr, { x: Math.min(now, solves[solves.length - 1].created_at), y: arr[arr.length - 1].y, ghost: true }] : arr);
    const pbSeries = [{ name: 'Single', type: 'step', color: pal[0], markers: true, data: ext(pbSingles) }, { name: 'ao5', type: 'step', color: pal[1], markers: true, data: ext(pbAo5) }, { name: 'ao12', type: 'step', color: pal[2], markers: true, data: ext(pbAo12) }].filter((s) => s.data.length);
    const span = solves[solves.length - 1].created_at - solves[0].created_at;
    const pbChart = new Chart(pbBox, { series: pbSeries, yFormat: tf, xFormat: fmtDateTick(span), xTicks: timeTicks, hover: 'point', tooltip: (pt, s) => tooltipRows(pt.ghost ? 'Still standing' : formatDate(pt.x), [{ label: `PB ${s.name}`, color: s.color, value: fv(pt.y) }]) });
    pbBox.prepend(legend(pbChart, pbSeries.map((s) => ({ name: s.name, color: s.color, label: `PB ${s.name}` }))));
    charts.push(pbChart);
    row1.append(dist.el, pbT.el);

    // ---------------- delta vs rolling average & consistency
    const row2 = h('div', { class: 'stats-grid' }); body.append(row2);
    const deltaWin = vals.length >= 13 ? 12 : 5;
    const ref = rolling(vals, deltaWin);
    const deltas = vals.map((v, i) => (i > 0 && ref[i - 1] != null && ref[i - 1] !== DNF && v !== DNF ? v - ref[i - 1] : null));
    const recent = Math.max(0, vals.length - 150);
    const dl = card('Solve vs rolling average', `each solve minus the ao${deltaWin} before it · last ${vals.length - recent} solves`);
    const dlBox = h('div', { class: 'chart-box' }); dl.content.append(dlBox);
    charts.push(new Chart(dlBox, {
      hover: 'point', cat: false, yFormat: (v) => `${v > 0 ? '+' : ''}${(v / 1000).toFixed(1)}`, xFormat: (v) => `#${Math.round(v) + 1}`,
      hlines: [{ y: 0, color: 'rgba(232,238,255,0.35)', dash: [] }],
      series: [{ name: 'Δ', type: 'bar', barUnit: 1, base: 0, color: pal[0], data: deltas.slice(recent).map((d, k) => ({ x: recent + k, y: d, color: d == null ? null : d < 0 ? 'var(--good)' : 'var(--bad)' })).filter((pt) => pt.y != null).map((pt) => ({ ...pt, color: pt.y < 0 ? '#3ddc97' : '#ff5c7a' })) }],
      tooltip: (pt) => tooltipRows(`Solve #${pt.x + 1}`, [{ label: 'Result', color: '#888', value: fv(vals[pt.x]) }, { label: `ao${deltaWin} before`, color: '#888', value: fv(ref[pt.x - 1]) }, { label: pt.y < 0 ? 'Faster by' : 'Slower by', color: pt.y < 0 ? '#3ddc97' : '#ff5c7a', value: formatTime(Math.abs(pt.y), 2) }]),
      onClick: (pt) => solves[pt.x] && openSolveDetail(solves[pt.x], { list: solves }),
    }));
    const better = deltas.filter((d) => d != null && d < 0).length; const total = deltas.filter((d) => d != null).length;
    dl.el.querySelector('.sub').textContent += total ? ` · ${((better / total) * 100).toFixed(0)}% beat their average` : '';

    const cons = card('Consistency', 'rolling standard deviation of 12 (lower = steadier)');
    const consBox = h('div', { class: 'chart-box' }); cons.content.append(consBox);
    const rsd = rollingStdev(vals, 12);
    charts.push(new Chart(consBox, {
      yFormat: (v) => formatTime(v, 1), xFormat: (v) => `#${Math.round(v) + 1}`, smooth: true,
      series: [{ name: 'σ (12)', type: 'area', color: pal[5], data: rsd.map((y, x) => ({ x, y })) }],
      tooltip: (x, rows) => tooltipRows(`Solve #${Math.round(x) + 1}`, rows.map((r) => ({ label: 'σ of last 12', color: r.s.color, value: r.p.y == null ? '—' : formatTime(r.p.y, 2) }))),
    }));
    row2.append(dl.el, cons.el);

    // ---------------- activity
    const act = card('Activity', `${stk.activeDays} active days · current streak ${stk.current} · longest ${stk.longest}`, 'span-2');
    const actWrap = h('div', { class: 'activity-wrap' });
    const calBox = h('div', { class: 'cal-box' }); const hourBox = h('div', { class: 'hour-box' });
    actWrap.append(h('div', {}, h('div', { class: 'section-label', style: { marginBottom: '8px' } }, 'Solving frequency (last 12 months)'), calBox), h('div', {}, h('div', { class: 'section-label', style: { marginBottom: '8px' } }, 'When you solve (weekday × hour)'), hourBox));
    act.content.append(actWrap);
    body.append(act.el);
    calendarHeatmap(calBox, solves);
    hourHeatmap(hourBox, solves, fv);

    // ---------------- weekly / monthly
    const row3 = h('div', { class: 'stats-grid' }); body.append(row3);
    const period = solves[solves.length - 1].created_at - solves[0].created_at > 120 * DAY ? 'month' : 'week';
    const groups = groupByPeriod(solves, period);
    const plabel = (g) => { const d = new Date(g.start); return period === 'month' ? `${MON[d.getMonth()]} ’${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${MON[d.getMonth()]}`; };
    const vol = card(`${period === 'month' ? 'Monthly' : 'Weekly'} volume`, 'solves per period');
    const volBox = h('div', { class: 'chart-box' }); vol.content.append(volBox);
    charts.push(new Chart(volBox, { cat: true, categories: groups.map(plabel), yZero: true, yFormat: (v) => String(Math.round(v)), hover: 'point', series: [{ name: 'Solves', type: 'bar', color: pal[2], data: groups.map((g, i) => ({ x: i, y: g.count, g })) }], tooltip: (pt) => tooltipRows(plabel(pt.g), [{ label: 'Solves', color: pal[2], value: String(pt.y) }, { label: 'Time', color: pal[2], value: formatDuration(pt.g.solves.reduce((a, s) => a + s.time_ms, 0)) }]) }));
    const perf = card(`${period === 'month' ? 'Monthly' : 'Weekly'} performance`, 'mean and best per period, with change vs previous');
    const perfBox = h('div', { class: 'chart-box' }); perf.content.append(perfBox);
    const perfSeries = [{ name: 'Mean', type: 'line', color: pal[0], markers: true, markerSize: 3.5, data: groups.map((g, i) => ({ x: i, y: g.mean, g })) }, { name: 'Best', type: 'line', color: pal[3], markers: true, markerSize: 3.5, dash: [5, 4], data: groups.map((g, i) => ({ x: i, y: g.best, g })) }];
    const perfChart = new Chart(perfBox, { cat: true, categories: groups.map(plabel), yFormat: tf, series: perfSeries, tooltip: (x, rows) => { const i = Math.round(x); const g = groups[i]; if (!g) return ''; const prev = groups[i - 1]; const ch = prev && prev.mean && g.mean ? ((prev.mean - g.mean) / prev.mean) * 100 : null; return tooltipRows(`${plabel(g)} · ${g.count} solves`, [{ label: 'Mean', color: pal[0], value: fv(g.mean) }, { label: 'Best', color: pal[3], value: fv(g.best) }, ...(ch != null ? [{ label: 'vs previous', color: ch >= 0 ? '#3ddc97' : '#ff5c7a', value: pct(ch) }] : [])]); } });
    perfBox.prepend(legend(perfChart, perfSeries.map((s) => ({ name: s.name, color: s.color }))));
    charts.push(perfChart);
    row3.append(vol.el, perf.el);

    // ---------------- sub-X & records & sessions
    const row4 = h('div', { class: 'stats-grid three' }); body.append(row4);
    if (ev.result === 'time') {
      const th = autoThresholds(vals); const counts = subXCounts(vals, th);
      const sub = card('Sub-X tracker', 'share of all solves under each mark');
      const list = h('div', { class: 'subx' });
      const last100 = vals.slice(-100);
      for (const c of counts) {
        const share = c.count / vals.length; const recentShare = last100.filter((v) => v !== DNF && v < c.threshold).length / last100.length;
        list.append(h('div', { class: 'subx-row' }, h('span', { class: 'mono' }, `sub-${formatTime(c.threshold, 0)}`), h('div', { class: 'subx-bar' }, h('i', { style: { width: `${share * 100}%` } }), h('b', { style: { left: `${recentShare * 100}%` }, title: `last 100 solves: ${(recentShare * 100).toFixed(0)}%` })), h('span', { class: 'mono dim' }, `${(share * 100).toFixed(1)}%`)));
      }
      list.append(h('div', { class: 'dim', style: { fontSize: '11px', marginTop: '6px' } }, 'Bar = all solves · white tick = last 100 solves'));
      sub.content.append(list); row4.append(sub.el);
    }
    const rec = card('Personal records', st.session ? 'this session' : 'all sessions');
    const tbl = h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'Type'), h('th', {}, 'Result'), h('th', {}, 'Date')));
    tbl.append(h('tr', { class: 'clickable', onclick: () => sm.bestIndex >= 0 && openSolveDetail(solves[sm.bestIndex], { list: solves }) }, h('td', {}, 'Single'), h('td', { class: 'mono accent-text' }, fv(sm.best)), h('td', { class: 'dim' }, sm.bestIndex >= 0 ? formatDate(solves[sm.bestIndex].created_at, false) : '—')));
    for (const n of sizes) {
      const w = sm.windows[n]; if (!w || w.best == null) continue;
      tbl.append(h('tr', { class: 'clickable', onclick: () => openAverageDetail(solves.slice(w.bestIndex - n + 1, w.bestIndex + 1), n, `Best ${n === 3 ? 'mo3' : `ao${n}`}`) }, h('td', {}, n === 3 ? 'Mo3' : `Ao${n}`), h('td', { class: 'mono accent-text' }, fv(w.best)), h('td', { class: 'dim' }, formatDate(solves[w.bestIndex].created_at, false))));
    }
    rec.content.append(tbl); row4.append(rec.el);

    // session comparison (box plots of the most recent sessions for this event)
    const sessList = store.sessions.filter((s) => s.event === st.event).map((s) => ({ s, v: store.sessionSolves(s.id).map(solveValue).filter((x) => x !== DNF).sort((a, b) => a - b) })).filter((x) => x.v.length >= 5).slice(-6);
    const cmp = card('Session comparison', 'median, quartiles and range');
    if (sessList.length) {
      const allv = sessList.flatMap((x) => x.v).sort((a, b) => a - b); const lo = quantile(allv, 0.01); const hi = quantile(allv, 0.98); const sp = hi - lo || 1;
      const pos = (v) => `${Math.max(0, Math.min(100, ((v - lo) / sp) * 100))}%`;
      const bx = h('div', { class: 'boxplots' });
      sessList.forEach((x, i) => {
        const q1 = quantile(x.v, 0.25); const q2 = quantile(x.v, 0.5); const q3 = quantile(x.v, 0.75);
        bx.append(h('div', { class: 'bp-row', title: `${x.s.name}: median ${fv(q2)}, IQR ${fv(q1)}–${fv(q3)}, ${x.v.length} solves` }, h('span', { class: 'bp-label' }, x.s.name),
          h('div', { class: 'bp-track' }, h('i', { class: 'bp-whisk', style: { left: pos(x.v[0]), width: `calc(${pos(x.v[x.v.length - 1])} - ${pos(x.v[0])})` } }), h('i', { class: 'bp-box', style: { left: pos(q1), width: `calc(${pos(q3)} - ${pos(q1)})`, background: pal[i % pal.length] } }), h('i', { class: 'bp-med', style: { left: pos(q2) } })),
          h('span', { class: 'mono bp-val' }, fv(q2))));
      });
      cmp.content.append(bx);
    } else cmp.content.append(h('div', { class: 'dim' }, 'Needs at least one session with 5+ solves.'));
    row4.append(cmp.el);
  }

  const off = [store.on('solves', render), store.on('sessions', () => { renderFilters(); })];
  renderFilters(); render();
  return { unmount() { off.forEach((o) => o()); charts.forEach((c) => c.destroy()); } };
}
