import test from 'node:test';
import assert from 'node:assert/strict';
import { average, rolling, trimCount, summarize, pbTimeline, streaks, histogram, DNF } from '../src/renderer/js/core/stats.js';
import { formatTime, parseTimeInput, solveValue, formatSolve } from '../src/renderer/js/core/format.js';
import { TimerMachine, STATE } from '../src/renderer/js/core/timer.js';
import { parseDelimited, parseCsTimer } from '../src/renderer/js/core/importers.js';

test('ao5 trims best and worst (WCA)', () => {
  assert.equal(average([10, 20, 30, 40, 50]), 30);
  assert.equal(average([10, 20, 30, 40, DNF]), 30);
  assert.equal(average([10, DNF, 30, 40, DNF]), DNF);
});
test('mo3 / mean: any DNF → DNF', () => {
  assert.equal(average([1, 2, 3], 0), 2);
  assert.equal(average([1, 2, DNF], 0), DNF);
});
test('trim counts', () => {
  assert.equal(trimCount(5), 1); assert.equal(trimCount(12), 1); assert.equal(trimCount(50), 3); assert.equal(trimCount(100), 5); assert.equal(trimCount(3), 0);
});
test('rolling matches direct average', () => {
  const vals = Array.from({ length: 300 }, (_, i) => (i % 17 === 0 ? DNF : 10000 + ((i * 7919) % 5000)));
  for (const n of [5, 12, 50, 100]) {
    const r = rolling(vals, n);
    for (let i = n - 1; i < vals.length; i += 13) {
      const d = average(vals.slice(i - n + 1, i + 1), trimCount(n));
      assert.ok(d === r[i] || Math.abs(d - r[i]) < 1e-6, `n=${n} i=${i} ${d} vs ${r[i]}`);
    }
  }
  const m3 = rolling([1, 2, 3, DNF, 5, 6, 7], 3, 0);
  assert.deepEqual(m3, [null, null, 2, DNF, DNF, DNF, 6]);
});
test('summary', () => {
  const solves = [12000, 15000, 11000, 13000, 14000, 10000].map((t, i) => ({ event: '333', time_ms: t, penalty: i === 1 ? 2000 : 0, created_at: i }));
  const s = summarize(solves, [5]);
  assert.equal(s.best, 10000); assert.equal(s.worst, 17000);
  assert.equal(s.windows[5].current, (11000 + 13000 + 14000) / 3);
});
test('format & parse', () => {
  assert.equal(formatTime(9630), '9.63');
  assert.equal(formatTime(62349), '1:02.34');
  assert.equal(formatTime(62349, 3), '1:02.349');
  assert.equal(formatTime(3723400, 1), '1:02:03.4');
  assert.deepEqual(parseTimeInput('1:02.34'), { time_ms: 62340, penalty: 0 });
  assert.deepEqual(parseTimeInput('1234'), { time_ms: 12340, penalty: 0 });
  assert.deepEqual(parseTimeInput('10234'), { time_ms: 62340, penalty: 0 });
  assert.deepEqual(parseTimeInput('12.5+'), { time_ms: 12500, penalty: 2000 });
  assert.equal(parseTimeInput('DNF(12.3)').penalty, -1);
  assert.equal(parseTimeInput('abc'), null);
  assert.equal(solveValue({ event: '333', time_ms: 1000, penalty: 2000 }), 3000);
  assert.equal(formatSolve({ event: '333', time_ms: 15000, penalty: 2000 }), '17.00+');
  assert.equal(formatSolve({ event: '333fm', moves: 28, penalty: 0 }), '28');
});
test('timer without inspection', () => {
  const t = new TimerMachine({ holdMs: 300, startMode: 'hold' });
  const solves = []; t.on((e) => e.type === 'solve' && solves.push(e));
  t.press(0); assert.equal(t.state, STATE.HOLDING);
  t.tick(100); t.release(100); assert.equal(t.state, STATE.IDLE); // too early
  t.press(1000); t.tick(1350); assert.equal(t.state, STATE.READY);
  t.release(1400); assert.equal(t.state, STATE.RUNNING);
  t.anyKey(13400.4); assert.equal(t.state, STATE.STOPPED);
  assert.equal(solves[0].time, 12000);
  t.release(13500); assert.equal(t.state, STATE.IDLE);
});
test('timer instant start without inspection', () => {
  const t = new TimerMachine({ inspection: false, startMode: 'instant' });
  const solves = []; t.on((e) => e.type === 'solve' && solves.push(e));
  t.press(1000); assert.equal(t.state, STATE.RUNNING);   // starts on the press itself
  t.release(1080); assert.equal(t.state, STATE.RUNNING); // releasing does nothing
  t.press(13000); assert.equal(t.state, STATE.STOPPED);   // Space again stops
  assert.equal(solves[0].time, 12000); assert.equal(solves[0].penalty, 0); assert.equal(solves[0].inspectionMs, null);
  t.release(13050); assert.equal(t.state, STATE.IDLE);
  t.press(20000); assert.equal(t.state, STATE.RUNNING);   // next solve starts straight away
});
test('timer inspection penalties', () => {
  const t = new TimerMachine({ inspection: true, holdMs: 300 });
  const solves = []; t.on((e) => e.type === 'solve' && solves.push(e));
  t.press(0); t.release(50); assert.equal(t.state, STATE.INSPECTING);
  t.press(15000); t.tick(15400); assert.equal(t.state, STATE.READY);
  t.release(16000); t.press(26000);
  assert.equal(solves[0].penalty, 2000); assert.equal(solves[0].time, 10000);
  t.release(26100);
  t.press(0); t.release(0); t.press(17500); t.tick(17900); t.release(18000); t.press(20000);
  assert.equal(solves[1].penalty, -1);
});
test('pb timeline & histogram & streaks', () => {
  assert.deepEqual(pbTimeline([5, 4, DNF, 6, 3]).map((p) => p.index), [0, 1, 4]);
  const h = histogram([1, 2, 3, 4, 5, 6], 3);
  assert.equal(h.bins.reduce((s, b) => s + b.count, 0), 6);
  const day = 86400000; const now = new Date('2026-11-26T15:00:00').getTime();
  const st = streaks([now, now - day, now - 2 * day, now - 5 * day].map((t) => ({ created_at: t })), now);
  assert.equal(st.current, 3); assert.equal(st.longest, 3);
});
test('importers', () => {
  const csv = 'Time,Scramble,Date\n12.34,R U,2026-01-01\nDNF(15.0),F,2026-01-02\n1:01.00+,B,2026-01-03';
  const r = parseDelimited(csv);
  assert.equal(r.sessions[0].solves.length, 3);
  assert.equal(r.sessions[0].solves[1].penalty, -1);
  assert.equal(r.sessions[0].solves[2].penalty, 2000);
  const plain = parseDelimited('12.34\n11.20\n13.01');
  assert.equal(plain.sessions[0].solves.length, 3);
  const cs = parseCsTimer({ session1: [[[0, 12340], 'R U', '', 1700000000]], properties: { sessionData: '{"1":{"name":"main","opt":{"scrType":"444wca"}}}' } });
  assert.equal(cs.sessions[0].event, '444');
});
