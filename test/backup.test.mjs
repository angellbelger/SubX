import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { Store } = require('../src/main/db.js');
const { buildBackup, serialize, validate } = require('../src/main/backup.js');

async function fresh(name) { const f = `/tmp/subx-test-${name}-${process.pid}.sqlite`; fs.rmSync(f, { force: true }); return new Store(f).open(); }

test('export → validate → replace restores everything', async () => {
  const a = await fresh('a');
  const s = a.createSession({ name: 'OH', event: '333oh', goal_type: 'ao5', goal_value: 20000 });
  for (let i = 0; i < 50; i++) a.addSolve({ session_id: s.id, event: '333oh', time_ms: 20000 + i, penalty: i % 10 ? 0 : -1, created_at: 1700000000000 + i, notes: i === 3 ? 'nice' : null, scramble: `R U ${i}` });
  a.setSetting('app', { centerCaps: { logo: { image: 'data:image/png;base64,AAA' } } });
  const file = JSON.parse(serialize(buildBackup(a, '1.0.0')));
  const v = validate(file);
  assert.ok(v.ok, v.errors.join());
  const b = await fresh('b');
  b.restoreData(v.data);
  assert.equal(b.listSolves().length, 50);
  assert.equal(b.listSessions().find((x) => x.name === 'OH').goal_value, 20000);
  assert.equal(b.getSettings().app.centerCaps.logo.image, 'data:image/png;base64,AAA');
});

test('tampered or foreign files are rejected', async () => {
  const a = await fresh('c');
  a.addSolve({ session_id: a.listSessions()[0].id, event: '333', time_ms: 9000, created_at: 1 });
  const file = JSON.parse(serialize(buildBackup(a, '1.0.0')));
  file.data.solves[0].time_ms = 1;
  assert.match(validate(file).errors.join(), /Integrity/);
  assert.equal(validate({ hello: 1 }).ok, false);
  const newer = JSON.parse(serialize(buildBackup(a, '9'))); newer.version = 99;
  assert.match(validate(newer).errors.join(), /newer version/);
});

test('merge adds without duplicating', async () => {
  const a = await fresh('d');
  const sid = a.listSessions()[0].id;
  for (let i = 0; i < 10; i++) a.addSolve({ session_id: sid, event: '333', time_ms: 10000 + i, created_at: 1000 + i });
  const v = validate(JSON.parse(serialize(buildBackup(a, '1'))));
  const b = await fresh('e');
  b.addSolve({ session_id: b.listSessions()[0].id, event: '222', time_ms: 3000, created_at: 5 });
  const r1 = b.mergeData(v.data);
  assert.equal(r1.solves, 10);
  const r2 = b.mergeData(v.data);
  assert.equal(r2.solves, 0); assert.equal(r2.skipped, 10);
  assert.equal(b.listSolves().length, 11);
});
