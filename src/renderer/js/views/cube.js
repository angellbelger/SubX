// Cube Lab: explore any puzzle in 3D — apply / animate / step through algorithms,
// turn layers with mouse or keyboard, inspect the state as a 2D net, BLD memo.
import { store } from '../store.js';
import { h, toast, seg, toggle, select } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { getEvent } from '../core/events.js';
import { PuzzleDisplay } from '../cube/display.js';
import { tokenize, invertAlg, countMoves, parseMove } from '../cube/notation.js';
import { letterMap, bldMemo } from '../cube/bld.js';
import { FACES } from '../cube/cubeModel.js';

const PUZZLES = [
  { id: '222', label: '2x2' }, { id: '333', label: '3x3' }, { id: '444', label: '4x4' }, { id: '555', label: '5x5' }, { id: '666', label: '6x6' }, { id: '777', label: '7x7' },
  { id: 'pyram', label: 'Pyraminx' }, { id: 'skewb', label: 'Skewb' }, { id: 'minx', label: 'Megaminx' }, { id: 'sq1', label: 'Square-1' }, { id: 'clock', label: 'Clock' },
];

export function mount(root, { topbar }) {
  const S = store.settings;
  let eventId = getEvent(store.event).cube ? (store.event.startsWith('333') ? '333' : store.event.slice(0, 3)) : store.event;
  if (!PUZZLES.find((p) => p.id === eventId)) eventId = '333';
  let display = null; let steps = []; let stepIdx = 0; let moveLog = [];

  const viz = h('div', { class: 'lab-viz' });
  const status = h('div', { class: 'lab-status' });
  const stage = h('div', { class: 'lab-stage glass' }, viz, status, h('div', { class: 'lab-views' }));
  const side = h('div', { class: 'lab-side' });
  const net = h('div', { class: 'net-box' });
  root.classList.add('lab-root');
  root.append(h('div', { class: 'lab' }, stage, side));

  const algInput = h('textarea', { class: 'input mono', rows: 4, placeholder: "Scramble or algorithm, e.g. R U R' U' — or generate one below" });
  const moveList = h('div', { class: 'lab-moves mono' });

  function setStatus() {
    status.innerHTML = '';
    if (!display || !display.isCube()) { status.append(h('span', { class: 'dim' }, 'Drag to rotate · scroll to zoom')); return; }
    const solved = display.view.model.isSolved();
    status.append(h('span', { class: `badge ${solved ? 'ok' : 'accent'}` }, solved ? 'SOLVED' : 'SCRAMBLED'), h('span', { class: 'dim mono' }, `${moveLog.length} moves`),
      ...(moveLog.length ? [h('span', { class: 'dim mono lab-log' }, moveLog.slice(-14).join(' '))] : []));
  }

  function renderNet() {
    net.innerHTML = '';
    if (!display || !display.isCube()) { net.append(h('div', { class: 'dim' }, 'The 2D net is available for cubes.')); return; }
    const model = display.view.model; const n = model.n; const f = model.facelets();
    const colors = store.settings.cubeColors;
    const letters = n === 3 && store.settings.bld.showLetters ? letterMap() : null;
    const off = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };
    const pos = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
    const cell = Math.max(6, Math.floor(26 * 3 / n));
    const W = cell * n * 4 + 3 * 6; const Hh = cell * n * 3 + 2 * 6;
    let svg = `<svg viewBox="0 0 ${W} ${Hh}" width="100%" style="max-width:${W}px">`;
    for (const F of FACES) {
      const [cx, cy] = pos[F]; const ox = cx * (cell * n + 6); const oy = cy * (cell * n + 6);
      f[F].forEach((c, i) => {
        const x = ox + (i % n) * cell; const y = oy + Math.floor(i / n) * cell;
        svg += `<rect x="${x + 1}" y="${y + 1}" width="${cell - 2}" height="${cell - 2}" rx="${cell * 0.18}" fill="${colors[c]}" stroke="rgba(0,0,0,.45)" stroke-width="1"/>`;
        const L = letters && letters[off[F] + i];
        if (L) svg += `<text x="${x + cell / 2}" y="${y + cell / 2 + 3.5}" font-size="${cell * 0.42}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" fill="rgba(0,0,0,.6)">${L}</text>`;
      });
    }
    net.innerHTML = `${svg}</svg>`;
    if (n === 3) {
      const memo = bldMemo(moveLog.join(' '), store.settings.bld);
      net.append(h('div', { class: 'memo-mini' },
        h('div', {}, h('span', { class: 'section-label' }, 'Edges '), h('b', { class: 'mono' }, memo.edges || '—'), memo.parity ? h('span', { class: 'badge violet', style: { marginLeft: '6px' } }, 'PARITY') : null),
        h('div', {}, h('span', { class: 'section-label' }, 'Corners '), h('b', { class: 'mono' }, memo.corners || '—')),
        h('div', { class: 'dim', style: { fontSize: '11px' } }, 'Speffz letters (UPPER = corners, lower = edges)')));
    }
  }

  function setupDisplay() {
    if (display) display.dispose();
    viz.innerHTML = '';
    display = new PuzzleDisplay(viz, {
      eventId, settings: store.settings,
      onMove: (m) => { if (!replaying && !m.step) moveLog.push(m.token); setStatus(); renderNetSoon(); },
      onSolved: () => { toast('✨ Solved!', { type: 'pb' }); },
    });
    moveLog = []; steps = []; stepIdx = 0; renderMoveList(); setStatus(); renderNet(); renderViews(); renderSide();
  }
  let replaying = false;
  let netT = 0; const renderNetSoon = () => { clearTimeout(netT); netT = setTimeout(renderNet, 60); };

  function renderViews() {
    const box = stage.querySelector('.lab-views'); box.innerHTML = '';
    if (!display.isCube()) return;
    for (const [v, label] of [['iso', 'Iso'], ['front', 'Front'], ['top', 'Top'], ['right', 'Right'], ['back', 'Back'], ['bottom', 'Bottom']]) box.append(h('button', { class: 'btn sm ghost', onclick: () => display.view.setView(v) }, label));
    box.append(h('span', { class: 'grow' }), h('label', { class: 'row dim', style: { gap: '8px', fontSize: '12px' } }, 'Auto-rotate', toggle(!!store.settings.autoRotate, (v) => { store.setSetting('autoRotate', v); display.view.setAutoRotate(v); })));
  }

  function renderMoveList() {
    moveList.innerHTML = '';
    steps.forEach((t, i) => moveList.append(h('span', { class: `lm ${i < stepIdx ? 'done' : ''} ${i === stepIdx ? 'next' : ''}`, onclick: () => jumpTo(i) }, t)));
  }
  function loadSteps() { steps = tokenize(algInput.value); stepIdx = 0; renderMoveList(); }

  function apply() { const a = algInput.value; display.view ? display.view.applyInstant(a) : display.setScramble(a); moveLog.push(...tokenize(a)); setStatus(); renderNet(); }
  async function animate() { if (!display.isCube()) { display.replay(algInput.value); return; } await display.view.animate(algInput.value); }
  async function replay() {
    loadSteps();
    if (!display.isCube()) { display.replay(algInput.value); return; }
    replaying = true; moveLog = [];
    await display.view.replay(algInput.value, (i) => { stepIdx = i; renderMoveList(); });
    moveLog = tokenize(algInput.value); stepIdx = steps.length; replaying = false; renderMoveList(); setStatus(); renderNet();
  }
  function reset() { if (display.isCube()) display.view.reset(); else display.setScramble(''); moveLog = []; stepIdx = 0; renderMoveList(); setStatus(); renderNet(); }
  const stepMove = (tok) => { const m = parseMove(tok, display.view.n); if (m) display.view.animate([{ ...m, step: true }]); };
  function stepNext() { if (!display.isCube() || stepIdx >= steps.length) return; stepMove(steps[stepIdx]); stepIdx++; moveLog = steps.slice(0, stepIdx); renderMoveList(); }
  function stepPrev() { if (!display.isCube() || stepIdx <= 0) return; stepIdx--; stepMove(invertAlg(steps[stepIdx])); moveLog = steps.slice(0, stepIdx); renderMoveList(); }
  function jumpTo(i) { if (!display.isCube()) return; display.view.setState(steps.slice(0, i).join(' ')); moveLog = steps.slice(0, i); stepIdx = i; renderMoveList(); setStatus(); renderNet(); }
  async function randomScramble() {
    const ev = eventId; const [s] = await window.cf.scramble.next(ev, 1);
    algInput.value = s; loadSteps(); reset(); if (display.isCube()) { display.view.setState(s); moveLog = tokenize(s); stepIdx = steps.length; renderMoveList(); } else display.setScramble(s);
    setStatus(); renderNet();
  }

  function renderSide() {
    side.innerHTML = '';
    const isCube = display && display.isCube();
    const puzzleSel = h('div', { class: 'puzzle-pick' }, ...PUZZLES.map((p) => h('button', { class: `pp ${p.id === eventId ? 'on' : ''}`, title: getEvent(p.id).name, onclick: () => { eventId = p.id; setupDisplay(); }, html: `${eventIcon(p.id, 22)}<span>${p.label}</span>` })));
    const speed = h('input', { type: 'range', min: 0, max: 600, step: 10, value: 600 - store.settings.cubeSpeed, oninput: (e) => { const v = 600 - +e.target.value; store.settings.cubeSpeed = v; if (display.view.setSpeed) display.view.setSpeed(v); }, onchange: () => store.setSetting('cubeSpeed', store.settings.cubeSpeed) });
    side.append(...[
      h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Puzzle')), puzzleSel),
      h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Algorithm / scramble'), h('div', { class: 'spacer' }), h('span', { class: 'dim mono alg-count', style: { fontSize: '12px' } }, `${countMoves(algInput.value)} moves`)),
        algInput,
        h('div', { class: 'row wrap', style: { marginTop: '10px' } },
          h('button', { class: 'btn sm primary', onclick: randomScramble, html: `${icon('sparkle', 14)} Random scramble` }),
          h('button', { class: 'btn sm', onclick: apply, html: `${icon('check', 14)} Apply` }),
          h('button', { class: 'btn sm', onclick: animate, html: `${icon('play', 14)} Animate` }),
          h('button', { class: 'btn sm', onclick: replay, html: `${icon('rotate', 14)} Replay from solved` }),
          h('button', { class: 'btn sm', onclick: () => { algInput.value = invertAlg(algInput.value); loadSteps(); }, title: 'Invert the algorithm' }, 'Invert'),
          h('button', { class: 'btn sm ghost', onclick: () => { window.cf.clipboard.write(moveLog.join(' ')); toast('Move history copied'); }, html: `${icon('copy', 14)} Copy history` }),
          h('button', { class: 'btn sm danger', onclick: reset, html: `${icon('refresh', 14)} Reset` })),
        isCube ? h('div', { class: 'stepper' }, h('button', { class: 'btn icon sm', title: 'Step back', onclick: stepPrev, html: icon('left', 15) }), moveList, h('button', { class: 'btn icon sm', title: 'Step forward', onclick: stepNext, html: icon('right', 15) })) : null),
      h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'Animation')),
        h('div', { class: 'row' }, h('span', { class: 'dim', style: { fontSize: '12px' } }, 'Slow'), speed, h('span', { class: 'dim', style: { fontSize: '12px' } }, 'Fast')),
        isCube ? h('div', { class: 'row', style: { marginTop: '10px', justifyContent: 'space-between' } }, h('span', { class: 'dim', style: { fontSize: '12px' } }, 'Drag on stickers to turn layers'), toggle(store.settings.dragTurn, (v) => { store.setSetting('dragTurn', v); display.view.opts.dragTurn = v; })) : null),
      isCube ? h('div', { class: 'glass card' }, h('div', { class: 'card-head' }, h('h3', {}, 'State'), h('span', { class: 'sub' }, '2D net')), net) : null,
      isCube ? h('div', { class: 'glass card keys-help' }, h('div', { class: 'card-head' }, h('h3', {}, 'Keyboard turning')),
        h('div', { class: 'dim', style: { fontSize: '12px', lineHeight: 1.8 } }, h('span', { class: 'kbd' }, 'U'), ' ', h('span', { class: 'kbd' }, 'D'), ' ', h('span', { class: 'kbd' }, 'L'), ' ', h('span', { class: 'kbd' }, 'R'), ' ', h('span', { class: 'kbd' }, 'F'), ' ', h('span', { class: 'kbd' }, 'B'), ' faces · ', h('span', { class: 'kbd' }, 'M'), ' ', h('span', { class: 'kbd' }, 'E'), ' ', h('span', { class: 'kbd' }, 'S'), ' slices · ', h('span', { class: 'kbd' }, 'X'), ' ', h('span', { class: 'kbd' }, 'Y'), ' ', h('span', { class: 'kbd' }, 'Z'), ' rotations', h('br'), 'Hold ', h('span', { class: 'kbd' }, 'Shift'), ' for prime, ', h('span', { class: 'kbd' }, 'Alt'), ' for wide (Rw). Shift-drag orbits without turning.')) : null].filter(Boolean));
  }
  algInput.addEventListener('input', () => { const c = side.querySelector('.alg-count'); if (c) c.textContent = `${countMoves(algInput.value)} moves`; });
  algInput.addEventListener('change', loadSteps);

  function onKey(e) {
    if (!display || !display.isCube()) return;
    const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
    if (document.querySelector('.modal-backdrop, .popover') || e.ctrlKey || e.metaKey) return;
    const k = e.key.toUpperCase();
    if (!'UDLRFBMESXYZ'.includes(k) || k.length !== 1) return;
    e.preventDefault();
    let t = 'XYZ'.includes(k) ? k.toLowerCase() : k;
    if (e.altKey && 'UDLRFB'.includes(k)) t += 'w';
    if (e.shiftKey) t += "'";
    display.view.move(t);
  }
  window.addEventListener('keydown', onKey);
  topbar.right.append(h('span', { class: 'dim', style: { fontSize: '12px' } }, 'Left-drag a sticker to turn · drag background to orbit · scroll to zoom'));

  setupDisplay();
  return { unmount() { window.removeEventListener('keydown', onKey); display && display.dispose(); } };
}
