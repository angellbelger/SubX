'use strict';
/**
 * Portable backups: one .pqbackup file (JSON) holding every session, solve, scramble and setting
 * (cube customisation and uploaded logos live in the settings), plus a SHA-256 checksum.
 *
 * Restore flow: inspect(file) validates format, version and checksum and returns a summary;
 * apply(token, mode) then replaces or merges, after writing a temporary safety copy of the current database.
 */
const crypto = require('crypto');

const FORMAT = 'prisma-quantum-backup';
const LEGACY_FORMATS = ['subx-backup', 'cubeforge-backup']; // files from the app's earlier names still import
const VERSION = 2;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function buildBackup(store, appVersion) {
  const raw = store.exportJSON();
  const data = { sessions: raw.sessions, solves: raw.solves, scrambles: raw.scrambles, settings: raw.settings };
  const json = JSON.stringify(data);
  return { format: FORMAT, version: VERSION, app: 'Prisma Quantum', appVersion, exportedAt: Date.now(), summary: summarize(data), checksum: sha256(json), data };
}

function serialize(backup) {
  // checksum is computed over JSON.stringify(data); keep data compact and verify the same way
  return JSON.stringify(backup);
}

function summarize(data) {
  const solves = data.solves || [];
  const events = {};
  let first = null; let last = null; let dnf = 0; let plus2 = 0; let notes = 0;
  for (const s of solves) {
    events[s.event] = (events[s.event] || 0) + 1;
    if (first == null || s.created_at < first) first = s.created_at;
    if (last == null || s.created_at > last) last = s.created_at;
    if (s.penalty === -1) dnf++; else if (s.penalty === 2000) plus2++;
    if (s.notes) notes++;
  }
  let settings = null;
  const appRow = (data.settings || []).find((r) => r.key === 'app');
  if (appRow) { try { settings = JSON.parse(appRow.value); } catch (_) { settings = null; } }
  const caps = settings && settings.centerCaps;
  let logos = 0;
  if (caps) {
    if (caps.logo && caps.logo.image) logos++;
    for (const f of Object.values(caps.faces || {})) if (f && f.image) logos++;
  }
  const goals = (data.sessions || []).filter((s) => s.goal_type || s.target_count).length;
  return {
    sessions: (data.sessions || []).length, solves: solves.length, scrambles: (data.scrambles || []).length,
    events, firstSolve: first, lastSolve: last, dnf, plus2, notes, goals,
    hasSettings: !!settings, logos,
  };
}

/** Validate a parsed file. Returns { ok, errors[], warnings[], data, meta } */
function validate(parsed) {
  const errors = []; const warnings = [];
  if (!parsed || typeof parsed !== 'object') return { ok: false, errors: ['The file is not a Prisma Quantum backup.'], warnings };
  const isLegacy = LEGACY_FORMATS.includes(parsed.format);
  if (parsed.format !== FORMAT && !isLegacy) return { ok: false, errors: ['The file is not a Prisma Quantum backup.'], warnings };
  const version = parsed.version || 1;
  if (version > VERSION) errors.push(`This backup was made by a newer version of Prisma Quantum (format v${version}). Update the app, then import it again.`);
  // v1 files kept the tables at the top level
  const data = parsed.data || { sessions: parsed.sessions, solves: parsed.solves, scrambles: parsed.scrambles, settings: parsed.settings };
  if (parsed.checksum) {
    if (sha256(JSON.stringify(parsed.data)) !== parsed.checksum) errors.push('Integrity check failed: the file was modified or is damaged.');
  } else warnings.push('This is an older backup without an integrity checksum; its contents were checked record by record instead.');

  for (const t of ['sessions', 'solves']) if (!Array.isArray(data[t])) errors.push(`Missing ${t} table.`);
  if (!Array.isArray(data.scrambles)) data.scrambles = [];
  if (!Array.isArray(data.settings)) data.settings = [];
  if (errors.length) return { ok: false, errors, warnings };

  const sessionIds = new Set();
  data.sessions.forEach((s, i) => {
    if (s.id == null || !s.name || !s.event) errors.push(`Session #${i + 1} is incomplete.`);
    sessionIds.add(s.id);
  });
  let bad = 0; let orphan = 0;
  for (const s of data.solves) {
    if (typeof s.time_ms !== 'number' || !s.event || typeof s.created_at !== 'number') bad++;
    else if (!sessionIds.has(s.session_id)) orphan++;
  }
  if (bad) errors.push(`${bad} solve record${bad > 1 ? 's are' : ' is'} damaged.`);
  if (orphan) errors.push(`${orphan} solve${orphan > 1 ? 's point' : ' points'} to a session that is not in the file.`);
  return { ok: errors.length === 0, errors, warnings, data, meta: { version, appVersion: parsed.appVersion || null, exportedAt: parsed.exportedAt || parsed.exported_at || null, legacy: isLegacy } };
}

module.exports = { buildBackup, serialize, validate, summarize, FORMAT, VERSION };
