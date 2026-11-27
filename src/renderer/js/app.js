// Application shell: navigation, theming, global shortcuts.
import { store } from './store.js';
import { h, $, modalOpen, popoverOpen, toast } from './ui/dom.js';
import { icon } from './ui/icons.js';
import * as DashboardView from './views/dashboard.js';
import * as TimerView from './views/timer.js';
import * as SessionsView from './views/sessions.js';
import * as HistoryView from './views/history.js';
import * as StatsView from './views/statistics.js';
import * as CubeView from './views/cube.js';
import * as SettingsView from './views/settings.js';

const VIEWS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', mod: DashboardView, sc: 'viewDashboard' },
  { id: 'timer', label: 'Timer', icon: 'timer', mod: TimerView, sc: 'viewTimer' },
  { id: 'sessions', label: 'Sessions', icon: 'sessions', mod: SessionsView, sc: 'viewSessions' },
  { id: 'history', label: 'History', icon: 'history', mod: HistoryView, sc: 'viewHistory' },
  { id: 'stats', label: 'Statistics', icon: 'stats', mod: StatsView, sc: 'viewStats' },
  { id: 'cube', label: 'Cube Lab', icon: 'cube', mod: CubeView, sc: 'viewCube' },
  { id: 'settings', label: 'Settings', icon: 'settings', mod: SettingsView, sc: 'viewSettings' },
];

let current = null; let currentId = null;

export function navigate(id, params = {}) {
  const v = VIEWS.find((x) => x.id === id) || VIEWS[1];
  if (current && current.unmount) current.unmount();
  const viewEl = $('#view'); viewEl.innerHTML = ''; viewEl.className = 'view view-enter';
  $('#topbarCenter').innerHTML = ''; $('#topbarRight').innerHTML = '';
  $('#viewTitle').textContent = v.label;
  currentId = v.id;
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.id === v.id));
  current = v.mod.mount(viewEl, { navigate, params, topbar: { center: $('#topbarCenter'), right: $('#topbarRight') } }) || {};
  document.body.dataset.view = v.id;
}
window.__navigate = navigate;
window.__store = store;

function buildNav() {
  const nav = $('#nav');
  VIEWS.forEach((v, i) => nav.append(h('div', { class: 'nav-item', dataset: { id: v.id }, title: v.label, onclick: () => navigate(v.id), html: `${icon(v.icon, 20)}<span>${v.label}</span><kbd>^${i + 1}</kbd>` })));
  $('#collapseBtn').addEventListener('click', () => { const c = !store.settings.sidebarCollapsed; store.setSetting('sidebarCollapsed', c); document.body.classList.toggle('sidebar-collapsed', c); });
}

const hexToRgb = (hex) => { const n = parseInt(hex.replace('#', '').slice(0, 6), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };

export function applyTheme() {
  const t = store.settings.theme; const root = document.documentElement.style;
  root.setProperty('--accent', t.accent); root.setProperty('--accent-rgb', hexToRgb(t.accent));
  root.setProperty('--accent-2', t.accent2); root.setProperty('--accent-2-rgb', hexToRgb(t.accent2));
  root.setProperty('--accent-3', t.accent3);
  root.setProperty('--bg', t.bg);
  root.setProperty('--glass-alpha', String(t.glass)); root.setProperty('--glass-blur', `${t.blur}px`);
  root.setProperty('--font-timer', `'${store.settings.timer.font}', monospace`);
  document.body.classList.toggle('no-fx', !t.effects);
  document.body.classList.toggle('compact', !!t.compact);
  document.body.classList.toggle('sidebar-collapsed', !!store.settings.sidebarCollapsed);
  window.cf.app.setTitleBarColors('#00000000', '#9fb3d9');
}

// ---------------- keyboard shortcuts ----------------
export function comboFromEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl'); if (e.altKey) parts.push('Alt'); if (e.shiftKey) parts.push('Shift');
  let k = e.key;
  if (k === ' ') k = 'Space'; else if (k.length === 1) k = k.toUpperCase();
  if (e.code && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return parts.join('+');
  parts.push(k);
  return parts.join('+');
}
export function matchShortcut(e) {
  const combo = comboFromEvent(e);
  for (const [action, keys] of Object.entries(store.settings.shortcuts)) if (keys && keys.toLowerCase() === combo.toLowerCase()) return action;
  return null;
}

function bindGlobalKeys() {
  window.addEventListener('keydown', (e) => {
    if (modalOpen() || popoverOpen()) return;
    const action = matchShortcut(e);
    if (!action) return;
    const nav = VIEWS.find((v) => v.sc === action);
    if (nav) { e.preventDefault(); navigate(nav.id); return; }
    if (current && current.onShortcut && current.onShortcut(action, e)) e.preventDefault();
  });
}

async function boot() {
  document.body.classList.add(`platform-${window.cf.platform}`);
  try {
    await store.load();
  } catch (err) {
    document.body.innerHTML = `<div class="empty" style="height:100vh"><h2>Could not open the database</h2><p>${err.message}</p></div>`;
    return;
  }
  applyTheme();
  buildNav();
  bindGlobalKeys();
  store.on('settings', ({ path }) => { if (path === '*' || path.startsWith('theme') || path.startsWith('timer.font') || path === 'sidebarCollapsed') applyTheme(); });
  window.cf.scramble.prefetch([store.event]);
  navigate('timer');
  window.addEventListener('error', (e) => { console.error(e.error || e.message); toast(`Error: ${e.message}`, { type: 'error', ms: 5000 }); });
  window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast(`Error: ${e.reason?.message || e.reason}`, { type: 'error', ms: 5000 }); });
}

boot();
