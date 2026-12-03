/* =====================================================================
   IMITATION LEARNING — scroll-driven exploded view of Aria Gen 2
   ---------------------------------------------------------------------
   One fixed WebGL canvas behind the page. Every visual state is a pure
   function of the scroll position (keyframes anchored to sections), so
   fast scrolling, reversing and reloading always land on the right frame.
   A light damping on the scroll value gives the cinematic feel.

   The model is a SCHEMATIC built from documented components of Aria
   Gen 2 (counts and specs from Meta's official hardware documentation).
   Component positions on the frame are approximate, not official CAD.
   ===================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from '../lib/three/RoomEnvironment.js';

const doc = document, win = window;
const canvas = doc.getElementById('aria-canvas');
const calloutSvg = doc.getElementById('callout-lines');
const calloutBox = doc.getElementById('callout-labels');
const mqReduce = win.matchMedia('(prefers-reduced-motion: reduce)');
let reduce = mqReduce.matches;

/* ---------- WebGL availability ---------- */
function webglOK() {
  try { const c = doc.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch (e) { return false; }
}
if (!canvas || !webglOK()) {
  doc.documentElement.classList.add('no-webgl');
  throw new Error('WebGL unavailable — static fallback shown');
}

/* =====================================================================
   Renderer, scene, camera
   ===================================================================== */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
camera.position.set(0, 1.4, 36);
camera.lookAt(0, 0, 0);

const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-8, 12, 14); scene.add(key);
const rim = new THREE.DirectionalLight(0x8fd3ff, 2.4); rim.position.set(10, 4, -14); scene.add(rim);
const fill = new THREE.DirectionalLight(0xa59bff, .6); fill.position.set(6, -8, 10); scene.add(fill);
scene.add(new THREE.AmbientLight(0xffffff, .15));

/* =====================================================================
   Materials
   ===================================================================== */
const M = {
  frame:  new THREE.MeshPhysicalMaterial({ color: 0x15171c, roughness: .42, metalness: .1, clearcoat: .7, clearcoatRoughness: .25 }),
  lens:   new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: .04, metalness: 0, transparent: true, opacity: .38, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false }),
  housing:new THREE.MeshPhysicalMaterial({ color: 0x23262d, roughness: .3, metalness: .75 }),
  glass:  new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: .02, metalness: .2, clearcoat: 1 }),
  accent: new THREE.MeshStandardMaterial({ color: 0x4f86a8, emissive: 0x8fd3ff, emissiveIntensity: .45, roughness: .4 }),
  ir:     new THREE.MeshStandardMaterial({ color: 0x5a1f3a, emissive: 0xc2457a, emissiveIntensity: .8 }),
  ppg:    new THREE.MeshStandardMaterial({ color: 0x1d5a3a, emissive: 0x39d98a, emissiveIntensity: .9 }),
  pcb:    new THREE.MeshPhysicalMaterial({ color: 0x0f2a24, roughness: .55, metalness: .2 }),
  chip:   new THREE.MeshPhysicalMaterial({ color: 0x101114, roughness: .35, metalness: .6 }),
  gold:   new THREE.MeshPhysicalMaterial({ color: 0xc9a25a, roughness: .35, metalness: 1 }),
  battery:new THREE.MeshPhysicalMaterial({ color: 0x2b2f38, roughness: .5, metalness: .5 }),
  pad:    new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, roughness: .65, metalness: 0, transmission: 0 }),
  mic:    new THREE.MeshStandardMaterial({ color: 0x050506, roughness: .9 }),
  speaker:new THREE.MeshPhysicalMaterial({ color: 0x1c1f25, roughness: .7, metalness: .3 })
};

/* =====================================================================
   Geometry helpers
   ===================================================================== */
function roundedRectShape(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function lensPath(cx, cy) {                     // soft trapezoid-ish lens opening
  const s = new THREE.Path(), w = 5.45, h = 3.95, r = 1.5, x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const LENS_X = 3.62, LENS_Y = .05;

/* ---------- front frame ---------- */
function makeFrame() {
  const W = 14.4, H = 4.85, r = 1.85, top = H / 2, bot = -H / 2;
  const s = new THREE.Shape();
  s.moveTo(-W / 2 + r, top);
  s.lineTo(W / 2 - r, top); s.quadraticCurveTo(W / 2, top, W / 2, top - r);
  s.lineTo(W / 2, bot + r); s.quadraticCurveTo(W / 2, bot, W / 2 - r, bot);
  s.lineTo(1.75, bot);
  s.bezierCurveTo(1.25, bot, .8, -.85, 0, -.85);           // nose bridge arch
  s.bezierCurveTo(-.8, -.85, -1.25, bot, -1.75, bot);
  s.lineTo(-W / 2 + r, bot); s.quadraticCurveTo(-W / 2, bot, -W / 2, bot + r);
  s.lineTo(-W / 2, top - r); s.quadraticCurveTo(-W / 2, top, -W / 2 + r, top);
  s.holes.push(lensPath(-LENS_X, LENS_Y), lensPath(LENS_X, LENS_Y));
  const g = new THREE.ExtrudeGeometry(s, { depth: .46, bevelEnabled: true, bevelThickness: .1, bevelSize: .08, bevelSegments: 4, curveSegments: 32 });
  g.translate(0, 0, -.23);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(g, M.frame));
  // hinges
  [-1, 1].forEach(sd => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, 1.1, 16), M.housing);
    h.position.set(sd * 7.05, 0, -.45);
    grp.add(h);
  });
  return grp;
}

