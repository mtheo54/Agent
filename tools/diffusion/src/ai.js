/* Monteur Claude : analyse des rushes (images + énergie sonore), plan de montage JSON, pose sur la timeline.
   Trois moteurs : l'application Windows (API Claude via le processus principal), l'artefact (claude.use('sample')),
   ou, sans Claude, un montage automatique basé sur le volume sonore. */
import { S, add, snap } from './state.js';
import { clamp, fr, blobToB64 } from './util.js';
import { peakAt, demoDraw, grab, OD } from './media.js';
import { FXN } from './gl.js';

let sample = null;
export const native = () => window.odNative && window.odNative.claude ? window.odNative : null;
export const setSample = s => { sample = s; };
export const engine = () => native() ? 'native' : sample ? 'sample' : 'auto';

const envStr = m => { if (!m.peaks && !m.demo) return 'inconnue'; let s = ''; for (let x = 0; x < Math.min(m.dur, 180); x += .5) { let a = 0; for (let k = 0; k < 25; k++) a += peakAt(m, x + k / 50); s += Math.min(9, Math.round(a / 25 * 12)); } return s; };
export async function framesOf(m, n) {
  const ts = Array.from({ length: n }, (_, i) => (i + .5) * m.dur / n);
  if (m.demo) { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'), out = []; for (const s of ts) { demoDraw(g, s, 640, 360); out.push(await new Promise(r => c.toBlob(r, 'image/jpeg', .82))); } return { ts, blobs: out }; }
  return { ts, blobs: await grab(m, ts, 360, true) };
}

export const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['titre', 'plans', 'textes', 'elements', 'effets', 'look', 'musique_volume', 'explication'],
  properties: {
    titre: { type: 'string' },
    plans: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['rush', 'in', 'out', 'zoom', 'transition', 'vitesse'], properties: { rush: { type: 'string' }, in: { type: 'number' }, out: { type: 'number' }, zoom: { type: 'string', enum: ['aucun', 'punch', 'lent'] }, transition: { type: 'string', enum: ['aucune', 'flash', 'zoom', 'glisse', 'tourne', 'flou', 'fondu'] }, vitesse: { type: 'number' } } } },
    textes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['debut', 'fin', 'texte', 'mot_fort', 'style', 'anim'], properties: { debut: { type: 'number' }, fin: { type: 'number' }, texte: { type: 'string' }, mot_fort: { type: 'string' }, style: { type: 'string', enum: ['accroche', 'sous-titre', 'encadre'] }, anim: { type: 'string', enum: ['pop', 'monte', 'fondu', 'mot'] } } } },
    elements: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'debut', 'fin', 'texte', 'forme', 'anim', 'matiere', 'modele'], properties: { type: { type: 'string', enum: ['badge', 'cta', 'texte3d', 'carte3d', 'objet3d', 'particules', 'modele3d'] }, debut: { type: 'number' }, fin: { type: 'number' }, texte: { type: 'string' }, forme: { type: 'string', enum: ['noeud', 'tore', 'cristal', 'sphere', 'cube'] }, anim: { type: 'string', enum: ['entree', 'flottement', 'rotation', 'orbite', 'fixe', 'pop', 'tour', 'chute'] }, matiere: { type: 'string', enum: ['origine', 'chrome', 'or', 'laque', 'verre', 'mat', 'neon', 'fil'] }, modele: { type: 'string' } } } },
    effets: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'debut', 'fin', 'intensite'], properties: { type: { type: 'string', enum: Object.keys(FXN) }, debut: { type: 'number' }, fin: { type: 'number' }, intensite: { type: 'number' } } } },
    look: { type: 'string', enum: ['aucun', 'chaud', 'froid', 'punchy', 'film', 'nb', 'nuit'] },
    musique_volume: { type: 'number' },
    explication: { type: 'string' }
  }
};

