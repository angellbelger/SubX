// Timer state machine, independent of the DOM so it can be unit tested.
// All timestamps come from the input event's high-resolution timeStamp
// (same clock as performance.now()), not from when JS gets around to handling it.
//
// States: idle → (inspecting) → holding → ready → running → stopped → idle
export const STATE = {
  IDLE: 'idle', INSPECTING: 'inspecting', HOLDING: 'holding', READY: 'ready', RUNNING: 'running', STOPPED: 'stopped',
};

export class TimerMachine {
  constructor(opts = {}) {
    // startMode (inspection off only): 'instant' = starts on the key press, 'hold' = hold until ready, start on release
    this.opts = { inspection: false, inspectionMs: 15000, holdMs: 300, startMode: 'instant', ...opts };
    this.listeners = new Set();
    this.reset();
  }

  configure(opts) { Object.assign(this.opts, opts); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn({ type, state: this.state, ...data }); }

  reset() {
    this.state = STATE.IDLE;
    this.inspectStart = null;
    this.holdStart = null;
    this.startTime = null;
    this.stopTime = null;
    this.inspectionPenalty = 0;
    this.inspectionElapsed = 0;
    this.wasInspecting = false;
  }

  set(state, data) { const prev = this.state; this.state = state; this.emit('state', { prev, ...data }); }

  /** Inspection penalty for elapsed ms (WCA A3d1: >15s → +2, >17s → DNF) */
  inspectionPenaltyFor(elapsed) {
    const lim = this.opts.inspectionMs;
    if (elapsed <= lim) return 0;
    if (elapsed <= lim + 2000) return 2000;
    return -1;
  }

  /** Start key pressed (space / touch down) */
  press(t) {
    switch (this.state) {
      case STATE.IDLE:
        if (this.opts.inspection) { this.pendingInspect = true; return; }
        if (this.opts.startMode === 'instant') { this.startTime = t; this.set(STATE.RUNNING); return; }
        this.holdStart = t; this.set(STATE.HOLDING); return;
      case STATE.INSPECTING:
        this.holdStart = t; this.wasInspecting = true; this.set(STATE.HOLDING); return;
      case STATE.RUNNING:
        this.stop(t); return;
      default:
    }
  }

  /** Any non-start key pressed (stops a running timer) */
  anyKey(t) { if (this.state === STATE.RUNNING) this.stop(t); }

  release(t) {
    switch (this.state) {
      case STATE.IDLE:
        if (this.pendingInspect) { this.pendingInspect = false; this.inspectStart = t; this.set(STATE.INSPECTING); }
        return;
      case STATE.HOLDING:
        // released too early: back to idle / inspection
        this.holdStart = null;
        this.set(this.wasInspecting ? STATE.INSPECTING : STATE.IDLE);
        return;
      case STATE.READY:
        if (this.wasInspecting) {
          this.inspectionElapsed = t - this.inspectStart;
          this.inspectionPenalty = this.inspectionPenaltyFor(this.inspectionElapsed);
        }
        this.startTime = t; this.set(STATE.RUNNING); return;
      case STATE.STOPPED:
        this.reset(); this.set(STATE.IDLE); return;
      default:
    }
  }

  stop(t) {
    this.stopTime = t;
    const time = Math.max(0, Math.round(this.stopTime - this.startTime));
    this.set(STATE.STOPPED);
    this.emit('solve', { time, inspectionMs: this.wasInspecting ? Math.round(this.inspectionElapsed) : null, penalty: this.inspectionPenalty });
  }

  /** Called every animation frame */
  tick(t) {
    if (this.state === STATE.HOLDING && this.holdStart != null && t - this.holdStart >= this.opts.holdMs) this.set(STATE.READY);
    if (this.state === STATE.INSPECTING || (this.wasInspecting && (this.state === STATE.HOLDING || this.state === STATE.READY))) {
      const el = t - this.inspectStart;
      this.inspectionElapsed = el;
    }
  }

  cancel() { const was = this.state; this.reset(); this.set(STATE.IDLE, { cancelled: was }); }

  elapsed(t) {
    if (this.state === STATE.RUNNING) return t - this.startTime;
    if (this.state === STATE.STOPPED) return this.stopTime - this.startTime;
    return 0;
  }
  inspectionRemaining(t) { return this.opts.inspectionMs - (t - this.inspectStart); }
}