/* ---------- lens ---------- */
function makeLens(sd) {
  const p = lensPath(0, 0);
  const s = new THREE.Shape(p.getPoints(48));
  const g = new THREE.ExtrudeGeometry(s, { depth: .1, bevelEnabled: false, curveSegments: 32 });
  g.translate(0, 0, -.05);
  g.scale(.985, .985, 1);
  const m = new THREE.Mesh(g, M.lens);
  m.renderOrder = 2;
  const grp = new THREE.Group(); grp.add(m);
  grp.position.set(sd * LENS_X, LENS_Y, .02);
  return grp;
}

/* ---------- camera module (CV / RGB / ET) ---------- */
function makeCam(radius = .42, len = .34, ring = true, ringMat = M.accent) {
  const grp = new THREE.Group();
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, len, 32), M.housing);
  housing.rotation.x = Math.PI / 2; grp.add(housing);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(radius * .64, 32), M.glass);
  glass.position.z = len / 2 + .002; grp.add(glass);
  if (ring) {
    const tor = new THREE.Mesh(new THREE.TorusGeometry(radius * .82, radius * .035, 8, 40), ringMat);
    tor.position.z = len / 2 + .004; grp.add(tor);
  }
  return grp;
}

/* ---------- arm (temple) shell: side profile extruded across x ---------- */
function makeArm(sd) {
  const s = new THREE.Shape();
  s.moveTo(0, .62);
  s.lineTo(9.2, .44);
  s.quadraticCurveTo(11.6, .38, 12.9, -1.55);
  s.lineTo(12.35, -1.92);
  s.quadraticCurveTo(11.3, -.36, 9.2, -.36);
  s.lineTo(0, -.62);
  s.lineTo(0, .62);
  const g = new THREE.ExtrudeGeometry(s, { depth: .46, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 3, curveSegments: 24 });
  g.rotateY(Math.PI / 2);               // profile x → −z, extrusion → +x
  g.translate(sd < 0 ? -7.28 : 6.82, 0, -.55);
  const grp = new THREE.Group(); grp.add(new THREE.Mesh(g, M.frame));
  return grp;
}

/* =====================================================================
   Build the glasses — every part knows where it lives (final) and where
   it floats (exploded), plus its assembly window on the timeline.
   ===================================================================== */
const glasses = new THREE.Group();
scene.add(glasses);
const parts = [];
const EXS = .8;             // exploded-view spread          // { obj, final:{p,q}, ex:{p,q}, ctrl, win:[a,b] }

