/* Médias : import (vidéo, image, son, modèles 3D, HDRI), vignettes, forme d'onde, rush d'exemple dessiné. */
import { S } from './state.js';
import { clamp } from './util.js';
import * as G from './gl.js';

export const OD = () => window.OD;
export const prod = c => OD().prodBy(c && c.p);
export const peakAt = (m, s) => m.peaks ? m.peaks[clamp(Math.floor(s * 50), 0, m.peaks.length - 1)] || 0 : 0;

/* ---------- rush d'exemple ---------- */
export const demoEnv = s => { const q = (s > 5.5 && s < 8.5) || (s > 17 && s < 20.5) || (s > 26) ? .08 : 1; return q * (.45 + .4 * Math.abs(Math.sin(s * 2.1)) * (.6 + .4 * Math.sin(s * .7)) + .15 * Math.sin(s * 13) ** 2); };
export function demoDraw(g, s, w, h) {
  const u = Math.min(w, h), pr = OD().PROD[0]; g.fillStyle = '#16171b'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#22242a'; g.lineWidth = u * .002; for (let x = 0; x < w; x += u * .06) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  const pw = Math.min(w * .86, u * 1.05), ph = pw * .62, px = (w - pw) / 2, py = (h - ph) / 2;
  const gr = g.createLinearGradient(0, py, 0, py + ph); gr.addColorStop(0, '#2b2d33'); gr.addColorStop(1, '#1c1d21'); g.fillStyle = gr; g.beginPath(); g.roundRect(px, py, pw, ph, pw * .03); g.fill(); g.strokeStyle = '#3c3f46'; g.lineWidth = u * .003; g.stroke();
  g.fillStyle = '#e6e7e9'; g.font = `900 ${pw * .075}px Montserrat, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(pr.n, px + pw * .06, py + ph * .13);
  g.fillStyle = pr.c; g.beginPath(); g.arc(px + pw * .92, py + ph * .13, pw * .015, 0, 7); g.fill();
  const e = demoEnv(s), ang = -2.3 + Math.min(1, (s % 30) / 12) * 3.2;
  [[.3, 'DRIVE', ang], [.62, 'MIX', -.6 + .3 * Math.sin(s * .4)]].forEach(([fx, lab, a]) => {
    const cx = px + pw * fx, cy = py + ph * .5, r = pw * .11;
    g.fillStyle = '#121316'; g.beginPath(); g.arc(cx, cy, r * 1.18, 0, 7); g.fill(); const kg = g.createRadialGradient(cx - r * .3, cy - r * .4, r * .1, cx, cy, r); kg.addColorStop(0, '#5a5e66'); kg.addColorStop(1, '#2a2c31'); g.fillStyle = kg; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = pr.c; g.lineWidth = r * .12; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, r * 1.18, -2.3, a, false); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = r * .08; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * .35, cy + Math.sin(a) * r * .35); g.lineTo(cx + Math.cos(a) * r * .85, cy + Math.sin(a) * r * .85); g.stroke();
    g.fillStyle = '#9a9ca3'; g.font = `700 ${pw * .03}px Inter, sans-serif`; g.textAlign = 'center'; g.fillText(lab, cx, cy + r * 1.55);
  });
  [0, 1].forEach(k => { const bx = px + pw * (.82 + k * .05), by = py + ph * .28, bh = ph * .5, lv = clamp(e * (k ? .92 : 1) + .05 * Math.sin(s * 20 + k), 0, 1); g.fillStyle = '#0f1012'; g.fillRect(bx, by, pw * .03, bh); const lg = g.createLinearGradient(0, by + bh, 0, by); lg.addColorStop(0, '#2fbf71'); lg.addColorStop(.7, '#f2c94c'); lg.addColorStop(1, '#e0232e'); g.fillStyle = lg; g.fillRect(bx, by + bh * (1 - lv), pw * .03, bh * lv); });
  g.strokeStyle = '#7d93ff'; g.lineWidth = u * .003; g.beginPath(); for (let i = 0; i <= 120; i++) { const xx = px + pw * .06 + i / 120 * pw * .88, tt = s - 2 + i / 60, a = demoEnv(tt) * Math.sin(tt * 90) * Math.sin(tt * 7.3); g.lineTo(xx, py + ph * .86 + a * ph * .07); } g.stroke();
}
export function addDemo() {
  const m = { id: 'demo', name: `Rush ${OD().PROD[0].n} (exemple)`, type: 'video', demo: true, dur: 30, url: null };
  m.peaks = new Float32Array(30 * 50).map((_, i) => demoEnv(i / 50) * (.7 + .3 * Math.random()));
  m.thumbs = []; const tc = document.createElement('canvas'); tc.width = 96; tc.height = 54; const g = tc.getContext('2d');
  for (let s = 0; s < 30; s++) { demoDraw(g, s, 96, 54); m.thumbs.push({ t: s, u: tc.toDataURL('image/jpeg', .6) }); }
  m.poster = m.thumbs[3].u; S.media.push(m); return m;
}

/* ---------- import ---------- */
export const kindOf = f => {
  const ext = f.name.split('.').pop().toLowerCase();
  if (G.MODEL_EXT.includes(ext)) return 'model';
  if (G.HDR_EXT.includes(ext)) return 'hdri';
  if (/^video/.test(f.type) || ['mp4', 'mov', 'webm', 'mkv', 'm4v'].includes(ext)) return 'video';
  if (/^image/.test(f.type)) return 'image';
  if (/^audio/.test(f.type) || ['wav', 'mp3', 'flac', 'ogg', 'm4a', 'aac'].includes(ext)) return 'audio';
  return null;
};
/* f : File ; path : chemin disque (application Windows) ; id : forcé quand on rouvre un projet */
export async function importFile(f, hooks, { path = null, id = null } = {}) {
  const type = kindOf(f); if (!type) { hooks.msg(`${f.name} : format non pris en charge.`); return null; }
  const m = { id: id || 'm' + S.uid++, name: f.name, type, file: f, path, dur: 0, thumbs: [] };
  if (type !== 'model' && type !== 'hdri') m.url = URL.createObjectURL(f);
  S.media.push(m); hooks.bin();
  if (type === 'model') {
    try { Object.assign(m, await G.loadModel(f)); m.dur = m.anims.length ? Math.max(...m.anims.map(a => a.duration)) : 6; m.poster = G.thumbModel(m); }
    catch (e) { console.error(e); hooks.msg(`${f.name} : modèle 3D illisible (${e.message || e}).`); S.media.splice(S.media.indexOf(m), 1); hooks.bin(); return null; }
    hooks.bin(); return m;
  }
  if (type === 'hdri') {
    try { Object.assign(m, await G.loadHDR(f)); m.poster = hdrPoster(m.tex); } catch (e) { hooks.msg(`${f.name} : HDRI illisible.`); S.media.splice(S.media.indexOf(m), 1); hooks.bin(); return null; }
    hooks.bin(); return m;
  }
  if (type === 'image') { const im = new Image(); await new Promise(r => { im.onload = r; im.onerror = r; im.src = m.url; }); m.el = im; m.dur = 5; m.poster = m.url; hooks.bin(); return m; }
  const el = document.createElement(type); el.preload = 'auto'; el.playsInline = true; el.src = m.url; m.el = el;
  await new Promise(r => { el.addEventListener('loadedmetadata', r, { once: true }); el.addEventListener('error', r, { once: true }); });
  if (el.error) { hooks.msg(`${f.name} : impossible de lire ce fichier.`); }
  m.dur = isFinite(el.duration) ? el.duration : 10;
  ['seeked', 'loadeddata'].forEach(ev => el.addEventListener(ev, () => { if (!S.playing && !S.exporting) hooks.frame(); }));
  hooks.bin();
  if (type === 'video') thumbs(m).then(() => { hooks.bin(); hooks.clips(); });
  peaks(m).then(() => hooks.clips());
  return m;
}
function hdrPoster(tex) {
  const im = tex.image, c = document.createElement('canvas'); c.width = 160; c.height = 80; const g = c.getContext('2d'), id = g.createImageData(160, 80);
  const d = im.data, w = im.width, h = im.height, half = d instanceof Uint16Array;
  const f16 = x => { const s = (x & 0x8000) >> 15, e = (x & 0x7C00) >> 10, f = x & 0x03FF; return e === 0 ? (s ? -1 : 1) * 2 ** -14 * (f / 1024) : e === 31 ? 0 : (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024); };
  for (let y = 0; y < 80; y++) for (let x = 0; x < 160; x++) {
    const sx = Math.floor(x / 160 * w), sy = Math.floor(y / 80 * h), i = (sy * w + sx) * 4;
    for (let k = 0; k < 3; k++) { let v = half ? f16(d[i + k]) : d[i + k]; v = v / (1 + v); id.data[(y * 160 + x) * 4 + k] = Math.round(Math.pow(clamp(v, 0, 1), 1 / 2.2) * 255); }
    id.data[(y * 160 + x) * 4 + 3] = 255;
  }
  g.putImageData(id, 0, 0); return c.toDataURL('image/jpeg', .8);
}
export async function grab(m, times, hgt, asBlob) {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = m.url;
  await new Promise(r => { v.onloadeddata = r; v.onerror = r; });
  const c = document.createElement('canvas'), ar = (v.videoWidth || 16) / (v.videoHeight || 9); c.height = hgt; c.width = Math.round(hgt * ar); const g = c.getContext('2d'), out = [];
  for (const s of times) {
    await new Promise(r => { const done = () => { v.removeEventListener('seeked', done); r(); }; v.addEventListener('seeked', done); v.currentTime = Math.min(s, Math.max(0, m.dur - .05)); setTimeout(done, 1500); });
    g.drawImage(v, 0, 0, c.width, c.height); out.push(asBlob ? await new Promise(r => c.toBlob(r, 'image/jpeg', .82)) : c.toDataURL('image/jpeg', .6));
  }
  v.removeAttribute('src'); v.load(); return out;
}
async function thumbs(m) { const step = Math.max(.5, m.dur / 40), ts = []; for (let s = 0; s < m.dur; s += step) ts.push(s); const us = await grab(m, ts, 54, false); m.thumbs = ts.map((s, i) => ({ t: s, u: us[i] })); m.poster = (m.thumbs[Math.min(2, m.thumbs.length - 1)] || {}).u; }
export async function decodeAudio(m) {
  if (m.abuf !== undefined) return m.abuf;
  try { const ac = new OfflineAudioContext(2, 48000, 48000); m.abuf = await ac.decodeAudioData(await m.file.arrayBuffer()); } catch (e) { m.abuf = null; }
  return m.abuf;
}
async function peaks(m) {
  const buf = await decodeAudio(m); if (!buf) { m.peaks = null; return; }
  const d = buf.getChannelData(0), n = Math.ceil(buf.duration * 50), bs = Math.floor(buf.sampleRate / 50), p = new Float32Array(n); let mx = 1e-6;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * bs; j < Math.min(d.length, (i + 1) * bs); j += 4) s += d[j] * d[j]; p[i] = Math.sqrt(s / (bs / 4)); mx = Math.max(mx, p[i]); }
  m.peaks = p.map(v => v / mx);
}
/* niveau sonore au temps t (pilote la 3D et les effets qui « réagissent au son ») */
export function level(t) {
  let L = 0;
  for (const c of S.clips) if ((c.tr === 'v' || c.tr === 'm') && t >= c.s && t < c.s + c.l) { const m = c.m && S.media.find(x => x.id === c.m); if (m && m.peaks) { let a = 0; for (let k = -2; k <= 2; k++) a += peakAt(m, c.i + t - c.s + k / 50); L = Math.max(L, a / 5); } }
  return clamp(L, 0, 1);
}
