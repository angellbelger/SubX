// Shared UI pieces: event/session pickers, solve detail, average detail.
import { h, openModal, popover, closePopover, toast, confirmDialog, esc, seg } from './dom.js';
import { EVENTS, getEvent } from '../core/events.js';
import { formatSolve, formatTime, formatValue, formatDate, solveValue, parseTimeInput } from '../core/format.js';
import { average, trimCount, DNF } from '../core/stats.js';
import { icon, eventIcon } from './icons.js';
import { store } from '../store.js';
import { PuzzleDisplay } from '../cube/display.js';
import { countMoves } from '../cube/notation.js';

export function eventPicker(anchor, current, onPick) {
  const groups = {};
  for (const e of EVENTS) (groups[e.group] ||= []).push(e);
  const content = h('div', {});
  for (const [g, list] of Object.entries(groups)) {
    content.append(h('div', { class: 'group-label' }, g));
    for (const e of list) {
      const count = store.solves.reduce((c, s) => c + (s.event === e.id ? 1 : 0), 0);
      content.append(h('div', { class: `item ${e.id === current ? 'on' : ''}`, onclick: () => { closePopover(); onPick(e.id); } },
        h('span', { html: eventIcon(e.id, 20) }), e.name, h('span', { class: 'meta' }, count ? `${count}` : '')));
    }
  }
  return popover(anchor, content, { width: 260 });
}

export function sessionPicker(anchor, onPick, { onCreate } = {}) {
  const content = h('div', {});
  const byEvent = {};
  for (const s of store.sessions.filter((x) => !x.archived)) (byEvent[s.event] ||= []).push(s);
  for (const e of EVENTS) {
    const list = byEvent[e.id]; if (!list) continue;
    content.append(h('div', { class: 'group-label' }, e.name));
    for (const s of list) {
      content.append(h('div', { class: `item ${s.id === store.sessionId ? 'on' : ''}`, onclick: () => { closePopover(); onPick(s.id); } },
        h('span', { html: eventIcon(s.event, 18) }), s.name, s.mode !== 'standard' ? h('span', { class: 'badge violet' }, s.mode) : null, h('span', { class: 'meta' }, String(s.solve_count || 0))));
    }
  }
  content.append(h('hr'), h('div', { class: 'item', onclick: () => { closePopover(); onCreate && onCreate(); } }, h('span', { html: icon('plus', 16) }), 'New session…'));
  return popover(anchor, content, { width: 300 });
}

/** Colour for a value relative to a reference distribution (green = fast, red = slow) */
export function perfColor(value, ref) {
  if (value === DNF || value == null) return 'var(--bad)';
  if (!ref || ref.sd == null || !ref.sd) return 'var(--text)';
  const z = Math.max(-2, Math.min(2, (value - ref.mean) / ref.sd));
  // -2 → green, 0 → neutral text, 2 → red
  if (z < 0) return `color-mix(in oklab, var(--good) ${Math.round(-z * 45)}%, var(--text))`;
  return `color-mix(in oklab, var(--bad) ${Math.round(z * 40)}%, var(--text))`;
}
export function refStats(solves) {
  const v = solves.map(solveValue).filter((x) => x !== DNF);
  if (v.length < 3) return null;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1));
  return { mean, sd };
}