function addPart(obj, finalPos, finalRot, exOffset, exRot, win, group) {
  obj.position.copy(finalPos);
  obj.rotation.copy(finalRot);
  const fq = obj.quaternion.clone();
  exOffset = exOffset.clone().multiplyScalar(EXS);
  const ep = finalPos.clone().add(exOffset);
  const eq = new THREE.Quaternion().setFromEuler(exRot).multiply(fq);
  // control point: lifted, slightly further out → curved arrival path
  const ctrl = finalPos.clone().lerp(ep, .55).add(new THREE.Vector3(exOffset.x * .18, Math.abs(exOffset.y) * .12 + .9, exOffset.z * .25));
  const part = { obj, final: { p: finalPos.clone(), q: fq }, ex: { p: ep, q: eq }, ctrl, win, group };
  glasses.add(obj);
  parts.push(part);
  return part;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const E = (x, y, z) => new THREE.Euler(x, y, z);

// Groups (assembly order) — index used by the narrative steps
const G = { FRAME: 0, CV: 1, RGB: 2, ET: 3, NOSE: 4, MIC: 5, ELEC: 6, POWER: 7, ARMS: 8 };
const WIN = {
  [G.FRAME]: [0, .14], [G.CV]: [.1, .27], [G.RGB]: [.2, .34], [G.ET]: [.29, .45], [G.NOSE]: [.39, .53],
  [G.MIC]: [.47, .61], [G.ELEC]: [.55, .72], [G.POWER]: [.65, .81], [G.ARMS]: [.76, .95]
};

// frame — the anchor: barely moves, settles from a slight tilt
const frame = makeFrame();
addPart(frame, V(0, 0, 0), E(0, 0, 0), V(0, 0, -1.5), E(.12, -.1, 0), WIN[G.FRAME], G.FRAME);

// lenses
const lensParts = [-1, 1].map(sd => addPart(makeLens(sd), V(sd * LENS_X, LENS_Y, .02), E(0, 0, 0), V(sd * 2.2, .6, 7.5), E(0, sd * .7, sd * .25), [.02, .16], G.FRAME));

// 4 CV cameras: front stereo pair (top outer corners) + 2 side-facing (schematic positions)
const cvParts = [];
[-1, 1].forEach(sd => {
  const c = makeCam(.34, .26);
  cvParts.push(addPart(c, V(sd * 6.22, 1.68, .32), E(0, sd * .12, 0), V(sd * 3.2, 4.4, 5.5), E(.6, sd * .9, 0), [.10, .25], G.CV));
});
[-1, 1].forEach(sd => {
  const c = makeCam(.36, .3);
  cvParts.push(addPart(c, V(sd * 7.32, .95, -.15), E(.25, sd * 1.25, 0), V(sd * 6.5, 2.6, 2), E(-.4, sd * .8, .3), [.13, .27], G.CV));
});

// RGB camera: bridge (schematic position)
const rgb = makeCam(.4, .3, true, new THREE.MeshStandardMaterial({ color: 0x9aa3ad, emissive: 0xdfe9ff, emissiveIntensity: .35 }));
const rgbPart = addPart(rgb, V(0, 1.7, .34), E(0, 0, 0), V(0, 5.6, 6.5), E(.9, 0, .4), WIN[G.RGB], G.RGB);

// Eye tracking: 2 IR cameras facing the eyes + 8 IR LEDs per eye around the rim (inner face)
const etParts = [];
[-1, 1].forEach(sd => {
  const c = makeCam(.2, .22, false);
  etParts.push(addPart(c, V(sd * 1.08, -1.72, -.36), E(-.25, Math.PI + sd * -.35, 0), V(sd * 2.4, -4.6, -4.5), E(.5, sd * .6, 0), [.29, .43], G.ET));
});
const irParts = [];
[-1, 1].forEach(sd => {
  const ring = new THREE.Group();
  const ledGeo = new THREE.SphereGeometry(.075, 10, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const led = new THREE.Mesh(ledGeo, M.ir);
    led.position.set(Math.cos(a) * 2.78, Math.sin(a) * 2.12, 0);
    ring.add(led);
  }
  irParts.push(addPart(ring, V(sd * LENS_X, LENS_Y, -.42), E(0, 0, 0), V(sd * 1.4, -1.8, -7), E(0, 0, sd * .5), [.32, .45], G.ET));
});

// Nosepads — PPG sensor + contact microphone (documented as integrated in the nosepad)
const noseParts = [];
[-1, 1].forEach(sd => {
  const grp = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.SphereGeometry(.42, 24, 16), M.pad);
  pad.scale.set(.55, 1, .35); grp.add(pad);
  if (sd > 0) {
    const ppg = new THREE.Mesh(new THREE.BoxGeometry(.16, .26, .05), M.ppg);
    ppg.position.set(-.18, 0, -.05); grp.add(ppg);
  } else {
    const cm = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .08, 20), M.gold);
    cm.rotation.z = Math.PI / 2; cm.position.set(.2, 0, -.04); grp.add(cm);
  }
  noseParts.push(addPart(grp, V(sd * .78, -1.35, -.78), E(0, sd * .55, sd * -.15), V(sd * 2.0, -5.4, -2.5), E(.8, sd * 1.2, 0), [.39, .52], G.NOSE));
});

// 7 spatial microphones (count documented; placement not published → schematic)
const micParts = [];
const micPos = [V(-5.0, 2.47, .0), V(-1.7, 2.47, .0), V(1.7, 2.47, .0), V(5.0, 2.47, .0), V(0, -.62, .26), V(-7.35, -.15, -3.6), V(7.35, -.15, -3.6)];
micPos.forEach((p, i) => {
  const grp = new THREE.Group();
  const port = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .12, 16), M.mic);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.13, .02, 6, 20), M.accent);
  const n = p.clone().normalize();
  if (i < 4) { /* top edge, faces up */ } else if (i === 4) { port.rotation.x = Math.PI / 2; ring.rotation.x = 0; }
  else { port.rotation.z = Math.PI / 2; ring.rotation.y = Math.PI / 2; }
  if (i < 4) ring.rotation.x = Math.PI / 2;
  grp.add(port, ring);
  const off = V(n.x * 3 + (i % 2 ? .6 : -.6), 3.8 + (i % 3) * .5, n.z * 2 + 1.5);
  micParts.push(addPart(grp, p, E(0, 0, 0), off, E(.4 * i, .3, 0), [.47 + i * .015, .6], G.MIC));
});

// Electronics (right arm): coprocessor board with SoC, 2 IMUs, flex antenna
const elecParts = [];
{
  const board = new THREE.Group();
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(.06, .78, 3.4), M.pcb); board.add(pcb);
  const soc = new THREE.Mesh(new THREE.BoxGeometry(.12, .5, .7), M.chip); soc.position.set(-.08, 0, .6); board.add(soc);
  const socMark = new THREE.Mesh(new THREE.BoxGeometry(.005, .18, .18), M.accent); socMark.position.set(-.145, .1, .75); board.add(socMark);
  [[-.9, .18], [-1.35, -.16]].forEach(([z, y]) => {
    const imu = new THREE.Mesh(new THREE.BoxGeometry(.1, .2, .2), M.chip); imu.position.set(-.07, y, z); board.add(imu);
  });
  const fpc = new THREE.Mesh(new THREE.BoxGeometry(.02, .3, 1.2), M.gold); fpc.position.set(.05, -.2, 1.9); board.add(fpc);
  elecParts.push(addPart(board, V(7.05, .02, -3.4), E(0, 0, 0), V(2.4, 5.0, -1.5), E(.3, -.9, .5), [.55, .7], G.ELEC));

  const ant = new THREE.Group();
  const a1 = new THREE.Mesh(new THREE.BoxGeometry(.015, .1, 4.6), M.gold); ant.add(a1);
  const a2 = a1.clone(); a2.position.y = -.22; ant.add(a2);
  elecParts.push(addPart(ant, V(7.05, .36, -6.9), E(0, 0, 0), V(3.0, 6.0, -2), E(-.3, -.6, .2), [.58, .72], G.ELEC));
}

