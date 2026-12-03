// Dashboard: an overview of performance and activity across all events.
import { store } from '../store.js';
import { h, esc } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { EVENTS, getEvent } from '../core/events.js';
import { formatValue, formatTime, formatDate, solveValue, formatDuration, relativeDate, pct } from '../core/format.js';
import { summarize, rolling, pbTimeline, streaks, dailyCounts, dayKey, improvement, DNF } from '../core/stats.js';
import { Chart, PALETTE, tooltipRows, legend, sparkline } from '../ui/charts.js';
import { calendarHeatmap } from './statistics.js';
import { openSolveDetail } from '../ui/shared.js';

const DAY = 86400000;

export function mount(root, { navigate, topbar }) {
  const charts = [];
  topbar.right.append(h('button', { class: 'btn primary', onclick: () => navigate('timer'), html: `${icon('timer', 16)} Start solving` }));

  function render() {
    charts.splice(0).forEach((c) => c.destroy());
    root.innerHTML = '';
    const all = store.solves;
    const today = dayKey(Date.now());
    const todays = all.filter((s) => dayKey(s.created_at) === today);
    const weekStart = Date.now() - 7 * DAY;
    const thisWeek = all.filter((s) => s.created_at >= weekStart).length;
    const lastWeek = all.filter((s) => s.created_at >= weekStart - 7 * DAY && s.created_at < weekStart).length;
    const stk = streaks(all);
    const events = EVENTS.filter((e) => all.some((s) => s.event === e.id));
    const hour = new Date().getHours();

    const hero = h('div', { class: 'dash-hero glass' },
      h('div', { class: 'hero-left' },
        h('div', { class: 'section-label' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
        h('h2', { class: 'hero-title' }, hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.', h('span', { class: 'grad' }, todays.length ? ` ${todays.length} solves today.` : ' Ready to train?')),
        h('p', { class: 'muted' }, all.length ? `${all.length.toLocaleString()} solves recorded across ${events.length} event${events.length === 1 ? '' : 's'}. ${stk.current ? `You're on a ${stk.current}-day streak — keep it alive.` : 'Start a streak today.'}` : 'Your training data will appear here after your first solves.'),
        h('div', { class: 'row', style: { marginTop: '14px' } },
          h('button', { class: 'btn primary', onclick: () => navigate('timer'), html: `${icon('play', 15)} Continue ${esc(store.session?.name || 'solving')}` }),
          h('button', { class: 'btn', onclick: () => navigate('stats'), html: `${icon('stats', 15)} Open analytics` }))),
      h('div', { class: 'hero-right' },
        ring('Today', todays.length, Math.max(25, todays.length), `${formatDuration(todays.reduce((a, s) => a + s.time_ms, 0))}`),
        ring('This week', thisWeek, Math.max(100, thisWeek, lastWeek), lastWeek ? `${thisWeek >= lastWeek ? '▲' : '▼'} ${Math.abs(thisWeek - lastWeek)} vs last week` : 'last 7 days'),
        ring('Streak', stk.current, Math.max(7, stk.longest), `best ${stk.longest} days`)));
    root.append(hero);

    if (!all.length) {
      root.append(h('div', { class: 'empty glass', style: { height: '280px', marginTop: '18px' }, html: `${icon('cube', 50)}<div><b>No solves yet</b><br>Go to the Timer, hold space and release to start your first solve.<br>Coming from csTimer or a CSV export? Import it from Settings › Data.</div>` }));
      return;
    }

    // per-event cards
    const evGrid = h('div', { class: 'event-cards' });
    for (const e of events) {
      const solves = store.eventSolves(e.id);
      if (!solves.length) continue;
      const p = store.precisionFor(e.id); const fv = (v) => formatValue(v, e.id, p);
      const sm = summarize(solves, e.format === 'ao5' ? [5, 12] : [3, 5]);
      const n = e.format === 'ao5' ? 5 : 3;
      const imp = improvement(solves.map(solveValue));
      const spark = h('div', { class: 'ec-spark' });
      evGrid.append(h('div', { class: 'event-card glass clickable', onclick: async () => { const s = await store.sessionForEvent(e.id); await store.selectSession(s.id); navigate('stats'); } },
        h('div', { class: 'ec-head' }, h('span', { class: 'ec-ico', html: eventIcon(e.id, 22) }), h('b', {}, e.name), h('span', { class: 'dim mono' }, solves.length.toLocaleString())),
        h('div', { class: 'ec-main' }, h('div', {}, h('span', { class: 'dim' }, 'PB single'), h('b', { class: 'mono accent-text' }, fv(sm.best))), h('div', {}, h('span', { class: 'dim' }, `PB ${n === 3 ? 'mo3' : 'ao5'}`), h('b', { class: 'mono' }, fv(sm.windows[n].best)))),
        spark,
        h('div', { class: 'ec-foot dim' }, imp ? h('span', { class: imp.percent >= 0 ? 'up' : 'down' }, `${pct(imp.percent)} improvement`) : 'Keep solving to see trends', h('span', {}, relativeDate(solves[solves.length - 1].created_at)))));
      requestAnimationFrame(() => { const r = rolling(solves.map(solveValue), Math.min(12, Math.max(3, Math.floor(solves.length / 5)))).filter((x) => x != null && x !== DNF).slice(-120); if (r.length > 1) sparkline(spark, r); });
    }
    root.append(h('div', { class: 'section-head' }, h('h3', {}, 'Your events'), h('span', { class: 'dim' }, 'click a card for detailed analytics')), evGrid);

    // trend + recent PBs
    const row = h('div', { class: 'dash-row' });
    const cur = store.event; const curSolves = store.eventSolves(cur).slice(-500); const pal = PALETTE();
    const p = store.precisionFor(cur); const fv = (v) => formatValue(v, cur, p);
    const trendCard = h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, `${getEvent(cur).name} — recent form`), h('span', { class: 'sub' }, `last ${curSolves.length} solves`)));
    const tBox = h('div', { class: 'chart-box' }); trendCard.append(tBox);
    const pbCard = h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Recent personal bests'), h('span', { class: 'sub' }, 'singles, all events')));
    const pbs = [];
    for (const e of events) { const list = store.eventSolves(e.id); pbTimeline(list.map(solveValue)).forEach((x, k) => { if (k > 0 || list.length < 5) pbs.push({ s: list[x.index], e }); }); }
    pbs.sort((a, b) => b.s.created_at - a.s.created_at);
    const pbList = h('div', { class: 'pb-list' });
    for (const { s, e } of pbs.slice(0, 7)) pbList.append(h('div', { class: 'pb-item clickable', onclick: () => openSolveDetail(s) }, h('span', { html: eventIcon(e.id, 20) }), h('div', { class: 'grow' }, h('b', {}, e.name), h('div', { class: 'dim', style: { fontSize: '12px' } }, formatDate(s.created_at))), h('b', { class: 'mono pb-val' }, formatValue(solveValue(s), e.id, store.precisionFor(e.id)))));
    if (!pbs.length) pbList.append(h('div', { class: 'dim' }, 'No records yet.'));
    pbCard.append(pbList);
    row.append(trendCard, pbCard);
    root.append(row);
    requestAnimationFrame(() => {
      if (curSolves.length < 2) { tBox.append(h('div', { class: 'empty' }, 'Not enough solves yet.')); return; }
      const vals = curSolves.map(solveValue); const r5 = rolling(vals, 5); const r12 = rolling(vals, 12);
      const series = [{ name: 'Single', type: 'scatter', color: 'rgba(190,205,255,0.8)', data: vals.map((y, x) => ({ x, y: y === DNF ? null : y })) }, { name: 'ao5', type: 'line', color: pal[0], data: r5.map((y, x) => ({ x, y })) }, { name: 'ao12', type: 'line', color: pal[1], data: r12.map((y, x) => ({ x, y })) }];
      const okv = vals.filter((x) => x !== DNF).sort((a, b) => a - b); const qa = okv[Math.floor(okv.length * 0.25)]; const qb = okv[Math.floor(okv.length * 0.75)];
      const cap = okv.length >= 20 && okv[okv.length - 1] > qb + 3 * (qb - qa) ? qb + 3 * (qb - qa) : undefined;
      const ch = new Chart(tBox, { series, yMax: cap, smooth: vals.length < 300, yFormat: (v) => formatTime(v, 1), xFormat: (v) => `${Math.round(v) - vals.length + 1 || 'now'}`, tooltip: (x, rows) => tooltipRows(formatDate(curSolves[Math.round(x)]?.created_at || Date.now()), rows.map((r) => ({ label: r.s.name, color: r.s.color, value: fv(r.p.y) }))) });
      tBox.prepend(legend(ch, [{ name: 'Single', color: 'rgba(190,205,255,0.8)', dot: true }, { name: 'ao5', color: pal[0] }, { name: 'ao12', color: pal[1] }]));
      charts.push(ch);
    });

    // activity + sessions
    const row2 = h('div', { class: 'dash-row' });
    const actCard = h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Training activity'), h('span', { class: 'sub' }, 'all events, last 12 months')));
    calendarHeatmap(actCard, all);
    const sesCard = h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Recent sessions'), h('div', { class: 'spacer' }), h('button', { class: 'btn sm ghost', onclick: () => navigate('sessions') }, 'All sessions')));
    const recent = [...store.sessions].filter((s) => s.last_solve_at).sort((a, b) => b.last_solve_at - a.last_solve_at).slice(0, 5);
    for (const s of recent) {
      const sv = store.sessionSolves(s.id); const sm = summarize(sv, [5]);
      sesCard.append(h('div', { class: 'pb-item clickable', onclick: async () => { await store.selectSession(s.id); navigate('timer'); } }, h('span', { html: eventIcon(s.event, 20) }), h('div', { class: 'grow' }, h('b', {}, s.name), h('div', { class: 'dim', style: { fontSize: '12px' } }, `${sv.length} solves · ${relativeDate(s.last_solve_at)}`)), h('div', { style: { textAlign: 'right' } }, h('div', { class: 'mono' }, formatValue(sm.mean, s.event, store.precisionFor(s.event))), h('div', { class: 'dim', style: { fontSize: '11px' } }, 'mean'))));
    }
    row2.append(actCard, sesCard);
    root.append(row2);
  }

  function ring(label, value, max, foot) {
    const r = 34; const c = 2 * Math.PI * r; const frac = Math.min(1, value / (max || 1));
    return h('div', { class: 'ring' }, h('div', { class: 'ring-svg', html: `<svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" fill="none" stroke="rgba(140,170,255,.12)" stroke-width="7"/><circle cx="42" cy="42" r="${r}" fill="none" stroke="url(#rg)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}" transform="rotate(-90 42 42)" style="filter:drop-shadow(0 0 6px rgba(var(--accent-rgb),.6))"/><defs><linearGradient id="rg"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs></svg><b class="mono">${value}</b>` }),
      h('div', {}, h('div', { class: 'ring-label' }, label), h('div', { class: 'dim', style: { fontSize: '12px' } }, foot)));
  }

  const offs = [store.on('solves', render), store.on('session', render)];
  render();
  return { unmount() { offs.forEach((o) => o()); charts.forEach((c) => c.destroy()); } };
}
