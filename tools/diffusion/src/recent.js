/* Récents : chaque élément déjà utilisé (calque 3D, modèle, HDRI, texte, habillage, effet) reste dans la liste pour toujours.
   Le plus récent est en haut ; un élément réutilisé remonte, les autres redescendent. Rien n'est jamais retiré.
   Les fichiers des modèles et des HDRI sont gardés dans IndexedDB pour pouvoir les reposer dans une autre vidéo. */
import { S, mBy } from './state.js';

const K = 'od-recent';
let L = (() => { try { return JSON.parse(localStorage.getItem(K)) || []; } catch { return []; } })();
const save = () => { try { localStorage.setItem(K, JSON.stringify(L)); } catch (e) { console.warn('récents', e); } };

/* ---------- fichiers (IndexedDB) ---------- */
let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, ko) => { const r = indexedDB.open('omnis-diffusion', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }));
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }); };
const putFile = (k, f) => tx('readwrite', s => s.put({ name: f.name, type: f.type, blob: f }, k)).then(() => true).catch(() => false);
export const getFile = async k => { const r = await tx('readonly', s => s.get(k)).catch(() => null); return r ? new File([r.blob], r.name, { type: r.type }) : null; };

/* ---------- identité d'un élément ---------- */
export const mediaKey = m => m.src && m.src.id ? `ph:${m.src.kind}:${m.src.id}` : `f:${m.name}:${m.file ? m.file.size : 0}`;
const SIG = ['k', 'k3', 'txt', 'style', 'v', 'mat', 'forme', 'fxk', 'mode', 'anim', 'bg', 'noel'];
const TIMING = new Set(['id', 's', 'tr', 'm', 'env', 'i', 'sel']);
const kindOf = c => c.k === 'd3' ? (c.k3 === 'modele' ? 'model' : 'd3') : ['text', 'badge', 'cta', 'neige', 'fx', 'gen', 'color'].includes(c.k) ? 'el' : null;
const params = c => { const p = {}; for (const [k, v] of Object.entries(c)) if (!TIMING.has(k) && v !== undefined) p[k] = v; return JSON.parse(JSON.stringify(p)); };
const small = url => new Promise(r => { if (!url) return r(null); const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'), s = Math.max(160 / im.width, 90 / im.height); g.drawImage(im, (160 - im.width * s) / 2, (90 - im.height * s) / 2, im.width * s, im.height * s); r(c.toDataURL('image/jpeg', .72)); }; im.onerror = () => r(null); im.src = url; });

function bump(key, make) {
  let e = L.find(x => x.key === key); const now = Date.now();
  if (!e) { e = { key, n: 0, first: now, ...make() }; L.push(e); }
  e.t = now; e.n++; return e;
}
async function touchMedia(m, kind) {
  const mk = mediaKey(m), e = bump(`${kind}:${mk}`, () => ({ kind, mk, label: m.name.replace(/\.[^.]+$/, ''), src: m.src || null }));
  if (!e.poster && m.poster) e.poster = await small(m.poster);
  if (!e.stored && m.file) e.stored = await putFile(mk, m.file);
  return e;
}
/* note l'usage d'un clip (pose à la main, montage de Claude ou export) */
export async function touch(c, label) {
  const kind = kindOf(c); if (!kind) return null;
  if (c.env) { const h = mBy(c.env); if (h) await touchMedia(h, 'hdri'); }
  let e;
  if (kind === 'model') { const m = mBy(c.m); if (!m) return null; e = await touchMedia(m, 'model'); e.p = params(c); }
  else {
    const sig = {}; SIG.forEach(k => { if (c[k] !== undefined && c[k] !== '') sig[k] = c[k]; });
    e = bump(`${kind}:${JSON.stringify(sig)}`, () => ({ kind, label: label || '' })); e.p = params(c); if (label) e.label = label;
  }
  return e;
}
export async function touchHdri(m) { const e = await touchMedia(m, 'hdri'); save(); return e; }
let pending = Promise.resolve();
export function use(clips, labelOf) { pending = pending.then(async () => { for (const c of clips) await touch(c, labelOf && labelOf(c)); save(); }).catch(e => console.warn(e)); return pending; }
export const list = kinds => L.filter(e => !kinds || kinds.includes(e.kind)).sort((a, b) => b.t - a.t);
export const byKey = k => L.find(e => e.key === k);
/* pour Claude : les modèles 3D déjà utilisés, du plus récent au plus ancien */
export const models = () => list(['model']).map(e => ({ key: e.key, name: e.label, n: e.n }));
