'use strict';
/**
 * Scramble service: keeps a small pre-generated queue per event so a new
 * scramble is available instantly after every solve.
 * Primary engine: cubing.js (official WCA scramble algorithms) in a worker thread.
 * Fallback engine: random-move generators, used only if the worker cannot start.
 */
const path = require('path');
const { Worker } = require('worker_threads');

const QUEUE_SIZE = 3;

function unpacked(p) { return p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`); }

class Scrambler {
  constructor() {
    this.queues = new Map();
    this.pending = new Map();
    this.seq = 0;
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.start();
  }

  start() {
    try {
      const cubingDir = unpacked(path.join(__dirname, '..', '..', 'node_modules', 'cubing', 'dist', 'lib', 'cubing'));
      this.worker = new Worker(unpacked(path.join(__dirname, 'scramble-worker.mjs')), { workerData: { cubingDir } });
      this.worker.on('message', (m) => {
        if (m.ready) { this.ready = true; return; }
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.resolve(fallbackScramble(p.event)); else p.resolve(m.scramble);
      });
      this.worker.on('error', (e) => { console.error('[scrambler] worker error', e); this.failWorker(); });
      this.worker.on('exit', (code) => { if (code !== 0) this.failWorker(); });
    } catch (e) {
      console.error('[scrambler] cannot start worker', e);
      this.failWorker();
    }
  }

  failWorker() {
    this.failed = true;
    for (const [, p] of this.pending) p.resolve(fallbackScramble(p.event));
    this.pending.clear();
  }

  generate(event) {
    const ev = event === '333mbf' ? '333bf' : event;
    if (this.failed || !this.worker) return Promise.resolve(fallbackScramble(ev));
    return new Promise((resolve) => {
      const id = ++this.seq;
      this.pending.set(id, { resolve, event: ev });
      this.worker.postMessage({ id, event: ev });
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); resolve(fallbackScramble(ev)); }
      }, 30000);
    });
  }

  queue(event) {
    if (!this.queues.has(event)) this.queues.set(event, []);
    return this.queues.get(event);
  }

  refill(event) {
    const q = this.queue(event);
    while (q.length < QUEUE_SIZE) q.push(this.generate(event));
  }

  async next(event, count = 1) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const q = this.queue(event);
      if (!q.length) q.push(this.generate(event));
      out.push(await q.shift());
      this.refill(event);
    }
    return out;
  }

  prefetch(events) { for (const e of events) this.refill(e); }
  engine() { return this.failed ? 'fallback (random-move)' : 'cubing.js (WCA official algorithms)'; }
  stop() { try { this.worker && this.worker.terminate(); } catch (_) { /* ignore */ } }
}

// ---------------- fallback generators ----------------
const rnd = (n) => Math.floor(Math.random() * n);
const pickOne = (a) => a[rnd(a.length)];

function nxnScramble(n, len) {
  const faces = ['U', 'D', 'L', 'R', 'F', 'B'];
  const axis = { U: 0, D: 0, L: 1, R: 1, F: 2, B: 2 };
  const maxDepth = Math.floor(n / 2);
  const out = []; let lastAxis = -1; let used = new Set();
  while (out.length < len) {
    const f = pickOne(faces);
    const depth = 1 + rnd(maxDepth);
    const key = `${f}${depth}`;
    if (axis[f] === lastAxis && used.has(key)) continue;
    if (axis[f] !== lastAxis) { used = new Set(); lastAxis = axis[f]; }
    used.add(key);
    let m = depth === 1 ? f : depth === 2 ? `${f}w` : `${depth}${f}w`;
    out.push(m + pickOne(['', "'", '2']));
  }
  return out.join(' ');
}

function fallbackScramble(event) {
  switch (event) {
    case '222': return nxnScramble(2, 11);
    case '444': case '444bf': return nxnScramble(4, 44);
    case '555': case '555bf': return nxnScramble(5, 60);
    case '666': return nxnScramble(6, 80);
    case '777': return nxnScramble(7, 100);
    case 'pyram': {
      const s = nxnLike(['U', 'L', 'R', 'B'], 10);
      const tips = ['u', 'l', 'r', 'b'].map((t) => [t, `${t}'`, ''][rnd(3)]).filter(Boolean);
      return `${s} ${tips.join(' ')}`.trim();
    }
    case 'skewb': return nxnLike(['U', 'L', 'R', 'B'], 11);
    case 'minx': {
      const lines = [];
      for (let l = 0; l < 7; l++) {
        const parts = [];
        for (let i = 0; i < 5; i++) parts.push(`R${pickOne(['++', '--'])} D${pickOne(['++', '--'])}`);
        parts.push(pickOne(['U', "U'"]));
        lines.push(parts.join(' '));
      }
      return lines.join('\n');
    }
    case 'clock': {
      const pins = ['UR', 'DR', 'DL', 'UL', 'U', 'R', 'D', 'L', 'ALL'];
      const t = () => { const v = rnd(12) - 5; return `${Math.abs(v)}${v < 0 ? '-' : '+'}`; };
      const back = ['U', 'R', 'D', 'L', 'ALL'];
      return `${pins.map((p) => p + t()).join(' ')} y2 ${back.map((p) => p + t()).join(' ')}`;
    }
    case 'sq1': {
      const out = [];
      for (let i = 0; i < 12; i++) out.push(`(${rnd(12) - 5}, ${rnd(12) - 5})`);
      return out.join(' / ') + ' /';
    }
    case '333fm': return `R' U' F ${nxnScramble(3, 21)} R' U' F`;
    default: return nxnScramble(3, 20);
  }
}

function nxnLike(faces, len) {
  const out = []; let last = '';
  while (out.length < len) {
    const f = pickOne(faces);
    if (f === last) continue;
    last = f; out.push(f + pickOne(['', "'"]));
  }
  return out.join(' ');
}

module.exports = { Scrambler, fallbackScramble };
