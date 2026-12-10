/* Le beat d'une musique, calculé sur le PC (aucun envoi) : tempo, position de chaque temps, meilleur passage,
   et calage des coupes d'un montage sur les temps. Fonctions pures, sans DOM (testées dans test/beat.test.cjs). */

const HOP = 0.01;  /* une valeur d'énergie toutes les 10 ms */

/* courbe d'attaques : hausse d'énergie (log) d'une fenêtre à l'autre, sur un signal mono */
function attaques(ch, sr) {
  const hop = Math.max(1, Math.round(sr * HOP)), n = Math.floor(ch.length / hop), e = new Float32Array(n), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop, f = j + hop; j < f; j++) s += ch[j] * ch[j]; e[i] = Math.log(1e-9 + s / hop); }
  for (let i = 1; i < n; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
  /* on retire la moyenne locale (~0,5 s) pour garder les vraies attaques */
  const w = 25, out = new Float32Array(n); let acc = 0;
  for (let i = 0; i < n; i++) { acc += o[i]; if (i >= 2 * w) acc -= o[i - 2 * w]; const m = acc / Math.min(i + 1, 2 * w); out[Math.max(0, i - w)] = Math.max(0, o[Math.max(0, i - w)] - m); }
  return { o: out, e };
}

/* tempo entre 70 et 180 BPM par autocorrélation de la courbe d'attaques, légèrement favorisé autour de 120 */
function tempo(o) {
  let best = 0, bpm = 120;
  for (let b = 70; b <= 180; b += 0.5) {
    const lag = 60 / b / HOP; let s = 0, k = 0;
    for (let i = 0; i + 4 * lag < o.length; i += 2) {
      const a = o[i]; if (!a) continue;
      for (let m = 1; m <= 4; m++) { const j = i + m * lag, j0 = Math.floor(j), f = j - j0; s += a * (o[j0] * (1 - f) + o[j0 + 1] * f) / m; }
      k++;
    }
    const v = (k ? s / k : 0) * Math.exp(-0.5 * Math.pow(Math.log2(b / 120) / 0.9, 2));
    if (v > best) { best = v; bpm = b; }
  }
  return bpm;
}

/* analyse complète : { bpm, beats: [s], force: [0..1] par temps, mesures: [s] (un temps sur 4), duree } */
export function analyse(ch, sr) {
  const duree = ch.length / sr;
  if (duree < 2) return null;
  const { o, e } = attaques(ch, sr), bpm = tempo(o), per = 60 / bpm / HOP;
  /* phase : le décalage qui fait tomber le plus d'attaques sur la grille */
  let phase = 0, best = -1;
  for (let p = 0; p < per; p += 0.5) { let s = 0; for (let x = p; x < o.length; x += per) { const i = Math.round(x); s += Math.max(o[i] || 0, 0.7 * (o[i - 1] || 0), 0.7 * (o[i + 1] || 0)); } if (s > best) { best = s; phase = p; } }
  /* grille, puis période et phase affinées par moindres carrés sur les attaques trouvées (le tempo est cherché par pas de 0,5) */
  const grille = (p0, P) => { const g = []; for (let x = p0; x < o.length; x += P) { const i = Math.round(x); let bi = i; for (let d = -4; d <= 4; d++) if ((o[i + d] || 0) > (o[bi] || 0)) bi = i + d; g.push({ k: g.length, i: bi, f: o[bi] || 0 }); } return g; };
  let P = per, p0 = phase, g = grille(p0, P);
  for (let it = 0; it < 3; it++) {
    const fm0 = Math.max(1e-9, ...g.map(x => x.f)), u = g.filter(x => x.f > 0.2 * fm0);
    if (u.length < 8) break;
    const n = u.length, mk = u.reduce((s, x) => s + x.k, 0) / n, mi = u.reduce((s, x) => s + x.i, 0) / n;
    let sxy = 0, sxx = 0; for (const x of u) { sxy += (x.k - mk) * (x.i - mi); sxx += (x.k - mk) ** 2; }
    const P2 = sxy / sxx; if (!(P2 > per * 0.97 && P2 < per * 1.03)) break;
    P = P2; p0 = mi - P * mk; while (p0 - P >= -0.5) p0 -= P; g = grille(Math.max(0, p0), P);
  }
  const beats = g.map(x => +(x.i * HOP).toFixed(3)), force = g.map(x => x.f);
  const fm = Math.max(1e-9, ...force);
  /* la mesure commence sur le temps le plus fort des 4 premiers (en moyenne sur tout le morceau) */
  const somme = [0, 0, 0, 0]; force.forEach((f, k) => { somme[k % 4] += f; });
  const t1 = somme.indexOf(Math.max(...somme));
  return { bpm: Math.round(60 / (P * HOP) * 10) / 10, beats, force: force.map(f => f / fm), mesures: beats.filter((_, k) => k % 4 === t1), duree, energie: e, hop: HOP };
}

