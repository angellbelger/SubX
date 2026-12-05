// Settings: appearance, timer, cube, layout, shortcuts, graphs, defaults, data & backups.
import { store, DEFAULT_SETTINGS, DEFAULT_SHORTCUTS } from '../store.js';
import { h, toast, toggle, seg, select, confirmDialog, openModal } from '../ui/dom.js';
import { icon, eventIcon } from '../ui/icons.js';
import { EVENTS, getEvent } from '../core/events.js';
import { formatDate } from '../core/format.js';
import { detectAndParse, toCSV } from '../core/importers.js';
import { comboFromEvent } from '../app.js';
import { DEFAULT_COLORS, DEFAULT_CAPS, capFor, paintCap } from '../cube/cube3d.js';
import { PuzzleDisplay } from '../cube/display.js';
import { play } from '../ui/sound.js';

const SECTIONS = [
  ['appearance', 'Appearance', 'sparkle'], ['timer', 'Timer', 'timer'], ['cube', 'Cube', 'cube'], ['layout', 'Layout', 'layout'],
  ['shortcuts', 'Shortcuts', 'keyboard'], ['graphs', 'Graphs', 'stats'], ['defaults', 'Defaults', 'target'], ['data', 'Data & backup', 'archive'], ['about', 'About', 'info'],
];
const THEMES = [
  { name: 'Quantum Pink (default)', accent: '#ff2bd6', accent2: '#8b3dff', accent3: '#ff8ae8', bg: '#08030a' },
  { name: 'Cyber Cyan', accent: '#00e5ff', accent2: '#a66bff', accent3: '#3dffa8', bg: '#05060b' },
  { name: 'Synthwave', accent: '#ff3df2', accent2: '#7c4dff', accent3: '#ffd23d', bg: '#08040f' },
  { name: 'Matrix', accent: '#3dff8b', accent2: '#00c2a8', accent3: '#c6ff3d', bg: '#030805' },
  { name: 'Ice', accent: '#7fd8ff', accent2: '#4d7cff', accent3: '#c4f1ff', bg: '#050810' },
  { name: 'Solar', accent: '#ffb02e', accent2: '#ff4d6d', accent3: '#ffe08a', bg: '#0b0605' },
  { name: 'Electric', accent: '#2e8bff', accent2: '#00e5ff', accent3: '#a66bff', bg: '#04060d' },
];
const CUBE_SCHEMES = {
  'WCA standard': { ...DEFAULT_COLORS },
  'Neon': { U: '#ffffff', D: '#f6ff00', F: '#00ff88', B: '#00b3ff', R: '#ff1f5a', L: '#ff9500' },
  'Pastel': { U: '#f8f8ff', D: '#ffe98a', F: '#8ee6a8', B: '#8fb8ff', R: '#ff8f9c', L: '#ffc08a' },
  'Classic sticker': { U: '#ffffff', D: '#ffd500', F: '#009b48', B: '#0046ad', R: '#b71234', L: '#ff5800' },
  'Japanese': { U: '#ffffff', D: '#1e63ff', F: '#00c853', B: '#ffd400', R: '#ff1744', L: '#ff8a00' },
};
const FONTS = ['Space Grotesk', 'Inter', 'JetBrains Mono', 'Orbitron', 'Rajdhani'];

