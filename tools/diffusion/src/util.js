export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const FPS = 30;
export const fr = v => Math.round(v * FPS) / FPS;
export const tcode = s => { s = Math.max(0, s); const f = Math.floor(s * FPS + 1e-6) % FPS, S = Math.floor(s + 1e-6), p = n => String(n).padStart(2, '0'); return `${p(Math.floor(S / 3600))}:${p(Math.floor(S / 60) % 60)}:${p(S % 60)}:${p(f)}`; };
export const short = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const EASE = {
  lin: k => k,
  ease: k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2,
  out: k => 1 - (1 - k) ** 3,
  in: k => k ** 3,
  rebond: k => { const c = 1.70158; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; },
  elastique: k => k === 0 || k === 1 ? k : 2 ** (-10 * k) * Math.sin((k * 10 - .75) * (2 * Math.PI / 3)) + 1,
  palier: k => k < 1 ? 0 : 1
};
export const EASE_N = [['ease', 'Douce'], ['out', 'Décélère'], ['in', 'Accélère'], ['lin', 'Linéaire'], ['rebond', 'Rebond'], ['elastique', 'Élastique'], ['palier', 'Palier']];

const P = {
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>', pause: '<path d="M7 4h4v16H7zM14 4h4v16h-4z" fill="currentColor" stroke="none"/>',
  start: '<path d="M6 5v14M19 5l-10 7 10 7z"/>', end: '<path d="M18 5v14M5 5l10 7-10 7z"/>', prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3"/>', redo: '<path d="M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3"/>', sel: '<path d="M5 3l14 7-6 2-2 6z"/>',
  blade: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>', magnet: '<path d="M6 3v8a6 6 0 0012 0V3M6 7h4M14 7h4"/>',
  split: '<path d="M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6"/>', spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', safe: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8v10H8z"/>', film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', cube: '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 22V12M21 7l-9 5-9-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  key: '<path d="M12 3l9 9-9 9-9-9z"/>', open: '<path d="M3 7h6l2 2h10v10H3z"/>', save: '<path d="M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  fx: '<path d="M4 20l6-16M14 8l6 12M14 20l6-12"/>', text: '<path d="M5 5h14M12 5v14"/>'
};
export const icon = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
export const blobToB64 = b => new Promise(r => { const fr2 = new FileReader(); fr2.onload = () => r(String(fr2.result).split(',')[1]); fr2.readAsDataURL(b); });
