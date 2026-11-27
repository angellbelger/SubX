// Blindfolded memorisation helper: traces edge & corner cycles of a 3x3 state
// with the Speffz lettering scheme. Buffers are configurable (default UF / UFR).
import { CubeModel } from './cubeModel.js';

const FACE_OFF = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };
const SPEFFZ_FACES = ['U', 'L', 'F', 'R', 'B', 'D'];
const CORNER_POS = [0, 2, 8, 6];
const EDGE_POS = [1, 5, 7, 3];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWX'.split('');

const faceOfLetter = (l) => SPEFFZ_FACES[Math.floor(LETTERS.indexOf(l) / 4)];
const cornerIdx = (l) => { const i = LETTERS.indexOf(l); return FACE_OFF[SPEFFZ_FACES[Math.floor(i / 4)]] + CORNER_POS[i % 4]; };
const edgeIdx = (l) => { const i = LETTERS.indexOf(l); return FACE_OFF[SPEFFZ_FACES[Math.floor(i / 4)]] + EDGE_POS[i % 4]; };

export const CORNERS = [['A', 'E', 'R'], ['B', 'Q', 'N'], ['C', 'M', 'J'], ['D', 'I', 'F'], ['U', 'G', 'L'], ['V', 'K', 'P'], ['W', 'O', 'T'], ['X', 'S', 'H']];
export const EDGES = [['A', 'Q'], ['B', 'M'], ['C', 'I'], ['D', 'E'], ['U', 'K'], ['V', 'O'], ['W', 'S'], ['X', 'G'], ['J', 'P'], ['L', 'F'], ['R', 'H'], ['T', 'N']];

/** Letter on every facelet position (for drawing the lettering scheme on a net) */
export function letterMap() {
  const m = {};
  LETTERS.forEach((l) => { m[cornerIdx(l)] = l; m[edgeIdx(l)] = l.toLowerCase(); });
  return m;
}

function trace(pieces, idxOf, facelets, colorToFace, bufferLetter) {
  const slotOf = {}; pieces.forEach((p, s) => p.forEach((l) => { slotOf[l] = s; }));
  const len = pieces[0].length;
  // target letter for every sticker position
  const target = {};
  const solvedSlots = new Set(); const misoriented = [];
  pieces.forEach((p, s) => {
    const cols = p.map((l) => colorToFace[facelets[idxOf(l)]]);
    for (let h = 0; h < pieces.length; h++) {
      const home = pieces[h].map(faceOfLetter);
      for (let r = 0; r < len; r++) {
        if (home.every((f, i) => f === cols[(i + r) % len])) {
          // sticker at p[(i+r)%len] belongs to home letter pieces[h][i]
          pieces[h].forEach((hl, i) => { target[p[(i + r) % len]] = hl; });
          if (h === s) { if (r === 0) solvedSlots.add(s); else misoriented.push({ slot: s, letters: p, twist: r }); }
        }
      }
    }
  });
  const bufSlot = slotOf[bufferLetter];
  const done = new Set([bufSlot, ...solvedSlots, ...misoriented.map((m) => m.slot)]);
  const memo = [];
  let cur = bufferLetter; let cycleStart = bufSlot;
  for (let guard = 0; guard < 60; guard++) {
    const t = target[cur];
    if (slotOf[t] === cycleStart) {
      if (cycleStart !== bufSlot) memo.push(t);
      const next = pieces.findIndex((_, s) => !done.has(s));
      if (next < 0) break;
      const l = pieces[next][0];
      memo.push(l); done.add(next); cycleStart = next; cur = l; continue;
    }
    memo.push(t); done.add(slotOf[t]); cur = t;
  }
  return { memo, misoriented: misoriented.filter((m) => m.slot !== bufSlot) };
}

/** Memo for a scramble. Returns { edges: 'AB CD …', corners, parity, flips, twists } */
export function bldMemo(scramble, { edgeBuffer = 'C', cornerBuffer = 'C' } = {}) {
  const model = new CubeModel(3).apply(scramble);
  const f = model.faceletString();
  // colour (= original face letter) of each current centre → which face it sits on
  const colorToFace = {};
  for (const F of Object.keys(FACE_OFF)) colorToFace[f[FACE_OFF[F] + 4]] = F;
  const e = trace(EDGES, edgeIdx, f, colorToFace, edgeBuffer);
  const c = trace(CORNERS, cornerIdx, f, colorToFace, cornerBuffer);
  const pairs = (a) => a.reduce((out, l, i) => (i % 2 ? `${out}${l} ` : `${out}${l}`), '').trim();
  return {
    edges: pairs(e.memo), corners: pairs(c.memo), edgeCount: e.memo.length, cornerCount: c.memo.length,
    parity: e.memo.length % 2 === 1, flips: e.misoriented.map((m) => m.letters[0]), twists: c.misoriented.map((m) => `${m.letters[0]}${m.twist === 1 ? '⟳' : '⟲'}`),
    facelets: f, centerOrientation: colorToFace,
  };
}
