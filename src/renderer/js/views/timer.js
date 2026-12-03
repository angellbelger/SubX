// Timer view — the main solving interface.
import { store } from '../store.js';
import { h, toast, popover, closePopover, toggle, seg, confirmDialog, esc, promptDialog } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { getEvent, primaryAverages, mbldTimeLimitMs } from '../core/events.js';
import { TimerMachine, STATE } from '../core/timer.js';
import { formatTime, formatSolve, formatValue, solveValue, parseTimeInput } from '../core/format.js';
import { summarize, rolling, trimCount, average, DNF } from '../core/stats.js';
import { requiredNext, MODES, GOAL_TYPES } from '../core/training.js';
import { PuzzleDisplay } from '../cube/display.js';
import { bldMemo } from '../cube/bld.js';
import { VirtualList } from '../ui/vlist.js';
import { eventPicker, sessionPicker, openSolveDetail, openAverageDetail, refStats, perfColor, fmcEntryDialog, mbldEntryDialog } from '../ui/shared.js';
import { play, speak } from '../ui/sound.js';
import { openSessionDialog, openSessionReview } from './sessions.js';

export function mount(root, { topbar }) {
  const S = () => store.settings;
  const ev = () => getEvent(store.event);
  const machine = new TimerMachine();
  const scr = { list: [], idx: -1, custom: false };
  let display = null; let vlist = null; let raf = 0; let lastSolve = null;
  let alerted = {}; let disposers = [];

  // ---------------------------------------------------------------- layout
  const timerText = h('div', { class: 'timer-digits' }, '0.00');
  const timerSub = h('div', { class: 'timer-sub' }, '');
  const timerHint = h('div', { class: 'timer-hint' });
  const manualInput = h('input', { class: 'manual-input mono', placeholder: '0.00', spellcheck: false });
  const lastActions = h('div', { class: 'last-actions' });
  const quickAvgs = h('div', { class: 'quick-avgs' });
  const hud = h('div', { class: 'training-hud' });
  // The digits sit in an absolutely-centred box; everything else hangs above/below it,
  // so labels, buttons and penalties appearing or disappearing can never move the timer.
  const timerZone = h('div', { class: 'timer-zone' },
    h('div', { class: 'timer-center' }, timerText, manualInput),
    h('div', { class: 'timer-above' }, timerSub),
    h('div', { class: 'timer-below' }, timerHint, lastActions, quickAvgs),
    hud);

  const scrText = h('div', { class: 'scramble-text mono' });
  const scrMeta = h('div', { class: 'scramble-meta' });
  const memoPanel = h('div', { class: 'memo-panel hidden' });
  const scrBar = h('div', { class: 'scramble-bar glass fade-when-solving' },
    h('div', { class: 'scr-nav' },
      h('button', { class: 'btn icon sm ghost', title: 'Previous scramble', onclick: (e) => { e.currentTarget.blur(); prevScramble(); }, html: icon('left', 16) }),
      h('button', { class: 'btn icon sm ghost', title: 'Next / new scramble', onclick: (e) => { e.currentTarget.blur(); nextScramble(); }, html: icon('right', 16) })),
    h('div', { class: 'scr-main' }, scrText, scrMeta),
    h('div', { class: 'scr-actions' },
      h('button', { class: 'btn icon sm ghost', title: 'Copy scramble', onclick: (e) => { e.currentTarget.blur(); copyScramble(); }, html: icon('copy', 16) }),
      h('button', { class: 'btn icon sm ghost', title: 'Enter custom scramble', onclick: (e) => { e.currentTarget.blur(); customScramble(); }, html: icon('edit', 16) }),
      h('button', { class: 'btn icon sm ghost memo-btn', title: 'Memorisation helper (BLD)', onclick: (e) => { e.currentTarget.blur(); memoPanel.classList.toggle('hidden'); renderMemo(); }, html: icon('brain', 16) })),
    memoPanel);

  const center = h('div', { class: 'tv-center' }, scrBar, timerZone);
  const timesPanel = h('div', { class: 'tv-panel glass times-panel fade-when-solving' });
  const statsPanel = h('div', { class: 'tv-panel glass stats-panel fade-when-solving' });
  const cubeViz = h('div', { class: 'cube-viz' });
  const cubeTools = h('div', { class: 'cube-tools' });
  const cubePanel = h('div', { class: 'tv-panel glass cube-panel fade-when-solving' }, cubeViz, cubeTools);
  const left = h('div', { class: 'tv-side tv-left' });
  const right = h('div', { class: 'tv-side tv-right' });
  const splitL = h('div', { class: 'splitter fade-when-solving' });
  const splitR = h('div', { class: 'splitter fade-when-solving' });
  const grid = h('div', { class: 'timer-view' }, left, splitL, center, splitR, right);
  root.classList.add('no-pad');
  root.append(grid);

  function applyLayout() {
    const L = S().layout;
    left.innerHTML = ''; right.innerHTML = '';
    const sideA = L.cubeOnLeft ? right : left; const sideB = L.cubeOnLeft ? left : right;
    if (L.showTimes) sideA.append(timesPanel);
    if (L.showStats && !L.statsBelowCube) sideA.append(statsPanel);
    if (L.showCube) sideB.append(cubePanel);
    if (L.showStats && L.statsBelowCube) sideB.append(statsPanel);
    const lw = L.cubeOnLeft ? L.rightWidth : L.leftWidth; const rw = L.cubeOnLeft ? L.leftWidth : L.rightWidth;
    left.style.width = `${lw}px`; right.style.width = `${rw}px`;
    left.classList.toggle('hidden', !left.children.length); splitL.classList.toggle('hidden', !left.children.length);
    right.classList.toggle('hidden', !right.children.length); splitR.classList.toggle('hidden', !right.children.length);
    scrBar.classList.toggle('hidden', !L.showScramble);
    scrText.style.fontSize = `${L.scrambleSize}px`;
    timerZone.style.setProperty('--tscale', String(S().timer.size / 100));
    timerText.classList.toggle('liquid', S().timer.style !== 'solid');
    timerZone.querySelector('.timer-center').classList.toggle('liquid', S().timer.style !== 'solid');
    requestAnimationFrame(recenter);
  }

  /** Put the timer on the centre of the window (where the eye expects it when the UI fades),
   *  clamped so the digits and the controls under them always stay inside the timer area. */
  function recenter() {
    const z = timerZone.getBoundingClientRect(); if (!z.width) return;
    const tsize = parseFloat(getComputedStyle(timerText).fontSize) || 120;
    // reserve the widest realistic result for this event (e.g. 12.34 vs 1:02.34), so the position never depends on the digits shown
    const long = ['444', '555', '666', '777', '333bf', '444bf', '555bf', '333mbf', '333fm', 'minx'].includes(store.event);
    const digitsW = tsize * (long ? 4.3 : 3.0);
    const maxX = Math.max(0, (z.width - digitsW) / 2 - 12);
    const maxY = Math.max(0, (z.height - tsize) / 2 - 130);
    const dx = Math.max(-maxX, Math.min(maxX, window.innerWidth / 2 - (z.left + z.width / 2)));
    const dy = Math.max(-maxY, Math.min(maxY, window.innerHeight / 2 - (z.top + z.height / 2)));
    timerZone.style.setProperty('--cx', `${Math.round(dx)}px`);
    timerZone.style.setProperty('--cy', `${Math.round(dy)}px`);
  }
  const zoneRO = new ResizeObserver(() => recenter()); zoneRO.observe(timerZone);
  window.addEventListener('resize', recenter);

  function bindSplitter(el, side) {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault(); const startX = e.clientX; const L = S().layout;
      const key = (side === 'left') !== L.cubeOnLeft ? 'leftWidth' : 'rightWidth';
      const start = L[key];
      const move = (ev2) => { const d = ev2.clientX - startX; const w = Math.max(220, Math.min(620, start + (side === 'left' ? d : -d))); L[key] = w; (side === 'left' ? left : right).style.width = `${w}px`; recenter(); };
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); store.setSetting(`layout.${key}`, L[key]); document.body.style.cursor = ''; };
      document.body.style.cursor = 'col-resize';
      window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    });
  }
  bindSplitter(splitL, 'left'); bindSplitter(splitR, 'right');

  // ---------------------------------------------------------------- topbar
  function renderTopbar() {
    topbar.center.innerHTML = ''; topbar.right.innerHTML = '';
    const s = store.session;
    const evChip = h('button', { class: 'chip', title: 'Change event (Ctrl+E)', onclick: () => eventPicker(evChip, store.event, switchEvent) },
      h('span', { html: eventIcon(store.event, 18) }), ev().name, h('span', { html: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>' }));
    const sessChip = h('button', { class: 'chip', title: 'Change session', onclick: () => sessionPicker(sessChip, async (id) => { await store.selectSession(id); }, { onCreate: () => openSessionDialog(null, { event: store.event, select: true }) }) },
      h('span', { html: icon('sessions', 16) }), s?.name || 'Session', s && s.mode !== 'standard' ? h('span', { class: 'badge violet' }, MODES[s.mode]?.label.split(' ')[0] || s.mode) : null,
      h('span', { html: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>' }));
    topbar.center.append(evChip, sessChip);
    const manualBtn = h('button', { class: `btn sm ${S().timer.manualEntry ? 'active' : ''}`, title: 'Manual time entry (Ctrl+M)', onclick: () => toggleManual(), html: `${icon('keyboard', 15)} Manual` });
    const layoutBtn = h('button', { class: 'btn sm', title: 'Customise layout', onclick: () => layoutPopover(layoutBtn), html: `${icon('layout', 15)} Layout` });
    const focusBtn = h('button', { class: 'btn icon sm', title: 'Focus mode (Ctrl+Shift+F)', onclick: () => document.body.classList.toggle('focus-mode'), html: icon('focus', 15) });
    const inspOn = store.inspectionFor(store.event);
    const inspBtn = h('button', { class: `btn sm ${inspOn ? 'active' : ''}`, title: 'Inspection time on/off (also in Settings › Timer)', onclick: (e) => { e.currentTarget.blur(); toggleInspection(); }, html: `${icon('clock', 15)} Inspection ${inspOn ? 'on' : 'off'}` });
    topbar.right.append(inspBtn, manualBtn, layoutBtn, focusBtn);
  }

  function layoutPopover(anchor) {
    const L = S().layout;
    const row = (label, key) => h('div', { class: 'item', style: { justifyContent: 'space-between' } }, label, toggle(L[key], (v) => { store.setSetting(`layout.${key}`, v); applyLayout(); afterLayout(); }));
    const content = h('div', { style: { padding: '4px' } },
      h('div', { class: 'group-label' }, 'Panels'),
      row('Scramble bar', 'showScramble'), row('Times list', 'showTimes'), row('Statistics', 'showStats'), row('Puzzle view', 'showCube'),
      h('div', { class: 'group-label' }, 'Arrangement'),
      row('Puzzle view on the left', 'cubeOnLeft'), row('Stats under puzzle view', 'statsBelowCube'),
      h('div', { class: 'group-label' }, 'Scramble size'),
      h('div', { class: 'item' }, h('input', { type: 'range', min: 12, max: 34, value: L.scrambleSize, oninput: (e) => { store.setSetting('layout.scrambleSize', +e.target.value); scrText.style.fontSize = `${e.target.value}px`; } })),
      h('div', { class: 'group-label' }, 'Timer size'),
      h('div', { class: 'item' }, h('input', { type: 'range', min: 50, max: 160, value: S().timer.size, oninput: (e) => { store.setSetting('timer.size', +e.target.value); applyLayout(); } })),
      h('hr'),
      h('div', { class: 'item', onclick: () => { store.setSetting('layout', { ...structuredClone(store.settings.layout), showTimes: true, showStats: true, showCube: true, showScramble: true, leftWidth: 300, rightWidth: 360, cubeOnLeft: false, statsBelowCube: true, scrambleSize: 20 }); applyLayout(); afterLayout(); closePopover(); } }, 'Reset layout'),
      h('div', { class: 'dim', style: { padding: '4px 10px 8px', fontSize: '11px' } }, 'Drag the thin dividers to resize the side panels.'));
    popover(anchor, content, { align: 'right', width: 270 });
  }
  function afterLayout() { setupDisplay(); renderTimes(); renderStats(); }

  // ---------------------------------------------------------------- scramble
  async function fetchScramble() {
    const e = ev();
    if (e.id === '333mbf') {
      const n = S().timer.mbldCubes || 2;
      const list = await window.cf.scramble.next('333mbf', n);
      return list.map((s, i) => `${i + 1}) ${s}`).join('\n');
    }
    const [s] = await window.cf.scramble.next(e.id, 1);
    return s;
  }
  async function nextScramble() {
    if (scr.idx < scr.list.length - 1) { scr.idx++; showScramble(); return; }
    scrText.innerHTML = '<div class="spinner"></div>'; scrMeta.textContent = 'Generating random-state scramble…';
    const eventAtRequest = store.event;
    const s = await fetchScramble();
    if (eventAtRequest !== store.event) return;
    scr.list.push(s); scr.idx = scr.list.length - 1; showScramble();
  }
  function prevScramble() { if (scr.idx > 0) { scr.idx--; showScramble(); } }
  const currentScramble = () => scr.list[scr.idx] || '';
  async function showScramble() {
    const s = currentScramble();
    scrText.classList.toggle('multi', s.includes('\n'));
    scrText.innerHTML = s.split('\n').map((line) => `<div>${line.split(' ').map((m) => `<span class="mv">${esc(m)}</span>`).join(' ')}</div>`).join('');
    const status = await window.cf.scramble.status(s);
    scrMeta.innerHTML = '';
    scrMeta.append(h('span', { class: 'badge accent' }, `#${scr.idx + 1}`));
    if (status.used) scrMeta.append(h('span', { class: 'badge p2', title: 'This scramble already has a recorded solve' }, 'USED'));
    if (ev().id === '333mbf') scrMeta.append(h('button', { class: 'btn sm ghost', onclick: async (e) => { e.currentTarget.blur(); const v = await promptDialog('Number of cubes', { value: String(S().timer.mbldCubes), label: 'Cubes to attempt (2–60)' }); const n = Math.max(2, Math.min(60, parseInt(v, 10) || 2)); store.setSetting('timer.mbldCubes', n); scr.list.splice(scr.idx + 1); await nextScramble(); } }, `${S().timer.mbldCubes} cubes · change`));
    if (display) display.setScramble(s);
    if (!memoPanel.classList.contains('hidden')) renderMemo();
  }
  function copyScramble() { window.cf.clipboard.write(currentScramble()); toast('Scramble copied'); }
  async function customScramble() {
    const v = await promptDialog('Custom scramble', { value: currentScramble(), multiline: true, label: 'Paste or type a scramble. It will be saved with your next solve.' });
    if (v == null || !v.trim()) return;
    scr.list.splice(scr.idx + 1, 0, v.trim().replace(/\s+/g, ' ')); scr.idx++; showScramble();
  }
  function renderMemo() {
    memoPanel.innerHTML = '';
    const e = ev();
    if (e.cube !== 3) { memoPanel.append(h('div', { class: 'dim' }, 'Letter-pair memo is available for 3x3 events. Use the scramble preview and Cube Lab for bigger cubes.')); return; }
    const first = currentScramble().split('\n')[0].replace(/^\d+\)\s*/, '');
    const m = bldMemo(first, S().bld);
    memoPanel.append(
      h('div', { class: 'memo-row' }, h('span', { class: 'section-label' }, 'Edges'), h('b', { class: 'mono' }, m.edges || '—'), m.flips.length ? h('span', { class: 'badge p2' }, `flip ${m.flips.join(' ')}`) : null, m.parity ? h('span', { class: 'badge violet' }, 'PARITY') : null),
      h('div', { class: 'memo-row' }, h('span', { class: 'section-label' }, 'Corners'), h('b', { class: 'mono' }, m.corners || '—'), m.twists.length ? h('span', { class: 'badge p2' }, `twist ${m.twists.join(' ')}`) : null),
      h('div', { class: 'dim', style: { fontSize: '11px' } }, `Speffz · buffers: edges ${S().bld.edgeBuffer}, corners ${S().bld.cornerBuffer} · orientation as scrambled (change buffers in Settings › Cube)`));
  }

  // ---------------------------------------------------------------- display
  function setupDisplay() {
    if (!S().layout.showCube) { if (display) { display.dispose(); display = null; } cubeTools.innerHTML = ''; return; }
    if (!display) display = new PuzzleDisplay(cubeViz, { eventId: store.event, settings: S() });
    else display.setEvent(store.event);
    display.setScramble(currentScramble());
    cubeTools.innerHTML = '';
    const replayBtn = h('button', { class: 'btn sm', onclick: (e) => { e.currentTarget.blur(); display.replay(currentScramble(), (i) => highlightMove(i)); }, html: `${icon('play', 14)} Replay` });
    cubeTools.append(replayBtn);
    if (display.isCube()) {
      for (const [v, label] of [['iso', '3D'], ['front', 'Front'], ['top', 'Top'], ['back', 'Back']]) cubeTools.append(h('button', { class: 'btn sm ghost', onclick: (e) => { e.currentTarget.blur(); display.view.setView(v); } }, label));
    }
    cubeTools.append(h('button', { class: 'btn sm ghost', title: 'Show scrambled state', onclick: (e) => { e.currentTarget.blur(); display.setScramble(currentScramble()); highlightMove(-1); }, html: icon('refresh', 14) }));
  }
  function highlightMove(i) {
    const spans = scrText.querySelectorAll('.mv');
    spans.forEach((s, k) => { s.classList.toggle('cur', k === i); s.classList.toggle('done', k < i); });
    if (i < 0) spans.forEach((s) => s.classList.remove('done', 'cur'));
  }

  // ---------------------------------------------------------------- timer
  function configureMachine() {
    machine.configure({ inspection: store.inspectionFor(store.event) && !S().timer.manualEntry, inspectionMs: S().timer.inspectionMs, holdMs: S().timer.holdMs, startMode: S().timer.startMode || 'instant' });
  }
  /** Quick on/off from the timer screen: follows the global switch, or this event's own setting where it has one */
  function toggleInspection() {
    if (machine.state !== STATE.IDLE) return;
    const on = !store.inspectionFor(store.event);
    const overrides = { ...S().timer.inspection.overrides };
    if (ev().inspection) { delete overrides[store.event]; store.setSetting('timer.inspection.overrides', overrides); store.setSetting('timer.inspection.default', on); }
    else { overrides[store.event] = on; store.setSetting('timer.inspection.overrides', overrides); } // BLD / FMC: off by default
    toast(on ? 'Inspection on: press Space to start the 15 s countdown' : 'Inspection off: press Space to start the timer', { ms: 2200 });
  }
  const prec = () => store.precisionFor(store.event);

  function setTimerColor(state) {
    const c = S().timer.colors;
    const col = { idle: c.idle, holding: c.holding, ready: c.ready, running: c.running, inspecting: c.inspection, stopped: c.idle }[state] || c.idle;
    timerZone.style.setProperty('--tc', col);
    timerZone.dataset.state = state;
    timerText.dataset.state = state;
  }

  machine.on((e) => {
    if (e.type === 'state') {
      setTimerColor(e.state);
      const solving = [STATE.INSPECTING, STATE.RUNNING, STATE.HOLDING, STATE.READY].includes(e.state) && (e.state !== STATE.HOLDING || machine.wasInspecting || true);
      document.body.classList.toggle('solving', S().timer.hideWhileSolving && (e.state === STATE.RUNNING || e.state === STATE.INSPECTING || (e.state === STATE.READY) || (e.state === STATE.HOLDING && machine.wasInspecting)));
      if (display) display.setPaused(e.state === STATE.RUNNING);
      if (e.state === STATE.READY) play('ready', S());
      if (e.state === STATE.RUNNING) { play('start', S()); timerHint.textContent = ''; lastActions.classList.add('hidden'); }
      if (e.state === STATE.INSPECTING) { alerted = {}; timerSub.textContent = 'INSPECTION'; timerHint.textContent = 'Hold space to start'; }
      if (e.state === STATE.IDLE) { timerSub.textContent = ''; if (e.cancelled) { renderIdle(); } }
      if (e.state === STATE.HOLDING && !machine.wasInspecting) timerText.textContent = (0).toFixed(prec()) ;
      if (!solving) document.body.classList.remove('solving');
    }
    if (e.type === 'solve') onSolve(e);
  });

  function loop(t) {
    raf = requestAnimationFrame(loop);
    machine.tick(t);
    const st = machine.state;
    if (st === STATE.RUNNING) {
      const el = machine.elapsed(t);
      const mode = S().timer.updateMode;
      timerText.textContent = mode === 'hidden' ? 'solve' : mode === 'seconds' ? formatTime(el, 0) : formatTime(el, Math.min(prec(), 2));
      if (ev().result === 'multi') { const lim = mbldTimeLimitMs(S().timer.mbldCubes); if (el > lim) timerSub.textContent = 'TIME LIMIT REACHED'; }
      if (ev().result === 'moves' && S().timer.fmcCountdown) timerSub.textContent = `${formatTime(Math.max(0, 3600000 - el), 0)} left`;
    } else if (st === STATE.INSPECTING || (machine.wasInspecting && (st === STATE.HOLDING || st === STATE.READY))) {
      const rem = machine.inspectionRemaining(t);
      const el = S().timer.inspectionMs - rem;
      const pen = machine.inspectionPenaltyFor(el);
      timerText.textContent = pen === -1 ? 'DNF' : pen === 2000 ? '+2' : String(Math.ceil(rem / 1000));
      if (st === STATE.INSPECTING) setTimerColor('inspecting');
      if (S().timer.inspectionAlerts) {
        if (el >= 8000 && !alerted[8]) { alerted[8] = 1; play('warn8', S()); speak('Eight seconds', S()); }
        if (el >= 12000 && !alerted[12]) { alerted[12] = 1; play('warn12', S()); speak('Twelve seconds', S()); }
        if (pen && !alerted.p) { alerted.p = 1; play('penalty', S()); }
      }
    }
  }

  async function onSolve({ time, inspectionMs, penalty }) {
    play('stop', S());
    timerText.textContent = formatTime(time, prec());
    document.body.classList.remove('solving');
    const e = ev(); const scramble = currentScramble();
    let data = { time_ms: time, penalty: penalty || 0, inspection_ms: inspectionMs, scramble, source: 'timer' };
    if (e.result === 'moves') { const r = await fmcEntryDialog(scramble); if (!r) { renderIdle(); return; } data = { ...data, ...r, notes: r.notes || null }; }
    if (e.result === 'multi') {
      const r = await mbldEntryDialog(S().timer.mbldCubes); if (!r) { renderIdle(); return; }
      data = { ...data, ...r };
      if (time > mbldTimeLimitMs(r.mbld_attempted)) data.penalty = -1;
    }
    await saveSolve(data);
  }

  async function saveSolve(data) {
    const solve = await store.addSolve(data);
    lastSolve = solve;
    checkRecords(solve);
    scr.list.splice(scr.idx + 1); // drop "future" scrambles seen before this solve
    await nextScramble();
    renderIdle();
    checkSessionCompletion();
  }

  function checkRecords(solve) {
    if (store.session?.mode === 'warmup' || store.session?.mode === 'drill') return;
    const v = solveValue(solve);
    const all = store.eventSolves(solve.event);
    const prev = all.filter((s) => s.id !== solve.id).map(solveValue);
    const prevBest = prev.length ? Math.min(...prev) : Infinity;
    const msgs = [];
    if (v !== DNF && v < prevBest && prev.length >= 1) msgs.push(`New PB single: <b>${formatSolve(solve, prec())}</b>`);
    const sess = store.sessionSolves(); const vals = sess.map(solveValue);
    for (const n of [5, 12]) {
      if (vals.length < n) continue;
      const r = rolling(vals, n); const curAvg = r[r.length - 1];
      const before = r.slice(0, -1).filter((x) => x != null);
      // compare with all-time best for the event
      const allVals = all.map(solveValue); const ar = rolling(allVals.slice(0, -1), n).filter((x) => x != null);
      const bestBefore = Math.min(...(ar.length ? ar : [Infinity]), ...(before.length ? before : [Infinity]));
      if (curAvg !== DNF && curAvg < bestBefore && Number.isFinite(bestBefore)) msgs.push(`New PB ao${n}: <b>${formatValue(curAvg, solve.event, prec())}</b>`);
    }
    if (msgs.length && S().timer.celebratePB) {
      play('pb', S());
      timerText.classList.remove('pb-flash'); void timerText.offsetWidth; timerText.classList.add('pb-flash');
      msgs.forEach((m) => toast(`🏆 ${m}`, { type: 'pb', ms: 4500 }));
    }
  }

  function checkSessionCompletion() {
    const s = store.session; if (!s || !s.target_count || s.completed_at) return;
    if (store.sessionSolves().length >= s.target_count) {
      store.updateSession(s.id, { completed_at: Date.now() });
      toast(`Session complete — ${s.target_count} solves. Opening review…`, { type: 'pb' });
      setTimeout(() => openSessionReview(store.session), 600);
    }
  }

  // ---------------------------------------------------------------- idle display & panels
  function renderIdle() {
    const sess = store.sessionSolves();
    const last = sess[sess.length - 1];
    lastSolve = last || null;
    setTimerColor('idle');
    if (S().timer.manualEntry) { timerText.classList.add('hidden'); manualInput.classList.remove('hidden'); timerHint.textContent = 'Formats: 12.34 · 1:02.34 · 1234 · DNF · 12.34+ — Enter to save'; }
    else {
      timerText.classList.remove('hidden'); manualInput.classList.add('hidden');
      timerText.textContent = last ? formatSolve(last, prec()) : (0).toFixed(prec());
      timerHint.textContent = machine.opts.inspection ? 'Press space to start inspection' : machine.opts.startMode === 'instant' ? 'Press space to start · space again to stop' : 'Hold space, release to start';
    }
    timerSub.textContent = '';
    lastActions.classList.remove('hidden');
    lastActions.innerHTML = '';
    if (last) {
      const pb = (p, label, cls) => h('button', { class: `pa ${cls} ${last.penalty === p ? 'on' : ''}`, onclick: async (e) => { e.currentTarget.blur(); await store.updateSolve(last.id, { penalty: last.penalty === p ? 0 : p }); renderIdle(); } }, label);
      lastActions.append(pb(2000, '+2', 'p2'), pb(-1, 'DNF', 'dnf'),
        h('button', { class: 'pa', title: 'Add note', onclick: async (e) => { e.currentTarget.blur(); const n = await promptDialog('Note', { value: last.notes || '', multiline: true }); if (n != null) store.updateSolve(last.id, { notes: n }); }, html: icon('note', 14) }),
        h('button', { class: 'pa', title: 'Details', onclick: (e) => { e.currentTarget.blur(); openSolveDetail(last, { list: store.sessionSolves() }); }, html: icon('eye', 14) }),
        h('button', { class: 'pa danger', title: 'Delete (Alt+Z)', onclick: (e) => { e.currentTarget.blur(); deleteLast(); }, html: icon('trash', 14) }));
    }
    renderQuick(); renderHud();
  }

  function renderQuick() {
    quickAvgs.innerHTML = '';
    const sess = store.sessionSolves(); const vals = sess.map(solveValue);
    const sizes = ev().format === 'ao5' ? [5, 12] : [3, 5];
    for (const n of sizes) {
      if (ev().result === 'multi') break;
      const v = vals.length >= n ? average(vals.slice(-n), n === 3 ? 0 : trimCount(n)) : null;
      quickAvgs.append(h('button', { class: 'qa', onclick: (e) => { e.currentTarget.blur(); if (sess.length >= n) openAverageDetail(sess.slice(-n), n, `${n === 3 ? 'Mo3' : `Ao${n}`}`); } }, h('span', {}, n === 3 ? 'mo3' : `ao${n}`), h('b', { class: 'mono' }, formatValue(v, store.event, prec()))));
    }
  }

  function renderHud() {
    hud.innerHTML = '';
    const s = store.session; if (!s) return;
    const sess = store.sessionSolves(); const vals = sess.map(solveValue);
    const items = [];
    const eventVals = store.eventSolves(s.event).map(solveValue);
    if (s.mode === 'average' || (s.goal_type === 'ao5' || s.goal_type === 'ao12')) {
      for (const n of s.goal_type === 'ao12' ? [12] : [5, 12]) {
        const r = rolling(eventVals, n).filter((x) => x != null && x !== DNF);
        const pbAvg = r.length ? Math.min(...r) : null;
        const goal = s.goal_type === `ao${n}` ? s.goal_value : null;
        const target = goal || pbAvg;
        if (!target) continue;
        const need = requiredNext(vals, n, target);
        const label = goal ? `goal ${formatTime(goal, 2)}` : `PB ao${n} ${formatTime(pbAvg, 2)}`;
        items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, `Next solve for ${label}`), h('b', { class: 'mono' }, need == null ? (vals.length < n - 1 ? `${n - 1 - vals.length} more solves` : 'not reachable') : need === Infinity ? 'anything!' : `< ${formatTime(need, 2)}`)));
      }
    }
    if (s.mode === 'pb') {
      const best = eventVals.filter((v) => v !== DNF); const pb = best.length ? Math.min(...best) : null;
      const near = pb ? vals.filter((v) => v !== DNF && v < pb * 1.05).length : 0;
      items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, 'PB to beat'), h('b', { class: 'mono', style: { color: '#ffd24a' } }, pb ? formatValue(pb, s.event, prec()) : '—')));
      items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, 'Attempts · within 5%'), h('b', { class: 'mono' }, `${vals.length} · ${near}`)));
    }
    if (s.goal_type === 'single' && s.goal_value) {
      const hit = vals.filter((v) => v < s.goal_value).length;
      items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, `Sub-${formatTime(s.goal_value, 2)} singles`), h('b', { class: 'mono' }, `${hit} / ${vals.length}`)));
    }
    if (s.goal_type === 'mean' && s.goal_value) {
      const ok = vals.filter((v) => v !== DNF); const mean = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
      items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, `Mean vs goal ${formatTime(s.goal_value, 2)}`), h('b', { class: 'mono', style: { color: mean != null && mean < s.goal_value ? 'var(--good)' : '' } }, mean != null ? formatTime(mean, 2) : '—')));
    }
    const target = s.target_count || (s.goal_type === 'count' ? s.goal_value : null);
    if (target) {
      const pct = Math.min(100, (sess.length / target) * 100);
      items.push(h('div', { class: 'hud-item hud-progress' }, h('span', { class: 'dim' }, s.mode === 'warmup' ? 'Warm-up' : 'Session progress'), h('b', { class: 'mono' }, `${sess.length}/${target}`), h('div', { class: 'bar' }, h('i', { style: { width: `${pct}%` } }))));
    }
    if (s.mode === 'warmup' || s.mode === 'drill') items.push(h('div', { class: 'hud-item' }, h('span', { class: 'dim' }, 'Not counted in global records'), h('span', { class: 'badge violet' }, s.mode === 'drill' ? 'DRILL' : 'WARM-UP')));
    if (items.length) hud.append(...items);
    hud.classList.toggle('hidden', !items.length);
  }

  function renderTimes() {
    timesPanel.innerHTML = '';
    const sess = store.sessionSolves();
    const head = h('div', { class: 'panel-head' }, h('h3', {}, 'Times'), h('span', { class: 'dim' }, `${sess.length} solve${sess.length === 1 ? '' : 's'}`), h('div', { class: 'grow' }),
      h('button', { class: 'btn icon sm ghost', title: 'Session settings', onclick: () => openSessionDialog(store.session), html: icon('settings', 15) }));
    const cols = h('div', { class: 'times-cols' }, h('span', {}, '#'), h('span', {}, 'time'), h('span', {}, ev().format === 'ao5' ? 'ao5' : 'mo3'), h('span', {}, 'ao12'));
    const body = h('div', { class: 'times-body' });
    timesPanel.append(head, cols, body);
    if (!sess.length) { body.append(h('div', { class: 'empty', html: `${icon('timer', 40)}<div>No solves yet.<br>${machine.opts.inspection ? 'Press <span class="kbd">Space</span> to start inspection.' : machine.opts.startMode === 'instant' ? 'Press <span class="kbd">Space</span> to start.' : 'Hold <span class="kbd">Space</span> and release to start.'}</div>` })); return; }
    const vals = sess.map(solveValue); const n1 = ev().format === 'ao5' ? 5 : 3;
    const r1 = rolling(vals, n1, n1 === 3 ? 0 : 1); const r12 = rolling(vals, 12);
    const ref = refStats(sess.slice(-200));
    const best = Math.min(...vals); const worst = Math.max(...vals.filter((v) => v !== DNF));
    const items = sess.map((s, i) => ({ s, i })).reverse();
    vlist = new VirtualList(body, {
      rowHeight: 34,
      renderRow: ({ s, i }) => {
        const v = vals[i];
        const row = h('div', { class: `trow ${v === best ? 'best' : ''} ${v === worst ? 'worst' : ''}`, onclick: () => openSolveDetail(s, { list: sess }) },
          h('span', { class: 'dim mono' }, String(i + 1)),
          h('span', { class: 'mono t', style: { color: perfColor(v, ref) } }, formatSolve(s, prec()), s.notes ? h('i', { class: 'note-dot', title: s.notes }) : null),
          h('span', { class: 'mono dim', onclick: (e) => { if (i >= n1 - 1) { e.stopPropagation(); openAverageDetail(sess.slice(i - n1 + 1, i + 1), n1, n1 === 3 ? 'Mo3' : 'Ao5'); } } }, r1[i] == null ? '' : formatValue(r1[i], s.event, prec())),
          h('span', { class: 'mono dim', onclick: (e) => { if (i >= 11) { e.stopPropagation(); openAverageDetail(sess.slice(i - 11, i + 1), 12, 'Ao12'); } } }, r12[i] == null ? '' : formatValue(r12[i], s.event, prec())));
        return row;
      },
    });
    vlist.setItems(items);
  }

  function renderStats() {
    statsPanel.innerHTML = '';
    const sess = store.sessionSolves();
    const e = ev(); const p = prec();
    const sizes = primaryAverages(e.id);
    const sm = summarize(sess, sizes);
    const fv = (v) => formatValue(v, e.id, p);
    statsPanel.append(h('div', { class: 'panel-head' }, h('h3', {}, 'Session statistics'), h('div', { class: 'grow' }),
      h('button', { class: 'btn sm ghost', onclick: () => openSessionReview(store.session), html: `${icon('stats', 14)} Review` })));
    const table = h('div', { class: 'stats-table' });
    table.append(h('div', { class: 'st-head' }, h('span', {}, ''), h('span', {}, 'current'), h('span', {}, 'best')));
    table.append(h('div', { class: 'st-row' }, h('span', {}, 'single'), h('b', { class: 'mono' }, sess.length ? formatSolve(sess[sess.length - 1], p) : '—'), h('b', { class: 'mono accent', onclick: () => sm.bestIndex >= 0 && openSolveDetail(sess[sm.bestIndex], { list: sess }) }, fv(sm.best))));
    for (const n of sizes) {
      const w = sm.windows[n];
      const lbl = n === 3 ? 'mo3' : `ao${n}`;
      table.append(h('div', { class: 'st-row' }, h('span', {}, lbl),
        h('b', { class: 'mono clickable', onclick: () => sess.length >= n && openAverageDetail(sess.slice(-n), n, `Current ${lbl}`) }, fv(w.current)),
        h('b', { class: 'mono clickable accent', onclick: () => w.bestIndex >= 0 && openAverageDetail(sess.slice(w.bestIndex - n + 1, w.bestIndex + 1), n, `Best ${lbl}`) }, fv(w.best))));
    }
    const grid = h('div', { class: 'stats-mini' },
      mini('Mean', fv(sm.mean)), mini('Median', fv(sm.median)), mini('Worst', fv(sm.worst)), mini('σ', sm.stdev != null && e.result === 'time' ? formatTime(sm.stdev, 2) : '—'),
      mini('Solves', `${sm.count - sm.dnf}/${sm.count}`), mini('Time spent', formatTime(sm.totalTime, 0)));
    statsPanel.append(table, grid);
  }
  const mini = (k, v) => h('div', { class: 'sm' }, h('span', {}, k), h('b', { class: 'mono' }, v));

  // ---------------------------------------------------------------- actions
  async function deleteLast() {
    const sess = store.sessionSolves(); const last = sess[sess.length - 1]; if (!last) return;
    if (S().timer.confirmDNF && !(await confirmDialog('Delete the last solve?', { danger: true, ok: 'Delete' }))) return;
    await store.deleteSolves([last.id]); toast(`Deleted ${formatSolve(last, prec())}`);
  }
  async function setLastPenalty(p) { const sess = store.sessionSolves(); const last = sess[sess.length - 1]; if (last) { await store.updateSolve(last.id, { penalty: p }); renderIdle(); } }
  function toggleManual() { store.setSetting('timer.manualEntry', !S().timer.manualEntry); configureMachine(); renderTopbar(); renderIdle(); if (S().timer.manualEntry) setTimeout(() => manualInput.focus(), 30); }
  manualInput.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const evd = ev();
    if (evd.result === 'moves') { const n = parseInt(manualInput.value, 10); if (!n && !/dnf/i.test(manualInput.value)) return; await saveSolve({ time_ms: 0, moves: n || null, penalty: /dnf/i.test(manualInput.value) ? -1 : 0, scramble: currentScramble(), source: 'manual' }); manualInput.value = ''; return; }
    const p = parseTimeInput(manualInput.value);
    if (!p) { toast('Could not read that time', { type: 'error' }); return; }
    let extra = {};
    if (evd.result === 'multi') { const r = await mbldEntryDialog(S().timer.mbldCubes); if (!r) return; extra = r; }
    await saveSolve({ ...p, scramble: currentScramble(), source: 'manual', ...extra });
    manualInput.value = ''; manualInput.focus();
  });

  async function switchEvent(id) {
    const s = await store.sessionForEvent(id);
    await store.selectSession(s.id);
  }

  // ---------------------------------------------------------------- input
  const isTyping = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); };
  const blocked = () => !!document.querySelector('.modal-backdrop, .popover');
  function onKeyDown(e) {
    if (blocked() || isTyping()) return;
    const st = machine.state;
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat || S().timer.manualEntry) return;
      machine.press(e.timeStamp);
      return;
    }
    if (st === STATE.RUNNING) {
      if (S().timer.stopAnyKey || e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); machine.anyKey(e.timeStamp); }
      return;
    }
    if (e.key === 'Escape' && st !== STATE.IDLE) { e.preventDefault(); e.stopImmediatePropagation(); machine.cancel(); renderIdle(); }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') { if (blocked() || isTyping()) return; e.preventDefault(); machine.release(e.timeStamp); return; }
    if (machine.state === STATE.STOPPED) machine.release(e.timeStamp);
  }
  // touch / mouse on the timer area works like the space bar (useful for stackmat-style tapping)
  timerZone.addEventListener('pointerdown', (e) => { if (e.target.closest('button, input')) return; if (S().timer.manualEntry) return; if (machine.state === STATE.RUNNING) { machine.anyKey(e.timeStamp); return; } machine.press(e.timeStamp); });
  timerZone.addEventListener('pointerup', (e) => { if (e.target.closest('button, input')) return; machine.release(e.timeStamp); });
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);

  // ---------------------------------------------------------------- wiring
  async function onSessionChange() {
    configureMachine(); renderTopbar(); recenter();
    scrBar.querySelector('.memo-btn').classList.toggle('hidden', !ev().bld);
    if (!ev().bld) memoPanel.classList.add('hidden');
    scr.list = []; scr.idx = -1;
    setupDisplay();
    await nextScramble();
    renderTimes(); renderStats(); renderIdle();
    window.cf.scramble.prefetch([store.event]);
  }
  disposers.push(store.on('session', onSessionChange));
  disposers.push(store.on('solves', () => { renderTimes(); renderStats(); if (machine.state === STATE.IDLE) renderIdle(); }));
  disposers.push(store.on('sessions', () => renderTopbar()));
  disposers.push(store.on('settings', ({ path }) => {
    if (path.startsWith('layout') || path === 'timer.size' || path === 'timer.style' || path === '*') applyLayout();
    if (path.startsWith('centerCaps')) { if (display) display.updateCaps(S().centerCaps); }
    else if (path.startsWith('cube') || path === 'dragTurn' || path === 'twistyViz' || path === '*') { if (display) { display.dispose(); display = null; } setupDisplay(); }
    if (path.startsWith('timer')) { configureMachine(); if (path.startsWith('timer.inspection') || path === 'timer.manualEntry' || path === 'timer.startMode') { renderTopbar(); renderTimes(); } if (machine.state === STATE.IDLE) renderIdle(); }
  }));

  applyLayout();
  onSessionChange();
  raf = requestAnimationFrame(loop);

  return {
    unmount() {
      cancelAnimationFrame(raf); disposers.forEach((d) => d()); zoneRO.disconnect(); window.removeEventListener('resize', recenter);
      window.removeEventListener('keydown', onKeyDown, true); window.removeEventListener('keyup', onKeyUp, true);
      document.body.classList.remove('solving', 'focus-mode');
      if (display) display.dispose(); if (vlist) vlist.destroy();
    },
    onShortcut(action) {
      if (machine.state !== STATE.IDLE) return false;
      switch (action) {
        case 'ok': setLastPenalty(0); return true;
        case 'plus2': setLastPenalty(2000); return true;
        case 'dnf': setLastPenalty(-1); return true;
        case 'deleteLast': deleteLast(); return true;
        case 'nextScramble': nextScramble(); return true;
        case 'prevScramble': prevScramble(); return true;
        case 'copyScramble': copyScramble(); return true;
        case 'manualEntry': toggleManual(); return true;
        case 'eventPicker': eventPicker(topbar.center.querySelector('.chip'), store.event, switchEvent); return true;
        case 'focusMode': document.body.classList.toggle('focus-mode'); return true;
        default: return false;
      }
    },
  };
}

export { GOAL_TYPES };