function promptFor({ rush, p, mo, D, style, note, models, desc }) {
  const o = OD();
  return `Tu es le monteur vidéo d'un créateur qui vend ses plugins audio. Monte une publicité ${S.ratio === '9:16' ? 'verticale (TikTok / Shorts)' : 'horizontale (YouTube)'} d'environ ${D} secondes pour le plugin ${p.n} (« ${p.d} »).
Modèle gagnant à respecter : ${mo ? `étapes ${o.SCH[mo.s].map(x => `${x[0]} (${x[1]} s)`).join(' → ')} ; direction artistique : ${o.DA[mo.d].n} ; formule de titre : ${mo.form} ; exemple de titre : « ${o.title(mo, p, 0)} »` : 'accroche, démo, résultat, appel à l\'action'}.
Style des pubs de la chaîne : ${style}
${note ? `Consigne du créateur : ${note}\n` : ''}Rushes (les images jointes sont dans l'ordre indiqué) :
${desc}
${models.length ? `Modèles 3D importés par le créateur (élément "modele3d", champ "modele" = id) : ${models.map(m => `"${m.id}" (${m.name}${m.anims.length ? ', animé' : ''})`).join(', ')}. Utilise-les en priorité pour la 3D, sur 2 à 4 s.\n` : ''}Règles : n'utilise que des intervalles qui existent (0 ≤ in < out ≤ durée du rush) ; garde les passages où le son est fort ou change, coupe les silences ; commence par le moment le plus accrocheur ; plans de 0,8 à 4 s ; durée totale des plans = durée visée ; les 3 dernières secondes portent l'écran final (élément "cta") par-dessus le dernier plan ; textes en français, 6 mots maximum, sans emoji, un mot fort par texte qui apparaît dans le texte ; les temps des textes et éléments sont ceux de la vidéo finale ; textes jamais superposés entre eux.
Habillage disponible, à doser avec goût (pas d'effet en continu sauf grain léger) : éléments 3D ("texte3d" avec "texte", "carte3d" qui montre le produit, "objet3d" avec "forme", "particules", "modele3d") avec "anim" (entree, flottement, rotation, orbite, fixe, pop, tour, chute) et "matiere" (origine, chrome, or, laque, verre, mat, neon, fil) ; effets plein écran (${Object.entries(FXN).map(([k, n]) => `"${k}" ${n.toLowerCase()}`).join(', ')}) avec "intensite" de 0 à 100 ; un glitch dure 0,2 à 0,5 s, sur une coupe forte. Chaque plan peut entrer avec une transition (flash, zoom, glisse, tourne, flou, fondu ; « aucune » le plus souvent, une transition marquée toutes les 2 ou 3 coupes) et une vitesse (1 normale, 0,5 ralenti sur un moment fort, 2 pour accélérer un réglage long ; la durée à l'écran vaut (out − in) / vitesse). Un « look » couleur s'applique à tous les plans. Un élément 3D ne doit pas cacher le passage qui montre le plugin. Champs inutiles : chaîne vide.
Réponds uniquement avec ce JSON : {"titre":"…","plans":[{"rush":"id","in":0,"out":2.5,"zoom":"aucun|punch|lent","transition":"aucune|flash|zoom|glisse|tourne|flou|fondu","vitesse":1}],"textes":[{"debut":0,"fin":2,"texte":"…","mot_fort":"…","style":"accroche|sous-titre|encadre","anim":"pop|monte|fondu|mot"}],"elements":[{"type":"…","debut":0,"fin":3,"texte":"","forme":"noeud","anim":"entree","matiere":"chrome","modele":""}],"effets":[{"type":"glitch","debut":0,"fin":0.3,"intensite":60}],"look":"aucun|chaud|froid|punchy|film|nb|nuit","musique_volume":0.35,"explication":"2 phrases sur tes choix"}`;
}

