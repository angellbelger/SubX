// Premium NxN speedcube renderer (Three.js).
// Rounded pieces, bevelled stickerless tiles, GAN-style raised circular centre caps,
// PBR materials with environment reflections, soft shadows, animated layer turns,
// orbit/zoom, drag-to-turn and scramble replay.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CubeModel, FACE_NORMALS, AXES, snapQuaternion } from './cubeModel.js';
import { parseAlg, parseMove, toNotation, tokenize } from './notation.js';

export const DEFAULT_COLORS = { U: '#f4f6fb', D: '#ffd400', F: '#00c853', B: '#1e63ff', R: '#ff1744', L: '#ff8a00' };
export const DEFAULT_APPEARANCE = { body: '#101218', finish: 'satin', caps: true, gap: 0.03, roundness: 0.14 };
export const DEFAULT_CAPS = {
  colorMode: 'face', color: '#ffffff', material: 'gloss',
  logo: { enabled: false, image: null, size: 0.72, x: 0, y: 0, rotation: 0, background: 'cap', bgColor: '#ffffff' },
  perFace: false, faces: {},
};

const CAP_FINISH = {
  gloss: { roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 },
  satin: { roughness: 0.38, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.3 },
  matte: { roughness: 0.72, metalness: 0, clearcoat: 0.05, clearcoatRoughness: 0.6 },
  metallic: { roughness: 0.26, metalness: 0.85, clearcoat: 0.6, clearcoatRoughness: 0.12 },
};

// decoded logo images, shared between all cube views
const imageCache = new Map();
function loadImage(src, onLoad) {
  if (!src) return null;
  let entry = imageCache.get(src);
  if (!entry) {
    entry = { img: new Image(), ready: false, waiters: [] };
    entry.img.onload = () => { entry.ready = true; entry.waiters.splice(0).forEach((f) => f()); };
    entry.img.src = src;
    imageCache.set(src, entry);
  }
  if (entry.ready) return entry.img;
  entry.waiters.push(onLoad);
  return null;
}

/** Resolved cap settings for one face (per-face overrides on top of the global ones) */
export function capFor(caps, face, faceColor) {
  const c = { ...DEFAULT_CAPS, ...(caps || {}) };
  const logo = { ...DEFAULT_CAPS.logo, ...(c.logo || {}) };
  const fo = (c.perFace && c.faces && c.faces[face]) || {};
  const color = fo.color || (c.colorMode === 'custom' ? c.color : faceColor);
  const image = fo.image || logo.image;
  const showLogo = c.perFace ? (fo.logo ?? logo.enabled) : logo.enabled;
  return { color, material: c.material, logo: { ...logo, ...(fo.size != null ? { size: fo.size } : {}), image, enabled: !!(showLogo && image) } };
}

/** Paint the printable top of a cap: background + logo clipped to the circle, aspect ratio preserved */
export function paintCap(ctx, size, cap, img) {
  const r = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath(); ctx.arc(r, r, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = cap.logo.enabled && cap.logo.background === 'custom' ? cap.logo.bgColor : cap.color;
  ctx.fillRect(0, 0, size, size);
  if (cap.logo.enabled && img) {
    const L = cap.logo;
    const box = size * L.size;
    const k = box / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const w = (img.naturalWidth || img.width) * k; const hgt = (img.naturalHeight || img.height) * k;
    ctx.translate(r + L.x * r, r + L.y * r);
    ctx.rotate(((L.rotation || 0) * Math.PI) / 180);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -w / 2, -hgt / 2, w, hgt);
  }
  ctx.restore();
}

// the logo on each centre is oriented so it reads upright from the default (white top, green front) view
const CAP_UP = { U: [0, 0, -1], D: [0, 0, 1], F: [0, 1, 0], B: [0, 1, 0], R: [0, 1, 0], L: [0, 1, 0] };

const FINISH = {
  satin: { roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.32, metalness: 0.0 },
  gloss: { roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.08, metalness: 0.0 },
  matte: { roughness: 0.75, clearcoat: 0.1, clearcoatRoughness: 0.6, metalness: 0.0 },
};

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function roundedSquareShape(size, radius) {
  const s = size / 2; const r = Math.min(radius, s);
  const shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s); shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r); shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s); shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r); shape.quadraticCurveTo(-s, -s, -s + r, -s);
  return shape;
}

