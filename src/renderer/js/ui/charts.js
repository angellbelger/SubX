// Lightweight canvas chart engine: line / scatter / bar / area / step / band series,
// one y-axis, recessive grid, crosshair + tooltip, legend toggling, brush-to-zoom.
import { h, esc } from './dom.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const PALETTE = () => ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6'].map(css);

function niceStep(range, target) {
  const raw = range / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}
export function niceTicks(min, max, count = 5) {
  if (min === max) { min -= 1; max += 1; }
  const step = niceStep(max - min, count);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}

const tooltipEl = () => document.getElementById('tooltip');
export function showTooltip(html, x, y) {
  const t = tooltipEl(); t.innerHTML = html; t.hidden = false;
  const w = t.offsetWidth; const hh = t.offsetHeight;
  let left = x + 16; let top = y + 16;
  if (left + w > window.innerWidth - 8) left = x - w - 16;
  if (top + hh > window.innerHeight - 8) top = y - hh - 16;
  t.style.left = `${Math.max(8, left)}px`; t.style.top = `${Math.max(8, top)}px`;
}
export function hideTooltip() { const t = tooltipEl(); if (t) t.hidden = true; }

export class Chart {
  constructor(container, cfg) {
    this.container = container; this.cfg = { padding: [14, 16, 28, 52], grid: true, legend: false, hover: 'x', ...cfg };
    this.hidden = new Set();
    this.wrap = h('div', { class: 'chart' });
    this.canvas = h('canvas'); this.wrap.append(this.canvas);
    container.append(this.wrap);
    this.ctx = this.canvas.getContext('2d');
    this.view = null; // zoomed x range
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(this.wrap);
    this.bind();
    this.draw();
  }

  update(cfg) { Object.assign(this.cfg, cfg); this.view = cfg.keepZoom ? this.view : null; this.draw(); }
  toggleSeries(name) { if (this.hidden.has(name)) this.hidden.delete(name); else this.hidden.add(name); this.draw(); }
  series() { return (this.cfg.series || []).filter((s) => !this.hidden.has(s.name)); }