// Power & audio: Li-ion battery (left arm), 2 force-cancelling speakers near the ears
const powerParts = [];
{
  const bat = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(.32, .62, 4.4), M.battery); bat.add(body);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(.06, .2, .3), M.gold); tab.position.set(0, .1, 2.3); bat.add(tab);
  const band = new THREE.Mesh(new THREE.BoxGeometry(.33, .63, .18), M.accent); band.position.z = -1.6; band.scale.set(1.02, 1.02, 1); bat.add(band);
  powerParts.push(addPart(bat, V(-7.05, .02, -5.6), E(0, 0, 0), V(-4.6, -4.8, -1), E(-.4, .8, -.4), [.65, .79], G.POWER));
}
[-1, 1].forEach(sd => {
  const sp = new THREE.Group();
  const can = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .22, 28), M.speaker);
  can.rotation.z = Math.PI / 2; sp.add(can);
  const grill = new THREE.Mesh(new THREE.CircleGeometry(.24, 24), M.accent);
  grill.rotation.y = -sd * Math.PI / 2; grill.position.x = -sd * .115; grill.material = M.mic; sp.add(grill);
  powerParts.push(addPart(sp, V(sd * 6.78, -.05, -10.6), E(0, 0, 0), V(sd * 4.8, -3.6, -1.6), E(0, sd * .9, .6), [.69, .81], G.POWER));
});

// Arm shells close over the electronics last; hinge-led arc (they swing in)
const armParts = [-1, 1].map(sd => addPart(makeArm(sd), V(0, 0, 0), E(0, 0, 0), V(sd * 8.5, 1.8, 3), E(.15, sd * -.75, sd * .12), WIN[G.ARMS], G.ARMS));

/* =====================================================================
   Capture visuals: RGB field of view (133° × 99°) + gaze rays (vergence)
   ===================================================================== */
const capture = new THREE.Group();
glasses.add(capture);
const fovMat = new THREE.LineBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0 });
const fovFillMat = new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
{
  const L = 13, hx = Math.tan(THREE.MathUtils.degToRad(133 / 2)) * L * .42, hy = Math.tan(THREE.MathUtils.degToRad(99 / 2)) * L * .42;
  // visual frustum scaled for legibility; angle ratios kept
  const o = V(0, 1.62, .7);
  const c = [V(-hx, hy, L), V(hx, hy, L), V(hx, -hy, L), V(-hx, -hy, L)].map(v => v.add(o));
  const pts = [];
  c.forEach(v => pts.push(o, v));
  for (let i = 0; i < 4; i++) pts.push(c[i], c[(i + 1) % 4]);
  capture.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), fovMat));
  const plane = new THREE.BufferGeometry().setFromPoints([c[0], c[1], c[2], c[0], c[2], c[3]]);
  capture.add(new THREE.Mesh(plane, fovFillMat));
}
const gazeMat = new THREE.LineDashedMaterial({ color: 0xc2457a, dashSize: .35, gapSize: .25, transparent: true, opacity: 0 });
const gazeTarget = V(0, -.6, 12);
{
  const pts = [V(-LENS_X, LENS_Y, -1.6), gazeTarget, V(LENS_X, LENS_Y, -1.6), gazeTarget];
  const gl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), gazeMat);
  gl.computeLineDistances();
  capture.add(gl);
}
const gazeDot = new THREE.Mesh(new THREE.SphereGeometry(.16, 16, 12), new THREE.MeshBasicMaterial({ color: 0xc2457a, transparent: true, opacity: 0 }));
gazeDot.position.copy(gazeTarget); capture.add(gazeDot);

/* =====================================================================
   Drone (generic quadcopter — illustrative, not a specific product)
   ===================================================================== */
