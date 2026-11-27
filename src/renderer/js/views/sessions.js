// Sessions: create / edit / archive / merge, training modes & goals, review and comparison.
import { store } from '../store.js';
import { h, openModal, toast, confirmDialog, select, esc } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { EVENTS, getEvent } from '../core/events.js';
import { formatValue, formatTime, formatDate, relativeDate, solveValue, parseTimeInput, formatDuration } from '../core/format.js';
import { summarize, rolling, histogram, quantile, DNF } from '../core/stats.js';
import { MODES, GOAL_TYPES } from '../core/training.js';
import { Chart, PALETTE, tooltipRows, legend, sparkline } from '../ui/charts.js';

export function openSessionDialog(session, { event = '333', select: selectAfter = false } = {}) {
  const isNew = !session;
  const s = session || { name: '', event, mode: 'standard', goal_type: null, goal_value: null, target_count: null, notes: '' };
  const name = h('input', { class: 'input', value: s.name, placeholder: 'e.g. Morning 3x3, OH grind…', autofocus: true });
  const evSel = select(EVENTS.map((e) => ({ value: e.id, label: e.name })), s.event, () => {});
  const modeWrap = h('div', { class: 'mode-grid' });
  let mode = s.mode;
  const renderModes = () => {
    modeWrap.innerHTML = '';
    for (const [k, m] of Object.entries(MODES)) modeWrap.append(h('div', { class: `mode-card ${k === mode ? 'on' : ''}`, onclick: () => { mode = k; renderModes(); } }, h('b', {}, m.label), h('span', {}, m.desc)));
  };
  renderModes();
  const goalType = select([{ value: '', label: 'No goal' }, ...Object.entries(GOAL_TYPES).map(([k, v]) => ({ value: k, label: v }))], s.goal_type || '', () => {});
  const goalVal = h('input', { class: 'input mono', placeholder: 'e.g. 15.00 or 100', value: s.goal_value ? (s.goal_type === 'count' ? s.goal_value : formatTime(s.goal_value, 2)) : '' });
  const target = h('input', { class: 'input mono', type: 'number', min: 0, placeholder: 'unlimited', value: s.target_count || '' });
  const notes = h('textarea', { class: 'input', rows: 2, placeholder: 'Focus for this session (optional)' }, s.notes || '');
  const save = async () => {
    const gt = goalType.value || null;
    let gv = null;
    if (gt && goalVal.value.trim()) gv = gt === 'count' ? parseInt(goalVal.value, 10) : parseTimeInput(goalVal.value, { typingMode: false })?.time_ms ?? null;
    const data = { name: name.value.trim() || `${getEvent(evSel.value).name} session`, event: evSel.value, mode, goal_type: gt, goal_value: gv, target_count: parseInt(target.value, 10) || (mode === 'warmup' ? 12 : null), notes: notes.value };
    if (isNew) { const created = await store.createSession(data); if (selectAfter) await store.selectSession(created.id); toast(`Session “${esc(created.name)}” created`); }
    else { await store.updateSession(s.id, data); toast('Session updated'); }
    m.close();
  };
  const m = openModal({
    title: isNew ? 'New session' : 'Edit session', wide: true,
    body: h('div', { class: 'form-grid' },
      h('div', { class: 'row' }, h('div', { class: 'field grow' }, h('label', {}, 'Name'), name), h('div', { class: 'field', style: { width: '240px' } }, h('label', {}, 'Event'), evSel)),
      h('div', { class: 'field' }, h('label', {}, 'Training mode'), modeWrap),
      h('div', { class: 'row' }, h('div', { class: 'field', style: { width: '200px' } }, h('label', {}, 'Goal'), goalType), h('div', { class: 'field grow' }, h('label', {}, 'Goal value'), goalVal, h('span', { class: 'hint' }, 'Time for single / mean / averages, number for solve count')),
        h('div', { class: 'field', style: { width: '160px' } }, h('label', {}, 'Session length'), target, h('span', { class: 'hint' }, 'Solves; triggers a review'))),
      h('div', { class: 'field' }, h('label', {}, 'Notes'), notes)),
    footer: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: save }, isNew ? 'Create session' : 'Save changes')],
  });
}

