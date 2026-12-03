'use strict';
/**
 * Local persistent storage built on SQLite (sql.js / WebAssembly build).
 * The whole database lives in memory and is flushed atomically to disk
 * (tmp file + rename) shortly after every mutation and on quit, so no
 * native module compilation is needed on any platform.
 */
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  event TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'standard',
  goal_type TEXT,
  goal_value INTEGER,
  target_count INTEGER,
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE TABLE IF NOT EXISTS solves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  time_ms INTEGER NOT NULL,
  penalty INTEGER NOT NULL DEFAULT 0,
  scramble TEXT,
  created_at INTEGER NOT NULL,
  notes TEXT,
  inspection_ms INTEGER,
  moves INTEGER,
  mbld_solved INTEGER,
  mbld_attempted INTEGER,
  source TEXT NOT NULL DEFAULT 'timer'
);
CREATE INDEX IF NOT EXISTS idx_solves_session ON solves(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_solves_event ON solves(event, created_at);
CREATE TABLE IF NOT EXISTS scrambles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event TEXT NOT NULL,
  scramble TEXT NOT NULL,
  generated_at INTEGER NOT NULL,
  used_at INTEGER,
  solve_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_scr_text ON scrambles(scramble);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const SOLVE_COLS = ['session_id', 'event', 'time_ms', 'penalty', 'scramble', 'created_at', 'notes',
  'inspection_ms', 'moves', 'mbld_solved', 'mbld_attempted', 'source'];
const SESSION_COLS = ['name', 'event', 'mode', 'goal_type', 'goal_value', 'target_count', 'notes',
  'archived', 'created_at', 'updated_at', 'completed_at'];

function wasmDir() {
  let dir = path.dirname(require.resolve('sql.js/dist/sql-wasm.js'));
  return dir.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

class Store {
  constructor(file) {
    this.file = file;
    this.db = null;
    this.saveTimer = null;
    this.dirty = false;
  }

  async open() {
    const SQL = await initSqlJs({ locateFile: (f) => path.join(wasmDir(), f) });
    this.SQL = SQL;
    let data = null;
    if (fs.existsSync(this.file)) {
      try { data = fs.readFileSync(this.file); } catch (e) { data = null; }
    }
    try {
      this.db = data ? new SQL.Database(data) : new SQL.Database();
      this.db.exec('SELECT count(*) FROM sqlite_master');
    } catch (e) {
      // Corrupt file: keep a copy and start fresh rather than crashing.
      const bad = `${this.file}.corrupt-${Date.now()}`;
      try { fs.copyFileSync(this.file, bad); } catch (_) { /* ignore */ }
      this.db = new SQL.Database();
    }
    this.migrate();
    this.ensureDefaultSession();
    this.saveNow();
    return this;
  }

  migrate() {
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    const v = this.get("SELECT value FROM meta WHERE key='schema_version'");
    if (!v) this.run("INSERT INTO meta(key,value) VALUES('schema_version',?)", [String(SCHEMA_VERSION)]);
  }

  ensureDefaultSession() {
    const row = this.get('SELECT id FROM sessions LIMIT 1');
    if (!row) {
      const now = Date.now();
      this.run(`INSERT INTO sessions(name,event,mode,created_at,updated_at) VALUES(?,?,?,?,?)`,
        ['Main 3x3', '333', 'standard', now, now]);
    }
  }

  // ---------- low-level helpers ----------
  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const out = [];
      while (stmt.step()) out.push(stmt.getAsObject());
      return out;
    } finally { stmt.free(); }
  }
  get(sql, params = []) { return this.all(sql, params)[0] || null; }
  run(sql, params = []) {
    this.db.run(sql, params);
    this.markDirty();
    const id = this.db.exec('SELECT last_insert_rowid() AS id')[0];
    return id ? id.values[0][0] : null;
  }
  markDirty() {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 350);
  }
  saveNow() {
    clearTimeout(this.saveTimer);
    if (!this.db) return;
    const data = Buffer.from(this.db.export());
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, this.file);
    this.dirty = false;
    // export() resets pragmas in sql.js; re-enable FK enforcement
    this.db.exec('PRAGMA foreign_keys = ON;');
  }
  transaction(fn) {
    this.db.exec('BEGIN');
    try { const r = fn(); this.db.exec('COMMIT'); this.markDirty(); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  // ---------- sessions ----------
  listSessions() {
    return this.all(`SELECT s.*, (SELECT count(*) FROM solves WHERE session_id=s.id) AS solve_count,
      (SELECT max(created_at) FROM solves WHERE session_id=s.id) AS last_solve_at
      FROM sessions s ORDER BY s.archived ASC, s.created_at ASC`);
  }
  createSession(data) {
    const now = Date.now();
    const row = { mode: 'standard', archived: 0, created_at: now, updated_at: now, ...pick(data, SESSION_COLS) };
    const cols = Object.keys(row);
    const id = this.run(`INSERT INTO sessions(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => row[c] ?? null));
    return this.get('SELECT * FROM sessions WHERE id=?', [id]);
  }
  updateSession(id, patch) {
    const row = { ...pick(patch, SESSION_COLS), updated_at: Date.now() };
    const cols = Object.keys(row);
    this.run(`UPDATE sessions SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, [...cols.map((c) => row[c] ?? null), id]);
    return this.get('SELECT * FROM sessions WHERE id=?', [id]);
  }
  deleteSession(id) {
    this.transaction(() => {
      this.db.run('DELETE FROM solves WHERE session_id=?', [id]);
      this.db.run('DELETE FROM sessions WHERE id=?', [id]);
    });
    this.ensureDefaultSession();
    return true;
  }
  mergeSessions(fromId, intoId) {
    this.run('UPDATE solves SET session_id=? WHERE session_id=?', [intoId, fromId]);
    this.run('DELETE FROM sessions WHERE id=?', [fromId]);
    return true;
  }

  // ---------- solves ----------
  listSolves(filter = {}) {
    const where = []; const params = [];
    if (filter.sessionId != null) { where.push('session_id=?'); params.push(filter.sessionId); }
    if (filter.event) { where.push('event=?'); params.push(filter.event); }
    if (filter.since) { where.push('created_at>=?'); params.push(filter.since); }
    if (filter.until) { where.push('created_at<=?'); params.push(filter.until); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return this.all(`SELECT * FROM solves ${w} ORDER BY created_at ASC, id ASC`, params);
  }
  addSolve(data) {
    const row = { penalty: 0, source: 'timer', created_at: Date.now(), ...pick(data, SOLVE_COLS) };
    const cols = Object.keys(row);
    const id = this.run(`INSERT INTO solves(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => row[c] ?? null));
    if (row.scramble) {
      this.run(`UPDATE scrambles SET used_at=?, solve_id=? WHERE scramble=? AND used_at IS NULL`, [row.created_at, id, row.scramble]);
    }
    return this.get('SELECT * FROM solves WHERE id=?', [id]);
  }
  addSolvesBulk(list) {
    this.transaction(() => {
      for (const data of list) {
        const row = { penalty: 0, source: 'import', created_at: Date.now(), ...pick(data, SOLVE_COLS) };
        const cols = Object.keys(row);
        this.db.run(`INSERT INTO solves(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => row[c] ?? null));
      }
    });
    return list.length;
  }
  updateSolve(id, patch) {
    const row = pick(patch, SOLVE_COLS);
    const cols = Object.keys(row);
    if (!cols.length) return this.get('SELECT * FROM solves WHERE id=?', [id]);
    this.run(`UPDATE solves SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, [...cols.map((c) => row[c] ?? null), id]);
    return this.get('SELECT * FROM solves WHERE id=?', [id]);
  }
  deleteSolves(ids) {
    this.transaction(() => { for (const id of ids) this.db.run('DELETE FROM solves WHERE id=?', [id]); });
    return true;
  }

  // ---------- scrambles ----------
  recordScramble(event, scramble) {
    const existing = this.get('SELECT * FROM scrambles WHERE scramble=?', [scramble]);
    if (existing) return existing;
    const id = this.run('INSERT INTO scrambles(event,scramble,generated_at) VALUES(?,?,?)', [event, scramble, Date.now()]);
    return this.get('SELECT * FROM scrambles WHERE id=?', [id]);
  }
  scrambleStatus(scramble) {
    const s = this.get('SELECT * FROM scrambles WHERE scramble=?', [scramble]);
    const solve = this.get('SELECT id, session_id, created_at FROM solves WHERE scramble=? ORDER BY created_at LIMIT 1', [scramble]);
    return { known: !!s, used: !!solve || !!(s && s.used_at), solve };
  }

  // ---------- settings ----------
  getSettings() {
    const out = {};
    for (const r of this.all('SELECT key,value FROM settings')) {
      try { out[r.key] = JSON.parse(r.value); } catch (_) { out[r.key] = r.value; }
    }
    return out;
  }
  setSetting(key, value) {
    this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]);
    return true;
  }

  // ---------- backup / restore ----------
  exportJSON() {
    return {
      format: 'prisma-quantum-backup',
      version: SCHEMA_VERSION,
      exported_at: Date.now(),
      sessions: this.all('SELECT * FROM sessions'),
      solves: this.all('SELECT * FROM solves'),
      scrambles: this.all('SELECT * FROM scrambles'),
      settings: this.all('SELECT * FROM settings'),
    };
  }
  exportBinary() { return Buffer.from(this.db.export()); }

  /** Replace everything with the backup's tables */
  restoreData(data) {
    this.transaction(() => {
      // settings are only replaced when the backup carries them (e.g. a converted history file has none)
      const withSettings = Array.isArray(data.settings) && data.settings.length > 0;
      for (const t of ['solves', 'sessions', 'scrambles', ...(withSettings ? ['settings'] : [])]) this.db.run(`DELETE FROM ${t}`);
      const ins = (table, rows) => {
        for (const r of rows || []) {
          const cols = Object.keys(r);
          this.db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => r[c]));
        }
      };
      ins('sessions', data.sessions); ins('solves', data.solves); ins('scrambles', data.scrambles); if (withSettings) ins('settings', data.settings);
    });
    this.ensureDefaultSession();
    this.saveNow();
    return { sessions: data.sessions.length, solves: data.solves.length, skipped: 0 };
  }

  /** Add the backup's data to what is already here, skipping solves that already exist */
  mergeData(data, { includeSettings = false } = {}) {
    const result = { sessions: 0, solves: 0, skipped: 0 };
    this.transaction(() => {
      const existingSessions = this.all('SELECT id, name, event, created_at FROM sessions');
      const sessionKey = (s) => `${s.name}|${s.event}|${s.created_at}`;
      const byKey = new Map(existingSessions.map((s) => [sessionKey(s), s.id]));
      const idMap = new Map();
      for (const s of data.sessions) {
        const k = sessionKey(s);
        if (byKey.has(k)) { idMap.set(s.id, byKey.get(k)); continue; }
        const row = { ...s }; delete row.id;
        const cols = Object.keys(row).filter((c) => SESSION_COLS.includes(c));
        this.db.run(`INSERT INTO sessions(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => row[c] ?? null));
        idMap.set(s.id, this.db.exec('SELECT last_insert_rowid()')[0].values[0][0]);
        result.sessions++;
      }
      const solveKey = (s) => `${s.event}|${s.created_at}|${s.time_ms}|${s.scramble || ''}`;
      const have = new Set(this.all('SELECT event, created_at, time_ms, scramble FROM solves').map(solveKey));
      for (const s of data.solves) {
        if (have.has(solveKey(s))) { result.skipped++; continue; }
        const row = { ...s, session_id: idMap.get(s.session_id) };
        const cols = SOLVE_COLS.filter((c) => c in row);
        this.db.run(`INSERT INTO solves(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map((c) => row[c] ?? null));
        have.add(solveKey(s)); result.solves++;
      }
      const scr = new Set(this.all('SELECT scramble FROM scrambles').map((r) => r.scramble));
      for (const r of data.scrambles || []) {
        if (scr.has(r.scramble)) continue;
        this.db.run('INSERT INTO scrambles(event,scramble,generated_at,used_at) VALUES(?,?,?,?)', [r.event, r.scramble, r.generated_at, r.used_at ?? null]);
      }
      if (includeSettings) {
        for (const r of data.settings || []) this.db.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [r.key, r.value]);
      }
    });
    this.saveNow();
    return result;
  }

  close() { this.saveNow(); this.db.close(); }
}

function pick(obj, cols) {
  const out = {};
  for (const c of cols) if (obj && Object.prototype.hasOwnProperty.call(obj, c)) out[c] = obj[c];
  return out;
}

module.exports = { Store };