const drone = new THREE.Group();
const props = [];
{
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRectShape(3.0, 4.2, 1.1), { depth: .9, bevelEnabled: true, bevelThickness: .2, bevelSize: .2, bevelSegments: 4 }), M.frame);
  body.rotation.x = -Math.PI / 2; body.position.y = -.45; drone.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, .06, .2), M.accent); top.position.set(0, .68, 1.6); drone.add(top);
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, 4.6, 12), M.frame);
    arm.rotation.z = Math.PI / 2; arm.rotation.y = Math.atan2(sz, sx) * -1;
    arm.position.set(sx * 1.6, 0, sz * 1.6); drone.add(arm);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .55, 24), M.housing);
    motor.position.set(sx * 3.2, .15, sz * 3.2); drone.add(motor);
    const led = new THREE.Mesh(new THREE.TorusGeometry(.44, .03, 6, 24), sz > 0 ? M.accent : M.ir);
    led.rotation.x = Math.PI / 2; led.position.set(sx * 3.2, -.12, sz * 3.2); drone.add(led);
    const prop = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(3.4, .04, .3), M.chip);
    prop.add(blade); const b2 = blade.clone(); b2.rotation.y = Math.PI / 2; prop.add(b2);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.75, 40), new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: .05, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; prop.add(disc);
    prop.position.set(sx * 3.2, .48, sz * 3.2); drone.add(prop); props.push(prop);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 1.2, 8), M.housing);
    leg.position.set(sx * .9, -1.2, sz * 1.1); drone.add(leg);
  });
  const gimbal = new THREE.Mesh(new THREE.SphereGeometry(.55, 24, 16), M.housing);
  gimbal.position.set(0, -.95, 1.9); drone.add(gimbal);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.3, 24), M.glass);
  lens.position.set(0, -.95, 2.46); drone.add(lens);
  const lring = new THREE.Mesh(new THREE.TorusGeometry(.34, .03, 6, 24), M.accent);
  lring.position.set(0, -.95, 2.47); drone.add(lring);
}
drone.scale.setScalar(.95);
scene.add(drone);

/* ---------- learned-policy node + data stream ---------- */
const policy = new THREE.Group();
const policyWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), new THREE.MeshBasicMaterial({ color: 0x8fd3ff, wireframe: true, transparent: true, opacity: 0 }));
const policyCore = new THREE.Mesh(new THREE.IcosahedronGeometry(.48, 2), new THREE.MeshStandardMaterial({ color: 0xa59bff, emissive: 0xa59bff, emissiveIntensity: 1.2, transparent: true, opacity: 0 }));
policy.add(policyWire, policyCore);
scene.add(policy);