/** Post-session review: summary, progression, distribution and highlights */
export function openSessionReview(session) {
  if (!session) return;
  const solves = store.sessionSolves(session.id);
  const ev = getEvent(session.event); const p = store.precisionFor(ev.id);
  const sm = summarize(solves, [5, 12, 50, 100]);
  const fv = (v) => formatValue(v, ev.id, p);
  const eventAll = store.eventSolves(ev.id).filter((s) => s.session_id !== session.id).map(solveValue).filter((v) => v !== DNF);
  const prevMean = eventAll.length ? eventAll.reduce((a, b) => a + b, 0) / eventAll.length : null;
  const chartBox = h('div', { style: { height: '240px' } });
  const histBox = h('div', { style: { height: '200px' } });
  const dur = solves.length > 1 ? solves[solves.length - 1].created_at - solves[0].created_at : 0;
  let goalLine = null;
  if (session.goal_type && session.goal_value) {
    const gt = session.goal_type; let achieved = false; let val = null;
    if (gt === 'single') { val = sm.best; achieved = val < session.goal_value; }
    if (gt === 'ao5') { val = sm.windows[5].best; achieved = val != null && val < session.goal_value; }
    if (gt === 'ao12') { val = sm.windows[12].best; achieved = val != null && val < session.goal_value; }
    if (gt === 'mean') { val = sm.mean; achieved = val != null && val < session.goal_value; }
    if (gt === 'count') { val = solves.length; achieved = val >= session.goal_value; }
    goalLine = h('div', { class: `goal-banner ${achieved ? 'ok' : ''}` }, h('span', { html: icon(achieved ? 'trophy' : 'target', 22) }),
      h('div', {}, h('b', {}, achieved ? 'Goal achieved!' : 'Goal not reached yet'), h('div', { class: 'dim' }, `${GOAL_TYPES[gt]} goal ${gt === 'count' ? session.goal_value : formatTime(session.goal_value, 2)} · yours: ${gt === 'count' ? val : fv(val)}`)));
  }
  const body = h('div', { class: 'review' },
    goalLine,
    h('div', { class: 'kpi-row' },
      kpi('Solves', `${solves.length}`, `${sm.dnf} DNF · ${sm.plus2} +2`), kpi('Best single', fv(sm.best), ''), kpi(ev.format === 'ao5' ? 'Best ao5' : 'Mean', ev.format === 'ao5' ? fv(sm.windows[5].best) : fv(sm.mean), ''),
      kpi('Best ao12', fv(sm.windows[12].best), ''), kpi('Session mean', fv(sm.mean), prevMean && sm.mean != null ? `${sm.mean < prevMean ? '▼ faster' : '▲ slower'} than other sessions (${fv(prevMean)})` : ''), kpi('Duration', formatDuration(dur), `${formatDuration(sm.totalTime)} solving`)),
    h('div', { class: 'section-label' }, 'Progression in this session'), chartBox,
    h('div', { class: 'section-label' }, 'Distribution'), histBox);
  openModal({ title: `Review · ${session.name}`, body, size: 'xwide' });
  requestAnimationFrame(() => {
    if (!solves.length) { chartBox.append(h('div', { class: 'empty' }, 'No solves in this session yet.')); histBox.remove(); body.querySelectorAll('.section-label')[1]?.remove(); return; }
    const [c1, c2, c3] = PALETTE(); const vals = solves.map(solveValue);
    const r5 = rolling(vals, 5); const r12 = rolling(vals, 12);
    const fmt = (v) => fv(v);
    const ch = new Chart(chartBox, {
      smooth: true, yFormat: (v) => formatTime(v, 1), xFormat: (v) => `#${Math.round(v) + 1}`,
      series: [
        { name: 'Single', type: 'scatter', color: 'rgba(200,215,255,0.9)', data: vals.map((y, x) => ({ x, y: y === DNF ? null : y })) },
        { name: 'Ao5', type: 'line', color: c1, data: r5.map((y, x) => ({ x, y })) },
        { name: 'Ao12', type: 'line', color: c2, data: r12.map((y, x) => ({ x, y })) },
      ],
      tooltip: (x, rows) => tooltipRows(`Solve #${Math.round(x) + 1}`, rows.map((r) => ({ label: r.s.name, color: r.s.color, value: fmt(r.p.y) }))),
    });
    chartBox.prepend(legend(ch, [{ name: 'Single', color: 'rgba(200,215,255,0.9)', dot: true }, { name: 'Ao5', color: c1 }, { name: 'Ao12', color: c2 }]));
    chartBox.style.display = 'flex'; chartBox.style.flexDirection = 'column'; chartBox.style.gap = '8px';
    const hg = histogram(vals, 18);
    new Chart(histBox, { yZero: true, hover: 'point', yFormat: (v) => String(Math.round(v)), xFormat: (v) => formatTime(v, 1), series: [{ name: 'Solves', type: 'bar', color: c3, barUnit: hg.width, data: hg.bins.map((b) => ({ x: (b.from + b.to) / 2, y: b.count, b })) }], tooltip: (pt) => tooltipRows(`${formatTime(pt.b.from, 2)} – ${formatTime(pt.b.to, 2)}`, [{ label: 'Solves', color: c3, value: String(pt.y) }]) });
  });
}
const kpi = (label, value, foot) => h('div', { class: 'glass stat' }, h('span', { class: 'label' }, label), h('span', { class: 'value' }, value), h('span', { class: 'foot' }, foot));

