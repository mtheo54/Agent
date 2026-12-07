/* Modèle du projet : clips, pistes, images clés façon After Effects, historique. */
import { clamp, EASE, fr } from './util.js';

export const S = {
  clips: [], media: [], selId: null, t: 0, playing: false, pps: 60, ratio: '9:16', name: 'Montage sans titre',
  tool: 'sel', snapOn: true, safeOn: false, exporting: null, slotIx: null, uid: 1,
  on: { x: true, t: true, e: true, d: true, v: true, m: true }
};
export const TRACKS = [
  { t: 'x', n: 'Effets', ic: 'eye', h: 34 },
  { t: 't', n: 'Textes', ic: 'eye', h: 40 },
  { t: 'e', n: 'Habillage', ic: 'eye', h: 40 },
  { t: 'd', n: '3D', ic: 'eye', h: 46 },
  { t: 'v', n: 'Vidéo', ic: 'vol', h: 64 },
  { t: 'm', n: 'Musique', ic: 'vol', h: 44 }
];
export const KTR = { d3: ['d'], fx: ['x'], gen: ['v'], video: ['v'], image: ['v', 'e'], color: ['v'], text: ['t'], badge: ['e'], cta: ['e'], neige: ['e'], overlay: ['e'], audio: ['m'] };
export const CLS = { d3: 'd3', fx: 'fx', gen: 'gn', video: 'v', image: 'v', color: 'co', text: 'tx', badge: 'ex', cta: 'ex', neige: 'ex', overlay: 'ex', audio: 'm' };
export const KN = { d3: 'Calque 3D', fx: 'Effet', gen: 'Fond génératif', video: 'Vidéo', image: 'Image', color: 'Fond', text: 'Texte', badge: 'Badge produit', cta: 'Écran final', neige: 'Neige en pixels', overlay: 'Incrustation', audio: 'Musique' };
/* propriétés animables par type de clip : [clé, libellé, min, max, pas, unité, défaut] */
export const ANIM = {
  video: [['x', 'Position X', -100, 100, 1, ' %', 0], ['y', 'Position Y', -100, 100, 1, ' %', 0], ['scale', 'Échelle', 10, 400, 1, ' %', 100], ['rot', 'Rotation', -360, 360, 1, '°', 0], ['opacity', 'Opacité', 0, 100, 1, ' %', 100]],
  text: [['x', 'Position X', -50, 50, 1, ' %', 0], ['y', 'Hauteur', 4, 96, 1, ' %', 70], ['scale', 'Échelle', 10, 300, 1, ' %', 100], ['rot', 'Rotation', -180, 180, 1, '°', 0], ['opacity', 'Opacité', 0, 100, 1, ' %', 100]],
  d3: [['x', 'Position X', -60, 60, .5, ' %', 0], ['y', 'Position Y', -60, 60, .5, ' %', 0], ['z', 'Profondeur', -30, 6, .1, '', 0], ['rx', 'Rotation X', -360, 360, 1, '°', 0], ['ry', 'Rotation Y', -360, 360, 1, '°', 0], ['rz', 'Rotation Z', -360, 360, 1, '°', 0], ['scale', 'Échelle', 5, 400, 1, ' %', 100], ['opacity', 'Opacité', 0, 100, 1, ' %', 100]],
  overlay: [['x', 'Position X', -50, 50, 1, ' %', 30], ['y', 'Position Y', -50, 50, 1, ' %', 30], ['scale', 'Taille', 5, 100, 1, ' %', 30], ['rot', 'Rotation', -180, 180, 1, '°', 0], ['opacity', 'Opacité', 0, 100, 1, ' %', 100]],
  fx: [['amt', 'Intensité', 0, 100, 1, ' %', 60]],
  badge: [['opacity', 'Opacité', 0, 100, 1, ' %', 100]], neige: [['opacity', 'Opacité', 0, 100, 1, ' %', 100]], cta: [['opacity', 'Opacité', 0, 100, 1, ' %', 100]],
  gen: [['opacity', 'Opacité', 0, 100, 1, ' %', 100]], color: [['opacity', 'Opacité', 0, 100, 1, ' %', 100]]
};
ANIM.image = ANIM.video;
/* dimensions de sortie par format */
export const DIM = r => r === '1:1' ? [1080, 1080] : r === '16:9' ? [1920, 1080] : [1080, 1920];
export const animOf = c => ANIM[c.k === 'image' && c.tr === 'e' ? 'overlay' : c.k] || [];
const defOf = (c, p) => { const a = animOf(c).find(x => x[0] === p); return a ? a[6] : 0; };