/** Large modal for one solve: result, penalties, notes, scramble + 3D visualisation */
export function openSolveDetail(solve, { list = null } = {}) {
  let cur = solve; let display = null; let opened = false;
  const container = h('div', { class: 'solve-detail' });
  const m = openModal({ title: 'Solve', body: container, wide: true, onClose: () => display && display.dispose() });
  const render = () => {
    cur = store.solves.find((s) => s.id === cur.id) || cur;
    const ev = getEvent(cur.event);
    const sess = store.sessions.find((s) => s.id === cur.session_id);
    const sessSolves = store.sessionSolves(cur.session_id);
    const idx = sessSolves.findIndex((s) => s.id === cur.id);
    const prec = store.precisionFor(cur.event);
    const ctxAvg = (n) => { if (idx < n - 1) return '—'; const vals = sessSolves.slice(idx - n + 1, idx + 1).map(solveValue); return formatValue(average(vals, n === 3 ? 0 : trimCount(n)), cur.event, prec); };
    const isPB = (() => { const v = solveValue(cur); if (v === DNF) return false; return !store.eventSolves(cur.event).some((s) => s.created_at < cur.created_at && solveValue(s) <= v); })();
    m.el.querySelector('.modal-head h2').innerHTML = `${eventIcon(cur.event, 18)} <span style="margin-left:6px">${esc(ev.name)} · Solve #${idx + 1}</span>`;
    container.innerHTML = '';
    const viz = h('div', { class: 'sd-viz' });
    const notes = h('textarea', { class: 'input', rows: 3, placeholder: 'Notes about this solve…', onchange: (e) => store.updateSolve(cur.id, { notes: e.target.value }) }, cur.notes || '');
    const timeEdit = h('input', { class: 'input mono', style: { width: '140px' }, value: ev.result === 'moves' ? (cur.moves ?? '') : formatTime(cur.time_ms, 3), title: 'Edit raw time (penalty applied separately)' });
    timeEdit.addEventListener('change', async () => {
      if (ev.result === 'moves') { const n = parseInt(timeEdit.value, 10); if (Number.isFinite(n)) { await store.updateSolve(cur.id, { moves: n }); render(); } return; }
      const p = parseTimeInput(timeEdit.value, { typingMode: false }); if (!p) { toast('Invalid time', { type: 'error' }); return; }
      await store.updateSolve(cur.id, { time_ms: p.time_ms }); render();
    });
    const pen = seg([{ value: 0, label: 'OK' }, { value: 2000, label: '+2' }, { value: -1, label: 'DNF' }], cur.penalty, async (v) => { await store.updateSolve(cur.id, { penalty: v }); render(); });
    const scr = h('div', { class: 'sd-scramble mono' }, cur.scramble || 'No scramble recorded');
    container.append(
      h('div', { class: 'sd-grid' },
        h('div', { class: 'sd-left' },
          h('div', { class: 'sd-result mono', style: { color: cur.penalty === -1 ? 'var(--bad)' : '' } }, formatSolve(cur, prec)),
          h('div', { class: 'row wrap', style: { gap: '6px', marginBottom: '6px' } },
            isPB ? h('span', { class: 'badge pb' }, 'PB SINGLE') : null,
            cur.penalty === 2000 ? h('span', { class: 'badge p2' }, '+2') : null, cur.penalty === -1 ? h('span', { class: 'badge dnf' }, 'DNF') : null,
            cur.source !== 'timer' ? h('span', { class: 'badge' }, cur.source) : null,
            cur.inspection_ms != null ? h('span', { class: 'badge' }, `insp ${formatTime(cur.inspection_ms, 1)}`) : null),
          h('div', { class: 'sd-meta' },
            metaRow('Date', formatDate(cur.created_at)), metaRow('Session', sess ? sess.name : '—'),
            metaRow(ev.format === 'ao5' ? 'Ao5 here' : 'Mo3 here', ev.format === 'ao5' ? ctxAvg(5) : ctxAvg(3)), metaRow('Ao12 here', ctxAvg(12)),
            ev.result === 'multi' ? metaRow('Cubes', `${cur.mbld_solved}/${cur.mbld_attempted}`) : null),
          h('div', { class: 'field' }, h('label', {}, 'Penalty'), pen),
          h('div', { class: 'field' }, h('label', {}, ev.result === 'moves' ? 'Move count' : 'Raw time'), timeEdit),
          h('div', { class: 'field' }, h('label', {}, 'Notes'), notes)),
        h('div', { class: 'sd-right' },
          h('div', { class: 'row' }, h('span', { class: 'section-label grow' }, 'Scramble'),
            h('button', { class: 'btn sm', onclick: () => { window.cf.clipboard.write(cur.scramble || ''); toast('Scramble copied'); }, html: `${icon('copy', 14)} Copy` }),
            h('button', { class: 'btn sm', onclick: () => display && display.replay(cur.scramble), html: `${icon('play', 14)} Replay` })),
          scr, viz)),
      h('div', { class: 'row', style: { justifyContent: 'space-between' } },
        h('div', { class: 'row' },
          h('button', { class: 'btn', disabled: !list || list.indexOf(cur) <= 0, onclick: () => { cur = list[list.indexOf(cur) - 1]; render(); }, html: `${icon('left', 16)} Prev` }),
          h('button', { class: 'btn', disabled: !list || list.indexOf(cur) >= list.length - 1, onclick: () => { cur = list[list.indexOf(cur) + 1]; render(); }, html: `Next ${icon('right', 16)}` })),
        h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Delete this solve permanently?', { danger: true, ok: 'Delete' })) { await store.deleteSolves([cur.id]); m.close(); toast('Solve deleted'); } }, html: `${icon('trash', 16)} Delete` })),
    );
    if (display) display.dispose();
    const create = () => {
      if (!viz.isConnected || display) return;
      display = new PuzzleDisplay(viz, { eventId: cur.event, settings: store.settings });
      display.setScramble(cur.scramble || '');
    };
    display = null;
    // build the 3D view once the modal has finished opening (avoids shader compilation during the animation)
    if (opened) requestAnimationFrame(create); else { m.el.addEventListener('animationend', () => { opened = true; create(); }, { once: true }); setTimeout(() => { opened = true; create(); }, 450); }
  };
  if (list) { const i = list.findIndex((s) => s.id === solve.id); if (i >= 0) cur = list[i]; }
  render();
  return m;
}
const metaRow = (k, v) => h('div', { class: 'sd-meta-row' }, h('span', {}, k), h('b', { class: 'mono' }, v));

/** Show an average with trimmed results in parentheses (as on WCA) */
export function openAverageDetail(solves, n, title) {
  const prec = store.precisionFor(solves[0]?.event);
  const vals = solves.map(solveValue);
  const trim = n === 3 ? 0 : trimCount(n);
  const sorted = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const trimmed = new Set([...sorted.slice(0, trim), ...sorted.slice(sorted.length - trim)].map((x) => x.i));
  const avg = average(vals, trim);
  const lines = solves.map((s, i) => {
    const t = formatSolve(s, prec);
    return `${i + 1}. ${trimmed.has(i) ? `(${t})` : t}   ${s.scramble ? s.scramble.replace(/\n/g, ' ') : ''}`;
  });
  const text = `${title}: ${formatValue(avg, solves[0]?.event, prec)}\n\n${lines.join('\n')}`;
  const body = h('div', {},
    h('div', { class: 'avg-big mono' }, formatValue(avg, solves[0]?.event, prec)),
    h('div', { class: 'avg-list' }, solves.map((s, i) => h('div', { class: `avg-item ${trimmed.has(i) ? 'trimmed' : ''}`, onclick: () => openSolveDetail(s, { list: solves }) },
      h('span', { class: 'dim mono' }, `${i + 1}.`), h('b', { class: 'mono' }, trimmed.has(i) ? `(${formatSolve(s, prec)})` : formatSolve(s, prec)), h('span', { class: 'mono dim scr' }, s.scramble || '')))));
  openModal({ title, body, footer: [h('button', { class: 'btn', onclick: () => { window.cf.clipboard.write(text); toast('Copied to clipboard'); }, html: `${icon('copy', 15)} Copy as text` })] });
}

/** FMC result entry */
export function fmcEntryDialog(scramble) {
  return new Promise((resolve) => {
    let done = false;
    const sol = h('textarea', { class: 'input mono', rows: 4, placeholder: "Your solution, e.g. R U R' F2 …", autofocus: true });
    const moves = h('input', { class: 'input mono', type: 'number', min: 1, max: 80, placeholder: 'Moves', style: { width: '120px' } });
    const counter = h('span', { class: 'muted' }, '');
    sol.addEventListener('input', () => { const c = countMoves(sol.value); counter.textContent = c ? `${c} moves counted (HTM, rotations excluded)` : ''; if (c) moves.value = c; });
    const finish = (dnf) => { done = true; m.close(); resolve(dnf ? { penalty: -1, moves: null, notes: sol.value } : { penalty: 0, moves: parseInt(moves.value, 10) || null, notes: sol.value }); };
    const m = openModal({
      title: 'Fewest Moves result',
      body: h('div', { class: 'col' }, h('div', { class: 'mono muted', style: { fontSize: '13px' } }, scramble), h('div', { class: 'field' }, h('label', {}, 'Solution'), sol), h('div', { class: 'row' }, moves, counter)),
      footer: [h('button', { class: 'btn danger', onclick: () => finish(true) }, 'DNF'), h('button', { class: 'btn primary', onclick: () => finish(false) }, 'Save result')],
      onClose: () => { if (!done) resolve(null); },
    });
  });
}

/** MBLD result entry */
export function mbldEntryDialog(attempted) {
  return new Promise((resolve) => {
    let done = false;
    const solvedIn = h('input', { class: 'input mono', type: 'number', min: 0, max: attempted, value: attempted, autofocus: true, style: { width: '90px' } });
    const attIn = h('input', { class: 'input mono', type: 'number', min: 2, max: 60, value: attempted, style: { width: '90px' } });
    const finish = () => { done = true; m.close(); resolve({ mbld_solved: parseInt(solvedIn.value, 10) || 0, mbld_attempted: parseInt(attIn.value, 10) || attempted }); };
    const m = openModal({
      title: 'Multi-Blind result',
      body: h('div', { class: 'row' }, h('div', { class: 'field' }, h('label', {}, 'Solved'), solvedIn), h('span', { style: { fontSize: '22px', marginTop: '18px' } }, '/'), h('div', { class: 'field' }, h('label', {}, 'Attempted'), attIn)),
      footer: [h('button', { class: 'btn primary', onclick: finish }, 'Save result')],
      onClose: () => { if (!done) resolve(null); },
    });
  });
}
