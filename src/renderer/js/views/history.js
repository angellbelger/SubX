// History: every solve, searchable, filterable, sortable; bulk edit; detail view.
import { store } from '../store.js';
import { h, toast, confirmDialog, select, debounce, openModal } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { EVENTS, getEvent } from '../core/events.js';
import { formatSolve, formatValue, formatDate, solveValue, formatTime } from '../core/format.js';
import { rolling, DNF } from '../core/stats.js';
import { VirtualList } from '../ui/vlist.js';
import { openSolveDetail, refStats, perfColor } from '../ui/shared.js';
import { toCSV } from '../core/importers.js';

const DAY = 86400000;

export function mount(root, { topbar, params }) {
  const st = { q: '', event: params.event || store.event, session: params.session || '', penalty: 'all', range: 'all', sort: 'date-desc', view: 'rows', selected: new Set() };
  const toolbar = h('div', { class: 'toolbar glass hist-toolbar' });
  const summary = h('div', { class: 'hist-summary' });
  const listBox = h('div', { class: 'hist-list glass' });
  root.classList.add('hist-root');
  root.append(toolbar, summary, listBox);
  let vlist = null; let rows = []; let meta = new Map();

  topbar.right.append(
    h('button', { class: 'btn sm', onclick: exportCSV, html: `${icon('download', 15)} Export CSV` }));

  const search = h('input', { class: 'input', placeholder: 'Search scramble, notes, time (e.g. "<12", ">20", "dnf", "pb")…', oninput: debounce((e) => { st.q = e.target.value.trim().toLowerCase(); refresh(); }, 160) });

  function renderToolbar() {
    toolbar.innerHTML = '';
    const evSel = select([{ value: '', label: 'All events' }, ...EVENTS.map((e) => ({ value: e.id, label: e.name }))], st.event, (v) => { st.event = v; st.session = ''; renderToolbar(); refresh(); }, 'sm');
    const sessOpts = store.sessions.filter((s) => !st.event || s.event === st.event).map((s) => ({ value: s.id, label: s.name }));
    const sessSel = select([{ value: '', label: 'All sessions' }, ...sessOpts], st.session, (v) => { st.session = v ? +v : ''; refresh(); }, 'sm');
    const penSel = select([{ value: 'all', label: 'Any result' }, { value: 'ok', label: 'No penalty' }, { value: 'p2', label: '+2 only' }, { value: 'dnf', label: 'DNF only' }, { value: 'pb', label: 'PB singles' }, { value: 'notes', label: 'With notes' }], st.penalty, (v) => { st.penalty = v; refresh(); }, 'sm');
    const rangeSel = select([{ value: 'all', label: 'All time' }, { value: '1', label: 'Today' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last year' }], st.range, (v) => { st.range = v; refresh(); }, 'sm');
    const sortSel = select([{ value: 'date-desc', label: 'Newest first' }, { value: 'date-asc', label: 'Oldest first' }, { value: 'time-asc', label: 'Fastest first' }, { value: 'time-desc', label: 'Slowest first' }], st.sort, (v) => { st.sort = v; refresh(); }, 'sm');
    [evSel, sessSel, penSel, rangeSel, sortSel].forEach((s) => { s.style.width = 'auto'; s.style.minWidth = '130px'; });
    search.classList.add('sm'); search.style.flex = '1'; search.style.minWidth = '220px';
    toolbar.append(h('span', { class: 'tb-ico', html: icon('search', 16) }), search, evSel, sessSel, penSel, rangeSel, sortSel);
  }

  function computeMeta() {
    // per-solve context: PB-at-the-time flag and ao5 ending at that solve (within its session)
    meta = new Map();
    const byEvent = new Map();
    const excluded = new Set(store.sessions.filter((x) => x.mode === 'warmup' || x.mode === 'drill').map((x) => x.id));
    for (const s of store.solves) { if (excluded.has(s.session_id)) { meta.set(s.id, { pb: false, v: solveValue(s) }); continue; } if (!byEvent.has(s.event)) byEvent.set(s.event, []); byEvent.get(s.event).push(s); }
    for (const [, list] of byEvent) {
      let best = Infinity;
      for (const s of list) { const v = solveValue(s); const pb = v !== DNF && v < best; if (pb) best = v; meta.set(s.id, { pb, v }); }
    }
    for (const [, list] of store.bySession) {
      const r5 = rolling(list.map(solveValue), 5);
      list.forEach((s, i) => { const m = meta.get(s.id); m.ao5 = r5[i]; m.n = i + 1; });
    }
  }

  function matches(s) {
    if (st.event && s.event !== st.event) return false;
    if (st.session && s.session_id !== st.session) return false;
    const m = meta.get(s.id);
    if (st.penalty === 'ok' && s.penalty !== 0) return false;
    if (st.penalty === 'p2' && s.penalty !== 2000) return false;
    if (st.penalty === 'dnf' && s.penalty !== -1) return false;
    if (st.penalty === 'pb' && !m.pb) return false;
    if (st.penalty === 'notes' && !s.notes) return false;
    if (st.range !== 'all' && s.created_at < Date.now() - +st.range * DAY) return false;
    if (st.q) {
      const q = st.q;
      const cmp = q.match(/^([<>])\s*([\d:.]+)$/);
      if (cmp) { const t = parseFloat(cmp[2].includes(':') ? cmp[2].split(':').reduce((a, b) => a * 60 + +b, 0) : cmp[2]) * 1000; return cmp[1] === '<' ? m.v < t : m.v > t && m.v !== DNF; }
      if (q === 'dnf') return s.penalty === -1;
      if (q === 'pb') return m.pb;
      const hay = `${s.scramble || ''} ${s.notes || ''} ${formatSolve(s, 3)} ${formatDate(s.created_at)}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  }

  function refresh() {
    rows = store.solves.filter(matches);
    const [k, dir] = st.sort.split('-');
    rows.sort((a, b) => (k === 'date' ? a.created_at - b.created_at || a.id - b.id : meta.get(a.id).v - meta.get(b.id).v) * (dir === 'asc' ? 1 : -1));
    renderSummary();
    if (!vlist) {
      listBox.append(h('div', { class: 'hist-head' }, h('span', {}, ''), h('span', {}, '#'), h('span', {}, 'Result'), h('span', {}, 'Event'), h('span', {}, 'ao5'), h('span', {}, 'Scramble'), h('span', {}, 'Session'), h('span', {}, 'Date'), h('span', {}, '')));
      vlist = new VirtualList(listBox, { rowHeight: 54, renderRow: renderRow });
    }
    vlist.setItems(rows);
    listBox.querySelector('.empty')?.remove();
    if (!rows.length) listBox.append(h('div', { class: 'empty', html: `${icon('history', 44)}<div>No solves match these filters.</div>` }));
  }

  let ref = null;
  function renderSummary() {
    summary.innerHTML = '';
    const vals = rows.map((s) => meta.get(s.id).v); const ok = vals.filter((v) => v !== DNF);
    ref = refStats(rows.slice(0, 2000));
    const ev = st.event || (rows[0] && rows[0].event) || '333';
    const fv = (v) => formatValue(v, ev, store.precisionFor(ev));
    summary.append(
      chip('Solves', rows.length.toLocaleString()), chip('Best', ok.length ? fv(Math.min(...ok)) : '—'), chip('Mean', ok.length ? fv(ok.reduce((a, b) => a + b, 0) / ok.length) : '—'),
      chip('DNF', String(vals.length - ok.length)), chip('+2', String(rows.filter((s) => s.penalty === 2000).length)),
      h('div', { class: 'grow' }),
      st.selected.size ? h('div', { class: 'row' }, h('span', { class: 'dim' }, `${st.selected.size} selected`),
        h('button', { class: 'btn sm', onclick: () => bulkPenalty(0) }, 'OK'), h('button', { class: 'btn sm', onclick: () => bulkPenalty(2000) }, '+2'), h('button', { class: 'btn sm', onclick: () => bulkPenalty(-1) }, 'DNF'),
        h('button', { class: 'btn sm', onclick: bulkMove, html: `${icon('merge', 14)} Move` }),
        h('button', { class: 'btn sm danger', onclick: bulkDelete, html: `${icon('trash', 14)} Delete` }),
        h('button', { class: 'btn sm ghost', onclick: () => { st.selected.clear(); renderSummary(); vlist.paint(true); } }, 'Clear')) :
        h('button', { class: 'btn sm ghost', onclick: () => { rows.forEach((r) => st.selected.add(r.id)); renderSummary(); vlist.paint(true); } }, 'Select all'));
  }
  const chip = (k, v) => h('div', { class: 'hs-chip' }, h('span', {}, k), h('b', { class: 'mono' }, v));

  function renderRow(s) {
    const m = meta.get(s.id); const ev = getEvent(s.event); const sess = store.sessions.find((x) => x.id === s.session_id);
    const p = store.precisionFor(s.event);
    const color = s.penalty === -1 ? 'var(--bad)' : perfColor(m.v, ref);
    return h('div', { class: `hrow ${st.selected.has(s.id) ? 'sel' : ''} ${m.pb ? 'is-pb' : ''}`, onclick: () => openSolveDetail(s, { list: rows }) },
      h('label', { class: 'sc-check', onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: st.selected.has(s.id), onchange: (e) => { if (e.target.checked) st.selected.add(s.id); else st.selected.delete(s.id); renderSummary(); vlist.paint(true); } })),
      h('span', { class: 'mono dim' }, String(m.n)),
      h('span', { class: 'hr-time' }, h('i', { class: 'hr-bar', style: { background: color } }), h('b', { class: 'mono', style: { color } }, formatSolve(s, p)),
        m.pb ? h('span', { class: 'badge pb' }, 'PB') : null, s.penalty === 2000 ? h('span', { class: 'badge p2' }, '+2') : null, s.penalty === -1 ? h('span', { class: 'badge dnf' }, 'DNF') : null, s.notes ? h('span', { class: 'badge', title: s.notes, html: icon('note', 11) }) : null),
      h('span', { class: 'hr-ev', html: `${eventIcon(s.event, 16)}<span>${ev.short}</span>` }),
      h('span', { class: 'mono dim' }, m.ao5 == null ? '' : formatValue(m.ao5, s.event, p)),
      h('span', { class: 'mono hr-scr', title: s.scramble || '' }, s.scramble || '—'),
      h('span', { class: 'hr-sess dim' }, sess ? sess.name : '—'),
      h('span', { class: 'dim hr-date' }, formatDate(s.created_at)),
      h('span', { class: 'hr-act' }, h('button', { class: 'btn icon sm ghost', title: 'Delete', onclick: async (e) => { e.stopPropagation(); if (await confirmDialog(`Delete ${formatSolve(s, p)}?`, { danger: true, ok: 'Delete' })) await store.deleteSolves([s.id]); }, html: icon('trash', 14) })));
  }

  async function bulkPenalty(p) { for (const id of st.selected) await store.updateSolve(id, { penalty: p }); toast(`Updated ${st.selected.size} solves`); }
  async function bulkDelete() {
    if (!(await confirmDialog(`Delete ${st.selected.size} solves permanently?`, { danger: true, ok: 'Delete' }))) return;
    await store.deleteSolves([...st.selected]); st.selected.clear(); toast('Solves deleted');
  }
  function bulkMove() {
    let target = store.sessions[0].id;
    const sel = select(store.sessions.map((s) => ({ value: s.id, label: `${s.name} (${getEvent(s.event).short})` })), target, (v) => { target = +v; });
    const m = openModal({ title: `Move ${st.selected.size} solves`, body: h('div', { class: 'field' }, h('label', {}, 'Destination session'), sel), footer: [h('button', { class: 'btn primary', onclick: async () => { await store.moveSolves([...st.selected], target); st.selected.clear(); m.close(); toast('Solves moved'); } }, 'Move')] });
  }
  async function exportCSV() {
    const byId = Object.fromEntries(store.sessions.map((s) => [s.id, s]));
    const r = await window.cf.file.saveText(`prisma-quantum-solves-${new Date().toISOString().slice(0, 10)}.csv`, toCSV([...rows].sort((a, b) => a.created_at - b.created_at), byId));
    if (r.ok) toast(`Exported ${rows.length} solves`);
  }

  const off = store.on('solves', () => { computeMeta(); refresh(); });
  renderToolbar(); computeMeta(); refresh();
  return { unmount() { off(); vlist && vlist.destroy(); } };
}
