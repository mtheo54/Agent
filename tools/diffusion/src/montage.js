/* Montage « motion design » : ce qui fait qu'un montage n'a pas l'air sorti d'un générateur.
   - les coupes tombent sur les phrases (pas toutes les 3 s au chronomètre), avec un peu d'irrégularité ;
   - de petits bruitages (souffle, pop, clic) synthétisés ici, très bas, sur les coupes, les textes et les clics ;
   - un anneau qui s'ouvre sur chaque clic filmé.
   Tout est pur (pas de DOM) pour être testé sous Node. */

/* hasard reproductible : le même montage donne les mêmes coupes */
export function hasard(graine = 1) { let s = (graine >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

/* coupes : une par ligne du script ; une ligne longue est coupée en 2 ou 3 plans de longueurs inégales.
   seg = [{s, l}] (lignes posées), T = fin. Renvoie [{s, l}] qui couvre [debut, T] sans trou. */
export function coupes(seg, T, { debut = 0, max = 2.6, min = .8, graine = 7 } = {}) {
  const r = hasard(graine), bornes = [debut];
  seg.forEach((x, k) => { if (k && x.s > debut + .05) bornes.push(x.s); });
  bornes.push(T);
  const out = [];
  for (let k = 0; k + 1 < bornes.length; k++) {
    const a = bornes[k], b = bornes[k + 1], len = b - a; if (len <= .05) continue;
    const n = len > max ? Math.min(3, Math.ceil(len / max)) : 1;
    if (n === 1) { out.push({ s: a, l: len }); continue; }
    /* points de coupe irréguliers : jamais au milieu exact, jamais un plan plus court que min */
    const pts = []; for (let j = 1; j < n; j++) { const base = a + len * j / n, jit = (r() - .5) * len / n * .5; pts.push(base + jit); }
    let p0 = a; for (const p of [...pts, b]) { const q = Math.max(p0 + Math.min(min, (b - p0) / 2), Math.min(p, b)); if (q - p0 > .05) out.push({ s: p0, l: q - p0 }); p0 = q; }
    if (p0 < b - .05) out[out.length - 1].l += b - p0;
  }
  return out.map(x => ({ s: +x.s.toFixed(3), l: +x.l.toFixed(3) }));
}

/* ---------- bruitages synthétisés (WAV 16 bits mono) ---------- */
const SR = 44100;
function wav(samples) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf), str = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, SR, true); d.setUint32(28, SR * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return buf;
}
/* whoosh : bruit filtré dont la fréquence monte puis descend ; pop : sinus qui chute vite ; clic : impulsion courte et sèche */
export function sfxEchantillons(kind, graine = 3) {
  const r = hasard(graine);
  if (kind === 'whoosh') {
    const n = Math.round(SR * .42), o = new Float32Array(n); let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) { const t = i / n, env = Math.sin(Math.PI * Math.pow(t, .7)) ** 2, f = .02 + .25 * Math.sin(Math.PI * t); lp += f * ((r() * 2 - 1) - lp); lp2 += f * (lp - lp2); o[i] = (lp - lp2 * .6) * env * 1.6; }
    return o;
  }
  if (kind === 'pop') {
    const n = Math.round(SR * .12), o = new Float32Array(n); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, f = 520 * Math.exp(-t * 28) + 180; ph += 2 * Math.PI * f / SR; o[i] = Math.sin(ph) * Math.exp(-t * 38) * .8; }
    return o;
  }
  if (kind === 'clic') {
    const n = Math.round(SR * .035), o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / SR; o[i] = ((r() * 2 - 1) * .5 + Math.sin(2 * Math.PI * 2400 * t) * .5) * Math.exp(-t * 260) * .9; }
    return o;
  }
  throw new Error('bruitage inconnu : ' + kind);
}
export const SFX = ['whoosh', 'pop', 'clic'];
export const sfxWav = kind => wav(sfxEchantillons(kind));
export const SFX_DUREE = { whoosh: .42, pop: .12, clic: .035 };

/* où poser les bruitages : souffle sur une coupe sur deux (pas toutes), pop sur les textes à l'écran, clic sur les clics filmés.
   Jamais deux à moins de 0,3 s, au plus 1,5 par seconde en moyenne ; volume bas et un peu variable (un humain ne règle pas tout pareil). */
export function bruitages({ coupes: cs = [], textes = [], clics = [], T = 0, graine = 11 } = {}) {
  const r = hasard(graine), cand = [];
  cs.forEach((c, k) => { if (k && (k % 2 === 1 || r() < .25)) cand.push({ kind: 'whoosh', t: Math.max(0, c.s - .18), p: 2 }); });
  textes.forEach(t => cand.push({ kind: 'pop', t: t, p: 1 }));
  clics.forEach(t => cand.push({ kind: 'clic', t, p: 3 }));
  cand.sort((a, b) => a.t - b.t || b.p - a.p);
  const out = [];
  for (const c of cand) {
    if (c.t < 0 || (T && c.t >= T)) continue;
    const prev = out[out.length - 1];
    if (prev && c.t - prev.t < .3) { if (c.p > prev.p) out[out.length - 1] = c; continue; }
    out.push(c);
  }
  const lim = Math.max(1, Math.floor((T || (out.length ? out[out.length - 1].t + 1 : 1)) * 1.5));
  /* trop dense : on garde les clics et les souffles, et un pop sur n, répartis */
  let garde = out;
  if (out.length > lim) {
    const pops = out.filter(x => x.kind === 'pop'), autres = out.length - pops.length, place = Math.max(0, lim - autres), pas = pops.length / Math.max(1, place);
    const gardes = new Set(place ? Array.from({ length: Math.min(place, pops.length) }, (_, j) => pops[Math.floor(j * pas)]) : []);
    garde = out.filter(x => x.kind !== 'pop' || gardes.has(x)).slice(0, lim);
  }
  const VOL = { whoosh: .22, pop: .16, clic: .3 };
  return garde.map(x => ({ kind: x.kind, t: +x.t.toFixed(3), vol: +(VOL[x.kind] * (.85 + r() * .3)).toFixed(3) }));
}

/* anneaux de clic pour un plan : temps local (s, dans le plan) et position (0..1 dans la capture) */
export function cibles(log, i0, len, rate = 1) {
  return ((log && log.clics) || []).filter(c => c.t >= i0 && c.t <= i0 + len * rate).map(c => ({ t: +((c.t - i0) / rate).toFixed(3), x: c.x, y: c.y }));
}
