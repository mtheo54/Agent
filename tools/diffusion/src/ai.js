/* Monteur Claude : analyse des rushes (images + énergie sonore), plan de montage JSON, pose sur la timeline.
   Trois moteurs : l'application Windows (API Claude via le processus principal), l'artefact (claude.use('sample')),
   ou, sans Claude, un montage automatique basé sur le volume sonore. */
import { S, add, snap } from './state.js';
import { clamp, fr, blobToB64 } from './util.js';
import { peakAt, demoDraw, grab, OD } from './media.js';
import { FXN } from './gl.js';
import * as REC from './recent.js';

let sample = null;
export const native = () => window.odNative && window.odNative.claude ? window.odNative : null;
export const setSample = s => { sample = s; };
export const sampleJSON = p => sample ? sample.json(p, { modelTier: 'default' }) : Promise.resolve(null);
export const engine = () => native() ? 'native' : sample ? 'sample' : 'auto';

const envStr = m => { if (!m.peaks && !m.demo) return 'inconnue'; let s = ''; for (let x = 0; x < Math.min(m.dur, 180); x += .5) { let a = 0; for (let k = 0; k < 25; k++) a += peakAt(m, x + k / 50); s += Math.min(9, Math.round(a / 25 * 12)); } return s; };
export async function framesOf(m, n) {
  const ts = Array.from({ length: n }, (_, i) => (i + .5) * m.dur / n);
  if (m.demo) { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'), out = []; for (const s of ts) { demoDraw(g, s, 640, 360); out.push(await new Promise(r => c.toBlob(r, 'image/jpeg', .82))); } return { ts, blobs: out }; }
  return { ts, blobs: await grab(m, ts, 360, true) };
}

export const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['titre', 'habillage', 'noel', 'plans', 'textes', 'elements', 'effets', 'look', 'musique_volume', 'explication'],
  properties: {
    titre: { type: 'string' },
    habillage: { type: 'string', enum: ['abrasion', 'classique'] },
    noel: { type: 'boolean' },
    plans: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['rush', 'in', 'out', 'zoom', 'transition', 'vitesse'], properties: { rush: { type: 'string' }, in: { type: 'number' }, out: { type: 'number' }, zoom: { type: 'string', enum: ['aucun', 'punch', 'lent'] }, transition: { type: 'string', enum: ['aucune', 'flash', 'zoom', 'glisse', 'tourne', 'flou', 'fondu'] }, vitesse: { type: 'number' } } } },
    textes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['debut', 'fin', 'texte', 'mot_fort', 'style', 'anim'], properties: { debut: { type: 'number' }, fin: { type: 'number' }, texte: { type: 'string' }, mot_fort: { type: 'string' }, style: { type: 'string', enum: ['pixel', 'terminal', 'accroche', 'sous-titre', 'encadre'] }, anim: { type: 'string', enum: ['pop', 'monte', 'fondu', 'mot', 'aucune'] } } } },
    elements: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'debut', 'fin', 'texte', 'forme', 'anim', 'matiere', 'modele', 'recherche'], properties: { type: { type: 'string', enum: ['badge', 'cta', 'neige', 'texte3d', 'carte3d', 'objet3d', 'particules', 'modele3d'] }, debut: { type: 'number' }, fin: { type: 'number' }, texte: { type: 'string' }, forme: { type: 'string', enum: ['noeud', 'tore', 'cristal', 'sphere', 'cube'] }, anim: { type: 'string', enum: ['entree', 'flottement', 'rotation', 'orbite', 'fixe', 'pop', 'tour', 'chute'] }, matiere: { type: 'string', enum: ['origine', 'chrome', 'or', 'laque', 'verre', 'mat', 'neon', 'fil'] }, modele: { type: 'string' }, recherche: { type: 'string' } } } },
    effets: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'debut', 'fin', 'intensite'], properties: { type: { type: 'string', enum: Object.keys(FXN) }, debut: { type: 'number' }, fin: { type: 'number' }, intensite: { type: 'number' } } } },
    look: { type: 'string', enum: ['aucun', 'chaud', 'froid', 'punchy', 'film', 'nb', 'nuit'] },
    musique_volume: { type: 'number' },
    explication: { type: 'string' }
  }
};