/* demande le plan à Claude ; lève une erreur si Claude n'est pas joignable */
export async function askClaude({ rush, p, mo, D, style, note, steps }) {
  const per = Math.max(3, Math.floor(12 / rush.length)), imgs = [];
  steps(0);
  for (const m of rush.slice(0, 3)) { const f = await framesOf(m, Math.min(per, Math.max(3, Math.ceil(m.dur / 3)))); imgs.push(...f.blobs); m._ts = f.ts; }
  steps(1); let n = 0;
  const desc = rush.slice(0, 3).map(m => `- id "${m.id}", fichier « ${m.name} », durée ${m.dur.toFixed(1)} s. Énergie sonore par demi-seconde (0 silence, 9 fort) : ${envStr(m)}. Images : ${m._ts.map(s => `image ${++n} à ${s.toFixed(1)} s`).join(', ')}.`).join('\n');
  const models = S.media.filter(m => m.type === 'model');
  const prompt = promptFor({ rush, p, mo, D, style, note, models, desc });
  steps(2);
  if (native()) {
    const images = await Promise.all(imgs.map(blobToB64));
    const r = await native().claude({ prompt, images, schema: PLAN_SCHEMA });
    if (r.error) throw Object.assign(new Error(r.error), { code: r.code });
    return r.plan;
  }
  if (sample) return sample.json(prompt, { images: imgs, modelTier: 'default' });
  throw Object.assign(new Error('Claude indisponible'), { code: 'none' });
}
export async function learnStyle(file) {
  const m = { id: 'ref', name: file.name, url: URL.createObjectURL(file), dur: 0 };
  try {
    const v = document.createElement('video'); v.src = m.url; await new Promise(r => { v.onloadedmetadata = r; v.onerror = r; }); m.dur = v.duration || 15;
    const f = await framesOf(m, 8);
    const q = `Voici 8 images extraites dans l'ordre d'une publicité vidéo de ${m.dur.toFixed(0)} s pour un plugin audio. Décris son style de montage pour qu'un monteur le reproduise : rythme des coupes, accroche, typographie et couleur des sous-titres, position des textes, éléments graphiques et 3D, écran final. 5 phrases maximum, en français, sans titre ni liste.`;
    if (native()) { const r = await native().claude({ prompt: q, images: await Promise.all(f.blobs.map(blobToB64)) }); if (r.error) throw new Error(r.error); return r.text.trim(); }
    if (sample) return (await sample(q, { images: f.blobs, modelTier: 'default' })).text.trim();
    throw new Error('Claude indisponible');
  } finally { URL.revokeObjectURL(m.url); }
}

