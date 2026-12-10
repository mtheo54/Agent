/* Médias : import (vidéo, image, son, modèles 3D, HDRI), vignettes, forme d'onde, rush d'exemple dessiné. */
import { S } from './state.js';
import { clamp } from './util.js';
import * as G from './gl.js';
import { analyse, tempsTimeline, pulsation } from './beat.js';

export const OD = () => window.OD;
export const prod = c => OD().prodBy(c && c.p);
export const peakAt = (m, s) => m.peaks ? m.peaks[clamp(Math.floor(s * 50), 0, m.peaks.length - 1)] || 0 : 0;

/* ---------- rush d'exemple ---------- */
export const demoEnv = s => { const q = (s > 5.5 && s < 8.5) || (s > 17 && s < 20.5) || (s > 26) ? .08 : 1; return q * (.45 + .4 * Math.abs(Math.sin(s * 2.1)) * (.6 + .4 * Math.sin(s * .7)) + .15 * Math.sin(s * 13) ** 2); };
/* VIE : un vrai jeu de la vie (B3/S23) sur 32 × 20, 240 générations précalculées, rejouées selon le temps */
const LIFE = (() => {
  const W = 32, H = 20; let g = new Uint8Array(W * H), seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < g.length; i++) g[i] = rnd() < .32 ? 1 : 0; const out = [];
  for (let n = 0; n < 240; n++) {
    out.push(g); const h = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) k += g[((y + dy + H) % H) * W + (x + dx + W) % W]; h[y * W + x] = k === 3 || (k === 2 && g[y * W + x]) ? 1 : 0; }
    if (n % 40 === 39) for (let i = 0; i < 18; i++) h[Math.floor(rnd() * W * H)] = 1; g = h;
  }
  return { W, H, gen: s => out[Math.floor(Math.max(0, s) * 6) % out.length] };
})();
/* rush d'exemple : un synthé façon ABRASION (châssis alu, écrans noirs, orange), animé par le son */
export function demoDraw(g, s, w, h) {
  const u = Math.min(w, h), o = OD(), sel = typeof document !== 'undefined' && document.getElementById('aiProd'), pr = o.prodBy(sel && sel.value || 'raw2'), acc = pr.a || pr.c;
  g.fillStyle = '#0D0D0D'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(244,244,240,.05)'; g.lineWidth = Math.max(1, u * .0015); for (let x = 0; x < w; x += u * .05) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += u * .05) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  const pw = Math.min(w * .92, u * 1.25), ph = pw * .62, px = (w - pw) / 2, py = (h - ph) / 2, e = demoEnv(s);
  const al = g.createLinearGradient(0, py, 0, py + ph); al.addColorStop(0, '#E8E8E3'); al.addColorStop(.5, '#CFCFC9'); al.addColorStop(1, '#B9B9B3'); g.fillStyle = al; g.fillRect(px, py, pw, ph);
  g.strokeStyle = '#7A7A75'; g.lineWidth = Math.max(1, u * .002); g.strokeRect(px, py, pw, ph);
  [[px, py], [px + pw, py], [px, py + ph], [px + pw, py + ph]].forEach(([x, y]) => { g.fillStyle = '#7A7A75'; g.beginPath(); g.arc(x + (x > px ? -1 : 1) * pw * .018, y + (y > py ? -1 : 1) * pw * .018, pw * .006, 0, 7); g.fill(); });
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#0D0D0D'; g.font = `700 ${pw * .05}px Silkscreen, monospace`; g.fillText(pr.n, px + pw * .035, py + ph * .085);
  g.font = `500 ${pw * .017}px "JetBrains Mono", monospace`; g.fillStyle = '#4a4a46'; g.fillText(`ABRASION // SPEC.NO ${pr.spec || 'RAW-02'}`, px + pw * .035, py + ph * .16);
  g.fillStyle = acc; g.fillRect(px + pw * .93, py + ph * .06, pw * .035, pw * .035);
  /* deux écrans d'oscillateur wavetable : la forme d'onde se déforme d'une frame à l'autre */
  [[.035, 'OSC A', 0], [.36, 'OSC B', 1.7]].forEach(([fx, lab, ph0]) => {
    const sx = px + pw * fx, sy = py + ph * .22, sw = pw * .3, sh = ph * .3; g.fillStyle = '#080808'; g.fillRect(sx, sy, sw, sh);
    g.strokeStyle = 'rgba(255,77,0,.18)'; g.lineWidth = 1; for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(sx, sy + sh * k / 4); g.lineTo(sx + sw, sy + sh * k / 4); g.stroke(); }
    const morph = .5 + .5 * Math.sin(s * .9 + ph0); g.strokeStyle = acc; g.lineWidth = Math.max(1.5, u * .004); g.beginPath();
    for (let i = 0; i <= 96; i++) { const x = i / 96, ph = x * Math.PI * 2, v = (1 - morph) * Math.sin(ph) + morph * (Math.sin(ph) + .5 * Math.sin(3 * ph + s) + .3 * Math.sign(Math.sin(2 * ph))) / 1.6; g.lineTo(sx + sw * .04 + x * sw * .92, sy + sh / 2 - v * sh * .36 * (.55 + .45 * e)); }
    g.stroke(); g.fillStyle = 'rgba(244,244,240,.7)'; g.font = `500 ${pw * .015}px "JetBrains Mono", monospace`; g.fillText(`${lab} · FRAME ${String(Math.floor(morph * 255)).padStart(3, '0')}/256`, sx + sw * .04, sy + sh * .12);
  });
  /* la grille VIE */
  const L = LIFE, gx = px + pw * .685, gy = py + ph * .22, gw = pw * .28, cs = gw / L.W, cells = L.gen(s); g.fillStyle = '#080808'; g.fillRect(gx, gy, gw, cs * L.H);
  g.fillStyle = acc; for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) if (cells[y * L.W + x]) g.fillRect(gx + x * cs + cs * .12, gy + y * cs + cs * .12, cs * .76, cs * .76);
  g.fillStyle = '#4a4a46'; g.font = `500 ${pw * .015}px "JetBrains Mono", monospace`; g.fillText('VIE · B3/S23', gx, gy + cs * L.H + ph * .035);
  /* potards */
  ['CUTOFF', 'RESO', 'WARP', 'UNISON', 'VIE', 'MIX'].forEach((lab, k) => {
    const cx = px + pw * (.09 + k * .155), cy = py + ph * .66, r = pw * .032, a = -2.3 + (k === 0 ? .5 + .5 * Math.sin(s * .5) : k === 4 ? e : .3 + .1 * k) * 3.2;
    g.fillStyle = '#0D0D0D'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.strokeStyle = acc; g.lineWidth = r * .16; g.beginPath(); g.arc(cx, cy, r * 1.3, -2.3, a); g.stroke();
    g.strokeStyle = '#F4F4F0'; g.lineWidth = r * .14; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * .3, cy + Math.sin(a) * r * .3); g.lineTo(cx + Math.cos(a) * r * .85, cy + Math.sin(a) * r * .85); g.stroke();
    g.fillStyle = '#4a4a46'; g.font = `500 ${pw * .014}px "JetBrains Mono", monospace`; g.textAlign = 'center'; g.fillText(lab, cx, cy + r * 1.9); g.textAlign = 'left';
  });
  /* clavier : les touches s'enfoncent sur les accords */
  const kx = px + pw * .035, ky = py + ph * .8, kw = pw * .93, kh = ph * .16, n = 29, ww = kw / n, beat = Math.floor(s * 2), chord = [[0, 2, 4, 7], [3, 5, 7, 10], [1, 4, 6, 8]][beat % 3].map(v => v + 7 * (beat % 2));
  for (let i = 0; i < n; i++) { const on = e > .3 && chord.includes(i); g.fillStyle = on ? acc : '#F4F4F0'; g.fillRect(kx + i * ww, ky, ww - Math.max(1, u * .002), kh); }
  for (let i = 0; i < n - 1; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) { g.fillStyle = '#0D0D0D'; g.fillRect(kx + (i + .68) * ww, ky, ww * .64, kh * .6); }
}
export function addDemo() {
  const m = { id: 'demo', name: `Rush ${OD().prodBy('raw2').n} (exemple)`, type: 'video', demo: true, dur: 30, url: null };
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
export async function importFile(f, hooks, { path = null, id = null, src = null } = {}) {
  const type = kindOf(f); if (!type) { hooks.msg(`${f.name} : format non pris en charge.`); return null; }
  const m = { id: id || 'm' + S.uid++, name: f.name, type, file: f, path, src, dur: 0, thumbs: [] };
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
  /* une musique : son tempo et ses temps, calculés ici (rien n'est envoyé) */
  if (m.type === 'audio') { try { m.beat = analyse(buf.getChannelData(0), buf.sampleRate); } catch (e) { m.beat = null; } }
}
/* la musique du montage (premier clip de la piste Musique dont on connaît le beat) et ses temps sur la timeline */
let beatCache = { k: '', v: null };
export function musique() {
  const c = S.clips.filter(x => x.tr === 'm' && x.k === 'audio').sort((a, b) => a.s - b.s).find(x => { const m = S.media.find(y => y.id === x.m); return m && m.beat; });
  if (!c) return null;
  const m = S.media.find(y => y.id === c.m), k = [c.id, c.s, c.l, c.i, c.rate || 1, m.beat.bpm, m.beat.x2 ? 2 : 1].join('|');
  if (beatCache.k !== k) {
    let temps = tempsTimeline(m.beat, c);
    if (m.beat.x2) temps = temps.flatMap((x, i) => i + 1 < temps.length ? [x, { t: (x.t + temps[i + 1].t) / 2, f: x.f * .6, m: false }] : [x]);
    beatCache = { k, v: { clip: c, media: m, bpm: m.beat.bpm * (m.beat.x2 ? 2 : 1), temps } };
  }
  return beatCache.v;
}
/* 0..1 : le coup du temps de la musique à l'instant t (pulsation, flash « sur le beat ») */
export const coupBeat = t => { const b = musique(); return b ? pulsation(b.temps, t) : 0; };
/* niveau sonore au temps t (pilote la 3D et les effets qui « réagissent au son ») */
export function level(t) {
  let L = 0;
  for (const c of S.clips) if ((c.tr === 'v' || c.tr === 'm') && t >= c.s && t < c.s + c.l) { const m = c.m && S.media.find(x => x.id === c.m); if (m && m.peaks) { let a = 0; for (let k = -2; k <= 2; k++) a += peakAt(m, c.i + t - c.s + k / 50); L = Math.max(L, a / 5); } }
  return clamp(L, 0, 1);
}