  extent() {
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const s of this.series()) {
      for (const p of s.data) {
        if (p == null) continue;
        if (p.x < xmin) xmin = p.x; if (p.x > xmax) xmax = p.x;
        const ys = s.type === 'band' ? [p.y0, p.y1] : [p.y];
        for (const y of ys) if (y != null && Number.isFinite(y)) {
          if (this.view && (p.x < this.view[0] || p.x > this.view[1])) continue;
          if (y < ymin) ymin = y; if (y > ymax) ymax = y;
        }
      }
    }
    if (this.cfg.xMin != null) xmin = this.cfg.xMin; if (this.cfg.xMax != null) xmax = this.cfg.xMax;
    if (this.view) [xmin, xmax] = this.view;
    if (this.cfg.yMin != null) ymin = this.cfg.yMin; if (this.cfg.yMax != null) ymax = this.cfg.yMax;
    if (this.cfg.yZero) ymin = Math.min(0, ymin);
    for (const hl of this.cfg.hlines || []) { if (hl.y < ymin) ymin = hl.y; if (hl.y > ymax) ymax = hl.y; }
    if (!Number.isFinite(xmin)) { xmin = 0; xmax = 1; }
    if (!Number.isFinite(ymin)) { ymin = 0; ymax = 1; }
    if (xmin === xmax) { xmin -= 1; xmax += 1; }
    const pad = (ymax - ymin) * 0.08 || 1;
    if (!this.cfg.yZero && this.cfg.yMin == null) ymin -= pad;
    if (this.cfg.yMax == null) ymax += pad;
    if (this.cfg.cat) { xmin -= 0.5; xmax += 0.5; }
    return { xmin, xmax, ymin, ymax };
  }

  draw() {
    const { canvas, ctx, cfg } = this;
    const W = this.wrap.clientWidth; const H = this.wrap.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const series = this.series();
    const [pt, pr, pb, pl] = cfg.padding;
    const e = this.extent();
    const yt = niceTicks(e.ymin, e.ymax, Math.max(3, Math.floor((H - pt - pb) / 46)));
    ctx.font = '11px "JetBrains Mono", monospace';
    const yfmt = cfg.yFormat || ((v) => String(+v.toFixed(2)));
    const labelW = Math.max(...yt.map((v) => ctx.measureText(yfmt(v)).width), 10);
    const left = Math.max(pl, labelW + 16);
    const plot = { x: left, y: pt, w: W - left - pr, h: H - pt - pb };
    this.plot = plot; this.e = e;
    const sx = (x) => plot.x + ((x - e.xmin) / (e.xmax - e.xmin)) * plot.w;
    const sy = (y) => plot.y + plot.h - ((y - e.ymin) / (e.ymax - e.ymin)) * plot.h;
    this.sx = sx; this.sy = sy;
    const textCol = css('--text-3'); const gridCol = 'rgba(140,170,255,0.08)';

    // grid + y labels
    ctx.fillStyle = textCol; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yt) {
      const y = sy(v); if (y < plot.y - 1 || y > plot.y + plot.h + 1) continue;
      if (cfg.grid) { ctx.strokeStyle = gridCol; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(plot.x, Math.round(y) + 0.5); ctx.lineTo(plot.x + plot.w, Math.round(y) + 0.5); ctx.stroke(); }
      ctx.fillText(yfmt(v), plot.x - 8, y);
    }
    // x labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const xfmt = cfg.xFormat || ((v) => String(Math.round(v)));
    if (cfg.cat) {
      const cats = cfg.categories || []; const every = Math.max(1, Math.ceil(cats.length / Math.max(1, plot.w / 64)));
      cats.forEach((c, i) => { if (i % every === 0 && i >= e.xmin && i <= e.xmax) ctx.fillText(c, sx(i), plot.y + plot.h + 8); });
    } else {
      let xt;
      if (cfg.xTicks) xt = cfg.xTicks(e.xmin, e.xmax, plot.w);
      else xt = niceTicks(e.xmin, e.xmax, Math.max(2, Math.floor(plot.w / 90)));
      for (const v of xt) { const x = sx(v); if (x < plot.x - 2 || x > plot.x + plot.w + 2) continue; ctx.fillText(xfmt(v), x, plot.y + plot.h + 8); }
    }
    ctx.strokeStyle = 'rgba(140,170,255,0.18)'; ctx.beginPath(); ctx.moveTo(plot.x, plot.y + plot.h + 0.5); ctx.lineTo(plot.x + plot.w, plot.y + plot.h + 0.5); ctx.stroke();

    ctx.save(); ctx.beginPath(); ctx.rect(plot.x - 6, plot.y - 6, plot.w + 12, plot.h + 12); ctx.clip();
    for (const hl of cfg.hlines || []) {
      const y = sy(hl.y); ctx.strokeStyle = hl.color || 'rgba(255,255,255,.35)'; ctx.setLineDash(hl.dash || [4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(plot.x, y); ctx.lineTo(plot.x + plot.w, y); ctx.stroke(); ctx.setLineDash([]);
      if (hl.label) { ctx.fillStyle = hl.color || css('--text-2'); ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.font = '11px Inter'; ctx.fillText(hl.label, plot.x + plot.w - 4, y - 3); ctx.font = '11px "JetBrains Mono", monospace'; }
    }
    for (const s of series) this.drawSeries(s, sx, sy, plot, e);
    ctx.restore();

    // brush selection overlay
    if (this.brush) {
      const a = Math.min(this.brush.a, this.brush.b); const b = Math.max(this.brush.a, this.brush.b);
      ctx.fillStyle = 'rgba(0,229,255,0.08)'; ctx.fillRect(a, plot.y, b - a, plot.h);
      ctx.strokeStyle = 'rgba(0,229,255,0.5)'; ctx.strokeRect(a + 0.5, plot.y + 0.5, b - a, plot.h);
    }
    // crosshair
    if (this.hoverX != null && cfg.hover === 'x') {
      ctx.strokeStyle = 'rgba(232,238,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(this.hoverX + 0.5, plot.y); ctx.lineTo(this.hoverX + 0.5, plot.y + plot.h); ctx.stroke();
      for (const s of series) {
        if (s.type === 'bar' || s.type === 'band' || s.noHover) continue;
        const p = this.nearestInSeries(s, this.hoverDataX);
        if (!p || p.y == null || !Number.isFinite(p.y)) continue;
        ctx.fillStyle = s.color; ctx.strokeStyle = css('--surface-solid') || '#0e1322'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    if (this.hoverPoint && cfg.hover === 'point') {
      const { p, s } = this.hoverPoint;
      ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 6, 0, Math.PI * 2); ctx.stroke();
    }
  }

  drawSeries(s, sx, sy, plot, e) {
    const ctx = this.ctx; const glow = s.glow !== false && this.cfg.glow !== false;
    const pts = s.data.filter((p) => p && p.x >= e.xmin - 1e-9 && p.x <= e.xmax + 1e-9);
    if (s.type === 'scatter') {
      const n = pts.length; const r = s.radius ?? (n > 2000 ? 1.4 : n > 600 ? 2 : n > 150 ? 2.6 : 3.4);
      for (const p of pts) {
        if (p.y == null || !Number.isFinite(p.y)) continue;
        ctx.fillStyle = p.color || s.color; ctx.globalAlpha = s.alpha ?? 0.55;
        ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), p.r || r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (s.type === 'bar') {
      const cat = this.cfg.cat; const n = Math.max(1, pts.length);
      const unit = cat ? plot.w / (e.xmax - e.xmin) : (s.barUnit ? (plot.w / (e.xmax - e.xmin)) * s.barUnit : plot.w / n);
      const bw = Math.max(1, unit - Math.min(6, unit * 0.25));
      const y0 = sy(s.base ?? Math.max(e.ymin, Math.min(0, e.ymax)));
      for (const p of pts) {
        if (p.y == null) continue;
        const x = sx(p.x) - bw / 2; const y = sy(p.y);
        ctx.fillStyle = p.color || s.color;
        const top = Math.min(y, y0); const hgt = Math.max(1, Math.abs(y0 - y));
        const rad = Math.min(4, bw / 2, hgt);
        ctx.beginPath();
        if (y <= y0) { ctx.roundRect(x, top, bw, hgt, [rad, rad, 0, 0]); } else { ctx.roundRect(x, top, bw, hgt, [0, 0, rad, rad]); }
        ctx.fill();
      }
      return;
    }
    if (s.type === 'band') {
      ctx.fillStyle = s.color; ctx.globalAlpha = s.alpha ?? 0.15; ctx.beginPath();
      const ok = pts.filter((p) => p.y0 != null && p.y1 != null && Number.isFinite(p.y0) && Number.isFinite(p.y1));
      ok.forEach((p, i) => (i ? ctx.lineTo(sx(p.x), sy(p.y1)) : ctx.moveTo(sx(p.x), sy(p.y1))));
      [...ok].reverse().forEach((p) => ctx.lineTo(sx(p.x), sy(p.y0)));
      ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      return;
    }
    // line / area / step — break on gaps (null / Infinity)
    const segs = []; let cur = [];
    for (const p of pts) { if (p.y == null || !Number.isFinite(p.y)) { if (cur.length) segs.push(cur); cur = []; } else cur.push(p); }
    if (cur.length) segs.push(cur);
    ctx.lineWidth = s.width || 2; ctx.strokeStyle = s.color; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (s.dash) ctx.setLineDash(s.dash);
    const smooth = s.smooth ?? (this.cfg.smooth && pts.length < 400);
    for (const seg of segs) {
      const path = new Path2D();
      seg.forEach((p, i) => {
        const x = sx(p.x); const y = sy(p.y);
        if (!i) { path.moveTo(x, y); return; }
        const prev = seg[i - 1]; const px = sx(prev.x); const py = sy(prev.y);
        if (s.type === 'step') { path.lineTo(x, py); path.lineTo(x, y); } else if (smooth) { const mx = (px + x) / 2; path.bezierCurveTo(mx, py, mx, y, x, y); } else path.lineTo(x, y);
      });
      if (s.type === 'step' && s.extend) { const last = seg[seg.length - 1]; path.lineTo(plot.x + plot.w, sy(last.y)); }
      if (s.type === 'area' || s.fill) {
        const fill = new Path2D(path); const last = seg[seg.length - 1];
        fill.lineTo(s.type === 'step' && s.extend ? plot.x + plot.w : sx(last.x), plot.y + plot.h); fill.lineTo(sx(seg[0].x), plot.y + plot.h); fill.closePath();
        const g = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h); g.addColorStop(0, hexA(s.color, 0.28)); g.addColorStop(1, hexA(s.color, 0));
        ctx.fillStyle = g; ctx.fill(fill);
      }
      if (glow) { ctx.save(); ctx.shadowColor = s.color; ctx.shadowBlur = 10; ctx.stroke(path); ctx.restore(); } else ctx.stroke(path);
      if (s.markers) for (const p of seg) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), s.markerSize || 4, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.setLineDash([]);
  }

  nearestInSeries(s, x) {
    let best = null; let bd = Infinity;
    for (const p of s.data) { if (!p) continue; const d = Math.abs(p.x - x); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  bind() {
    const c = this.canvas;
    const toData = (px) => this.e.xmin + ((px - this.plot.x) / this.plot.w) * (this.e.xmax - this.e.xmin);
    c.addEventListener('mousemove', (ev) => {
      if (!this.plot) return;
      const r = c.getBoundingClientRect(); const mx = ev.clientX - r.left; const my = ev.clientY - r.top;
      if (this.brush) { this.brush.b = Math.max(this.plot.x, Math.min(this.plot.x + this.plot.w, mx)); this.draw(); return; }
      if (mx < this.plot.x || mx > this.plot.x + this.plot.w || my < this.plot.y - 4 || my > this.plot.y + this.plot.h + 4) { this.clearHover(); return; }
      const series = this.series();
      if (this.cfg.hover === 'point' || this.cfg.cat) {
        let best = null; let bd = 24 ** 2;
        for (const s of series) for (const p of s.data) {
          if (!p || p.y == null || !Number.isFinite(p.y)) continue;
          const dx = this.sx(p.x) - mx; const dy = s.type === 'bar' ? 0 : this.sy(p.y) - my; const d = dx * dx + dy * dy;
          if (s.type === 'bar' && Math.abs(dx) > this.plot.w / Math.max(1, s.data.length) / 1.6 + 2) continue;
          if (d < bd) { bd = d; best = { p, s }; }
        }
        this.hoverPoint = best; this.draw();
        if (best && this.cfg.tooltip) showTooltip(this.cfg.tooltip(best.p, best.s), ev.clientX, ev.clientY); else hideTooltip();
        return;
      }
      const dx = toData(mx);
      this.hoverX = mx; this.hoverDataX = dx; this.draw();
      if (this.cfg.tooltip) {
        const rows = series.filter((s) => !s.noHover).map((s) => ({ s, p: s.type === 'band' ? null : this.nearestInSeries(s, dx) })).filter((r) => r.p);
        const html = this.cfg.tooltip(dx, rows);
        if (html) showTooltip(html, ev.clientX, ev.clientY); else hideTooltip();
      }
    });
    c.addEventListener('mouseleave', () => this.clearHover());
    c.addEventListener('mousedown', (ev) => {
      if (!this.cfg.brush || ev.button !== 0 || !this.plot) return;
      const r = c.getBoundingClientRect(); const mx = ev.clientX - r.left;
      if (mx < this.plot.x || mx > this.plot.x + this.plot.w) return;
      this.brush = { a: mx, b: mx };
      const up = () => {
        window.removeEventListener('mouseup', up);
        const b = this.brush; this.brush = null;
        if (b && Math.abs(b.b - b.a) > 8) {
          const x0 = toData(Math.min(b.a, b.b)); const x1 = toData(Math.max(b.a, b.b));
          this.view = [x0, x1]; this.cfg.onZoom && this.cfg.onZoom(this.view);
        }
        this.draw();
      };
      window.addEventListener('mouseup', up);
    });
    c.addEventListener('dblclick', () => { this.view = null; this.cfg.onZoom && this.cfg.onZoom(null); this.draw(); });
    c.addEventListener('click', (ev) => {
      if (!this.cfg.onClick) return;
      if (this.hoverPoint) this.cfg.onClick(this.hoverPoint.p, ev);
      else if (this.hoverDataX != null) this.cfg.onClick({ x: this.hoverDataX }, ev);
    });
  }

  clearHover() { this.hoverX = null; this.hoverPoint = null; hideTooltip(); this.draw(); }
  resetZoom() { this.view = null; this.draw(); }
  destroy() { this.ro.disconnect(); this.wrap.remove(); hideTooltip(); }
}

export function hexA(hex, a) {
  if (!hex || hex[0] !== '#') return hex;
  const n = parseInt(hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function legend(chart, items) {
  const el = h('div', { class: 'legend' });
  for (const it of items) {
    const span = h('span', { title: 'Click to show / hide', onclick: () => { chart.toggleSeries(it.name); span.classList.toggle('off'); } },
      h('i', { class: it.dot ? 'dot' : '', style: { background: it.color } }), it.label || it.name);
    el.append(span);
  }
  return el;
}

export function tooltipRows(title, rows) {
  return `<div class="tt-title">${esc(title)}</div>${rows.map((r) => `<div class="tt-row"><i style="background:${r.color}"></i>${esc(r.label)}<b>${esc(r.value)}</b></div>`).join('')}`;
}

/** Simple inline sparkline (no axes) */
export function sparkline(container, values, color = css('--accent')) {
  const c = h('canvas', { style: { width: '100%', height: '100%', display: 'block' } }); container.append(c);
  const draw = () => {
    const W = container.clientWidth; const H = container.clientHeight; if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1; c.width = W * dpr; c.height = H * dpr;
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = values.filter((x) => x != null && Number.isFinite(x)); if (v.length < 2) return;
    const mn = Math.min(...v); const mx = Math.max(...v); const r = mx - mn || 1;
    const path = new Path2D();
    v.forEach((y, i) => { const X = (i / (v.length - 1)) * (W - 4) + 2; const Y = H - 3 - ((y - mn) / r) * (H - 6); i ? path.lineTo(X, Y) : path.moveTo(X, Y); });
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, hexA(color, 0.25)); g.addColorStop(1, hexA(color, 0));
    const fill = new Path2D(path); fill.lineTo(W - 2, H); fill.lineTo(2, H); ctx.fillStyle = g; ctx.fill(fill);
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.shadowColor = color; ctx.shadowBlur = 6; ctx.stroke(path);
  };
  new ResizeObserver(draw).observe(container); draw();
}