export class Cube3D {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = {
      size: 3, colors: { ...DEFAULT_COLORS }, appearance: { ...DEFAULT_APPEARANCE }, caps: DEFAULT_CAPS,
      speed: 160, interactive: true, dragTurn: true, shadow: true, autoRotate: false, zoom: true,
      onMove: null, onSolved: null, ...opts,
    };
    this.queue = []; this.animating = null; this.history = [];
    this.needsRender = true; this.disposed = false;
    this.initScene();
    this.build(this.opts.size);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- scene
  initScene() {
    const { container } = this;
    const w = container.clientWidth || 400; const h = container.clientHeight || 400;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = this.opts.shadow;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.classList.add('cube-canvas');
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(30, w / h, 0.1, 200);
    this.scene.add(this.camera);

    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x1a1030, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(5, 9, 6); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -0.0005;
    scene.add(key); this.keyLight = key;
    const rim = new THREE.DirectionalLight(0x37e6ff, 1.3); rim.position.set(-7, 3, -6); scene.add(rim);
    const fill = new THREE.DirectionalLight(0xa66bff, 0.7); fill.position.set(-6, -2, 6); scene.add(fill);

    // shadow catcher + neon glow disc under the cube
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.38 }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; scene.add(this.floor);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(0,229,255,0.35)'); grd.addColorStop(0.45, 'rgba(124,77,255,0.14)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.glow.rotation.x = -Math.PI / 2; scene.add(this.glow);

    const controls = new OrbitControls(this.camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
    controls.rotateSpeed = 0.8; controls.enableZoom = this.opts.zoom; controls.autoRotate = this.opts.autoRotate; controls.autoRotateSpeed = 1.2;
    controls.addEventListener('change', () => { this.needsRender = true; });
    this.controls = controls;
    if (!this.opts.interactive) { controls.enabled = false; }

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    // keep drawing for a moment after creation / when it becomes visible, so frames presented
    // during an opening animation are never lost
    this.forceUntil = performance.now() + 2500;
    this.io = new IntersectionObserver(() => { this.forceUntil = performance.now() + 1000; this.needsRender = true; });
    this.io.observe(container);
    this.bindPointer();
  }

  resize() {
    const w = this.container.clientWidth; const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.needsRender = true;
  }

