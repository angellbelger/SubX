// Time formatting & parsing. Times are truncated (not rounded), as in WCA results.
import { getEvent, mbldPoints } from './events.js';

export const DNF = Infinity;

export function formatTime(ms, precision = 2, { pad = false } = {}) {
  if (ms == null || Number.isNaN(ms)) return '—';
  if (ms === Infinity) return 'DNF';
  const neg = ms < 0; ms = Math.abs(ms);
  const unit = 10 ** (3 - precision);
  const t = Math.floor(ms / unit) * unit;
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const frac = precision > 0 ? '.' + String(Math.floor((t % 1000) / unit)).padStart(precision, '0') : '';
  let out;
  if (h > 0) out = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${frac}`;
  else if (m > 0 || pad) out = `${pad ? String(m).padStart(2, '0') : m}:${String(s).padStart(2, '0')}${frac}`;
  else out = `${s}${frac}`;
  return (neg ? '-' : '') + out;
}

// Value used for ranking a single solve (lower is better, Infinity = DNF)
export function solveValue(solve) {
  if (!solve) return null;
  if (solve.penalty === -1) return DNF;
  const ev = getEvent(solve.event);
  if (ev.result === 'moves') return solve.moves != null ? solve.moves * 1000 : DNF; // store moves scaled to keep a ms-like unit
  if (ev.result === 'multi') {
    const pts = mbldPoints(solve.mbld_solved || 0, solve.mbld_attempted || 0);
    if (pts < 0 || (solve.mbld_solved || 0) < 2) return DNF;
    // WCA-like encoding: more points first, then less time
    return (99 - pts) * 1e9 + (solve.time_ms + (solve.penalty > 0 ? solve.penalty : 0));
  }
  return solve.time_ms + (solve.penalty > 0 ? solve.penalty : 0);
}

export function formatValue(value, eventId, precision = 2) {
  if (value == null) return '—';
  if (value === Infinity) return 'DNF';
  const ev = getEvent(eventId);
  if (ev.result === 'moves') {
    const mv = value / 1000;
    return Number.isInteger(mv) ? String(mv) : mv.toFixed(2);
  }
  if (ev.result === 'multi') {
    const pts = 99 - Math.floor(value / 1e9);
    return `${pts} pts`;
  }
  return formatTime(value, precision);
}

export function formatSolve(solve, precision = 2) {
  const ev = getEvent(solve.event);
  if (ev.result === 'multi') {
    const t = formatTime(solve.time_ms, 0);
    const base = `${solve.mbld_solved ?? 0}/${solve.mbld_attempted ?? 0} ${t}`;
    return solve.penalty === -1 ? `DNF (${base})` : base;
  }
  if (ev.result === 'moves') {
    if (solve.penalty === -1) return 'DNF';
    return solve.moves != null ? `${solve.moves}` : '—';
  }
  if (solve.penalty === -1) return 'DNF';
  const t = formatTime(solve.time_ms + (solve.penalty > 0 ? solve.penalty : 0), precision);
  return solve.penalty === 2000 ? `${t}+` : t;
}

// Accepts: "12.34", "1:02.345", "1:02:03.4", "12.34+", "DNF", "DNF(12.34)", "1234" (=12.34 like csTimer typing)
export function parseTimeInput(str, { typingMode = true } = {}) {
  if (str == null) return null;
  let s = String(str).trim().toUpperCase();
  if (!s) return null;
  let penalty = 0;
  if (s.startsWith('DNF')) {
    const inner = s.match(/\(([^)]+)\)/);
    const t = inner ? parseTimeInput(inner[1], { typingMode: false }) : null;
    return { time_ms: t ? t.time_ms : 0, penalty: -1 };
  }
  if (s.endsWith('+2') || s.endsWith('+')) { penalty = 2000; s = s.replace(/\+2?$/, '').trim(); }
  if (/^\d+$/.test(s) && typingMode) {
    // digits-only typing: last two digits are centiseconds, csTimer style
    const n = s.padStart(3, '0');
    const cs = parseInt(n.slice(-2), 10);
    const rest = n.slice(0, -2);
    const secs = parseInt(rest.slice(-2) || '0', 10);
    const mins = parseInt(rest.slice(0, -2) || '0', 10);
    return { time_ms: (mins * 60 + secs) * 1000 + cs * 10, penalty };
  }
  const parts = s.split(':').map((p) => p.trim());
  if (parts.some((p) => p === '' || Number.isNaN(Number(p)))) return null;
  let ms = 0;
  for (const p of parts) ms = ms * 60 + Number(p);
  ms = Math.round(ms * 1000);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return { time_ms: ms, penalty };
}

export function formatDuration(ms) {
  if (!ms) return '0m';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatDate(ts, withTime = true) {
  const d = new Date(ts);
  const date = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
  if (!withTime) return date;
  return `${date} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

export function relativeDate(ts) {
  const diff = Date.now() - ts;
  const d = Math.floor(diff / 86400000);
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (d < 1) return `${Math.floor(diff / 3600000)}h ago`;
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  return formatDate(ts, false);
}

export function pct(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
}
