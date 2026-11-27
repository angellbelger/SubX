import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CubeModel } from '../src/renderer/js/cube/cubeModel.js';
import { invertAlg, toNotation, parseMove } from '../src/renderer/js/cube/notation.js';
const require = createRequire(import.meta.url);
const Cube = require('cubejs');

test('3x3 facelets match cubejs oracle', () => {
  const algs = ["R", "U", "F", "D", "L", "B", "R U R' U'", "F2 D' L B2 R' U2 F D L2 B' R2 U' F'", "M E S", "x y z", "Rw U' r2 Fw'"];
  for (const a of algs) {
    const m = new CubeModel(3).apply(a);
    // cubejs lacks M/E/S/x/y/z/wide → express via equivalents
    const conv = a.replace(/\bM'/g,"R' L x").replace(/\bM\b/g,"R L' x'").replace(/\bE'/g,"U' D y").replace(/\bE\b/g,"U D' y'").replace(/\bS'/g,"F B' z'").replace(/\bS\b/g,"F' B z");
    if (/[xyzwr]/.test(conv)) continue;
    const c = new Cube(); c.move(conv);
    assert.equal(m.faceletString(), c.asString(), a);
  }
});
test('slice/rotation identities', () => {
  for (const a of ["M E S", "x y z", "Rw U' r2 Fw'"]) {
    const m = new CubeModel(3).apply(a).apply(invertAlg(a));
    assert.ok(m.isSolved(), a);
  }
  const m = new CubeModel(3).apply("M2 U M2 U2 M2 U M2"); // permutation only
  assert.ok(!m.isSolved());
  assert.ok(new CubeModel(3).apply("x").isSolved()); // rotation keeps it solved
  // r == L x  (wide R equals L with x rotation)
  const a = new CubeModel(3).apply("r"); const b = new CubeModel(3).apply("L x");
  assert.equal(a.faceletString(), b.faceletString());
});
test('NxN identities', () => {
  for (const n of [2, 4, 5, 6, 7]) {
    const s = "R U 2R' Fw 3Uw2 B' Lw D2 Rw' F L' Dw";
    const m = new CubeModel(n).apply(s.split(' ').filter(t => n >= 6 || !t.startsWith('3')).join(' '));
    assert.ok(!m.isSolved() || n === 2);
    const alg = s.split(' ').filter(t => n >= 6 || !t.startsWith('3')).join(' ');
    assert.ok(new CubeModel(n).apply(alg).apply(invertAlg(alg)).isSolved(), `n=${n}`);
    const sexy = new CubeModel(n); for (let i = 0; i < 6; i++) sexy.apply("R U R' U'");
    assert.ok(sexy.isSolved());
  }
});
test('toNotation round trip', () => {
  for (const n of [3, 4, 5]) for (const t of ["R", "R'", "U2", "L", "D'", "F", "B'", "2R", "2L'", ...(n % 2 ? ["M", "E'", "S"] : [])]) {
    const m = parseMove(t, n);
    for (const c of m.layers) {
      const back = toNotation(m.axis, c, m.quarter, n);
      const a = new CubeModel(n).apply(t), b = new CubeModel(n).apply(back);
      assert.equal(a.faceletString(), b.faceletString(), `${t} -> ${back}`);
    }
  }
});