const N = reduce ? 40 : 140;
const streamGeo = new THREE.BufferGeometry();
const streamPos = new Float32Array(N * 3);
streamGeo.setAttribute('position', new THREE.BufferAttribute(streamPos, 3));
const streamMat = new THREE.PointsMaterial({ color: 0x8fd3ff, size: .16, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
const stream = new THREE.Points(streamGeo, streamMat);
stream.frustumCulled = false;
scene.add(stream);
const streamCurve = new THREE.CatmullRomCurve3([V(), V(), V(), V(), V()]);

/* =====================================================================
   Timeline — keyframes anchored to sections (recomputed on resize)
   ===================================================================== */
const S = id => doc.getElementById(id);
const secs = { intro: S('intro'), hw: S('hardware'), cap: S('capture'), imi: S('imitation'), dr: S('drones'), vis: S('vision') };
let K = [];            // [{y, state}]
let vw = 1, vh = 1, mobile = false;

// state: g = glasses pose, d = drone pose, a = assembly, f = capture fx, s = stream, dim
function st(o) { return Object.assign({ a: 1, f: 0, s: 0, dim: 1, g: [0, 0, 0, 0, 0, 0, 1], d: [26, 6, -10, 0, -.6, 0, .9] }, o); }

function top(el) { let y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }

function buildKeyframes() {
  const m = mobile;
  const X = (d, mo) => (m ? mo : d);
  const hw0 = top(secs.hw), hw1 = hw0 + secs.hw.offsetHeight - vh;
  const c0 = top(secs.cap), c1 = c0 + secs.cap.offsetHeight - vh;
  const im = top(secs.imi) + secs.imi.offsetHeight / 2 - vh / 2;
  const d0 = top(secs.dr), d1 = d0 + secs.dr.offsetHeight - vh;
  const v0 = Math.min(top(secs.vis), doc.documentElement.scrollHeight - vh);

  const ab = top(doc.querySelector('.il-about'));
  const vis = { a: 1, s: .5, g: [X(-3.4, -2.3), X(3.0, 5.4), 0, .12, .55, 0, X(.56, .4)], d: [X(3.6, 2.4), X(3.3, 5.7), 0, .22, -.4, 0, X(.56, .4)] };
  K = [
    { y: 0,   s: st({ a: 0, g: [X(7.4, 0), X(-.3, 3.4), 0, .34, -.66, .05, X(.72, 0.65)] }) },
    { y: hw0, s: st({ a: 0, g: [X(5.2, 0), X(.1, 2.8), 0, .3, -.52, 0, X(.8, 0.65)] }) },
    { y: hw1, s: st({ a: 1, g: [X(5.0, 0), X(.2, 2.6), 0, .16, -.36, 0, X(.92, 0.75)] }) },
    { y: c0,  s: st({ a: 1, f: 1, g: [X(-5.6, 0), X(-.3, 4.2), -2, .12, .4, 0, X(.82, 0.65)] }) },
    { y: c1,  s: st({ a: 1, f: 1, g: [X(-5.6, 0), X(-.3, 4.2), -2, .1, .55, 0, X(.82, 0.65)] }) },
    { y: im,  s: st({ a: 1, f: 0, dim: .28, g: [X(6.5, 0), X(3.4, 6), -8, .1, -.9, 0, .6] }) },
    { y: d0,  s: st({ a: 1, s: 1, g: [X(-6.4, -2.2), X(2.4, 5.2), 0, .14, .8, 0, X(.6, 0.42)], d: [X(6.2, 2.6), X(2.4, 4.8), 0, .28, -.55, .04, X(.72, .4)] }) },
    { y: d1,  s: st({ a: 1, s: 1, g: [X(-6.4, -2.2), X(2.6, 5.2), 0, .14, .62, 0, X(.6, 0.42)], d: [X(6.2, 2.6), X(2.8, 5.0), 0, .22, -.25, .02, X(.72, .4)] }) },
    { y: Math.max(v0, d1 + 1), s: st(vis) },
    { y: Math.max(ab - vh * .55, v0 + 2), s: st(vis) },
    { y: Math.max(ab - vh * .05, v0 + 3), s: st(Object.assign({}, vis, { dim: 0 })) }
  ];
}

const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.min(1, Math.max(0, t));

function stateAt(y) {
  if (y <= K[0].y) return K[0].s;
  for (let i = 0; i < K.length - 1; i++) {
    const A = K[i], B = K[i + 1];
    if (y <= B.y) {
      const raw = clamp01((y - A.y) / Math.max(1, B.y - A.y));
      const t = reduce ? (raw < .5 ? 0 : 1) : smooth(raw);
      return {
        a: lerp(A.s.a, B.s.a, raw),                        // assembly follows scroll linearly
        f: lerp(A.s.f, B.s.f, t), s: lerp(A.s.s, B.s.s, t), dim: lerp(A.s.dim, B.s.dim, t),
        g: A.s.g.map((v, k) => lerp(v, B.s.g[k], t)),
        d: A.s.d.map((v, k) => lerp(v, B.s.d[k], t))
      };
    }
  }
  return K[K.length - 1].s;
}

/* =====================================================================
   Apply state
   ===================================================================== */
const qTmp = new THREE.Quaternion(), vTmp = new THREE.Vector3();
const easeIO = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function bez(p0, p1, p2, t, out) {             // quadratic Bézier
  const u = 1 - t;
  return out.set(
    u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z);
}

function applyAssembly(a) {
  for (const p of parts) {
    const t = easeIO(clamp01((a - p.win[0]) / (p.win[1] - p.win[0])));
    bez(p.ex.p, p.ctrl, p.final.p, t, p.obj.position);
    p.obj.quaternion.slerpQuaternions(p.ex.q, p.final.q, t);
    p.t = t;
  }
}

function setPose(obj, s, floatAmt, time, phase) {
  const bob = reduce ? 0 : Math.sin(time * .7 + phase) * .12 * floatAmt;
  const sway = reduce ? 0 : Math.sin(time * .45 + phase) * .025 * floatAmt;
  obj.position.set(s[0], s[1] + bob, s[2]);
  obj.rotation.set(s[3] + sway * .5, s[4] + sway, s[5]);
  obj.scale.setScalar(s[6]);
}

/* =====================================================================
   Callouts — HTML labels with SVG leader lines to projected 3D anchors
   ===================================================================== */
const callouts = [];
function callout(id, anchorFn, text, side, visFn) {
  const el = doc.createElement('div');
  el.className = 'co-label ' + (side < 0 ? 'l' : 'r');
  el.innerHTML = text;
  calloutBox.appendChild(el);
  const line = doc.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  const dot = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '3');
  calloutSvg.append(line, dot);
  callouts.push({ id, anchorFn, side, visFn, el, line, dot, o: 0 });
}
const wp = (obj, local = V(0, 0, 0)) => () => obj.localToWorld(vTmp.copy(local)).clone();
// visibility helper: the group whose assembly is "in progress / just landed"
let activeGroup = -1, A = 0, NA = 0, F = 0, SS = 0;   // A: 3D assembly, NA: narrative progress
const groupVis = g => () => (activeGroup === g ? 1 : 0);

callout('lens', wp(lensParts[1].obj, V(2.2, 1.2, 0)), '<b>Frame &amp; lenses</b><span>≈ 75 g · 8 sizes · foldable</span>', 1, groupVis(G.FRAME));
callout('cv', wp(cvParts[1].obj), '<b>CV cameras ×4</b><span>global shutter · 119° × 119°</span>', 1, groupVis(G.CV));
callout('cv2', wp(cvParts[0].obj), '<b>Stereo pair</b><span>front cameras → depth</span>', -1, groupVis(G.CV));
callout('rgb', wp(rgbPart.obj), '<b>RGB camera</b><span>12 MP · 133° × 99°</span>', -1, groupVis(G.RGB));
callout('et', wp(etParts[1].obj), '<b>Eye tracking ×2</b><span>IR · gaze up to 90 Hz</span>', 1, groupVis(G.ET));
callout('ir', wp(irParts[0].obj, V(-2.6, 1.0, 0)), '<b>IR LEDs</b><span>8 per eye</span>', -1, groupVis(G.ET));
callout('ppg', wp(noseParts[1].obj), '<b>PPG sensor</b><span>heart rate · nosepad</span>', 1, groupVis(G.NOSE));
callout('cm', wp(noseParts[0].obj), '<b>Contact mic</b><span>nosepad</span>', -1, groupVis(G.NOSE));
callout('mic', wp(micParts[3].obj), '<b>Spatial mics ×7</b><span>up to 48 kHz</span>', 1, groupVis(G.MIC));
callout('soc', wp(elecParts[0].obj, V(0, 0, .6)), '<b>Coprocessor</b><span>on-device tracking &amp; SLAM</span>', 1, groupVis(G.ELEC));
callout('imu', wp(elecParts[0].obj, V(0, 0, -1.1)), '<b>IMU ×2</b><span>gyro + accel · 800 Hz</span>', -1, groupVis(G.ELEC));
callout('bat', wp(powerParts[0].obj), '<b>Battery</b><span>Li-ion · 6–8 h</span>', -1, groupVis(G.POWER));
callout('spk', wp(powerParts[2].obj), '<b>Speakers ×2</b><span>force-cancelling</span>', 1, groupVis(G.POWER));
callout('gaze', () => capture.localToWorld(vTmp.copy(gazeTarget)).clone(), '<b>Gaze · vergence point</b><span>where attention lands</span>', 1, () => F * F * F);
callout('pol', () => policy.getWorldPosition(vTmp).clone().add(V(0, 1.3, 0)), '<b>Learned policy</b><span>model trained on demonstrations</span>', 1, () => (SS > .75 ? clamp01((SS - .75) * 4) : 0));

function project(v) {
  v.project(camera);
  return { x: (v.x * .5 + .5) * vw, y: (-v.y * .5 + .5) * vh, z: v.z };
}

function updateCallouts(hwVisible) {
  for (const c of callouts) {
    let target = c.visFn() * (c.id === 'gaze' || c.id === 'pol' ? 1 : hwVisible);
    c.o += (target - c.o) * (reduce ? 1 : .18);
    if (c.o < .01) { c.el.style.opacity = 0; c.line.style.opacity = 0; c.dot.style.opacity = 0; continue; }
    const p = project(c.anchorFn());
    const side = c.side = (p.x > vw * (mobile ? .5 : .7)) ? -1 : 1;
    c.el.classList.toggle('l', side < 0); c.el.classList.toggle('r', side > 0);
    const dx = (mobile ? 40 : 90) * side, dy = mobile ? -34 : -56;
    const ex = p.x + dx, ey = p.y + dy, hx = ex + (mobile ? 14 : 28) * side;
    c.line.setAttribute('points', `${p.x},${p.y} ${ex},${ey} ${hx},${ey}`);
    c.dot.setAttribute('cx', p.x); c.dot.setAttribute('cy', p.y);
    c.line.style.opacity = c.dot.style.opacity = c.o;
    c.el.style.opacity = c.o;
    // keep labels on screen: flip if the label would overflow, then clamp
    const w = c.w || (c.w = c.el.offsetWidth || 140);
    let sd = side, lx = hx;
    if (sd > 0 && hx + 8 + w > vw - 6) sd = -1;
    else if (sd < 0 && hx - 8 - w < 6) sd = 1;
    if (sd !== side) {
      const ex2 = p.x + (mobile ? 40 : 90) * sd; lx = ex2 + (mobile ? 14 : 28) * sd;
      c.line.setAttribute('points', `${p.x},${p.y} ${ex2},${ey} ${lx},${ey}`);
      c.el.classList.toggle('l', sd < 0); c.el.classList.toggle('r', sd > 0);
    }
    let x = sd > 0 ? lx + 8 : lx - 8 - w;
    x = Math.max(6, Math.min(vw - 6 - w, x));
    c.el.style.transform = `translate(${x}px, ${ey}px) translate(0, -50%)`;
  }
}

/* =====================================================================
   Narrative hooks: hardware steps & pipeline highlight (HTML)
   ===================================================================== */
const hwSteps = [...doc.querySelectorAll('[data-hw-step]')];
const capSteps = [...doc.querySelectorAll('[data-cap-step]')];
const capPanels = [...doc.querySelectorAll('.cap-p')];
const drSteps = [...doc.querySelectorAll('[data-dr-step]')];
const meter = doc.getElementById('hw-meter');
function stepIndex(a) {          // group most recently started
  let g = 0;
  for (let i = 0; i <= 8; i++) if (a >= WIN[i][0] + .02) g = i;
  return a >= .97 ? 9 : g;
}
function sectionProgress(el, y) {
  const t0 = top(el), span = Math.max(1, el.offsetHeight - vh);
  return clamp01((y - t0) / span);
}
let lastHw = -1, lastCap = -1, lastDr = -1;
function updateNarrative(y) {
  const idx = stepIndex(NA);
  if (idx !== lastHw) {
    hwSteps.forEach(s => s.classList.toggle('on', +s.dataset.hwStep === idx));
    lastHw = idx;
  }
  if (meter) meter.style.transform = `scaleX(${NA.toFixed(3)})`;
  const cp = sectionProgress(secs.cap, y);
  const ci = Math.min(capSteps.length - 1, Math.floor(cp * capSteps.length * .999));
  if (ci !== lastCap) { capSteps.forEach((s, i) => s.classList.toggle('on', i <= ci)); capSteps.forEach((s, i) => s.classList.toggle('now', i === ci)); capPanels.forEach((s, i) => s.classList.toggle('on', i === ci)); lastCap = ci; }
  const dp = sectionProgress(secs.dr, y);
  const di = Math.min(drSteps.length - 1, Math.floor(dp * drSteps.length * .999));
  if (di !== lastDr) { drSteps.forEach((s, i) => s.classList.toggle('on', i === di)); lastDr = di; }
}

/* =====================================================================
   Resize / loop
   ===================================================================== */
function resize() {
  vw = win.innerWidth; vh = win.innerHeight;
  callouts.forEach(c => { c.w = 0; });
  mobile = vw / vh < .9 || vw < 720;
  const dpr = Math.min(win.devicePixelRatio || 1, vw > 1600 ? 1.25 : 1.6);
  renderer.setPixelRatio(dpr);
  renderer.setSize(vw, vh, false);
  camera.aspect = vw / vh;
  // keep the assembled glasses (≈ 16 units wide) comfortably in frame on narrow screens
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const needW = mobile ? 17 : 30;
  const dist = Math.max(36, (needW / 2) / Math.tan(hfov / 2));
  camera.position.set(0, 1.4, dist);
  camera.lookAt(0, mobile ? 1.2 : 0, 0);
  camera.updateProjectionMatrix();
  calloutSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
  buildKeyframes();
}

let smoothY = win.scrollY, running = true, last = performance.now(), time = 0;
const stageCanvas = canvas;

function tick(now) {
  if (!running) return;
  const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
  const targetY = win.scrollY;
  smoothY = reduce ? targetY : smoothY + (targetY - smoothY) * (1 - Math.exp(-dt * 9));
  if (Math.abs(targetY - smoothY) < .3) smoothY = targetY;

  const s = stateAt(smoothY);
  NA = s.a; A = reduce ? 1 : s.a; F = s.f; SS = s.s;
  applyAssembly(A);
  const floatAmt = 1 - .6 * A;              // components drift a little while apart
  setPose(glasses, s.g, .6 + floatAmt, time, 0);
  setPose(drone, s.d, 1, time, 1.7);
  stageCanvas.style.opacity = s.dim.toFixed(3);

  // individual floating of separated parts (tiny, only while exploded)
  if (!reduce) for (let i = 0; i < parts.length; i++) {
    const p = parts[i]; const amt = (1 - p.t) * .18;
    if (amt > .001) p.obj.position.y += Math.sin(time * .9 + i * 1.3) * amt;
  }

  activeGroup = (NA > .02 && NA < .985) ? stepIndex(NA) : -1;
  const hwStart = top(secs.hw), hwEnd = hwStart + secs.hw.offsetHeight - vh;
  const hwVisible = smoothY > hwStart - vh * .2 && smoothY < hwEnd + vh * .1 ? 1 : 0;

  // capture fx
  fovMat.opacity = .55 * F; fovFillMat.opacity = .045 * F;
  gazeMat.opacity = .85 * F; gazeDot.material.opacity = F;
  capture.visible = F > .01;

  // drone props + policy + stream
  drone.visible = s.d[0] < 20;
  if (!reduce) props.forEach((p, i) => { p.rotation.y += dt * (24 + i); });
  const st = SS;
  policyWire.material.opacity = .55 * st; policyCore.material.opacity = st;
  policy.visible = stream.visible = st > .01;
  if (st > .01) {
    const gStart = rgbPart.obj.getWorldPosition(new THREE.Vector3());
    const dEnd = drone.localToWorld(new THREE.Vector3(0, -.95, 2.4));
    const mid = gStart.clone().lerp(dEnd, .5).add(V(0, mobile ? 1.2 : 2.2, 1.5));
    policy.position.copy(mid);
    if (!reduce) { policy.rotation.y += dt * .35; policy.rotation.x += dt * .12; }
    const pts = streamCurve.points;
    pts[0].copy(gStart); pts[1].copy(gStart.clone().lerp(mid, .5).add(V(0, .9, 0)));
    pts[2].copy(mid); pts[3].copy(mid.clone().lerp(dEnd, .5).add(V(0, .6, 0))); pts[4].copy(dEnd);
    streamCurve.updateArcLengths();
    const flow = reduce ? 0 : time * .09;
    for (let i = 0; i < N; i++) {
      const u = ((i / N) + flow) % 1;
      streamCurve.getPointAt(u, vTmp);
      const j = Math.sin(i * 12.9898) * .18;
      streamPos[i * 3] = vTmp.x + j; streamPos[i * 3 + 1] = vTmp.y + j * .6; streamPos[i * 3 + 2] = vTmp.z - j;
    }
    streamGeo.attributes.position.needsUpdate = true;
    streamMat.opacity = .85 * st;
  }

  renderer.render(scene, camera);
  updateCallouts(hwVisible);
  updateNarrative(smoothY);
  requestAnimationFrame(tick);
}

win.addEventListener('resize', resize, { passive: true });
if (mqReduce.addEventListener) mqReduce.addEventListener('change', e => { reduce = e.matches; });
doc.addEventListener('visibilitychange', () => {
  running = !doc.hidden;
  if (running) { last = performance.now(); requestAnimationFrame(tick); }
});
// layout can shift after fonts/images load — rebuild keyframes then
win.addEventListener('load', () => buildKeyframes());
if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => buildKeyframes());

resize();
doc.documentElement.classList.add('webgl-ready');
requestAnimationFrame(tick);
