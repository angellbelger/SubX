// Tiny DOM toolkit: element builder, modal, toast, popover, confirm.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function svgIcon(path, cls = '') {
  return h('span', { class: `ico ${cls}`, html: `<svg viewBox="0 0 24 24" style="width:100%;height:100%;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round">${path}</svg>` });
}

// ---------------- modal ----------------
let modalStack = [];
export function openModal({ title, body, footer, wide = false, size, onClose, className = '' }) {
  const root = document.getElementById('modal-root');
  const close = () => {
    if (!backdrop.isConnected) return;
    backdrop.remove(); modalStack = modalStack.filter((m) => m !== api);
    document.removeEventListener('keydown', onKey, true);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape' && modalStack[modalStack.length - 1] === api) { e.stopPropagation(); e.preventDefault(); close(); } };
  const modal = h('div', { class: `modal glass ${wide ? 'wide' : ''} ${size || ''} ${className}` },
    h('div', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'btn icon sm ghost', title: 'Close', onclick: close, html: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>' })),
    h('div', { class: 'modal-body' }, body),
    footer ? h('div', { class: 'modal-foot' }, footer) : null);
  const backdrop = h('div', { class: 'modal-backdrop', onmousedown: (e) => { if (e.target === backdrop) close(); } }, modal);
  root.append(backdrop);
  document.addEventListener('keydown', onKey, true);
  const api = { close, el: modal, body: modal.querySelector('.modal-body') };
  modalStack.push(api);
  setTimeout(() => { const f = modal.querySelector('[autofocus]'); if (f) f.focus(); }, 30);
  return api;
}
export const modalOpen = () => modalStack.length > 0;

export function confirmDialog(message, { title = 'Are you sure?', ok = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title, body: h('p', { class: 'muted', style: { margin: 0 } }, message),
      footer: [h('button', { class: 'btn', onclick: () => { done = true; m.close(); resolve(false); } }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, autofocus: true, onclick: () => { done = true; m.close(); resolve(true); } }, ok)],
      onClose: () => { if (!done) resolve(false); },
    });
  });
}

export function promptDialog(title, { value = '', placeholder = '', label = '', ok = 'Save', multiline = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const input = multiline ? h('textarea', { class: 'input', rows: 4, placeholder, autofocus: true }, value) : h('input', { class: 'input', value, placeholder, autofocus: true });
    const submit = () => { done = true; m.close(); resolve(input.value); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !multiline) submit(); });
    const m = openModal({ title, body: h('div', { class: 'field' }, label ? h('label', {}, label) : null, input), footer: [h('button', { class: 'btn', onclick: () => { m.close(); } }, 'Cancel'), h('button', { class: 'btn primary', onclick: submit }, ok)], onClose: () => { if (!done) resolve(null); } });
  });
}

// ---------------- toast ----------------
export function toast(msg, { type = 'info', ms = 2800 } = {}) {
  const t = h('div', { class: `toast glass ${type}` }, h('span', { class: 't-ico' }), h('span', { html: msg }));
  document.getElementById('toast-root').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, ms);
}

// ---------------- popover ----------------
let currentPop = null;
export function popover(anchor, content, { align = 'left', width } = {}) {
  closePopover();
  const r = anchor.getBoundingClientRect();
  const pop = h('div', { class: 'popover glass' }, content);
  if (width) pop.style.width = `${width}px`;
  document.body.append(pop);
  const pw = pop.offsetWidth; const ph = pop.offsetHeight;
  let left = align === 'right' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left;
  left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
  let top = r.bottom + 6; if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
  Object.assign(pop.style, { left: `${left}px`, top: `${top}px` });
  const off = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePopover(); } };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', key, true); });
  currentPop = { pop, off, key };
  return pop;
}
export function closePopover() {
  if (!currentPop) return;
  currentPop.pop.remove(); document.removeEventListener('mousedown', currentPop.off, true); document.removeEventListener('keydown', currentPop.key, true); currentPop = null;
}
export const popoverOpen = () => !!currentPop;

export function debounce(fn, ms = 150) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function toggle(checked, onchange) {
  const input = h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) });
  return h('label', { class: 'switch' }, input, h('span'));
}

export function seg(options, value, onchange) {
  const wrap = h('div', { class: 'seg' });
  const render = (v) => {
    wrap.innerHTML = '';
    for (const o of options) {
      const opt = typeof o === 'object' ? o : { value: o, label: String(o) };
      wrap.append(h('button', { class: opt.value === v ? 'on' : '', title: opt.title || '', onclick: () => { render(opt.value); onchange(opt.value); } }, opt.label));
    }
  };
  render(value);
  wrap.set = render;
  return wrap;
}

export function select(options, value, onchange, cls = '') {
  const s = h('select', { class: `input ${cls}`, onchange: (e) => onchange(e.target.value) });
  for (const o of options) {
    if (o.group) { const g = h('optgroup', { label: o.group }); for (const x of o.options) g.append(h('option', { value: x.value, selected: String(x.value) === String(value) }, x.label)); s.append(g); continue; }
    s.append(h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label));
  }
  return s;
}
