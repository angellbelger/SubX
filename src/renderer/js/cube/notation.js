// NxN move notation parser (WCA + common extensions).
// Coordinates: R = +x, U = +y, F = +z. A "clockwise" face turn looking at the face
// is a rotation of -90° around that face's outward axis.
const FACE = {
  R: { axis: 'x', sign: 1 }, L: { axis: 'x', sign: -1 },
  U: { axis: 'y', sign: 1 }, D: { axis: 'y', sign: -1 },
  F: { axis: 'z', sign: 1 }, B: { axis: 'z', sign: -1 },
};
const SLICE = { M: 'L', E: 'D', S: 'F' };
const ROT = { x: 'R', y: 'U', z: 'F' };

export function tokenize(alg) {
  return String(alg || '')
    .replace(/\/\/.*$/gm, '')
    .replace(/[()[\],]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Parse one move for an n×n×n cube.
 * Returns { axis, layers: [coord...], quarter: signed quarter turns about +axis, token } or null.
 */
export function parseMove(token, n) {
  const m = token.match(/^(\d+)?(?:-(\d+))?([URFDLBurfdlbMESxyz])(w)?(\d*)('?)$/);
  if (!m) return null;
  const [, pre, pre2, rawFace, wide, amtStr, prime] = m;
  let amount = amtStr ? parseInt(amtStr, 10) : 1;
  if (prime) amount = -amount;
  const max = (n - 1) / 2;
  let face = rawFace;
  let layers = [];

  if (ROT[face]) { // whole-cube rotation
    const f = FACE[ROT[face]];
    for (let i = 0; i < n; i++) layers.push(-max + i);
    return { axis: f.axis, layers, token, rotation: true, ...fixSign(f, amount) };
  }
  if (SLICE[face]) {
    const f = FACE[SLICE[face]];
    if (n % 2 === 1 && n > 1) {
      // middle slice(s): for 3x3 just the centre layer; for bigger odd cubes, all inner layers
      for (let c = -max + 1; c <= max - 1; c++) layers.push(c);
      if (n > 3) layers = [0];
    } else return null;
    return { axis: f.axis, layers, token, ...fixSign(f, amount) };
  }
  let isWide = !!wide;
  if (face === face.toLowerCase()) { face = face.toUpperCase(); isWide = true; } // r = Rw (2 layers)
  const f = FACE[face];
  let from = 1; let to = 1;
  if (isWide) { to = pre ? parseInt(pre, 10) : 2; }
  else if (pre && pre2) { from = parseInt(pre, 10); to = parseInt(pre2, 10); }
  else if (pre) { from = to = parseInt(pre, 10); }
  to = Math.min(to, n);
  for (let d = from; d <= to; d++) layers.push(f.sign * (max - (d - 1)));
  return { axis: f.axis, layers, token, ...fixSign(f, amount) };
}

// Clockwise turn of a positive face is -90° about +axis; of a negative face +90°.
function fixSign(f, amount) { return { quarter: -f.sign * amount }; }

export function parseAlg(alg, n) {
  return tokenize(alg).map((t) => parseMove(t, n)).filter(Boolean);
}

export function invertAlg(alg) {
  return tokenize(alg).reverse().map((t) => (t.endsWith("'") ? t.slice(0, -1) : t.endsWith('2') ? t : `${t}'`)).join(' ');
}

/** Convert a layer turn back to notation (used for drag-to-turn on the 3D cube) */
export function toNotation(axis, coord, quarter, n) {
  const max = (n - 1) / 2;
  const names = { x: ['R', 'L'], y: ['U', 'D'], z: ['F', 'B'] }[axis];
  const pos = coord >= 0;
  const face = pos ? names[0] : names[1];
  // for a positive face, a clockwise turn is quarter = -1
  let amt = pos ? -quarter : quarter;
  amt = ((amt % 4) + 4) % 4;
  const suffix = amt === 1 ? '' : amt === 2 ? '2' : "'";
  if (n % 2 === 1 && coord === 0) {
    const slice = { x: 'M', y: 'E', z: 'S' }[axis];
    // M follows L, E follows D, S follows F
    let a = axis === 'z' ? -quarter : quarter;
    a = ((a % 4) + 4) % 4;
    return slice + (a === 1 ? '' : a === 2 ? '2' : "'");
  }
  const depth = Math.round(max - Math.abs(coord)) + 1;
  return (depth > 1 ? `${depth}` : '') + face + suffix;
}

/** Count moves in OBTM-ish metric (FMC: rotations don't count) */
export function countMoves(alg) {
  return tokenize(alg).filter((t) => !/^[xyz]/.test(t) && /^[\d]*[URFDLBurfdlbMES]/.test(t)).length;
}
