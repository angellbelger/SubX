// Import solves from other timers. Returns { sessions: [{name, event, solves:[...]}], format }
import { parseTimeInput } from './format.js';
import { EVENT_MAP } from './events.js';

const CSTIMER_EVENT = { '333': '333', '222so': '222', '444wca': '444', '555wca': '555', '666wca': '666', '777wca': '777', '333ni': '333bf', '444bld': '444bf', '555bld': '555bf', 'r3ni': '333mbf', '333fm': '333fm', '333oh': '333oh', clkwca: 'clock', mgmp: 'minx', pyrso: 'pyram', skbso: 'skewb', sqrs: 'sq1' };

export function detectAndParse(text, fallbackEvent = '333') {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    const data = JSON.parse(trimmed);
    if (['prisma-quantum-backup', 'subx-backup', 'cubeforge-backup'].includes(data.format)) return { format: 'pqbackup', backup: data };
    if (Object.keys(data).some((k) => /^session\d+$/.test(k))) return parseCsTimer(data, fallbackEvent);
    throw new Error('Unrecognised JSON file');
  }
  return parseDelimited(trimmed, fallbackEvent);
}

export function parseCsTimer(data, fallbackEvent) {
  let meta = {};
  try { meta = JSON.parse(data.properties?.sessionData || '{}'); } catch (_) { meta = {}; }
  const sessions = [];
  for (const key of Object.keys(data).filter((k) => /^session\d+$/.test(k))) {
    const list = data[key];
    if (!Array.isArray(list) || !list.length) continue;
    const num = key.replace('session', '');
    const m = meta[num] || {};
    const scr = m.opt?.scrType || '333';
    const event = CSTIMER_EVENT[scr] || fallbackEvent;
    sessions.push({
      name: m.name ? `${m.name} (csTimer)` : `csTimer ${num}`,
      event,
      solves: list.map((r) => ({
        event,
        penalty: r[0][0] === -1 ? -1 : r[0][0] === 2000 ? 2000 : 0,
        time_ms: r[0][1],
        scramble: r[1] || null,
        notes: r[2] || null,
        created_at: r[3] ? r[3] * 1000 : Date.now(),
        source: 'import',
      })),
    });
  }
  return { format: 'cstimer', sessions };
}

const splitLine = (line, sep) => {
  const out = []; let cur = ''; let q = false;
  for (const ch of line) {
    if (ch === '"') { q = !q; continue; }
    if (ch === sep && !q) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
};

/** CSV / TSV / semicolon / one-time-per-line text. Header is optional. */
export function parseDelimited(text, event = '333') {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { format: 'text', sessions: [] };
  const sep = [';', '\t', ','].find((s) => lines[0].includes(s)) || null;
  const rows = lines.map((l) => (sep ? splitLine(l, sep) : [l.trim()]));
  const head = rows[0].map((h) => h.toLowerCase());
  const hasHeader = head.some((h) => /time|scramble|date|penalty|result/.test(h));
  const idx = (re) => head.findIndex((h) => re.test(h));
  const col = hasHeader ? {
    time: idx(/^(time|result|final|tempo)/), scramble: idx(/scramble|embaralh/), date: idx(/date|start|data|when/), penalty: idx(/penalt/), notes: idx(/comment|note/), event: idx(/^event|categor|puzzle/),
  } : { time: rows[0].findIndex((c) => parseTimeInput(c, { typingMode: false })), scramble: -1, date: -1, penalty: -1, notes: -1, event: -1 };
  if (col.time < 0) col.time = 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const base = Date.now() - body.length * 60000;
  const solves = [];
  body.forEach((r, i) => {
    const raw = r[col.time];
    const parsed = parseTimeInput(raw, { typingMode: false });
    if (!parsed) return;
    let penalty = parsed.penalty;
    if (col.penalty >= 0 && r[col.penalty]) {
      const p = r[col.penalty].toUpperCase();
      if (p.includes('DNF')) penalty = -1; else if (p.includes('2')) penalty = 2000;
    }
    let created = base + i * 60000;
    if (col.date >= 0 && r[col.date]) { const t = Date.parse(r[col.date].replace(/(\d{2})-(\w{3})-(\d{4})/, '$1 $2 $3')); if (!Number.isNaN(t)) created = t; }
    const ev = col.event >= 0 && EVENT_MAP[r[col.event]] ? r[col.event] : event;
    // Plain "+2" penalty written into the time column is already in parsed.penalty; time column for +2 might include the 2 s already.
    solves.push({ event: ev, time_ms: parsed.time_ms, penalty, scramble: col.scramble >= 0 ? r[col.scramble] || null : null, notes: col.notes >= 0 ? r[col.notes] || null : null, created_at: created, source: 'import' });
  });
  return { format: hasHeader ? 'csv' : 'text', sessions: [{ name: 'Imported', event, solves }] };
}

export function toCSV(solves, sessionsById = {}) {
  const esc = (v) => (v == null ? '' : /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const header = ['#', 'date', 'event', 'session', 'time_ms', 'penalty', 'result', 'moves', 'mbld', 'scramble', 'notes'];
  const lines = [header.join(',')];
  solves.forEach((s, i) => {
    const res = s.penalty === -1 ? 'DNF' : ((s.time_ms + (s.penalty > 0 ? s.penalty : 0)) / 1000).toFixed(3);
    lines.push([i + 1, new Date(s.created_at).toISOString(), s.event, sessionsById[s.session_id]?.name, s.time_ms, s.penalty === -1 ? 'DNF' : s.penalty === 2000 ? '+2' : '', res, s.moves, s.mbld_attempted ? `${s.mbld_solved}/${s.mbld_attempted}` : '', s.scramble, s.notes].map(esc).join(','));
  });
  return lines.join('\n');
}