/* les pubs RAW 2 déjà faites (dossier raw2/promo du dépôt Twisted), décrites pour servir de référence */
export const REF_RAW2 = `Pubs de référence déjà faites pour RAW 2 (édition Noël, 9:16 et 1:1) :
- LANCEMENT (18 s) : écran noir, lignes de terminal tapées (« > ABRASION // SPEC.NO RAW-02 », « > MOTEUR AUDIO ........ OK », « > 256 FRAMES · 2048 PTS »), « ABRASION PRÉSENTE », la wavetable se dessine, le synthé tombe pile sur le drop, puis 5 fiches d'une mesure chacune (OSCILLATEURS / 2 OSCILLATEURS WAVETABLE / 256 FRAMES · 12 WARPS · FM / AM / RM ; VIE CELLULAIRE / UNE GRILLE VIVANTE / QUI MODULE LE SON EN TEMPS RÉEL ; INSTRUMENTS / 23 INSTRUMENTS RÉELS ; SYNTHÈSE / FILTRE 10 MODES ; THÈMES / 6 THÈMES), carton de fin.
- LE SON (15 s) : « UN SYNTHÉ. », la vraie forme d'onde d'un Wurlitzer, « 23 INSTRUMENTS RÉELS. » qui défilent au rythme, « FUSIONNE-LES. » (instrument sur l'osc A, wavetable sur l'osc B), carton de fin.
- HISTOIRE (29 s) : le bonhomme d'ABRASION tombe, fait coucou (« Salut ! Moi, c'est le bonhomme d'ABRASION. »), allume RAW 2, saute sur le clavier et frappe la note pile avant le drop, montre un détail du plugin par mesure, puis s'assoit dessus (« Il t'attend sur ABRASION. Joyeux Noël ! »).
Charte : noir #0D0D0D, blanc cassé #F4F4F0, orange #FF4D00, alu ; police pixel en majuscules pour les titres, mono pour les lignes techniques ; coupes et impulsions calées sur les temps ; glitch par tranches, aberration et trame pixel sur les coupes ; neige en pixels et badge « ÉDITION NOËL · -50% » pendant la promo ; carton de fin : nom en pixels, offre en orange (« PROMO DE NOËL / JUSQU'À MI-JANVIER »), bouton « DISPONIBLE SUR ABRASION » qui bat la mesure, abrasion.onirique.store, tampon orange « -50% » qui s'écrase.`;
export const isNoel = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15);
const fiche = p => [`Produit : ${p.n} (${p.marque || 'ABRASION'}, ${p.type || 'plugin'}) — ${p.d}.`, p.faits ? `Faits (n'invente aucune autre caractéristique) : ${p.faits}` : '', p.prix ? `Prix : ${p.prix}.` : 'Prix pas encore annoncé : ne cite aucun prix.', p.remise ? `Remise en cours : ${p.remise}.` : '', p.offre ? `Offre sur le carton de fin : ${p.offre.replace(/\n/g, ' / ')}.` : '', p.appel ? `Bouton du carton : « ${p.appel} ». Site : ${p.site}.` : '', p.points && p.points.length ? `Points forts (titre / détail) : ${p.points.map(x => x.join(' / ')).join(' ; ')}.` : ''].filter(Boolean).join('\n');