  // ---------------------------------------------------------------- build
  build(n) {
    if (this.root) { this.scene.remove(this.root); this.disposeGroup(this.root); }
    this.n = n; this.model = new CubeModel(n);
    this.queue = []; this.animating = null; this.history = [];
    const root = new THREE.Group(); this.root = root; this.scene.add(root);
    const { appearance } = this.opts;
    const pitch = 1; const piece = pitch - appearance.gap;
    const fin = FINISH[appearance.finish] || FINISH.satin;

    this.bodyMat = new THREE.MeshPhysicalMaterial({ color: appearance.body, roughness: 0.5, metalness: 0.05, clearcoat: 0.35, clearcoatRoughness: 0.4 });
    this.tileMats = {}; this.capRimMats = {}; this.capTopMats = {}; this.capCanvases = {};
    for (const f of Object.keys(DEFAULT_COLORS)) {
      const col = new THREE.Color(this.opts.colors[f]);
      this.tileMats[f] = new THREE.MeshPhysicalMaterial({ color: col, ...fin, envMapIntensity: 0.9 });
      this.capRimMats[f] = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, envMapIntensity: 1.1 });
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.capCanvases[f] = canvas;
      this.capTopMats[f] = new THREE.MeshPhysicalMaterial({ map: tex, envMapIntensity: 1.1 });
    }
    // the circular groove the cap sits in: darker than the body plastic
    this.grooveMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(appearance.body).multiplyScalar(0.35), roughness: 0.9 });

    const bodyGeo = new RoundedBoxGeometry(piece, piece, piece, 4, Math.min(0.16, piece * 0.17));
    const tileSize = piece * 0.88;
    const tileGeo = new THREE.ExtrudeGeometry(roundedSquareShape(tileSize - 0.06, appearance.roundness), {
      depth: 0.012, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.03, bevelSegments: 4, curveSegments: 10,
    });
    tileGeo.translate(0, 0, -0.012);
    // GAN 12 M style centre: a raised circular cap (≈74 % of the face) set into a groove in the
    // black centre piece. Rim = lathed profile with a rounded top edge; top = flat printable disc.
    const capR = piece * 0.37; const capH = 0.05; const er = 0.024;
    const rim = [new THREE.Vector2(capR - 0.006, -0.03), new THREE.Vector2(capR, -0.01)];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * (Math.PI / 2); rim.push(new THREE.Vector2(capR - er + Math.cos(a) * er, capH - er + Math.sin(a) * er)); }
    rim.push(new THREE.Vector2(capR - er - 0.002, capH));
    const capRimGeo = new THREE.LatheGeometry(rim, 96); capRimGeo.rotateX(Math.PI / 2);
    const capTopGeo = new THREE.CircleGeometry(capR - er + 0.001, 96);
    const grooveGeo = new THREE.RingGeometry(capR - 0.004, capR + 0.022, 96);
    this.geos = [bodyGeo, tileGeo, capRimGeo, capTopGeo, grooveGeo];
    const surf = piece / 2 + 0.006;

    this.meshes = new Map();
    for (const c of this.model.cubies) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, this.bodyMat); body.castShadow = true; body.receiveShadow = true; g.add(body);
      for (const f of c.stickers) {
        const nrm = FACE_NORMALS[f];
        const holder = new THREE.Group();
        holder.position.copy(nrm).multiplyScalar(surf);
        holder.up.set(...CAP_UP[f]);
        holder.lookAt(nrm.clone().multiplyScalar(10).add(holder.position));
        const data = { face: f, cubie: c.id };
        if (c.isCenter && appearance.caps) {
          // no square sticker: black plastic shows around the cap, like the GAN 12 M
          const groove = new THREE.Mesh(grooveGeo, this.grooveMat); groove.position.z = 0.0015; groove.userData = data; holder.add(groove);
          const capRim = new THREE.Mesh(capRimGeo, this.capRimMats[f]); capRim.castShadow = true; capRim.userData = data; holder.add(capRim);
          const capTop = new THREE.Mesh(capTopGeo, this.capTopMats[f]); capTop.position.z = capH; capTop.userData = data; holder.add(capTop);
        } else {
          const tile = new THREE.Mesh(tileGeo, this.tileMats[f]); tile.castShadow = false; tile.receiveShadow = true;
          tile.userData = data;
          holder.add(tile);
        }
        g.add(holder);
      }
      g.position.copy(c.pos); g.quaternion.copy(c.quat);
      g.userData.cubie = c.id;
      root.add(g); this.meshes.set(c.id, g);
    }
    // cube rests slightly above the floor
    const half = n / 2;
    this.floor.position.y = -half - 0.55; this.glow.position.y = -half - 0.54; this.glow.scale.setScalar(n * 2.6);
    this.keyLight.shadow.camera.left = -n * 1.5; this.keyLight.shadow.camera.right = n * 1.5;
    this.keyLight.shadow.camera.top = n * 1.5; this.keyLight.shadow.camera.bottom = -n * 1.5; this.keyLight.shadow.camera.updateProjectionMatrix();
    this.controls.minDistance = n * 2.2; this.controls.maxDistance = n * 8;
    this.updateCaps();
    this.setView('iso', false);
    this.needsRender = true;
  }

  /** Apply cap colour / material / logo settings in place (no geometry rebuild) */
  updateCaps(caps) {
    if (caps) this.opts.caps = caps;
    for (const f of Object.keys(DEFAULT_COLORS)) {
      const cap = capFor(this.opts.caps, f, this.opts.colors[f]);
      const finish = CAP_FINISH[cap.material] || CAP_FINISH.gloss;
      for (const m of [this.capRimMats[f], this.capTopMats[f]]) Object.assign(m, finish);
      this.capRimMats[f].color.set(cap.color);
      this.capTopMats[f].color.set('#ffffff'); // colour comes from the painted texture
      const img = cap.logo.enabled ? loadImage(cap.logo.image, () => { if (!this.disposed) this.updateCaps(); }) : null;
      paintCap(this.capCanvases[f].getContext('2d'), 512, cap, img);
      this.capTopMats[f].map.needsUpdate = true;
      this.capRimMats[f].needsUpdate = true; this.capTopMats[f].needsUpdate = true;
    }
    this.needsRender = true;
  }

  disposeGroup(group) { group.traverse((o) => { if (o.isMesh) { /* geometries are shared, disposed below */ } }); (this.geos || []).forEach((g) => g.dispose()); }

  // ---------------------------------------------------------------- appearance
  setColors(colors) {
    this.opts.colors = { ...this.opts.colors, ...colors };
    for (const f of Object.keys(this.tileMats)) {
      const col = new THREE.Color(this.opts.colors[f]);
      this.tileMats[f].color.copy(col);
    }
    this.updateCaps();
  }
  setAppearance(app) {
    const keep = this.model.cubies.map((c) => ({ pos: c.pos.clone(), quat: c.quat.clone() }));
    this.opts.appearance = { ...this.opts.appearance, ...app };
    this.build(this.n);
    this.model.cubies.forEach((c, i) => { c.pos.copy(keep[i].pos); c.quat.copy(keep[i].quat); });
    this.syncMeshes();
  }
  setSpeed(ms) { this.opts.speed = ms; }
  setAutoRotate(v) { this.controls.autoRotate = v; this.needsRender = true; }
  setSize(n) { if (n !== this.n) this.build(n); }

  setView(name, animate = true) {
    const d = this.n * 3.4 + 2.2;
    const views = {
      iso: [0.62, 0.55, 0.85], front: [0, 0.18, 1], top: [0.0001, 1, 0.12], back: [-0.62, 0.55, -0.85], bottom: [0.5, -0.75, 0.75], left: [-1, 0.3, 0.35], right: [1, 0.3, 0.35],
    };
    const v = new THREE.Vector3(...(views[name] || views.iso)).normalize().multiplyScalar(d);
    if (!animate) { this.camera.position.copy(v); this.camera.lookAt(0, 0, 0); this.controls.target.set(0, 0, 0); this.controls.update(); this.needsRender = true; return; }
    const from = this.camera.position.clone(); const t0 = performance.now(); const dur = 600;
    this.viewAnim = (t) => {
      const k = ease(Math.min(1, (t - t0) / dur));
      // slerp along a sphere for a nice arc
      const a = from.clone().normalize(); const b = v.clone().normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(a, b);
      const qk = new THREE.Quaternion().slerp(q, k);
      this.camera.position.copy(a.applyQuaternion(qk).multiplyScalar(from.length() + (v.length() - from.length()) * k));
      this.camera.lookAt(0, 0, 0);
      if (k >= 1) this.viewAnim = null;
      this.needsRender = true;
    };
  }

  // ---------------------------------------------------------------- moves
  syncMeshes() {
    for (const c of this.model.cubies) { const m = this.meshes.get(c.id); m.position.copy(c.pos); m.quaternion.copy(c.quat); }
    this.needsRender = true;
  }

  reset() { this.queue = []; this.animating = null; this.history = []; this.model.reset(); this.syncMeshes(); }

  /** Instantly show the state after an algorithm (from solved) */
  setState(alg) { this.queue = []; this.finishAnimation(); this.model.reset(); this.model.apply(alg); this.history = tokenize(alg); this.syncMeshes(); }

  applyInstant(alg) { for (const m of parseAlg(alg, this.n)) { this.model.turn(m); this.history.push(m.token); } this.syncMeshes(); }

  /** Queue animated moves. Returns a promise resolved when all are done. */
  animate(alg, { onStep } = {}) {
    const moves = typeof alg === 'string' ? parseAlg(alg, this.n) : alg;
    return new Promise((resolve) => {
      moves.forEach((m, i) => this.queue.push({ move: m, onStart: () => onStep && onStep(i, m) }));
      this.queue.push({ done: resolve });
    });
  }

  move(token) { const m = parseMove(token, this.n); if (m) this.animate([m]); return !!m; }

  /** Replay a scramble from solved with step callback */
  async replay(alg, onStep) {
    this.queue = []; this.finishAnimation(); this.model.reset(); this.history = []; this.syncMeshes();
    this.replaying = true;
    await new Promise((r) => setTimeout(r, 250));
    await this.animate(alg, { onStep });
    this.replaying = false;
  }

  stopReplay() { this.queue = this.queue.filter((q) => q.done); this.replaying = false; }

  startNext(now) {
    while (this.queue.length && this.queue[0].done) this.queue.shift().done();
    if (!this.queue.length) return;
    const { move, onStart } = this.queue.shift();
    if (onStart) onStart();
    const cubies = this.model.layer(move.axis, move.layers);
    const pivot = new THREE.Group(); this.root.add(pivot);
    for (const c of cubies) pivot.attach(this.meshes.get(c.id));
    const turns = Math.abs(move.quarter);
    const dur = this.opts.speed <= 0 ? 0 : this.opts.speed * (turns === 2 ? 1.45 : turns > 2 ? 1.8 : 1);
    this.animating = { move, cubies, pivot, start: now, dur, angle: (Math.PI / 2) * move.quarter };
  }

  finishAnimation() {
    const a = this.animating; if (!a) return;
    for (const c of a.cubies) this.root.attach(this.meshes.get(c.id));
    this.root.remove(a.pivot);
    this.model.turn(a.move); this.history.push(a.move.token);
    for (const c of a.cubies) { const m = this.meshes.get(c.id); m.position.copy(c.pos); m.quaternion.copy(c.quat); snapQuaternion(m.quaternion); }
    this.animating = null; this.needsRender = true;
    if (this.opts.onMove) this.opts.onMove(a.move, this);
    if (!this.replaying && this.opts.onSolved && this.model.isSolved() && this.history.length > 1) this.opts.onSolved();
  }

  // ---------------------------------------------------------------- pointer: drag-to-turn
  bindPointer() {
    const el = this.renderer.domElement; const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    let drag = null;
    const toNdc = (e) => { const r = el.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
    el.addEventListener('pointerdown', (e) => {
      if (!this.opts.dragTurn || !this.opts.interactive || e.button !== 0 || e.shiftKey) return;
      toNdc(e); ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.root.children, true).find((h) => h.object.userData.face);
      if (!hit) return;
      const nrm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      // snap to the closest world axis
      const axes = ['x', 'y', 'z']; let best = 'x';
      for (const a of axes) if (Math.abs(nrm[a]) > Math.abs(nrm[best])) best = a;
      const normal = new THREE.Vector3(); normal[best] = Math.sign(nrm[best]);
      const cubieId = hit.object.userData.cubie;
      drag = { x: e.clientX, y: e.clientY, point: hit.point.clone(), normal, cubie: this.model.cubies[cubieId], done: false };
      this.controls.enabled = false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.done) return;
      const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) < 12) return;
      drag.done = true;
      const screen = (v) => { const p = v.clone().project(this.camera); return new THREE.Vector2(p.x, -p.y); };
      const p0 = screen(drag.point);
      let bestAxis = null; let bestDot = 0; let bestSign = 1;
      for (const a of ['x', 'y', 'z']) {
        if (Math.abs(drag.normal[a]) > 0.5) continue;
        const dir = new THREE.Vector3(); dir[a] = 1;
        const sp = screen(drag.point.clone().add(dir)).sub(p0).normalize();
        const d = sp.dot(new THREE.Vector2(dx, dy).normalize());
        if (Math.abs(d) > Math.abs(bestDot)) { bestDot = d; bestAxis = a; bestSign = Math.sign(d); }
      }
      if (!bestAxis) return;
      const dragDir = new THREE.Vector3(); dragDir[bestAxis] = bestSign;
      const rotAxis = new THREE.Vector3().crossVectors(drag.normal, dragDir);
      let ax = 'x'; for (const a of ['y', 'z']) if (Math.abs(rotAxis[a]) > Math.abs(rotAxis[ax])) ax = a;
      // angular velocity direction: k × p must point along dragDir
      const k = AXES[ax].clone();
      const v = new THREE.Vector3().crossVectors(k, drag.point);
      const quarter = v.dot(dragDir) > 0 ? 1 : -1;
      const coord = Math.round(drag.cubie.pos[ax] * 2) / 2;
      const token = toNotation(ax, coord, quarter, this.n);
      this.animate([{ axis: ax, layers: [coord], quarter, token }]);
    });
    const end = (e) => { if (drag) { drag = null; this.controls.enabled = this.opts.interactive; try { el.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  // ---------------------------------------------------------------- loop
  loop(now) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.paused) return;
    if (this.viewAnim) this.viewAnim(now);
    if (!this.animating && this.queue.length) this.startNext(now);
    const a = this.animating;
    if (a) {
      const k = a.dur ? Math.min(1, (now - a.start) / a.dur) : 1;
      a.pivot.quaternion.setFromAxisAngle(AXES[a.move.axis], a.angle * ease(k));
      this.needsRender = true;
      if (k >= 1) { this.finishAnimation(); if (this.queue.length) this.startNext(now); }
    }
    if (this.controls.update()) this.needsRender = true;
    if (this.controls.autoRotate) this.needsRender = true;
    if (this.needsRender || now < this.forceUntil) { this.renderer.render(this.scene, this.camera); this.needsRender = false; }
  }

  setPaused(p) { this.paused = p; if (!p) this.needsRender = true; }

  snapshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); this.controls.dispose();
    (this.geos || []).forEach((g) => g.dispose());
    Object.values(this.capTopMats || {}).forEach((m) => m.map && m.map.dispose());
    this.renderer.dispose(); try { this.renderer.forceContextLoss(); } catch (_) { /* ignore */ } this.renderer.domElement.remove();
  }
}