function openCompare(ids) {
  const sessions = ids.map((id) => store.sessions.find((s) => s.id === id)).filter(Boolean);
  const pal = PALETTE();
  const lineBox = h('div', { style: { height: '280px' } });
  const boxBox = h('div', { class: 'boxplots' });
  const table = h('table', { class: 'table' });
  const sizes = [5, 12, 50, 100];
  const sums = sessions.map((s) => ({ s, sm: summarize(store.sessionSolves(s.id), sizes), solves: store.sessionSolves(s.id) }));
  table.append(h('tr', {}, h('th', {}, 'Metric'), ...sums.map(({ s }, i) => h('th', {}, h('span', { style: { display: 'inline-block', width: '8px', height: '8px', borderRadius: '2px', background: pal[i], marginRight: '6px' } }), s.name))));
  const rows = [['Solves', (x) => String(x.sm.count)], ['Best', (x) => fv2(x.s, x.sm.best)], ['Mean', (x) => fv2(x.s, x.sm.mean)], ['Median', (x) => fv2(x.s, x.sm.median)],
    ['Best ao5', (x) => fv2(x.s, x.sm.windows[5].best)], ['Best ao12', (x) => fv2(x.s, x.sm.windows[12].best)], ['Best ao100', (x) => fv2(x.s, x.sm.windows[100].best)],
    ['σ', (x) => (x.sm.stdev != null ? formatTime(x.sm.stdev, 2) : '—')], ['DNF rate', (x) => (x.sm.count ? `${((x.sm.dnf / x.sm.count) * 100).toFixed(1)}%` : '—')]];
  for (const [label, fn] of rows) {
    const vals = sums.map(fn);
    table.append(h('tr', {}, h('td', { class: 'dim' }, label), ...vals.map((v) => h('td', { class: 'mono' }, v))));
  }
  // box plots (min/q1/median/q3/max of successful solves)
  const all = sums.flatMap((x) => x.solves.map(solveValue).filter((v) => v !== DNF));
  if (all.length) {
    const sorted = [...all].sort((a, b) => a - b);
    const lo = quantile(sorted, 0.01); const hi = quantile(sorted, 0.99); const span = hi - lo || 1;
    const pos = (v) => `${Math.max(0, Math.min(100, ((v - lo) / span) * 100))}%`;
    sums.forEach((x, i) => {
      const v = x.solves.map(solveValue).filter((y) => y !== DNF).sort((a, b) => a - b);
      if (!v.length) return;
      const q1 = quantile(v, 0.25); const q2 = quantile(v, 0.5); const q3 = quantile(v, 0.75);
      boxBox.append(h('div', { class: 'bp-row' }, h('span', { class: 'bp-label' }, x.s.name),
        h('div', { class: 'bp-track', title: `min ${formatTime(v[0], 2)} · q1 ${formatTime(q1, 2)} · median ${formatTime(q2, 2)} · q3 ${formatTime(q3, 2)} · max ${formatTime(v[v.length - 1], 2)}` },
          h('i', { class: 'bp-whisk', style: { left: pos(v[0]), width: `calc(${pos(v[v.length - 1])} - ${pos(v[0])})` } }),
          h('i', { class: 'bp-box', style: { left: pos(q1), width: `calc(${pos(q3)} - ${pos(q1)})`, background: pal[i], boxShadow: `0 0 14px ${pal[i]}` } }),
          h('i', { class: 'bp-med', style: { left: pos(q2) } })),
        h('span', { class: 'mono bp-val' }, formatTime(q2, 2))));
    });
    boxBox.append(h('div', { class: 'bp-axis mono dim' }, h('span', {}, formatTime(lo, 1)), h('span', {}, formatTime((lo + hi) / 2, 1)), h('span', {}, formatTime(hi, 1))));
  }
  openModal({ title: 'Compare sessions', size: 'xwide', body: h('div', { class: 'review' }, h('div', { class: 'section-label' }, 'Rolling ao12 by solve number'), lineBox, h('div', { class: 'section-label' }, 'Spread (median, quartiles, range)'), boxBox, h('div', { class: 'section-label' }, 'Side by side'), table) });
  requestAnimationFrame(() => {
    const series = sums.map((x, i) => ({ name: x.s.name, type: 'line', color: pal[i], data: rolling(x.solves.map(solveValue), 12).map((y, k) => ({ x: k, y })) }));
    const ch = new Chart(lineBox, { series, smooth: true, yFormat: (v) => formatTime(v, 1), xFormat: (v) => `#${Math.round(v) + 1}`, tooltip: (xv, rs) => tooltipRows(`Solve #${Math.round(xv) + 1}`, rs.map((r) => ({ label: r.s.name, color: r.s.color, value: r.p.y == null ? '—' : formatTime(r.p.y, 2) }))) });
    lineBox.style.display = 'flex'; lineBox.style.flexDirection = 'column'; lineBox.prepend(legend(ch, series.map((s) => ({ name: s.name, color: s.color }))));
  });
}
const fv2 = (s, v) => formatValue(v, s.event, store.precisionFor(s.event));

