// Fixed-row-height virtual list: renders only visible rows, handles tens of thousands of items.
import { h } from './dom.js';

export class VirtualList {
  constructor(container, { rowHeight = 36, renderRow, overscan = 8 }) {
    this.container = container; this.rowHeight = rowHeight; this.renderRow = renderRow; this.overscan = overscan;
    this.items = [];
    this.scroller = h('div', { class: 'vlist' });
    this.spacer = h('div', { class: 'vlist-spacer' });
    this.layer = h('div', { class: 'vlist-layer' });
    this.spacer.append(this.layer); this.scroller.append(this.spacer); container.append(this.scroller);
    this.scroller.addEventListener('scroll', () => this.paint());
    this.ro = new ResizeObserver(() => this.paint()); this.ro.observe(this.scroller);
  }
  setItems(items) { this.items = items; this.spacer.style.height = `${items.length * this.rowHeight}px`; this.lastKey = null; this.paint(true); }
  paint(force = false) {
    const st = this.scroller.scrollTop; const vh = this.scroller.clientHeight || 600;
    const start = Math.max(0, Math.floor(st / this.rowHeight) - this.overscan);
    const end = Math.min(this.items.length, Math.ceil((st + vh) / this.rowHeight) + this.overscan);
    const key = `${start}:${end}`;
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    this.layer.style.transform = `translateY(${start * this.rowHeight}px)`;
    this.layer.innerHTML = '';
    for (let i = start; i < end; i++) { const row = this.renderRow(this.items[i], i); row.style.height = `${this.rowHeight}px`; this.layer.append(row); }
  }
  scrollToTop() { this.scroller.scrollTop = 0; }
  destroy() { this.ro.disconnect(); this.scroller.remove(); }
}
