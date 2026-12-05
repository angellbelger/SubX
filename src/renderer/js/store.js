// Application state: settings, sessions and an in-memory mirror of all solves,
// kept in sync with the SQLite database in the main process.
import { DEFAULT_COLORS, DEFAULT_APPEARANCE, DEFAULT_CAPS } from './cube/cube3d.js';
import { getEvent } from './core/events.js';
import { solveValue } from './core/format.js';

export const DEFAULT_SHORTCUTS = {
  cancel: 'Escape',
  ok: 'Alt+1', plus2: 'Alt+2', dnf: 'Alt+3', deleteLast: 'Alt+Z',
  nextScramble: 'Ctrl+ArrowRight', prevScramble: 'Ctrl+ArrowLeft', copyScramble: 'Ctrl+Shift+C',
  manualEntry: 'Ctrl+M', eventPicker: 'Ctrl+E', focusMode: 'Ctrl+Shift+F',
  viewDashboard: 'Ctrl+1', viewTimer: 'Ctrl+2', viewSessions: 'Ctrl+3', viewHistory: 'Ctrl+4', viewStats: 'Ctrl+5', viewCube: 'Ctrl+6', viewSettings: 'Ctrl+7',
};

export const DEFAULT_SETTINGS = {
  theme: { accent: '#ff2bd6', accent2: '#8b3dff', accent3: '#ff8ae8', bg: '#08030a', glass: 0.55, blur: 18, effects: true, compact: false },
  timer: {
    font: 'Space Grotesk', size: 100, startMode: 'instant', holdMs: 300, stopAnyKey: true, hideWhileSolving: true, showRunning: true, updateMode: 'full',
    inspection: { default: true, overrides: {} }, inspectionMs: 15000, inspectionAlerts: true, inspectionVoice: false,
    sounds: true, volume: 0.6, precision: { default: 2, overrides: {} }, manualEntry: false,
    colors: { idle: '#ffffff', holding: '#ff4d6d', ready: '#3dffa8', running: '#ffffff', inspection: '#ffffff' }, style: 'glass',
    confirmDNF: false, mbldCubes: 2, fmcCountdown: true, celebratePB: true,
  },
  cubeColors: { ...DEFAULT_COLORS },
  cubeAppearance: { ...DEFAULT_APPEARANCE },
  centerCaps: structuredClone(DEFAULT_CAPS),
  cubeSpeed: 160, dragTurn: true, autoRotate: false, defaultView: 'iso', twistyViz: '3D',
  layout: { showTimes: true, showStats: true, showCube: true, showScramble: true, leftWidth: 300, rightWidth: 360, cubeOnLeft: false, statsBelowCube: true, scrambleSize: 20 },
  graphs: { smooth: true, showPoints: true, rollingWindows: [5, 12, 100], glow: true },
  bld: { edgeBuffer: 'C', cornerBuffer: 'C', showLetters: true },
  shortcuts: { ...DEFAULT_SHORTCUTS },
  defaultEvent: '333', defaultSession: null, currentSession: null, sidebarCollapsed: false,
};

const deepMerge = (base, over) => {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) ? deepMerge(base[k], over[k]) : over[k];
  return out;
};

class Store extends EventTarget {
  constructor() { super(); this.settings = structuredClone(DEFAULT_SETTINGS); this.sessions = []; this.solves = []; this.sessionId = null; }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { const h = (e) => fn(e.detail); this.addEventListener(type, h); return () => this.removeEventListener(type, h); }

  async load() {
    const saved = await window.cf.settings.all();
    this.settings = deepMerge(DEFAULT_SETTINGS, saved.app || {});
    // migrate the old yellow inspection colour / off-white timer to the new white defaults
    const c = this.settings.timer.colors;
    if (c.inspection === '#ffc24b') c.inspection = '#ffffff';
    if (c.idle === '#e8eeff') c.idle = '#ffffff';
    if (c.running === '#e8eeff') c.running = '#ffffff';
    this.sessions = await window.cf.sessions.list();
    this.solves = await window.cf.solves.list({});
    const want = this.settings.currentSession ?? this.settings.defaultSession;
    this.sessionId = this.sessions.find((s) => s.id === want)?.id ?? this.sessions[0]?.id;
    this.reindex();
  }

  reindex() {
    this.bySession = new Map();
    for (const s of this.solves) { if (!this.bySession.has(s.session_id)) this.bySession.set(s.session_id, []); this.bySession.get(s.session_id).push(s); }
  }

  // ----- settings -----
  saveSettingsSoon() { clearTimeout(this.st); this.st = setTimeout(() => window.cf.settings.set('app', this.settings), 250); }
  setSetting(path, value) {
    const keys = path.split('.'); let o = this.settings;
    for (let i = 0; i < keys.length - 1; i++) { o[keys[i]] = o[keys[i]] ?? {}; o = o[keys[i]]; }
    o[keys[keys.length - 1]] = value;
    this.saveSettingsSoon(); this.emit('settings', { path, value });
  }
  replaceSettings(s) { this.settings = deepMerge(DEFAULT_SETTINGS, s); this.saveSettingsSoon(); this.emit('settings', { path: '*' }); }

