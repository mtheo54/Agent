/* Sous-titres mot à mot SANS IA : le texte (paroles, script) est posé sur la voix d'après l'énergie du son.
   - zonesVoix : les passages où ça parle/chante (énergie au-dessus d'un seuil adaptatif, trous de plus de 0,18 s) ;
   - placerMots : chaque mot reçoit un instant, au prorata de ses syllabes, à l'intérieur des zones de voix ;
   - grouper : des sous-titres de N mots, coupés sur la ponctuation et les silences.
   Calcul local, quelques millisecondes : rien ne part sur Internet, aucun modèle à charger.
   Fonctions pures (test : test/soustitres.test.cjs). */

const VOY = /[aeiouyàâäéèêëîïôöùûüœæ]+/gi;
/* syllabes approximatives (français et anglais) : groupes de voyelles, e muet final retiré */
export function syllabes(mot) {
  const w = String(mot || '').toLowerCase().replace(/[^a-zàâäéèêëîïôöùûüçœæ0-9']/g, '');
  if (!w) return 0;
  if (/^\d+$/.test(w)) return Math.max(1, w.length);           /* « 120 » se dit en plusieurs syllabes */
  let n = (w.match(VOY) || []).length;
  if (n > 1 && /[^aeiouyàâäéèêëîïôöùûü]es?$/.test(w)) n--;             /* e muet final : « chambre », « portes » */
  return Math.max(1, n);
}

/* env : énergie par trame (0..1), hop : durée d'une trame (s). Renvoie [[début, fin], …] en secondes. */
export function zonesVoix(env, hop, { trou = 0.18, min = 0.12 } = {}) {
  if (!env || !env.length) return [];
  const tri = Array.from(env).sort((a, b) => a - b), bas = tri[Math.floor(tri.length * 0.2)], haut = tri[Math.floor(tri.length * 0.95)];
  const seuil = bas + (haut - bas) * 0.22, z = [];
  let d = -1;
  for (let i = 0; i <= env.length; i++) {
    const on = i < env.length && env[i] > seuil;
    if (on && d < 0) d = i;
    if (!on && d >= 0) { z.push([d * hop, i * hop]); d = -1; }
  }
  const out = [];
  for (const x of z) { const p = out[out.length - 1]; if (p && x[0] - p[1] < trou) p[1] = x[1]; else out.push([...x]); }
  return out.filter(x => x[1] - x[0] >= min);
}

/* les mots du texte placés sur [debut, fin] : dans les zones de voix si elles existent, sinon réguliers */
export function placerMots(texte, zones, debut, fin) {
  const mots = String(texte || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!mots.length || !(fin > debut)) return [];
  let Z = (zones || []).map(([a, b]) => [Math.max(a, debut), Math.min(b, fin)]).filter(([a, b]) => b - a > 0.05);
  if (!Z.length) Z = [[debut, fin]];
  const poids = mots.map(m => syllabes(m) + 0.3);   /* les pauses sont déjà hors des zones de voix */
  const totP = poids.reduce((s, x) => s + x, 0), totZ = Z.reduce((s, [a, b]) => s + b - a, 0);
  /* temps de voix cumulé -> temps réel (saute les silences) */
  const reel = (u, debutMot) => { let r = u; for (const [a, b] of Z) { if (debutMot ? r < b - a - 1e-6 : r <= b - a + 1e-6) return a + r; r -= b - a; } return Z[Z.length - 1][1]; };
  const out = []; let u = 0;
  for (let k = 0; k < mots.length; k++) {
    const t0 = reel(u, true); u += poids[k] / totP * totZ; const t1 = reel(u, false);
    out.push({ w: mots[k], t0: +t0.toFixed(3), t1: +Math.max(t0 + 0.06, t1).toFixed(3) });
  }
  return out;
}

/* sous-titres de `parGroupe` mots au plus : coupés après une ponctuation, sur un silence, ou à `maxDuree` s */
export function grouper(mots, parGroupe = 3, maxDuree = 2.4) {
  const g = []; let cur = [];
  const pousser = () => { if (!cur.length) return; g.push({ debut: cur[0].t0, fin: cur[cur.length - 1].t1, texte: cur.map(x => x.w).join(' '), mots: cur.map(x => ({ w: x.w, t: +(x.t0 - cur[0].t0).toFixed(3) })) }); cur = []; };
  for (let k = 0; k < mots.length; k++) {
    const m = mots[k], suiv = mots[k + 1];
    cur.push(m);
    const ponct = /[.!?…,;:]$/.test(m.w), silence = suiv && suiv.t0 - m.t1 > 0.25, long = m.t1 - cur[0].t0 >= maxDuree;
    if (cur.length >= parGroupe || ponct || silence || long) pousser();
  }
  pousser();
  /* un sous-titre reste au moins 0,35 s, sans chevaucher le suivant */
  g.forEach((x, k) => { const n = g[k + 1]; x.fin = +Math.min(n ? n.debut : Infinity, Math.max(x.fin, x.debut + 0.35)).toFixed(3); });
  return g;
}

/* les n meilleurs passages de `sec` s d'une musique analysée (beat.js), sans recouvrement, dans l'ordre du score */
export function passages(a, sec, n) {
  if (!a || !(sec > 0)) return [];
  if (a.duree <= sec) return [0];
  const e = a.energie, h = a.hop, L = Math.round(sec / h), cand = [];
  for (const t of a.mesures.length ? a.mesures : a.beats) {
    const i0 = Math.round(t / h); if (i0 + L > e.length) break;
    let s = 0; for (let i = i0; i < i0 + L; i++) s += e[i];
    let av = 0; for (let i = Math.max(0, i0 - 50); i < i0; i++) av += e[i];
    cand.push({ t, v: s / L + (i0 >= 50 ? 0.3 * Math.max(0, s / L - av / 50) : 0) });
  }
  cand.sort((x, y) => y.v - x.v);
  const pris = [];
  for (const c of cand) { if (pris.length >= n) break; if (pris.every(p => Math.abs(p - c.t) >= sec - 1e-6)) pris.push(c.t); }
  return pris;
}

/* ---------- ce que le monteur apprend de tes retouches (aucune IA : des statistiques sur tes choix) ---------- */
/* obs : { cle: [valeurs…] } (les 30 dernières). Une préférence n'est retenue qu'après 3 retouches dans le même sens. */
export function noter(obs, cle, v) {
  const o = { ...(obs || {}) }; o[cle] = [...(o[cle] || []), v].slice(-30); return o;
}
export function appris(obs, cle, defaut) {
  const l = (obs && obs[cle]) || [];
  if (l.length < 3) return defaut;
  if (typeof l[0] === 'number') { const t = [...l].sort((a, b) => a - b); return t[Math.floor(t.length / 2)]; }
  const c = {}; l.forEach(x => { c[x] = (c[x] || 0) + 1; });
  const [best, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return n >= 3 ? best : defaut;
}
/* le résumé lisible de ce qui a été appris */
export function resumeAppris(obs) {
  const NOMS = { stMots: v => `${v} mot${v > 1 ? 's' : ''} par sous-titre`, stTaille: v => `taille ${v}`, stY: v => `hauteur ${v} %`, stAnim: v => `entrée « ${v} »`, beatMin: v => `${v} temps par plan au moins` };
  return Object.keys(NOMS).map(k => { const v = appris(obs, k, null); return v == null ? null : NOMS[k](v); }).filter(Boolean);
}
