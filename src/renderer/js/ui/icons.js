// Inline SVG icon set (stroke icons, 24×24) and per-event puzzle glyphs.
export const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>',
  sessions: '<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  stats: '<path d="M3 20h18"/><path d="M6 16l4-5 3 3 5-7"/><circle cx="18" cy="7" r="1.5"/>',
  cube: '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 22V12M21 7l-9 5-9-5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18M9 12h12"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a3 3 0 0 0 4 3M16 6h4v2a3 3 0 0 1-4 3M10 17h4M12 13v4M8 21h8"/>',
  flame: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-6 6-6 9-1-1-2-2-2-4-2 2-1 6-1 7 0 4 3 7 7 7z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  check: '<path d="M5 12l5 5 9-11"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-9-9c2.5 0 4.8 1 6.4 2.6"/><path d="M21 3v6h-6"/>',
  compare: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3h1V4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3h-1V4z"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>',
  merge: '<path d="M6 3v6a6 6 0 0 0 6 6h6M18 15l-3-3M18 15l-3 3M6 21v-6"/>',
  focus: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  hash: '<path d="M5 9h14M5 15h14M10 3L8 21M16 3l-2 18"/>',
  sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
};

export function icon(name, size = 18, extra = '') {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none" ${extra}>${ICONS[name] || ''}</svg>`;
}

/** Small glyph per WCA event */
export function eventIcon(id, size = 20) {
  const s = `width="${size}" height="${size}" viewBox="0 0 24 24" class="ev-ico"`;
  const st = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"';
  const grid = (n) => {
    let p = '';
    for (let i = 1; i < n; i++) { const v = 3 + (18 / n) * i; p += `M${v} 3V21M3 ${v}H21`; }
    return `<svg ${s}><rect x="3" y="3" width="18" height="18" rx="3.5" ${st}/><path d="${p}" ${st} stroke-width="1" opacity=".75"/></svg>`;
  };
  switch (id) {
    case '222': return grid(2);
    case '333': return grid(3);
    case '444': return grid(4);
    case '555': return grid(5);
    case '666': return grid(6);
    case '777': return grid(7);
    case '333oh': return `<svg ${s}><rect x="3" y="3" width="18" height="18" rx="3.5" ${st}/><text x="12" y="16" font-size="9" text-anchor="middle" fill="currentColor" font-family="Inter" font-weight="700">OH</text></svg>`;
    case '333bf': case '444bf': case '555bf': return `<svg ${s}><rect x="3" y="3" width="18" height="18" rx="3.5" ${st}/><rect x="2" y="9" width="20" height="5" rx="2" fill="currentColor"/><text x="12" y="20" font-size="5.5" text-anchor="middle" fill="currentColor" font-family="Inter" font-weight="700">${id[0]}</text></svg>`;
    case '333mbf': return `<svg ${s}><rect x="2" y="6" width="12" height="12" rx="2.5" ${st}/><rect x="10" y="3" width="12" height="12" rx="2.5" ${st}/><rect x="1" y="10" width="22" height="4" rx="2" fill="currentColor"/></svg>`;
    case '333fm': return `<svg ${s}><rect x="3" y="3" width="18" height="18" rx="3.5" ${st}/><path d="M8 17l1-4 6-6 3 3-6 6z" ${st}/></svg>`;
    case 'clock': return `<svg ${s}><circle cx="12" cy="12" r="9.5" ${st}/>${[[8, 8], [16, 8], [8, 16], [16, 16]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" ${st} stroke-width="1.2"/>`).join('')}<circle cx="12" cy="12" r="2.2" ${st} stroke-width="1.2"/></svg>`;
    case 'minx': return `<svg ${s}><path d="M12 2.5l9.5 6.9-3.6 11.1H6.1L2.5 9.4z" ${st}/><path d="M12 7.5l4.3 3.1-1.6 5H9.3l-1.6-5z" ${st} stroke-width="1"/></svg>`;
    case 'pyram': return `<svg ${s}><path d="M12 3l10 18H2z" ${st}/><path d="M7 12h10M12 21l-5-9M12 21l5-9" ${st} stroke-width="1" opacity=".75"/></svg>`;
    case 'skewb': return `<svg ${s}><rect x="3" y="3" width="18" height="18" rx="3.5" ${st}/><path d="M12 3l9 9-9 9-9-9z" ${st} stroke-width="1"/></svg>`;
    case 'sq1': return `<svg ${s}><path d="M5 4h14l3 8-3 8H5l-3-8z" ${st}/><path d="M12 4v16M2 12h20" ${st} stroke-width="1" opacity=".75"/></svg>`;
    default: return grid(3);
  }
}