  inspectionFor(eventId) { const o = this.settings.timer.inspection.overrides[eventId]; return o != null ? o : (getEvent(eventId).inspection && this.settings.timer.inspection.default); }
  precisionFor(eventId) { const o = this.settings.timer.precision.overrides[eventId]; return o != null ? o : this.settings.timer.precision.default; }

  // ----- sessions -----
  get session() { return this.sessions.find((s) => s.id === this.sessionId) || this.sessions[0]; }
  get event() { return this.session?.event || '333'; }
  sessionSolves(id = this.sessionId) { return this.bySession.get(id) || []; }
  eventSolves(eventId, { includeWarmup = false } = {}) {
    // warm-ups and drills (e.g. PLL training) stay out of records and event-wide statistics
    const warm = new Set(this.sessions.filter((s) => s.mode === 'warmup' || s.mode === 'drill').map((s) => s.id));
    return this.solves.filter((s) => s.event === eventId && (includeWarmup || !warm.has(s.session_id)));
  }

  async refreshSessions() { this.sessions = await window.cf.sessions.list(); this.emit('sessions'); }
  async selectSession(id) {
    this.sessionId = id; this.settings.currentSession = id; this.saveSettingsSoon();
    this.emit('session', this.session);
  }
  async createSession(data) {
    const s = await window.cf.sessions.create(data);
    await this.refreshSessions(); return s;
  }
  async updateSession(id, patch) {
    await window.cf.sessions.update(id, patch); await this.refreshSessions();
    if (id === this.sessionId) this.emit('session', this.session);
  }
  async deleteSession(id) {
    await window.cf.sessions.delete(id);
    this.solves = this.solves.filter((s) => s.session_id !== id); this.reindex();
    await this.refreshSessions();
    if (id === this.sessionId || !this.sessions.find((s) => s.id === this.sessionId)) await this.selectSession(this.sessions[0].id);
    this.emit('solves', { type: 'reload' });
  }
  async mergeSessions(from, into) {
    await window.cf.sessions.merge(from, into);
    this.solves.forEach((s) => { if (s.session_id === from) s.session_id = into; }); this.reindex();
    await this.refreshSessions();
    if (this.sessionId === from) await this.selectSession(into);
    this.emit('solves', { type: 'reload' });
  }
  /** Find or create a session for an event (used when the user switches event) */
  async sessionForEvent(eventId) {
    const existing = this.sessions.filter((s) => s.event === eventId && !s.archived).sort((a, b) => (b.last_solve_at || b.created_at) - (a.last_solve_at || a.created_at))[0];
    if (existing) return existing;
    return this.createSession({ name: `${getEvent(eventId).name}`, event: eventId, mode: 'standard' });
  }

  // ----- solves -----
  async addSolve(data) {
    const solve = await window.cf.solves.add({ session_id: this.sessionId, event: this.event, ...data });
    const prevBest = this.bestSingle(solve.event, solve.id);
    this.solves.push(solve); this.reindex();
    const s = this.session; if (s) { s.solve_count = (s.solve_count || 0) + 1; s.last_solve_at = solve.created_at; }
    this.emit('solves', { type: 'add', solve, prevBest });
    return solve;
  }
  async addBulk(list) { await window.cf.solves.addBulk(list); this.solves = await window.cf.solves.list({}); this.reindex(); await this.refreshSessions(); this.emit('solves', { type: 'reload' }); }
  async updateSolve(id, patch) {
    const updated = await window.cf.solves.update(id, patch);
    const i = this.solves.findIndex((s) => s.id === id); if (i >= 0) this.solves[i] = updated;
    this.reindex(); this.emit('solves', { type: 'update', solve: updated }); return updated;
  }
  async deleteSolves(ids) {
    await window.cf.solves.delete(ids);
    const set = new Set(ids); this.solves = this.solves.filter((s) => !set.has(s.id)); this.reindex();
    await this.refreshSessions(); this.emit('solves', { type: 'delete', ids });
  }
  async moveSolves(ids, sessionId) {
    const sess = this.sessions.find((s) => s.id === sessionId);
    for (const id of ids) await window.cf.solves.update(id, { session_id: sessionId, event: sess.event });
    this.solves = await window.cf.solves.list({}); this.reindex(); await this.refreshSessions(); this.emit('solves', { type: 'reload' });
  }
  async reloadAll() { await this.load(); this.emit('session', this.session); this.emit('solves', { type: 'reload' }); this.emit('settings', { path: '*' }); }

  bestSingle(eventId, excludeId) {
    let best = Infinity;
    for (const s of this.eventSolves(eventId)) { if (s.id === excludeId) continue; const v = solveValue(s); if (v < best) best = v; }
    return best;
  }
}

export const store = new Store();
