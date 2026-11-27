// One component that shows any WCA puzzle: the custom premium Cube3D for NxN events,
// cubing.js TwistyPlayer for Clock / Megaminx / Pyraminx / Skewb / Square-1.
import { Cube3D } from './cube3d.js';
import { PuzzleView, TWISTY_PUZZLES } from './puzzleView.js';
import { getEvent } from '../core/events.js';

let glOk = null;
function webglAvailable() {
  if (glOk != null) return glOk;
  try { const c = document.createElement('canvas'); glOk = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) { glOk = false; }
  return glOk;
}

export class PuzzleDisplay {
  constructor(container, { eventId = '333', settings = {}, interactive = true, onMove, onSolved } = {}) {
    this.container = container; this.settings = settings; this.interactive = interactive; this.onMove = onMove; this.onSolved = onSolved;
    this.view = null; this.kind = null; this.eventId = null;
    this.setEvent(eventId);
  }

  setEvent(eventId) {
    const ev = getEvent(eventId);
    const kind = ev.cube ? 'cube' : 'twisty';
    if (this.eventId === eventId && this.view) return;
    this.eventId = eventId;
    if (kind === 'cube') {
      if (this.kind === 'cube') { this.view.setSize(ev.cube); return; }
      this.disposeView();
      const s = this.settings;
      if (!webglAvailable()) { this.showFallback(); return; }
      this.view = new Cube3D(this.container, {
        size: ev.cube, colors: s.cubeColors, appearance: s.cubeAppearance, caps: s.centerCaps, speed: s.cubeSpeed ?? 160,
        interactive: this.interactive, dragTurn: s.dragTurn !== false, autoRotate: !!s.autoRotate, onMove: this.onMove, onSolved: this.onSolved,
      });
      if (s.defaultView) this.view.setView(s.defaultView, false);
    } else {
      if (this.kind === 'twisty') { this.view.setPuzzle(TWISTY_PUZZLES[eventId]); return; }
      this.disposeView();
      this.view = new PuzzleView(this.container, { puzzle: TWISTY_PUZZLES[eventId], visualization: this.settings.twistyViz || '3D' });
    }
    this.kind = kind;
  }

  showFallback() {
    this.kind = 'none';
    this.view = { setState() {}, replay() {}, setPaused() {}, setSize() {}, setView() {}, dispose: () => { fb.remove(); } };
    const fb = document.createElement('div');
    fb.className = 'empty'; fb.innerHTML = '<div><b>3D view unavailable</b><br>WebGL could not start on this computer (graphics driver or hardware acceleration disabled).</div>';
    this.container.append(fb);
  }

  disposeView() { if (this.view) this.view.dispose(); this.view = null; this.kind = null; }

  setScramble(scramble) {
    if (!this.view) return;
    // MBLD: show first cube's scramble
    const s = String(scramble || '').split('\n').filter(Boolean);
    const alg = getEvent(this.eventId).id === '333mbf' ? (s[0] || '').replace(/^\d+\)\s*/, '') : scramble;
    this.view.setState(alg || '');
  }

  replay(scramble, onStep) {
    if (!this.view) return null;
    if (this.kind === 'cube') return this.view.replay(scramble, onStep);
    return this.view.replay(scramble, (this.settings.cubeSpeed ? 160 / this.settings.cubeSpeed : 1));
  }

  updateCaps(caps) { if (this.view && this.view.updateCaps) this.view.updateCaps(caps); }
  isCube() { return this.kind === 'cube' && !!this.view && !!this.view.model; }
  setPaused(p) { this.view && this.view.setPaused && this.view.setPaused(p); }
  dispose() { this.disposeView(); }
}