/* montage sans Claude : passages les plus forts, le plus fort en ouverture */
export function autoPlan(m, p, mo, D) {
  const o = OD(), n = Math.floor(m.dur * 2), w = [];
  for (let i = 0; i < n; i++) { let a = 0; for (let k = 0; k < 25; k++) a += peakAt(m, i / 2 + k / 50); w.push({ i, a: m.peaks || m.demo ? a : Math.random() }); }
  const keep = new Set([...w].sort((x, y) => y.a - x.a).slice(0, Math.ceil(D * 2)).map(o => o.i)); const segs = []; let cur = null;
  for (let i = 0; i < n; i++) if (keep.has(i)) { if (cur && cur.out === i / 2) cur.out = (i + 1) / 2; else { cur = { in: i / 2, out: (i + 1) / 2 }; segs.push(cur); } }
  const seg = segs.filter(s => s.out - s.in >= .9).flatMap(s => { const r = []; for (let a = s.in; a < s.out - .4; a += 3) r.push({ in: a, out: Math.min(s.out, a + 3) }); return r; });
  const best = seg.reduce((b, s) => { let a = 0; for (let x = s.in; x < s.out; x += .1) a += peakAt(m, x); return a / (s.out - s.in) > b.a ? { s, a: a / (s.out - s.in) } : b; }, { s: seg[0], a: -1 }).s;
  const order = best ? [best, ...seg.filter(s => s !== best)] : [{ in: 0, out: Math.min(m.dur, D) }]; let tot = 0; const plans = [];
  for (const s of order) { if (tot >= D) break; const l = Math.min(s.out - s.in, D - tot); plans.push({ rush: m.id, in: s.in, out: s.in + l, zoom: plans.length % 2 ? 'aucun' : 'punch', transition: plans.length === 0 ? 'flash' : plans.length % 3 === 0 ? 'glisse' : plans.length % 3 === 2 ? 'zoom' : 'aucune', vitesse: 1 }); tot += l; }
  const hook = mo ? o.title(mo, p, 0) : `${p.n} : écoute ça`;
  const tx = [{ debut: 0, fin: 2.2, texte: hook.split(' ').slice(0, 6).join(' '), mot_fort: p.n, style: 'accroche', anim: 'pop' }], cap = ['Sans le plugin', `Avec ${p.n}`, 'Écoute la différence', 'Un seul réglage'];
  for (let s = 2.6, k = 0; s < tot - 3.5; s += 3.2, k++) tx.push({ debut: s, fin: Math.min(s + 2.4, tot - 3.2), texte: cap[k % cap.length], mot_fort: k % cap.length === 1 ? p.n : cap[k % cap.length].split(' ').pop(), style: 'sous-titre', anim: k % 2 ? 'monte' : 'mot' });
  const cuts = []; let acc = 0; plans.slice(0, -1).forEach((x, i) => { acc += x.out - x.in; if (i % 2 === 0) cuts.push(acc); });
  const fxs = [{ type: 'grain', debut: 0, fin: tot, intensite: 22 }, ...cuts.map(c => ({ type: 'glitch', debut: Math.max(0, c - .12), fin: c + .18, intensite: 65 }))];
  const mdl = S.media.find(x => x.type === 'model');
  const els = [{ type: 'texte3d', debut: 2.3, fin: 4.6, texte: p.n, anim: 'entree', matiere: 'laque' }, { type: 'particules', debut: Math.max(0, tot - 3), fin: tot }, { type: 'badge', debut: 0, fin: Math.max(0, tot - 3) }, { type: 'cta', debut: Math.max(0, tot - 3), fin: tot, texte: S.ratio === '9:16' ? 'Lien en bio' : 'Lien en description' }];
  if (mdl) els.push({ type: 'modele3d', modele: mdl.id, debut: Math.min(8, tot / 2), fin: Math.min(11, tot - 3.2), anim: 'tour', matiere: 'origine' });
  return { titre: hook, look: 'punchy', plans, textes: tx, effets: fxs, elements: els, musique_volume: .3, explication: 'Montage fait sur place à partir du volume sonore : les passages les plus forts sont gardés, le plus fort en ouverture.' };
}