/* le passage de `sec` secondes le plus fort (souvent le refrain ou le drop), commencé sur une mesure */
export function meilleurPassage(a, sec) {
  if (!a || a.duree <= sec) return 0;
  const e = a.energie, h = a.hop, n = Math.round(sec / h); let best = -Infinity, debut = 0;
  for (const t of a.mesures.length ? a.mesures : a.beats) {
    const i0 = Math.round(t / h); if (i0 + n > e.length) break;
    let s = 0; for (let i = i0; i < i0 + n; i++) s += e[i];
    /* un passage qui commence juste après un trou (le drop) gagne un peu */
    let avant = 0; for (let i = Math.max(0, i0 - 50); i < i0; i++) avant += e[i];
    const v = s / n + (i0 >= 50 ? 0.3 * Math.max(0, s / n - avant / 50) : 0);
    if (v > best) { best = v; debut = t; }
  }
  return debut;
}

/* les temps de la musique sur la timeline d'un montage, pour une piste musique { s, l, i, rate } */
export function tempsTimeline(a, clip) {
  if (!a || !clip) return [];
  const r = clip.rate || 1;
  return a.beats.map((b, k) => ({ t: clip.s + (b - (clip.i || 0)) / r, f: a.force[k], m: a.mesures.includes(b) })).filter(x => x.t >= clip.s - 1e-6 && x.t <= clip.s + clip.l + 1e-6);
}

/* cale les coupes d'une piste (plans qui se suivent) sur les temps : chaque coupe va au temps le plus proche,
   un plan garde au moins `min` temps. Renvoie [{ s, l, di }] dans l'ordre des plans (di : décalage du début). */
export function caler(plans, temps, min = 1) {
  if (!plans.length || temps.length < 2) return plans.map(p => ({ s: p.s, l: p.l, di: 0 }));
  const T = temps.map(x => x.t), proche = t => T.reduce((b, x) => Math.abs(x - t) < Math.abs(b - t) ? x : b, T[0]);
  const out = []; let prevFin = null;
  for (let k = 0; k < plans.length; k++) {
    const p = plans[k], suivant = plans[k + 1], colle = prevFin != null && Math.abs(p.s - plans[k - 1].s - plans[k - 1].l) < 0.05;
    const s = colle ? prevFin : (p.s <= T[0] ? p.s : proche(p.s));
    let fin = proche(p.s + p.l);
    /* au moins `min` temps par plan */
    const iS = T.findIndex(x => x >= s - 1e-6);
    if (iS >= 0 && T[iS + min] !== undefined && fin < T[iS + min] - 1e-6) fin = T[iS + min];
    if (fin <= s + 0.1) fin = s + Math.max(0.1, p.l);
    /* le dernier plan (après la musique, ou sans suivant collé) garde sa fin si elle est hors de la grille */
    if (!suivant && p.s + p.l > T[T.length - 1] + 0.3) fin = p.s + p.l;
    out.push({ s: +s.toFixed(3), l: +(fin - s).toFixed(3), di: +(s - p.s).toFixed(3) });
    prevFin = fin;
  }
  return out;
}

/* 0..1 : le coup sur chaque temps (pulsation, flash), qui retombe en ~0,2 s */
export function pulsation(temps, t) {
  let v = 0;
  for (const x of temps) { const d = t - x.t; if (d < 0) break; if (d < 0.25) v = Math.max(v, (x.m ? 1 : 0.6) * Math.exp(-d / 0.08)); }
  return v;
}