export function mount(root, { params }) {
  let section = params.section || 'appearance';
  const nav = h('div', { class: 'set-nav glass' });
  const pane = h('div', { class: 'set-pane' });
  root.append(h('div', { class: 'settings' }, nav, pane));
  let preview = null;
  const S = () => store.settings;
  const set = (path, v) => store.setSetting(path, v);

  function renderNav() {
    nav.innerHTML = '';
    for (const [id, label, ic] of SECTIONS) nav.append(h('div', { class: `set-nav-item ${id === section ? 'on' : ''}`, onclick: () => { section = id; renderNav(); render(); }, html: `${icon(ic, 17)}<span>${label}</span>` }));
  }
  const group = (title, ...rows) => h('div', { class: 'set-group glass' }, h('h3', {}, title), ...rows);
  const row = (label, control, hint) => h('div', { class: 'set-row' }, h('div', { class: 'set-label' }, h('b', {}, label), hint ? h('span', {}, hint) : null), h('div', { class: 'set-ctl' }, control));
  const color = (path, value, after) => h('input', { type: 'color', value, oninput: (e) => { set(path, e.target.value); after && after(e.target.value); } });
  const num = (path, value, { min, max, step = 1, suffix = '', scale = 1 } = {}) => h('div', { class: 'row' }, h('input', { class: 'input mono sm', type: 'number', min, max, step, value: value / scale, style: { width: '100px' }, onchange: (e) => set(path, Math.max(min, Math.min(max, +e.target.value)) * scale) }), suffix ? h('span', { class: 'dim' }, suffix) : null);
  const range = (path, value, { min, max, step = 1, fmt = (v) => v }) => { const out = h('span', { class: 'mono dim', style: { width: '54px', textAlign: 'right' } }, fmt(value)); return h('div', { class: 'row', style: { width: '260px' } }, h('input', { type: 'range', min, max, step, value, oninput: (e) => { set(path, +e.target.value); out.textContent = fmt(+e.target.value); } }), out); };

  function render() {
    if (preview) { preview.dispose(); preview = null; }
    pane.innerHTML = '';
    pane.scrollTop = 0;
    ({ appearance, timer, cube, layout, shortcuts, graphs, defaults, data, about })[section]();
  }

  function appearance() {
    const t = S().theme;
    const themes = h('div', { class: 'theme-grid' }, ...THEMES.map((th) => h('div', { class: `theme-card ${t.accent === th.accent && t.accent2 === th.accent2 ? 'on' : ''}`, onclick: () => { set('theme', { ...t, ...th, name: undefined }); render(); } },
      h('div', { class: 'theme-swatch', style: { background: `radial-gradient(circle at 30% 30%, ${th.accent}55, transparent 60%), radial-gradient(circle at 80% 80%, ${th.accent2}55, transparent 60%), ${th.bg}` } }, h('i', { style: { background: th.accent, boxShadow: `0 0 12px ${th.accent}` } }), h('i', { style: { background: th.accent2, boxShadow: `0 0 12px ${th.accent2}` } }), h('i', { style: { background: th.accent3 } })), h('b', {}, th.name))));
    pane.append(
      group('Theme', themes,
        row('Neon accent', color('theme.accent', t.accent)), row('Secondary accent', color('theme.accent2', t.accent2)), row('Highlight', color('theme.accent3', t.accent3)), row('Background', color('theme.bg', t.bg))),
      group('Glass & effects',
        row('Glass opacity', range('theme.glass', t.glass, { min: 0.15, max: 0.95, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` })),
        row('Glass blur', range('theme.blur', t.blur, { min: 0, max: 40, fmt: (v) => `${v}px` })),
        row('Animated background', toggle(t.effects, (v) => set('theme.effects', v)), 'Neon grid and floating light orbs'),
        row('Compact interface', toggle(t.compact, (v) => set('theme.compact', v)), 'Slightly smaller type for small screens')));
  }

  function timer() {
    const T = S().timer;
    const evOverride = (key, label, getter, opts) => {
      const wrap = h('div', { class: 'ev-overrides' });
      for (const e of EVENTS) {
        const o = T[key].overrides[e.id];
        const sel = select([{ value: '', label: `Default (${opts.fmt(getter(e))})` }, ...opts.values.map((v) => ({ value: String(v), label: opts.fmt(v) }))], o == null ? '' : String(o), (v) => { const ov = { ...T[key].overrides }; if (v === '') delete ov[e.id]; else ov[e.id] = opts.parse(v); set(`timer.${key}.overrides`, ov); }, 'sm');
        wrap.append(h('div', { class: 'evo' }, h('span', { html: `${eventIcon(e.id, 16)} ${e.short}` }), sel));
      }
      return wrap;
    };
    const fontSel = select(FONTS.map((f) => ({ value: f, label: f })), T.font, (v) => { set('timer.font', v); render(); });
    const preview = h('div', { class: 'timer-font-preview', style: { fontFamily: `'${T.font}'` } }, '12.34');
    pane.append(
      group('Inspection time',
        h('div', { class: 'insp-hero' },
          h('div', { class: 'grow' },
            h('b', {}, 'Inspection time'),
            h('span', {}, T.inspection.default
              ? 'On: press Space to start the 15-second inspection, hold Space until the timer turns green, release to start solving. Penalties apply (+2 / DNF).'
              : 'Off: press Space and the timer starts immediately. Press Space again to stop. No countdown, prompts or penalties.')),
          toggle(T.inspection.default, (v) => { set('timer.inspection.default', v); render(); })),
        T.inspection.default ? h('div', {},
          row('Inspection length', num('timer.inspectionMs', T.inspectionMs, { min: 1, max: 60, scale: 1000, suffix: 'seconds' }), 'Over the limit = +2, over limit + 2 s = DNF'),
          row('Hold time before ready', range('timer.holdMs', T.holdMs, { min: 0, max: 1000, step: 50, fmt: (v) => `${v} ms` }), 'How long to hold Space before the timer turns green (stackmat ≈ 550 ms)'),
          row('8 s / 12 s alerts', toggle(T.inspectionAlerts, (v) => set('timer.inspectionAlerts', v))),
          row('Spoken alerts', toggle(T.inspectionVoice, (v) => set('timer.inspectionVoice', v)), 'Uses the system voice when available')) :
          h('div', {},
            row('Start without inspection', seg([{ value: 'instant', label: 'Instant on press' }, { value: 'hold', label: 'Hold & release' }], T.startMode || 'instant', (v) => { set('timer.startMode', v); render(); }), 'Instant: the timer starts the moment you press Space'),
            (T.startMode || 'instant') === 'hold' ? row('Hold time before ready', range('timer.holdMs', T.holdMs, { min: 0, max: 1000, step: 50, fmt: (v) => `${v} ms` }), 'How long to hold Space before the timer turns green') : null),
        row('Per-event inspection', evOverride('inspection', 'Inspection', (e) => e.inspection && T.inspection.default, { values: [true, false], fmt: (v) => (v ? 'On' : 'Off'), parse: (v) => v === 'true' }), 'Optional: give an event its own setting. Blindfolded and FMC have no inspection unless you turn it on here. The Inspection button on the timer screen switches it too.')),
      group('Starting & stopping',
        row('Stop with any key', toggle(T.stopAnyKey, (v) => set('timer.stopAnyKey', v)), 'Otherwise only Space stops the timer'),
        row('Hide interface while solving', toggle(T.hideWhileSolving, (v) => set('timer.hideWhileSolving', v)), 'Focus mode: only the timer stays on screen'),
        row('Running display', seg([{ value: 'full', label: 'Full' }, { value: 'seconds', label: 'Seconds' }, { value: 'hidden', label: 'Hidden' }], T.updateMode, (v) => set('timer.updateMode', v)), 'What the timer shows while running'),
        row('Ask before deleting last solve', toggle(T.confirmDNF, (v) => set('timer.confirmDNF', v)))),
      group('Display',
        row('Timer font', h('div', { class: 'row' }, fontSel, preview), 'Orbitron and Rajdhani have proportional digits, so the time shifts slightly while running'),
        row('Timer size', range('timer.size', T.size, { min: 50, max: 160, fmt: (v) => `${v}%` })),
        row('Timer finish', seg([{ value: 'glass', label: 'Liquid glass' }, { value: 'solid', label: 'Solid' }], T.style || 'glass', (v) => set('timer.style', v)), 'Glass: white with a soft reflection and glow'),
        row('Decimal precision', seg([{ value: 1, label: '0.1' }, { value: 2, label: '0.01' }, { value: 3, label: '0.001' }], T.precision.default, (v) => set('timer.precision.default', v))),
        row('Per-event precision', evOverride('precision', 'Precision', () => T.precision.default, { values: [0, 1, 2, 3], fmt: (v) => ['1 s', '0.1', '0.01', '0.001'][v], parse: (v) => +v })),
        row('Idle colour', color('timer.colors.idle', T.colors.idle)), row('Holding colour', color('timer.colors.holding', T.colors.holding)), row('Ready colour', color('timer.colors.ready', T.colors.ready)),
        row('Running colour', color('timer.colors.running', T.colors.running)), row('Inspection colour', color('timer.colors.inspection', T.colors.inspection))),
      group('Sounds',
        row('Timer sounds', toggle(T.sounds, (v) => set('timer.sounds', v))),
        row('Volume', range('timer.volume', T.volume, { min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` })),
        row('Test', h('div', { class: 'row' }, ...['ready', 'start', 'stop', 'warn8', 'pb'].map((n) => h('button', { class: 'btn sm', onclick: () => play(n, { timer: { ...S().timer, sounds: true } }) }, n))))),
      group('Records & special events',
        row('Celebrate personal bests', toggle(T.celebratePB, (v) => set('timer.celebratePB', v))),
        row('FMC countdown', toggle(T.fmcCountdown, (v) => set('timer.fmcCountdown', v)), 'Shows remaining time of the 60-minute attempt'),
        row('Multi-Blind cubes', num('timer.mbldCubes', T.mbldCubes, { min: 2, max: 60, suffix: 'cubes' }))));
  }

  function cube() {
    const C = S().cubeColors; const A = S().cubeAppearance;
    const pv = h('div', { class: 'cube-preview' });
    const refresh = () => { if (preview) { preview.view.setColors(S().cubeColors); } };
    const faceRow = h('div', { class: 'face-colors' }, ...['U', 'F', 'R', 'D', 'B', 'L'].map((f) => h('label', { class: 'fc' }, color(`cubeColors.${f}`, C[f], refresh), h('span', {}, { U: 'Up', F: 'Front', R: 'Right', D: 'Down', B: 'Back', L: 'Left' }[f]))));
    const schemes = h('div', { class: 'row wrap' }, ...Object.entries(CUBE_SCHEMES).map(([name, cols]) => h('button', { class: 'btn sm', onclick: () => { set('cubeColors', { ...cols }); render(); } }, h('span', { class: 'scheme-dots', html: Object.values(cols).map((c) => `<i style="background:${c}"></i>`).join('') }), name)));
    const appear = (k, v) => { set(`cubeAppearance.${k}`, v); if (preview) preview.view.setAppearance({ [k]: v }); };
    const bufSel = (key, list) => select(list.map((l) => ({ value: l, label: l })), S().bld[key], (v) => set(`bld.${key}`, v), 'sm');
    pane.append(
      h('div', { class: 'cube-settings' },
        h('div', { class: 'grow' },
          group('Colours', faceRow, h('div', { style: { marginTop: '12px' } }, schemes)),
          group('Appearance',
            row('Finish', seg([{ value: 'satin', label: 'Satin' }, { value: 'gloss', label: 'Gloss' }, { value: 'matte', label: 'Matte' }], A.finish, (v) => appear('finish', v))),
            row('Plastic colour', color('cubeAppearance.body', A.body, (v) => preview && preview.view.setAppearance({ body: v }))),
            row('Tile roundness', range('cubeAppearance.roundness', A.roundness, { min: 0.02, max: 0.3, step: 0.01, fmt: (v) => v.toFixed(2) })),
            row('Piece gap', range('cubeAppearance.gap', A.gap, { min: 0, max: 0.08, step: 0.005, fmt: (v) => v.toFixed(3) })),
            row('', h('button', { class: 'btn sm', onclick: () => preview && preview.view.setAppearance({ roundness: S().cubeAppearance.roundness, gap: S().cubeAppearance.gap }) }, 'Apply shape to preview'))),
          capsGroup(appear),
          group('Behaviour',
            row('Animation speed', range('cubeSpeed', S().cubeSpeed, { min: 0, max: 600, step: 10, fmt: (v) => (v ? `${v} ms` : 'instant') }), 'Time per quarter turn'),
            row('Drag to turn layers', toggle(S().dragTurn, (v) => set('dragTurn', v))),
            row('Default view', seg([{ value: 'iso', label: 'Iso' }, { value: 'front', label: 'Front' }, { value: 'top', label: 'Top' }], S().defaultView, (v) => set('defaultView', v))),
            row('Other puzzles', seg([{ value: '3D', label: '3D' }, { value: '2D', label: '2D' }], S().twistyViz, (v) => set('twistyViz', v)), 'Clock, Megaminx, Pyraminx, Skewb, Square-1')),
          group('Blindfolded memo',
            row('Edge buffer', bufSel('edgeBuffer', ['C', 'A', 'B', 'D', 'U', 'K'])), row('Corner buffer', bufSel('cornerBuffer', ['C', 'A', 'B', 'D', 'V'])),
            row('Show letters on the 2D net', toggle(S().bld.showLetters, (v) => set('bld.showLetters', v))))),
        h('div', { class: 'cube-preview-col glass' }, h('div', { class: 'section-label' }, 'Live preview'), pv,
          h('div', { class: 'row wrap' },
            h('button', { class: 'btn sm', onclick: () => preview && preview.view.setState("R U R' U' F2 D L2 B' R2 U2") }, 'Scramble'),
            h('button', { class: 'btn sm', onclick: () => preview && preview.view.reset() }, 'Solved'),
            ...[['front', 'Front'], ['iso', '3D'], ['top', 'Top']].map(([v, l]) => h('button', { class: 'btn sm ghost', onclick: () => preview && preview.view.setView(v) }, l))))));
    requestAnimationFrame(() => { preview = new PuzzleDisplay(pv, { eventId: '333', settings: S() }); preview.setScramble("R U R' U' F2 D L2 B' R2 U2"); });
  }


  // ---------------------------------------------------------------- centre caps & logos
  const FACE_NAMES = { U: 'Up', F: 'Front', R: 'Right', D: 'Down', B: 'Back', L: 'Left' };
  const capPreviews = new Set();

  /** Read an image file, scale it down to ≤ 512 px and keep transparency (PNG) when it has any */
  function readLogoFile() {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
      input.addEventListener('change', () => {
        const file = input.files[0]; if (!file) return resolve(null);
        if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('Please choose a PNG, JPG or WebP image', { type: 'error' }); return resolve(null); }
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const k = Math.min(1, 512 / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * k)); const hh = Math.max(1, Math.round(img.height * k));
            const c = h('canvas', { width: w, height: hh }); const ctx = c.getContext('2d');
            ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, w, hh);
            let alpha = false;
            if (file.type !== 'image/jpeg') { const d = ctx.getImageData(0, 0, w, hh).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; } }
            resolve(alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92));
          };
          img.onerror = () => { toast('That image could not be read', { type: 'error' }); resolve(null); };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
      input.click();
    });
  }

  function capPreview(face, size = 92) {
    const c = h('canvas', { class: 'cap-preview', width: 256, height: 256, style: { width: `${size}px`, height: `${size}px` } });
    const draw = () => {
      const cap = capFor(S().centerCaps, face, S().cubeColors[face]);
      const ctx = c.getContext('2d');
      if (cap.logo.enabled && cap.logo.image) {
        const img = new Image(); img.onload = () => paintCap(ctx, 256, cap, img); img.src = cap.logo.image;
      } else paintCap(ctx, 256, cap, null);
    };
    c.redraw = draw; draw(); capPreviews.add(c);
    return c;
  }
  const redrawCaps = () => { for (const c of capPreviews) if (c.isConnected) c.redraw(); else capPreviews.delete(c); if (preview) preview.updateCaps(S().centerCaps); };
  const setCap = (path, v) => { set(`centerCaps.${path}`, v); redrawCaps(); };
  const setFace = (f, patch) => { const faces = { ...S().centerCaps.faces }; faces[f] = { ...(faces[f] || {}), ...patch }; setCap('faces', faces); };

  function capsGroup(appear) {
    const A = S().cubeAppearance; const CC = S().centerCaps; const L = { ...DEFAULT_CAPS.logo, ...CC.logo };
    const sl = (path, value, min, max, step, fmt) => { const out = h('span', { class: 'mono dim', style: { width: '54px', textAlign: 'right' } }, fmt(value)); return h('div', { class: 'row', style: { width: '260px' } }, h('input', { type: 'range', min, max, step, value, oninput: (e) => { setCap(path, +e.target.value); out.textContent = fmt(+e.target.value); } }), out); };
    const mainPreview = capPreview('F', 120);
    const logoBtns = h('div', { class: 'row wrap' },
      h('button', { class: 'btn sm primary', onclick: async () => { const img = await readLogoFile(); if (img) { set('centerCaps.logo', { ...S().centerCaps.logo, image: img, enabled: true }); redrawCaps(); render(); toast('Logo applied'); } }, html: `${icon('upload', 14)} ${L.image ? 'Replace logo' : 'Upload logo'}` }),
      L.image ? h('button', { class: 'btn sm danger', onclick: () => { set('centerCaps.logo', { ...S().centerCaps.logo, image: null, enabled: false }); redrawCaps(); render(); } , html: `${icon('trash', 14)} Remove` }) : null);
    const faceGrid = h('div', { class: 'cap-faces' });
    if (CC.perFace) {
      for (const f of ['U', 'F', 'R', 'D', 'B', 'L']) {
        const fo = CC.faces[f] || {};
        faceGrid.append(h('div', { class: 'cap-face glass' },
          h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, FACE_NAMES[f]), toggle(fo.logo ?? L.enabled, (v) => setFace(f, { logo: v }))),
          capPreview(f, 84),
          h('div', { class: 'row wrap', style: { justifyContent: 'center', gap: '4px' } },
            h('button', { class: 'btn sm', title: 'Use a different image on this face', onclick: async () => { const img = await readLogoFile(); if (img) { setFace(f, { image: img, logo: true }); render(); } }, html: icon('upload', 13) }),
            h('input', { type: 'color', title: 'Cap colour for this face', value: fo.color || capFor(CC, f, S().cubeColors[f]).color, oninput: (e) => setFace(f, { color: e.target.value }) }),
            h('button', { class: 'btn sm ghost', title: 'Restore this face to the default', onclick: () => { const faces = { ...S().centerCaps.faces }; delete faces[f]; setCap('faces', faces); render(); } }, 'Reset')),
          h('span', { class: 'dim', style: { fontSize: '11px' } }, !(fo.logo ?? L.enabled) ? 'Logo off' : fo.image ? 'Own image' : (L.image ? 'Uses main logo' : 'No logo uploaded'))));
      }
    }
    return group('Centre caps & logo',
      row('GAN-style circular centre caps', toggle(A.caps, (v) => { appear('caps', v); render(); }), 'Raised round caps set into the black centre pieces (GAN 12 M style)'),
      A.caps ? h('div', {},
        row('Cap colour', h('div', { class: 'row' }, seg([{ value: 'face', label: 'Face colour' }, { value: 'custom', label: 'One colour' }], CC.colorMode, (v) => { setCap('colorMode', v); render(); }), CC.colorMode === 'custom' ? h('input', { type: 'color', value: CC.color, oninput: (e) => setCap('color', e.target.value) }) : null)),
        row('Cap material', seg([{ value: 'gloss', label: 'Gloss' }, { value: 'satin', label: 'Satin' }, { value: 'matte', label: 'Matte' }, { value: 'metallic', label: 'Metallic' }], CC.material, (v) => setCap('material', v))),
        h('div', { class: 'cap-logo-block' },
          h('div', { class: 'cap-logo-preview' }, mainPreview, h('span', { class: 'dim', style: { fontSize: '11px' } }, 'Front cap')),
          h('div', { class: 'grow' },
            row('Custom logo', toggle(!!(L.enabled && L.image), (v) => { if (v && !S().centerCaps.logo.image) { toast('Upload a logo first'); render(); return; } setCap('logo.enabled', v); }), 'PNG keeps transparency · JPG · WebP'),
            row('', logoBtns),
            L.image ? h('div', {},
              row('Logo size', sl('logo.size', L.size, 0.2, 1.3, 0.01, (v) => `${Math.round(v * 100)}%`)),
              row('Horizontal position', sl('logo.x', L.x, -0.6, 0.6, 0.01, (v) => v.toFixed(2))),
              row('Vertical position', sl('logo.y', L.y, -0.6, 0.6, 0.01, (v) => v.toFixed(2))),
              row('Rotation', sl('logo.rotation', L.rotation, 0, 359, 1, (v) => `${v}°`)),
              row('Logo background', h('div', { class: 'row' }, seg([{ value: 'cap', label: 'Cap colour' }, { value: 'custom', label: 'Custom' }], L.background, (v) => { setCap('logo.background', v); render(); }), L.background === 'custom' ? h('input', { type: 'color', value: L.bgColor, oninput: (e) => setCap('logo.bgColor', e.target.value) }) : null))) : null)),
        row('Customise each face separately', toggle(CC.perFace, (v) => { setCap('perFace', v); render(); }), 'Different logos, colours or no logo per face'),
        CC.perFace ? faceGrid : null,
        row('', h('button', { class: 'btn sm', onclick: async () => { if (await confirmDialog('Restore the default centre caps? Your uploaded logos will be removed.', { ok: 'Restore defaults' })) { set('centerCaps', structuredClone(DEFAULT_CAPS)); redrawCaps(); render(); } } }, 'Restore default caps'))) : null);
  }

  function layout() {
    const L = S().layout;
    pane.append(group('Timer screen panels',
      row('Scramble bar', toggle(L.showScramble, (v) => set('layout.showScramble', v))), row('Times list', toggle(L.showTimes, (v) => set('layout.showTimes', v))),
      row('Statistics panel', toggle(L.showStats, (v) => set('layout.showStats', v))), row('Puzzle view', toggle(L.showCube, (v) => set('layout.showCube', v))),
      row('Puzzle view on the left', toggle(L.cubeOnLeft, (v) => set('layout.cubeOnLeft', v))), row('Stats under the puzzle view', toggle(L.statsBelowCube, (v) => set('layout.statsBelowCube', v))),
      row('Left panel width', range('layout.leftWidth', L.leftWidth, { min: 220, max: 620, step: 10, fmt: (v) => `${v}px` })), row('Right panel width', range('layout.rightWidth', L.rightWidth, { min: 220, max: 620, step: 10, fmt: (v) => `${v}px` })),
      row('Scramble text size', range('layout.scrambleSize', L.scrambleSize, { min: 12, max: 34, fmt: (v) => `${v}px` })),
      row('', h('button', { class: 'btn sm', onclick: () => { set('layout', structuredClone(DEFAULT_SETTINGS.layout)); render(); } }, 'Reset layout'))),
    group('Sidebar', row('Collapsed sidebar', toggle(S().sidebarCollapsed, (v) => set('sidebarCollapsed', v)))));
  }

  function shortcuts() {
    const labels = { cancel: 'Cancel timer / inspection', ok: 'Last solve: no penalty', plus2: 'Last solve: +2', dnf: 'Last solve: DNF', deleteLast: 'Delete last solve', nextScramble: 'Next scramble', prevScramble: 'Previous scramble', copyScramble: 'Copy scramble', manualEntry: 'Toggle manual entry', eventPicker: 'Change event', focusMode: 'Toggle focus mode', viewDashboard: 'Go to Dashboard', viewTimer: 'Go to Timer', viewSessions: 'Go to Sessions', viewHistory: 'Go to History', viewStats: 'Go to Statistics', viewCube: 'Go to Cube Lab', viewSettings: 'Go to Settings' };
    const rows = Object.keys(DEFAULT_SHORTCUTS).map((k) => {
      const btn = h('button', { class: 'btn sm mono', style: { minWidth: '160px' } }, S().shortcuts[k] || '—');
      btn.addEventListener('click', () => {
        btn.textContent = 'Press keys…'; btn.classList.add('active');
        const cap = (e) => { e.preventDefault(); e.stopPropagation(); if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return; window.removeEventListener('keydown', cap, true); const combo = e.key === 'Backspace' ? '' : comboFromEvent(e); set('shortcuts', { ...S().shortcuts, [k]: combo }); btn.textContent = combo || '—'; btn.classList.remove('active'); };
        window.addEventListener('keydown', cap, true);
      });
      return row(labels[k] || k, btn);
    });
    pane.append(group('Keyboard shortcuts', h('p', { class: 'dim', style: { margin: '0 0 8px' } }, 'Click a shortcut, then press the new key combination (Backspace clears it). Space always controls the timer.'), ...rows,
      row('', h('button', { class: 'btn sm', onclick: () => { set('shortcuts', { ...DEFAULT_SHORTCUTS }); render(); } }, 'Restore defaults'))));
  }

  function graphs() {
    const G = S().graphs;
    const win = [3, 5, 12, 25, 50, 100, 200, 500, 1000];
    pane.append(group('Graphs',
      row('Rolling averages on progression', h('div', { class: 'row wrap' }, ...win.map((n) => h('button', { class: `btn sm ${G.rollingWindows.includes(n) ? 'active' : ''}`, onclick: () => { const w = G.rollingWindows.includes(n) ? G.rollingWindows.filter((x) => x !== n) : [...G.rollingWindows, n].sort((a, b) => a - b); if (w.length > 4) { toast('Up to 4 averages keep the chart readable'); return; } set('graphs.rollingWindows', w); render(); } }, `ao${n}`))), 'Pick up to four'),
      row('Smooth lines', toggle(G.smooth, (v) => set('graphs.smooth', v))),
      row('Neon glow on lines', toggle(G.glow, (v) => set('graphs.glow', v)))));
  }

  function defaults() {
    pane.append(group('Defaults',
      row('Default event', select(EVENTS.map((e) => ({ value: e.id, label: e.name })), S().defaultEvent, (v) => set('defaultEvent', v))),
      row('Default session on start-up', select([{ value: '', label: 'Last used' }, ...store.sessions.map((s) => ({ value: s.id, label: `${s.name} (${getEvent(s.event).short})` }))], S().defaultSession ?? '', (v) => { set('defaultSession', v ? +v : null); if (v) set('currentSession', +v); })),
      row('Reset all settings', h('button', { class: 'btn sm danger', onclick: async () => { if (await confirmDialog('Reset every setting to its default? Your solves are not affected.', { danger: true, ok: 'Reset settings' })) { store.replaceSettings(structuredClone(DEFAULT_SETTINGS)); render(); toast('Settings reset'); } } }, 'Reset settings'))));
  }

  async function data() {
    const info = await window.cf.app.info();
    pane.append(
      group('Backup & restore',
        h('p', { class: 'dim', style: { margin: '0 0 8px' } }, 'Save your complete Prisma Quantum data to one file and restore it any time, for example after reinstalling Windows. The backup contains every solve, session, scramble, penalty, note, training goal, setting and your cube customisation, including uploaded logos. Personal records are recalculated from your solves.'),
        row('Export backup', h('button', { class: 'btn sm primary', onclick: exportBackup, html: `${icon('download', 14)} Export backup…` }), 'Saves a .pqbackup file wherever you choose'),
        row('Import backup', h('button', { class: 'btn sm', onclick: importBackup, html: `${icon('upload', 14)} Import backup…` }), 'Shows what is in the file before anything changes')),
      group('Import from other timers',
        h('p', { class: 'dim', style: { margin: '0 0 8px' } }, 'Bring in history from csTimer (.txt/.json export) or any CSV / text file with a time column (optional scramble, date, penalty columns). For Prisma Puzzle Timer, copy or export your times to a text/CSV file first.'),
        row('Import file', h('button', { class: 'btn sm', onclick: importFile, html: `${icon('upload', 14)} Import…` }))),
      group('Export', row('All solves as CSV', h('button', { class: 'btn sm', onclick: async () => { const byId = Object.fromEntries(store.sessions.map((s) => [s.id, s])); const r = await window.cf.file.saveText('prisma-quantum-all-solves.csv', toCSV(store.solves, byId)); if (r.ok) toast('CSV exported'); }, html: `${icon('download', 14)} Export CSV` }), 'For spreadsheets. Use “Export backup” to move Prisma Quantum to another computer')),
      group('Storage', row('Database file', h('span', { class: 'mono dim', style: { fontSize: '12px', userSelect: 'text' } }, info.dbFile)), row('Data folder', h('button', { class: 'btn sm', onclick: () => window.cf.app.openDataFolder() }, 'Open data folder')),
        row('Records', h('span', { class: 'mono' }, `${store.solves.length.toLocaleString()} solves · ${store.sessions.length} sessions`))));
  }

  async function exportBackup() {
    const r = await window.cf.backup.export();
    if (!r.ok) return;
    toast(`Backup saved: ${r.summary.solves.toLocaleString()} solves, ${r.summary.sessions} sessions (${(r.bytes / 1024 / 1024).toFixed(2)} MB)`, { ms: 5000 });
  }

  async function importBackup() {
    const r = await window.cf.backup.inspect();
    if (r.canceled) return;
    if (!r.ok) {
      openModal({ title: 'This backup cannot be imported', body: h('div', {}, h('p', { class: 'dim', style: { marginTop: 0 } }, r.file || ''), ...r.errors.map((e) => h('div', { class: 'import-error' }, h('span', { html: icon('x', 15) }), e))) });
      return;
    }
    const sm = r.summary;
    let mode = 'replace'; let includeSettings = true; let understood = false;
    const evList = Object.entries(sm.events).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${getEvent(id).short} ${n.toLocaleString()}`).join(' · ');
    const kv = (k, v) => h('div', { class: 'bk-row' }, h('span', {}, k), h('b', {}, v));
    const modeInfo = h('div', { class: 'bk-mode-info' });
    const applyBtn = h('button', { class: 'btn danger' }, 'Replace all data');
    const ack = h('label', { class: 'row bk-ack' }, h('input', { type: 'checkbox', onchange: (e) => { understood = e.target.checked; refresh(); } }), h('span', {}, 'I understand that my current data will be replaced.'));
    const settingsRow = h('label', { class: 'row bk-ack' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { includeSettings = e.target.checked; } }), h('span', {}, 'Also import settings and cube customisation from the backup'));
    const refresh = () => {
      modeInfo.innerHTML = '';
      if (mode === 'replace') {
        modeInfo.append(h('p', {}, h('b', {}, 'Replace: '), `your current ${r.current.solves.toLocaleString()} solves and ${r.current.sessions} sessions will be removed and replaced by the backup${sm.hasSettings ? ', including its settings' : ' (your current settings and cube customisation are kept, because the file has none)'}. A temporary safety copy of your current data is saved first.`), ack);
        applyBtn.className = 'btn danger'; applyBtn.textContent = 'Replace all data'; applyBtn.disabled = !understood;
      } else {
        modeInfo.append(h('p', {}, h('b', {}, 'Merge: '), 'the backup is added to your current data. Solves that are already here are skipped, so nothing is duplicated or deleted.'), sm.hasSettings ? settingsRow : null);
        applyBtn.className = 'btn primary'; applyBtn.textContent = 'Merge into current data'; applyBtn.disabled = false;
      }
    };
    const body = h('div', { class: 'bk' },
      h('div', { class: 'bk-file' }, h('span', { html: icon('check', 16) }), h('div', {}, h('b', {}, r.file), h('div', { class: 'dim', style: { fontSize: '12px' } }, `Valid Prisma Quantum backup${r.meta.exportedAt ? ` · exported ${formatDate(r.meta.exportedAt)}` : ''}${r.meta.appVersion ? ` · ${/^\d/.test(r.meta.appVersion) ? `version ${r.meta.appVersion}` : r.meta.appVersion}` : ''} · integrity ${r.warnings.length ? 'checked record by record' : 'verified'}`))),
      ...r.warnings.map((w) => h('div', { class: 'dim', style: { fontSize: '12px' } }, w)),
      h('div', { class: 'bk-grid' },
        kv('Solves', sm.solves.toLocaleString()), kv('Sessions', String(sm.sessions)), kv('Scrambles', sm.scrambles.toLocaleString()),
        kv('DNF / +2', `${sm.dnf} / ${sm.plus2}`), kv('Solves with notes', String(sm.notes)), kv('Training goals', String(sm.goals)),
        kv('Period', sm.firstSolve ? `${formatDate(sm.firstSolve, false)} – ${formatDate(sm.lastSolve, false)}` : '—'),
        kv('Settings', sm.hasSettings ? 'included' : 'not included'), kv('Custom logos', String(sm.logos))),
      evList ? h('div', { class: 'dim', style: { fontSize: '12px' } }, `Events: ${evList}`) : null,
      h('div', { class: 'section-label' }, 'How should it be imported?'),
      seg([{ value: 'replace', label: 'Replace current data' }, { value: 'merge', label: 'Merge with current data' }], mode, (v) => { mode = v; refresh(); }),
      modeInfo);
    if (r.current.solves === 0) understood = true;
    refresh();
    if (r.current.solves === 0) { ack.remove(); }
    const m = openModal({ title: 'Import backup', wide: true, body, footer: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'), applyBtn] });
    applyBtn.addEventListener('click', async () => {
      applyBtn.disabled = true; applyBtn.textContent = 'Importing…';
      try {
        const res = await window.cf.backup.apply(r.token, { mode, includeSettings: mode === 'replace' ? true : includeSettings });
        await store.reloadAll();
        m.close(); render();
        toast(res.mode === 'merge' ? `Merged: ${res.solves.toLocaleString()} solves and ${res.sessions} sessions added${res.skipped ? `, ${res.skipped} duplicates skipped` : ''}` : `Restored ${res.solves.toLocaleString()} solves and ${res.sessions} sessions`, { type: 'pb', ms: 6000 });
      } catch (e) { toast(`Import failed: ${e.message}`, { type: 'error', ms: 7000 }); applyBtn.disabled = false; refresh(); }
    });
  }

  async function importFile() {
    const f = await window.cf.file.openText('Import solves', ['txt', 'csv', 'json', 'tsv']);
    if (!f) return;
    let parsed;
    try { parsed = detectAndParse(f.content, store.event); } catch (e) { toast(`Could not read file: ${e.message}`, { type: 'error' }); return; }
    if (parsed.format === 'pqbackup') { toast('That is a Prisma Quantum backup — use “Import backup” instead.'); return; }
    const total = parsed.sessions.reduce((a, s) => a + s.solves.length, 0);
    if (!total) { toast('No solves found in that file', { type: 'error' }); return; }
    const opts = parsed.sessions.map((s) => ({ ...s, include: true }));
    const body = h('div', {}, h('p', { class: 'dim', style: { marginTop: 0 } }, `${f.name} — detected ${parsed.format.toUpperCase()} with ${total.toLocaleString()} solves.`),
      ...opts.map((s) => {
        const evSel = select(EVENTS.map((e) => ({ value: e.id, label: e.name })), s.event, (v) => { s.event = v; }, 'sm'); evSel.style.width = '200px';
        const name = h('input', { class: 'input sm', value: s.name, oninput: (e) => { s.name = e.target.value; } });
        return h('div', { class: 'row', style: { marginBottom: '8px' } }, toggle(true, (v) => { s.include = v; }), name, evSel, h('span', { class: 'dim mono' }, `${s.solves.length}`));
      }));
    const m = openModal({ title: 'Import solves', wide: true, body, footer: [h('button', { class: 'btn primary', onclick: async () => {
      let n = 0;
      for (const s of opts.filter((x) => x.include)) {
        const sess = await store.createSession({ name: s.name, event: s.event, mode: 'standard' });
        const list = s.solves.map((x) => ({ ...x, event: s.event, session_id: sess.id }));
        await window.cf.solves.addBulk(list); n += list.length;
      }
      await store.reloadAll(); m.close(); toast(`Imported ${n.toLocaleString()} solves`);
    } }, 'Import')] });
  }

  async function about() {
    const info = await window.cf.app.info();
    pane.append(group('Prisma Quantum',
      h('div', { class: 'about-hero' }, h('div', { class: 'brand-text', style: { fontSize: '28px' } }, h('b', {}, 'PRISMA'), h('span', {}, 'QUANTUM')), h('div', { class: 'dim' }, `Version ${info.version}`)),
      row('Scramble engine', h('span', { class: 'mono' }, info.scrambleEngine), 'Random-state scrambles where the WCA requires them'),
      row('Electron / Chromium', h('span', { class: 'mono' }, `${info.electron} / ${info.chrome}`)),
      row('Platform', h('span', { class: 'mono' }, info.platform)),
      row('Offline', h('span', { class: 'badge ok' }, 'Fully offline'), 'No network access is used at any time')));
  }

  const off = store.on('settings', ({ path }) => { if (path.startsWith('cubeColors') && preview) preview.view.setColors(S().cubeColors); });
  renderNav(); render();
  return { unmount() { off(); if (preview) preview.dispose(); } };
}