/* pose le plan sur la timeline */
export function build(plan, rush, music, p, applyPreset) {
  if (!plan || !Array.isArray(plan.plans)) throw new Error('plan');
  snap(); S.clips = []; let s = 0; const num = (v, d = 0) => isFinite(+v) ? +v : d;
  plan.plans.forEach(x => { const m = rush.find(r => r.id === x.rush) || rush[0]; const a = clamp(num(x.in), 0, m.dur - .1), b = clamp(num(x.out), a + .1, m.dur), l = fr(b - a); if (l < .1) return; const rate = [.25, .5, .75, 1, 1.5, 2, 3].reduce((b, r) => Math.abs(r - num(x.vitesse, 1)) < Math.abs(b - num(x.vitesse, 1)) ? r : b, 1), L2 = fr(l / rate), TR = { flash: 'flash', zoom: 'zoom', glisse: 'glisse', tourne: 'tourne', flou: 'flou', fondu: 'fondu' };
    const look = { chaud: 1, froid: 1, punchy: 1, film: 1, nb: 1, nuit: 1 }[plan.look] ? plan.look : undefined;
    add({ k: 'video', tr: 'v', s: fr(s), l: L2, i: a, m: m.id, rate, look, tin: TR[x.transition], tinD: x.transition === 'flash' ? .25 : .35, zoom: ['punch', 'lent'].includes(x.zoom) ? x.zoom : 'aucun' }); s += L2; });
  const T = s;
  (plan.textes || []).forEach(x => {
    const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, a + 2), a + .3, T); if (b - a < .3 || !x.texte) return; const st = ['accroche', 'sous-titre', 'encadre'].includes(x.style) ? x.style : 'sous-titre';
    add({ k: 'text', tr: 't', s: fr(a), l: fr(b - a), txt: String(x.texte).slice(0, 80), hl: String(x.mot_fort || '').slice(0, 40), style: st, anim: ['pop', 'monte', 'fondu', 'mot'].includes(x.anim) ? x.anim : st === 'sous-titre' ? 'monte' : 'pop', size: st === 'accroche' ? 95 : st === 'encadre' ? 62 : 70, y: st === 'accroche' ? 22 : st === 'encadre' ? 62 : 72, p: p.id });
  });
  const els = plan.elements || [];
  if (!els.some(e => e.type === 'cta')) els.push({ type: 'cta', debut: Math.max(0, T - 3), fin: T });
  if (!els.some(e => e.type === 'badge')) els.push({ type: 'badge', debut: 0, fin: Math.max(0, T - 3) });
  const D3K = { texte3d: 'texte', carte3d: 'carte', objet3d: 'objet', particules: 'particules', modele3d: 'modele' };
  els.forEach(x => {
    const k3 = D3K[x.type]; if (!k3) return; const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, a + 2), a + .3, T);
    let mdl = null; if (k3 === 'modele') { mdl = S.media.find(m => m.id === x.modele && m.type === 'model') || S.media.find(m => m.type === 'model'); if (!mdl) return; }
    const preset = ['pop', 'tour', 'chute'].includes(x.anim) ? x.anim : null;
    const an = ['entree', 'flottement', 'rotation', 'orbite', 'fixe'].includes(x.anim) ? x.anim : preset ? 'flottement' : k3 === 'texte' ? 'entree' : k3 === 'particules' ? 'fixe' : 'flottement';
    const c = add({ k: 'd3', tr: 'd', k3, s: fr(a), l: fr(b - a), m: mdl ? mdl.id : undefined, txt: k3 === 'texte' ? String(x.texte || '').slice(0, 24) : '', forme: ['noeud', 'tore', 'cristal', 'sphere', 'cube'].includes(x.forme) ? x.forme : 'noeud', mat: x.matiere || (k3 === 'modele' ? 'origine' : 'chrome'), anim: an, scale: k3 === 'texte' ? 90 : k3 === 'objet' ? 70 : 90, x: 0, y: k3 === 'texte' ? -18 : 0, react: k3 === 'particules' ? 70 : 40, shadow: k3 === 'modele', depth: 30, bevel: 3, p: p.id });
    if (preset) applyPreset(c, preset);
  });
  (plan.effets || []).forEach(x => { if (!FXN[x.type]) return; const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, a + .3), a + .1, T); add({ k: 'fx', tr: 'x', fxk: x.type, s: fr(a), l: fr(b - a), amt: clamp(Math.round(num(x.intensite, 60)), 0, 100), react: 60 }); });
  els.forEach(x => { if (!['badge', 'cta'].includes(x.type)) return; const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, T), a + .3, T); add({ k: x.type, tr: 'e', s: fr(a), l: fr(b - a), txt: x.type === 'cta' ? String(x.texte || (S.ratio === '9:16' ? 'Lien en bio' : 'Lien en description')).slice(0, 30) : '', p: p.id }); });
  if (music) add({ k: 'audio', tr: 'm', s: 0, l: Math.min(T, music.dur), m: music.id, vol: clamp(num(plan.musique_volume, .3), 0, 1), fade: 1 });
  S.name = String(plan.titre || S.name).slice(0, 90); S.selId = null; S.t = 0;
  return T;
}