function promptFor({ rush, p, mo, D, style, note, models, desc }) {
  const o = OD();
  return `Tu es le monteur vidéo d'ABRASION, qui fait des plugins audio (synthés et effets). Monte une publicité ${S.ratio === '9:16' ? 'verticale 9:16 (TikTok, Reels, Shorts)' : S.ratio === '1:1' ? 'carrée 1:1 (fil Instagram, Facebook)' : 'horizontale 16:9 (YouTube)'} d'environ ${D} secondes pour ${p.n}.
${fiche(p)}
${REF_RAW2}
Période : ${isNoel() ? 'promo de Noël en cours (jusqu\'à mi-janvier) : "noel" vaut true, ajoute l\'élément "neige" sur toute la vidéo.' : 'hors promo de Noël : "noel" vaut false, pas de neige.'}
Modèle gagnant à respecter : ${mo ? `étapes ${o.SCH[mo.s].map(x => `${x[0]} (${x[1]} s)`).join(' → ')} ; direction artistique : ${o.DA[mo.d].n} ; formule de titre : ${mo.form} ; exemple de titre : « ${o.title(mo, p, 0)} »` : 'accroche, démo, résultat, appel à l\'action'}.
Style des pubs de la chaîne : ${style}
${note ? `Consigne du créateur : ${note}\n` : ''}Rushes (les images jointes sont dans l'ordre indiqué) :
${desc}
${models.length ? `Modèles 3D importés dans ce projet (élément "modele3d", champ "modele" = id) : ${models.map(m => `"${m.id}" (${m.name}${m.anims.length ? ', animé' : ''})`).join(', ')}. Utilise-les en priorité pour la 3D, sur 2 à 4 s.\n` : ''}${REC.models().length ? `Modèles 3D déjà utilisés dans d'anciennes vidéos (champ "modele" = la clé) : ${REC.models().slice(0, 15).map(m => `"${m.key}" (${m.name}, ${m.n} fois)`).join(', ')}.\n` : ''}Sinon, un "modele3d" peut venir de la bibliothèque gratuite Poly Haven (licence CC0) : laisse "modele" vide et mets dans "recherche" 1 à 3 mots-clés anglais (objets, meubles, instruments, plantes, rochers, lampes ; pas de personnages ni de marques). "recherche" reste vide pour les autres éléments.\nHabillage : "abrasion" (la charte des pubs RAW 2 : badge référence, carton ABRASION, textes "pixel" et "terminal") sauf si le style demandé dit autrement. Textes : "terminal" pour les lignes techniques (une ou deux lignes en majuscules, séparées par un retour à la ligne), "pixel" pour les titres courts en majuscules, les autres styles pour l'habillage classique.
Règles : n'utilise que des intervalles qui existent (0 ≤ in < out ≤ durée du rush) ; garde les passages où le son est fort ou change, coupe les silences ; commence par le moment le plus accrocheur ; plans de 0,8 à 4 s ; durée totale des plans = durée visée ; les 3 dernières secondes portent l'écran final (élément "cta") par-dessus le dernier plan ; textes en français, 6 mots maximum (une ligne terminal peut en avoir 8), sans emoji, uniquement des faits listés plus haut, un mot fort par texte qui apparaît dans le texte ; les temps des textes et éléments sont ceux de la vidéo finale ; textes jamais superposés entre eux.
Habillage disponible, à doser avec goût (pas d'effet en continu sauf grain léger) : éléments 3D ("texte3d" avec "texte", "carte3d" qui montre le produit, "objet3d" avec "forme", "particules", "modele3d") avec "anim" (entree, flottement, rotation, orbite, fixe, pop, tour, chute) et "matiere" (origine, chrome, or, laque, verre, mat, neon, fil) ; effets plein écran (${Object.entries(FXN).map(([k, n]) => `"${k}" ${n.toLowerCase()}`).join(', ')}) avec "intensite" de 0 à 100 ; un glitch dure 0,2 à 0,5 s, sur une coupe forte. Chaque plan peut entrer avec une transition (flash, zoom, glisse, tourne, flou, fondu ; « aucune » le plus souvent, une transition marquée toutes les 2 ou 3 coupes) et une vitesse (1 normale, 0,5 ralenti sur un moment fort, 2 pour accélérer un réglage long ; la durée à l'écran vaut (out − in) / vitesse). Un « look » couleur s'applique à tous les plans. Un élément 3D ne doit pas cacher le passage qui montre le plugin. Champs inutiles : chaîne vide.
Réponds uniquement avec ce JSON : {"titre":"…","habillage":"abrasion","noel":true,"plans":[{"rush":"id","in":0,"out":2.5,"zoom":"aucun|punch|lent","transition":"aucune|flash|zoom|glisse|tourne|flou|fondu","vitesse":1}],"textes":[{"debut":0,"fin":2,"texte":"…","mot_fort":"…","style":"pixel|terminal|accroche|sous-titre|encadre","anim":"pop|monte|fondu|mot|aucune"}],"elements":[{"type":"…","debut":0,"fin":3,"texte":"","forme":"noeud","anim":"entree","matiere":"chrome","modele":"","recherche":""}],"effets":[{"type":"glitch","debut":0,"fin":0.3,"intensite":60}],"look":"aucun|chaud|froid|punchy|film|nb|nuit","musique_volume":0.35,"explication":"2 phrases sur tes choix"}`;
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
export function autoPlan(m, p, mo, D, hab = 'abrasion') {
  const o = OD(), n = Math.floor(m.dur * 2), w = [];
  for (let i = 0; i < n; i++) { let a = 0; for (let k = 0; k < 25; k++) a += peakAt(m, i / 2 + k / 50); w.push({ i, a: m.peaks || m.demo ? a : Math.random() }); }
  const keep = new Set([...w].sort((x, y) => y.a - x.a).slice(0, Math.ceil(D * 2)).map(o => o.i)); const segs = []; let cur = null;
  for (let i = 0; i < n; i++) if (keep.has(i)) { if (cur && cur.out === i / 2) cur.out = (i + 1) / 2; else { cur = { in: i / 2, out: (i + 1) / 2 }; segs.push(cur); } }
  const seg = segs.filter(s => s.out - s.in >= .9).flatMap(s => { const r = []; for (let a = s.in; a < s.out - .4; a += 3) r.push({ in: a, out: Math.min(s.out, a + 3) }); return r; });
  const best = seg.reduce((b, s) => { let a = 0; for (let x = s.in; x < s.out; x += .1) a += peakAt(m, x); return a / (s.out - s.in) > b.a ? { s, a: a / (s.out - s.in) } : b; }, { s: seg[0], a: -1 }).s;
  const order = best ? [best, ...seg.filter(s => s !== best)] : [{ in: 0, out: Math.min(m.dur, D) }]; let tot = 0; const plans = [];
  for (const s of order) { if (tot >= D) break; const l = Math.min(s.out - s.in, D - tot); plans.push({ rush: m.id, in: s.in, out: s.in + l, zoom: plans.length % 2 ? 'aucun' : 'punch', transition: plans.length === 0 ? 'flash' : plans.length % 3 === 0 ? 'glisse' : plans.length % 3 === 2 ? 'zoom' : 'aucune', vitesse: 1 }); tot += l; }
  const hook = mo ? o.title(mo, p, 0) : `${p.n} : écoute ça`, noel = isNoel(), pts = (p.points && p.points.length ? p.points : [[p.n, p.d]]);
  /* même structure que les pubs RAW 2 : terminal, une fiche par plan, carton de fin */
  const tx = [{ debut: 0, fin: 2.4, texte: `${p.marque || 'ABRASION'} // SPEC.NO ${p.spec || ''}\nMOTEUR AUDIO ........ OK`, mot_fort: 'OK', style: 'terminal', anim: 'aucune' }];
  const starts = []; { let a = 0; plans.forEach(x => { starts.push(a); a += x.out - x.in; }); }
  const slots = starts.filter(a => a >= 2.4 && a < tot - 4.5); if (!slots.length && tot > 7.5) slots.push(2.6);
  slots.forEach((a, k) => { const [t1, t2] = pts[k % pts.length], b = Math.min(slots[k + 1] ?? a + 3, tot - 3.6, a + 3.2); if (b - a < .8) return; tx.push({ debut: a + .05, fin: b, texte: t1, mot_fort: (t1.match(/\d[\d×]*/) || t1.split(' ').slice(-1))[0], style: 'pixel', anim: 'pop' }); if (t2 && b - a > 1.4) tx.push({ debut: a + .45, fin: b, texte: t2, mot_fort: '', style: 'terminal', anim: 'aucune', y: 84 }); });
  const cuts = []; let acc = 0; plans.slice(0, -1).forEach((x, i) => { acc += x.out - x.in; if (i % 2 === 0) cuts.push(acc); });
  const fxs = [{ type: 'grain', debut: 0, fin: tot, intensite: 18 }, ...cuts.map(c => ({ type: 'glitch', debut: Math.max(0, c - .12), fin: c + .18, intensite: 65 })), ...(starts[1] ? [{ type: 'pixels', debut: Math.max(0, starts[1] - .1), fin: starts[1] + .35, intensite: 70 }, { type: 'aberration', debut: starts[1], fin: starts[1] + .5, intensite: 60 }] : [])];
  const mdl = S.media.find(x => x.type === 'model'), cta = Math.max(0, tot - 3.5);
  const els = [{ type: 'carte3d', debut: Math.min(2.4, tot / 3), fin: Math.min(4.6, cta), anim: 'chute', matiere: 'origine' }, { type: 'badge', debut: 0, fin: cta }, { type: 'cta', debut: cta, fin: tot, texte: p.appel || 'DISPONIBLE SUR ABRASION' }, ...(noel ? [{ type: 'neige', debut: 0, fin: tot }] : [])];
  if (mdl) els.push({ type: 'modele3d', modele: mdl.id, debut: Math.min(8, tot / 2), fin: Math.min(11, cta - .2), anim: 'tour', matiere: 'origine' });
  if (hab === 'classique') { /* compte OMNIS : accroche et sous-titres classiques, pas de charte ABRASION ni de neige */
    tx.splice(0, tx.length, { debut: 0, fin: 2.2, texte: hook.split(' ').slice(0, 6).join(' '), mot_fort: p.n, style: 'accroche', anim: 'pop' }, ...tx.filter(x => x.style === 'pixel').map((x, k) => ({ ...x, texte: x.texte.charAt(0) + x.texte.slice(1).toLowerCase(), style: 'sous-titre', anim: k % 2 ? 'monte' : 'mot', y: 72 })));
    for (let i = els.length - 1; i >= 0; i--) if (els[i].type === 'neige') els.splice(i, 1);
    return { titre: hook, habillage: 'classique', noel: false, look: 'punchy', plans, textes: tx, effets: fxs, elements: els, musique_volume: .3, explication: 'Montage fait sur place à partir du volume sonore, habillage classique du compte OMNIS.' };
  }
  return { titre: hook, habillage: 'abrasion', noel, look: 'aucun', plans, textes: tx, effets: fxs, elements: els, musique_volume: .3, explication: 'Montage fait sur place à partir du volume sonore, avec la structure des pubs RAW 2 : terminal, une fiche par plan, carton ABRASION.' };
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
    const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, a + 2), a + .3, T); if (b - a < .3 || !x.texte) return; const st = ['pixel', 'terminal', 'accroche', 'sous-titre', 'encadre'].includes(x.style) ? x.style : 'sous-titre';
    add({ k: 'text', tr: 't', s: fr(a), l: fr(b - a), txt: String(x.texte).replace(/\\n/g, '\n').slice(0, 90), hl: String(x.mot_fort || '').slice(0, 40), style: st, anim: ['pop', 'monte', 'fondu', 'mot', 'aucune'].includes(x.anim) ? x.anim : st === 'sous-titre' ? 'monte' : st === 'terminal' ? 'aucune' : 'pop', size: st === 'accroche' ? 95 : st === 'pixel' ? 90 : st === 'encadre' ? 62 : 70, y: num(x.y) || (st === 'accroche' || st === 'pixel' ? (S.ratio === '9:16' ? 22 : 30) : st === 'terminal' ? 30 : st === 'encadre' ? 62 : 72), p: p.id });
  });
  const els = plan.elements || [];
  if (!els.some(e => e.type === 'cta')) els.push({ type: 'cta', debut: Math.max(0, T - 3.5), fin: T });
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
  const hud = plan.habillage !== 'classique' ? 'hud' : undefined, noel = !!plan.noel;
  if (noel && !els.some(e => e.type === 'neige')) els.push({ type: 'neige', debut: 0, fin: T });
  els.forEach(x => { if (!['badge', 'cta', 'neige'].includes(x.type)) return; const a = clamp(num(x.debut), 0, T), b = clamp(num(x.fin, T), a + .3, T); add({ k: x.type, tr: 'e', s: fr(a), l: fr(b - a), txt: x.type === 'cta' ? String(x.texte || p.appel || 'DISPONIBLE SUR ABRASION').slice(0, 34) : '', v: x.type === 'neige' ? undefined : hud, noel: x.type === 'badge' ? noel : undefined, n: x.type === 'neige' ? 170 : undefined, p: p.id }); });
  if (music) add({ k: 'audio', tr: 'm', s: 0, l: Math.min(T, music.dur), m: music.id, vol: clamp(num(plan.musique_volume, .3), 0, 1), fade: 1 });
  S.name = String(plan.titre || S.name).slice(0, 90); S.selId = null; S.t = 0;
  return T;
}
