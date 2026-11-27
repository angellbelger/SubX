// Logical NxN cube model (positions + orientations of every surface cubie).
// The 3D view mirrors this model; tests use it with no DOM.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { parseMove, parseAlg } from './notation.js';

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
export const FACE_NORMALS = {
  U: new Vector3(0, 1, 0), D: new Vector3(0, -1, 0), R: new Vector3(1, 0, 0),
  L: new Vector3(-1, 0, 0), F: new Vector3(0, 0, 1), B: new Vector3(0, 0, -1),
};
// right / down vectors used to read each face as a grid (Kociemba facelet order)
const FACE_GRID = {
  U: { r: [1, 0, 0], d: [0, 0, 1] }, R: { r: [0, 0, -1], d: [0, -1, 0] }, F: { r: [1, 0, 0], d: [0, -1, 0] },
  D: { r: [1, 0, 0], d: [0, 0, -1] }, L: { r: [0, 0, 1], d: [0, -1, 0] }, B: { r: [-1, 0, 0], d: [0, -1, 0] },
};
export const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

const snapHalf = (v) => Math.round(v * 2) / 2;
const key = (x, y, z) => `${snapHalf(x)},${snapHalf(y)},${snapHalf(z)}`;

export function snapQuaternion(q) {
  const m = new Matrix4().makeRotationFromQuaternion(q);
  const e = m.elements;
  for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) e[i] = Math.round(e[i]);
  return q.setFromRotationMatrix(m).normalize();
}

export class CubeModel {
  constructor(n = 3) { this.n = n; this.reset(); }

  reset() {
    const n = this.n; const max = (n - 1) / 2;
    this.cubies = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const x = -max + i; const y = -max + j; const z = -max + k;
      if (Math.abs(x) !== max && Math.abs(y) !== max && Math.abs(z) !== max) continue; // hidden interior
      const stickers = [];
      if (x === max) stickers.push('R'); if (x === -max) stickers.push('L');
      if (y === max) stickers.push('U'); if (y === -max) stickers.push('D');
      if (z === max) stickers.push('F'); if (z === -max) stickers.push('B');
      const isCenter = n % 2 === 1 && stickers.length === 1 && [x, y, z].filter((c) => c === 0).length === 2;
      this.cubies.push({ id: this.cubies.length, home: new Vector3(x, y, z), pos: new Vector3(x, y, z), quat: new Quaternion(), stickers, isCenter });
    }
  }

  layer(axis, coords) {
    const set = new Set(coords.map(snapHalf));
    return this.cubies.filter((c) => set.has(snapHalf(c.pos[axis])));
  }

  /** Apply a parsed move instantly */
  turn(move) {
    const angle = (Math.PI / 2) * move.quarter;
    const q = new Quaternion().setFromAxisAngle(AXES[move.axis], angle);
    for (const c of this.layer(move.axis, move.layers)) {
      c.pos.applyQuaternion(q); c.pos.set(snapHalf(c.pos.x), snapHalf(c.pos.y), snapHalf(c.pos.z));
      c.quat.premultiply(q); snapQuaternion(c.quat);
    }
  }

  apply(alg) { for (const m of parseAlg(alg, this.n)) this.turn(m); return this; }
  move(token) { const m = parseMove(token, this.n); if (m) this.turn(m); return m; }

  /** Map "x,y,z|face" world sticker → original face colour */
  stickerMap() {
    const map = new Map();
    for (const c of this.cubies) {
      for (const f of c.stickers) {
        const nrm = FACE_NORMALS[f].clone().applyQuaternion(c.quat);
        const wf = FACES.find((F) => FACE_NORMALS[F].dot(nrm) > 0.9);
        map.set(`${key(c.pos.x, c.pos.y, c.pos.z)}|${wf}`, f);
      }
    }
    return map;
  }

  /** Facelets per face in Kociemba order (U R F D L B), each a row-major array of face letters */
  facelets() {
    const n = this.n; const max = (n - 1) / 2; const map = this.stickerMap();
    const out = {};
    for (const F of FACES) {
      const nrm = FACE_NORMALS[F]; const { r, d } = FACE_GRID[F];
      const arr = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const a = -max + j; const b = -max + i;
        const p = [0, 1, 2].map((k) => nrm.getComponent(k) * max + r[k] * a + d[k] * b);
        arr.push(map.get(`${key(...p)}|${F}`) || '?');
      }
      out[F] = arr;
    }
    return out;
  }

  faceletString() { const f = this.facelets(); return FACES.map((F) => f[F].join('')).join(''); }

  /** Solved if every face shows a single colour (any whole-cube orientation) */
  isSolved() { const f = this.facelets(); return FACES.every((F) => f[F].every((x) => x === f[F][0])); }
}