export function mount(root, { topbar, navigate }) {
  let filter = 'active'; let selected = new Set(); let evFilter = '';
  const grid = h('div', { class: 'session-grid' });
  const toolbar = h('div', { class: 'toolbar' });
  root.append(toolbar, grid);
  topbar.right.append(h('button', { class: 'btn primary', onclick: () => openSessionDialog(null, { event: store.event }), html: `${icon('plus', 16)} New session` }));

  function renderToolbar() {
    toolbar.innerHTML = '';
    const segEl = h('div', { class: 'seg' }, ...['active', 'archived', 'all'].map((k) => h('button', { class: filter === k ? 'on' : '', onclick: () => { filter = k; render(); } }, k[0].toUpperCase() + k.slice(1))));
    const evSel = select([{ value: '', label: 'All events' }, ...EVENTS.map((e) => ({ value: e.id, label: e.name }))], evFilter, (v) => { evFilter = v; render(); }, 'sm');
    evSel.style.width = '190px';
    toolbar.append(segEl, evSel, h('div', { class: 'grow' }),
      h('span', { class: 'dim' }, selected.size ? `${selected.size} selected` : 'Select sessions to compare or merge'),
      h('button', { class: 'btn sm', disabled: selected.size < 2, onclick: () => openCompare([...selected]), html: `${icon('compare', 15)} Compare` }),
      h('button', { class: 'btn sm', disabled: selected.size !== 2, onclick: mergeSelected, html: `${icon('merge', 15)} Merge` }));
  }

  async function mergeSelected() {
    const [a, b] = [...selected].map((id) => store.sessions.find((s) => s.id === id));
    if (a.event !== b.event && !(await confirmDialog(`These sessions are different events (${getEvent(a.event).short} / ${getEvent(b.event).short}). Merge anyway? Solves keep their event.`))) return;
    if (!(await confirmDialog(`Move all solves from “${a.name}” into “${b.name}” and remove “${a.name}”?`, { ok: 'Merge' }))) return;
    await store.mergeSessions(a.id, b.id); selected.clear(); toast('Sessions merged'); render();
  }

  function render() {
    renderToolbar();
    grid.innerHTML = '';
    const list = store.sessions.filter((s) => (filter === 'all' || (filter === 'archived' ? s.archived : !s.archived)) && (!evFilter || s.event === evFilter));
    if (!list.length) { grid.append(h('div', { class: 'empty glass', html: `${icon('sessions', 44)}<div>No sessions here yet.</div>` })); return; }
    for (const s of list) grid.append(card(s));
  }

  function card(s) {
    const solves = store.sessionSolves(s.id); const ev = getEvent(s.event); const p = store.precisionFor(ev.id);
    const sm = summarize(solves, [5, 12]);
    const fv = (v) => formatValue(v, ev.id, p);
    const target = s.target_count || (s.goal_type === 'count' ? s.goal_value : null);
    const progress = target ? Math.min(1, solves.length / target) : null;
    let goalTxt = null;
    if (s.goal_type && s.goal_value && s.goal_type !== 'count') {
      const cur = { single: sm.best, ao5: sm.windows[5].best, ao12: sm.windows[12].best, mean: sm.mean }[s.goal_type];
      const ok = cur != null && cur < s.goal_value;
      goalTxt = h('div', { class: `goal-chip ${ok ? 'ok' : ''}` }, h('span', { html: icon(ok ? 'check' : 'target', 13) }), `${GOAL_TYPES[s.goal_type]} < ${formatTime(s.goal_value, 2)}`, h('b', { class: 'mono' }, fv(cur)));
    }
    const spark = h('div', { class: 'sc-spark' });
    const active = s.id === store.sessionId;
    const el = h('div', { class: `session-card glass ${active ? 'active' : ''} ${selected.has(s.id) ? 'selected' : ''}` },
      h('div', { class: 'sc-top' },
        h('label', { class: 'sc-check', title: 'Select', onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: selected.has(s.id), onchange: (e) => { if (e.target.checked) selected.add(s.id); else selected.delete(s.id); render(); } })),
        h('span', { class: 'sc-ico', html: eventIcon(s.event, 26) }),
        h('div', { class: 'grow' }, h('h3', {}, s.name), h('div', { class: 'dim', style: { fontSize: '12px' } }, `${ev.name} · ${s.last_solve_at ? relativeDate(s.last_solve_at) : 'no solves yet'}`)),
        active ? h('span', { class: 'badge accent' }, 'ACTIVE') : null,
        s.mode !== 'standard' ? h('span', { class: 'badge violet' }, MODES[s.mode]?.label || s.mode) : null,
        s.archived ? h('span', { class: 'badge' }, 'ARCHIVED') : null,
        s.completed_at ? h('span', { class: 'badge ok' }, 'DONE') : null),
      h('div', { class: 'sc-stats' },
        st('Solves', String(solves.length)), st('Best', fv(sm.best)), st(ev.format === 'ao5' ? 'ao5' : 'mean', ev.format === 'ao5' ? fv(sm.windows[5].current) : fv(sm.mean)), st('ao12', fv(sm.windows[12].current))),
      spark,
      goalTxt,
      progress != null ? h('div', { class: 'sc-progress' }, h('div', { class: 'bar' }, h('i', { style: { width: `${progress * 100}%` } })), h('span', { class: 'mono dim' }, `${solves.length}/${target}`)) : null,
      s.notes ? h('div', { class: 'sc-notes dim' }, s.notes) : null,
      h('div', { class: 'sc-actions' },
        h('button', { class: 'btn sm primary', onclick: async () => { await store.selectSession(s.id); navigate('timer'); }, html: `${icon('timer', 14)} Solve` }),
        h('button', { class: 'btn sm', onclick: () => openSessionReview(s), html: `${icon('stats', 14)} Review` }),
        h('button', { class: 'btn sm ghost', onclick: () => openSessionDialog(s), html: icon('edit', 14), title: 'Edit' }),
        h('button', { class: 'btn sm ghost', title: s.archived ? 'Unarchive' : 'Archive', onclick: async () => { await store.updateSession(s.id, { archived: s.archived ? 0 : 1 }); render(); }, html: icon('archive', 14) }),
        h('button', { class: 'btn sm ghost danger', title: 'Delete', onclick: async () => { if (await confirmDialog(`Delete “${s.name}” and its ${solves.length} solves? This cannot be undone (an automatic daily backup exists).`, { danger: true, ok: 'Delete session' })) { await store.deleteSession(s.id); render(); } }, html: icon('trash', 14) })));
    requestAnimationFrame(() => { const r = rolling(solves.map(solveValue), Math.min(12, Math.max(3, Math.floor(solves.length / 4) || 3))).filter((x) => x != null && x !== DNF).slice(-60); if (r.length > 1) sparkline(spark, r); });
    return el;
  }
  const st = (k, v) => h('div', {}, h('span', {}, k), h('b', { class: 'mono' }, v));

  const offs = [store.on('sessions', render), store.on('solves', render)];
  render();
  return { unmount() { offs.forEach((o) => o()); } };
}