export const mBy = id => S.media.find(m => m.id === id);
export const cBy = id => S.clips.find(c => c.id === id);
export const dur = () => Math.max(0, ...S.clips.map(c => c.s + c.l));
export const add = c => { const n = { s: 0, l: 3, i: 0, vol: 1, kf: {}, ...c, id: 'c' + S.uid++ }; S.clips.push(n); return n; };

/* valeur d'une propriété à l'instant local (images clés interpolées) */
export function val(c, p, local) {
  const k = c.kf && c.kf[p];
  if (!k || !k.length) return c[p] ?? defOf(c, p);
  if (local <= k[0].t) return k[0].v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (local <= b.t) { const u = (local - a.t) / Math.max(1e-6, b.t - a.t); return a.v + (b.v - a.v) * (EASE[a.e] || EASE.ease)(clamp(u, 0, 1)); }
  }
  return k[k.length - 1].v;
}
/* écrit une valeur : crée ou remplace une image clé si la propriété est animée */
export function setProp(c, p, v) {
  const k = c.kf && c.kf[p];
  if (k && k.length) {
    const local = fr(clamp(S.t - c.s, 0, c.l)), ex = k.find(x => Math.abs(x.t - local) < .5 / 30);
    if (ex) ex.v = v; else { k.push({ t: local, v, e: k[k.length - 1].e || 'ease' }); k.sort((a, b) => a.t - b.t); }
  } else c[p] = v;
}
export function toggleKey(c, p) {
  c.kf = c.kf || {};
  const local = fr(clamp(S.t - c.s, 0, c.l)), cur = val(c, p, local);
  const k = c.kf[p] || (c.kf[p] = []);
  const ex = k.findIndex(x => Math.abs(x.t - local) < .5 / 30);
  if (ex >= 0) { k.splice(ex, 1); if (!k.length) { delete c.kf[p]; c[p] = cur; } }
  else { k.push({ t: local, v: cur, e: 'ease' }); k.sort((a, b) => a.t - b.t); }
}
export const hasKeyAt = (c, p) => { const k = c.kf && c.kf[p]; if (!k) return false; const local = S.t - c.s; return k.some(x => Math.abs(x.t - local) < .5 / 30); };
export const keyTimes = c => [...new Set(Object.values(c.kf || {}).flat().map(k => +k.t.toFixed(3)))];

/* préréglages d'animation */
export const PRESETS = [
  ['pop', 'Entrée pop'], ['gauche', 'Glisse depuis la gauche'], ['bas', 'Monte depuis le bas'], ['zoom', 'Zoom avant lent'],
  ['tour', 'Tour complet (3D)'], ['chute', 'Chute avec rebond'], ['fondu', 'Fondu entrée et sortie'], ['aucun', 'Retirer toutes les images clés']
];
export function applyPreset(c, id) {
  c.kf = {}; const L = c.l, has = p => animOf(c).some(a => a[0] === p), base = p => c[p] ?? defOf(c, p);
  const K = (p, arr) => { if (has(p)) c.kf[p] = arr.map(([t, v, e]) => ({ t: fr(Math.min(t, L)), v, e: e || 'ease' })); };
  if (id === 'pop') { K('scale', [[0, base('scale') * .2, 'rebond'], [.35, base('scale')]]); K('opacity', [[0, 0, 'out'], [.12, 100]]); }
  if (id === 'gauche') { K('x', [[0, base('x') - 60, 'out'], [.45, base('x')]]); K('opacity', [[0, 0, 'out'], [.2, 100]]); }
  if (id === 'bas') { const yb = c.k === 'text' ? base('y') + 20 : base('y') + 40; K('y', [[0, yb, 'out'], [.45, base('y')]]); K('opacity', [[0, 0, 'out'], [.2, 100]]); }
  if (id === 'zoom') K('scale', [[0, base('scale'), 'lin'], [L, base('scale') * 1.15]]);
  if (id === 'tour') { K('ry', [[0, base('ry'), 'ease'], [Math.min(L, 1.4), base('ry') + 360]]); }
  if (id === 'chute') { K('y', [[0, base('y') - (c.k === 'text' ? 40 : 60), 'rebond'], [.6, base('y')]]); }
  if (id === 'fondu') K('opacity', [[0, 0, 'ease'], [.3, 100, 'lin'], [Math.max(.31, L - .3), 100, 'ease'], [L, 0]]);
}

/* historique */
const U = [], R = [];
export const snap = () => { U.push(JSON.stringify(S.clips)); if (U.length > 150) U.shift(); R.length = 0; };
export const undo = () => { if (!U.length) return false; R.push(JSON.stringify(S.clips)); S.clips = JSON.parse(U.pop()); return true; };
export const redo = () => { if (!R.length) return false; U.push(JSON.stringify(S.clips)); S.clips = JSON.parse(R.pop()); return true; };
export const clearHist = () => { U.length = 0; R.length = 0; };
