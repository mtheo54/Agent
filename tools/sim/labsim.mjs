/* Le labo d'OMNIS face à un faux TikTok : est-ce qu'il découvre seul ce qui fait percer, et combien de vues ça rapporte ?
   Vrai code : tools/sim/omnissim.cpp (Lab.hpp : récompense, croyances, Thompson, découvertes ; ContentPlan.hpp).
   Simulé : le public. Chaque levier a un effet CACHÉ sur les vues (en doublements) ; les tendances rapportent gros
   quand elles sont fraîches, puis plus rien ; la chaîne gagne des abonnés avec ses vues. Bruit réaliste (±60 % d'une
   vidéo à l'autre à choix égaux).
   Trois stratégies, mêmes graines : « labo » (OMNIS apprend), « hasard » (bras tirés au hasard), « oracle » (connaît la
   vérité : le plafond).
   Usage : node tools/sim/labsim.mjs chemin/omnissim [vidéos=100] [graines=5] [rapport.md] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), training = path.join(root, 'assets/persona/tiktok.json');
const [bin, NV = '100', NS = '5', OUT] = process.argv.slice(2);
if (!bin) { console.error('usage : node labsim.mjs omnissim [vidéos] [graines] [rapport.md]'); process.exit(2); }
const LAB = JSON.parse(fs.readFileSync(training, 'utf8')).labo;

/* la vérité cachée (log2 des vues) */
const EFFET = {
  accroche: { chiffre: .35, erreur: .25, resultat: .3, secret: .1, question: 0, defi: .05, pov: -.1 },
  fin: { boucle: .35, sauvegarde: .2, question: .1, suite: .15, chute: 0 },
  duree: { court: .05, moyen: .25, long: -.05, tres_long: -.35 },
  heure: { '07': -.25, 12: 0, 17: .1, 19: .3, 21: .15 },
  legende: { mots_cles: .25, question: .1, courte: 0 },
  hashtags: { niche3: .1, mix5: 0 },
  ouverture: { promesse: .15, resultat: .25, omnis: 0 },
  source: { banque: 0, tendance: 0, demande: .3 }, /* tendance : selon sa fraîcheur, plus bas */
  /* bruitages : personne ne sait (publicsim_rapport.md) ; LABSIM_BRUIT=aide|nuit|rien, tailles tirées du public simulé
     (moyenne tournages / captures : de -0,2 à +0,27 doublement avec un tournage, ±0,1 sans) */
  bruitages: { aide: { aucun: 0, clics: .08, complet: .18 }, nuit: { aucun: 0, clics: -.08, complet: -.14 }, rien: { aucun: 0, clics: 0, complet: 0 } }[process.env.LABSIM_BRUIT || 'rien']
};
/* bruitages, au détail (public simulé, extrêmes de la fourchette) : plus fort sur un tuto filmé (clics à l'écran) ;
   sans tournage, « clics » ne joue rien. LABSIM_JOUE=0 : Omnis Diffusion renvoie le bras demandé au lieu du bras joué ; LABSIM_JOUE=retire : il ne renvoie rien */
const BRUIT = { aide: { tournage: { clics: .15, complet: .27 }, autre: { clics: 0, complet: .1 } }, nuit: { tournage: { clics: -.13, complet: -.19 }, autre: { clics: 0, complet: -.08 } }, rien: null }[process.env.LABSIM_BRUIT || 'rien'];
const JOUE = process.env.LABSIM_JOUE || '1'; /* 1 : bras joué ; 0 : bras demandé ; retire : rien appris quand le bras demandé n'a pas pu jouer */
const SHIFT = process.env.LABSIM_SHIFT === '1';
const EFFET2 = { ...EFFET, accroche: { ...EFFET.accroche, chiffre: .05, erreur: .4 }, fin: { ...EFFET.fin, boucle: .05, question: .35 }, heure: { ...EFFET.heure, 19: 0, 12: .3 } };
const GOUT = { 'tuto-logiciel': 1.3, 'tech-lol': 1.25, 'reponse-commentaire': 1.1, 'mythe-vrai': 1.1, top: 1, serie: 1, pov: .9, troll: .85, histoire: .75 };
const ORACLE = Object.fromEntries(Object.entries(EFFET).map(([l, a]) => [l, l === 'source' ? 'tendance' : Object.entries(a).sort((x, y) => y[1] - x[1])[0][0]]));
const TRENDS = ['le nouveau patch de LoL', 'la mise à jour de FL Studio', 'le nouvel outil IA de Premiere Pro', 'le rework de champion', 'la nouvelle saison classée', 'la mise à jour de CapCut', 'les changements de jungle', 'le nouveau plugin gratuit', 'la nouvelle fonction de DaVinci', 'les nerfs de la semaine', 'le retour d\'un vieux mode de jeu', 'le nouveau raccourci Windows', 'l\'événement esport du week-end', 'la refonte des objets', 'la nouvelle version d\'OBS', 'le skin le plus attendu', 'les buffs de la semaine'];
const DEMANDES = ['le wave management', 'les raccourcis de Premiere Pro', 'le sidechain dans FL Studio', 'le build de Jinx', 'OBS pour streamer sans lag', 'les masques dans After Effects'];

function simulate(mode, seed0) {
  let seed = seed0 >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'labsim-')), bridge = path.join(work, 'OMNIS'), state = path.join(work, 'etat.json');
  ['propositions', 'retours'].forEach(d => fs.mkdirSync(path.join(bridge, d), { recursive: true }));
  const env = { ...process.env, OMNIS_LABO: mode === 'hasard' ? '0' : '1', OMNIS_FORCE: mode === 'oracle' ? JSON.stringify(ORACLE) : '' };
  const trendAge = {}, rows = []; let abonnes = 200, ti = 0, last = null;
  for (let k = 0; k < +NV; k++) {
    if (k % 5 === 0) { const s = []; for (let i = 0; i < 2; i++) { const t = TRENDS[ti++ % TRENDS.length] + (ti > TRENDS.length ? ` (${Math.ceil(ti / TRENDS.length)})` : ''); trendAge[t] = k; s.push({ sujet: t, pourquoi: 'tout le monde en parle' }); } fs.writeFileSync(path.join(work, 'tendances.json'), JSON.stringify({ sujets: s })); }
    if (k % 4 === 2) fs.appendFileSync(path.join(bridge, 'demandes.txt'), DEMANDES[Math.floor(rnd() * DEMANDES.length)] + '\n');
    const o = JSON.parse(execFileSync(bin, [training, bridge, state, String(1796630400 + k * 43200), String(seed0 * 1000 + k)], { env }).toString());
    if (!o.id) continue;
    const ex = o.experience || {}, exD = { ...ex }, prop = JSON.parse(fs.readFileSync(path.join(bridge, 'propositions', o.id + '.json'), 'utf8'));
    const T = SHIFT && k >= 60 ? EFFET2 : EFFET; /* changement d'algorithme en cours de route (LABSIM_SHIFT=1) */
    let e = 0; for (const [l, a] of Object.entries(ex)) if (l !== 'bruitages' || !BRUIT) e += (T[l] && T[l][a]) || 0;
    if (BRUIT && ex.bruitages) {
      const tg = o.format === 'tuto-logiciel', joue = ex.bruitages === 'clics' && !tg ? 'aucun' : ex.bruitages;
      e += (BRUIT[tg ? 'tournage' : 'autre'][joue]) || 0;
      if (JOUE === 'retire' && joue !== ex.bruitages) delete ex.bruitages;
      else if (JOUE === '1') ex.bruitages = joue; /* ce que le labo lira dans le retour */
    }
    if (ex.source === 'tendance') { const age = k - (trendAge[o.sujet] ?? -99); e += age <= 4 ? .7 : .1; }
    const pct = Math.max(10, Math.min(90, 52 + 10 * e + 5 * gauss()));
    const vues = Math.round(600 * (GOUT[o.format] || 1) * (1 + .5 * Math.log2(1 + abonnes / 2000)) * 2 ** (e + .65 * gauss()));
    const partages = Math.round(vues * Math.max(0, .004 + .01 * e + .002 * gauss()));
    abonnes += vues * .004 * 2 ** (e / 2); /* la croissance sature : les abonnés aident, sans effet boule de neige infini */
    fs.writeFileSync(path.join(bridge, 'retours', o.id + '.json'), JSON.stringify({ schema: 'omnis-pont/1', id: o.id, format: o.format, sujet: o.sujet, titre: prop.titre, verdict: 'ok', publication: { publie: true, le: 1796630400 + k * 43200 }, stats: { vues, pctVu: Math.round(pct * 10) / 10, partages }, experience: ex }));
    rows.push({ k, vues, e, ex: exD, format: o.format, source: o.source }); last = o; /* ex : ce que le labo a demandé */
  }
  fs.rmSync(work, { recursive: true, force: true });
  return { rows, decouvertes: (last && last.decouvertes) || [], abonnes: Math.round(abonnes) };
}

const seeds = Array.from({ length: +NS }, (_, i) => i + 1), modes = ['labo', 'hasard', 'oracle'], R = {};
for (const m of modes) R[m] = seeds.map(s => simulate(m, s));
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), fr = n => Math.round(n).toLocaleString('fr-FR'), f2 = x => (Math.round(x * 100) / 100).toLocaleString('fr-FR');
const part = (m, a, b) => mean(R[m].map(r => mean(r.rows.filter(x => x.k >= a && x.k < b).map(x => x.vues))));
const L = [`# Le labo d'OMNIS face à un faux TikTok (${NV} vidéos, ${NS} graines)`, '',
  'Vrai code : `omnissim` (Lab.hpp, ContentPlan.hpp). Simulé : le public, avec des effets cachés par levier, des tendances qui ne paient que fraîches, et des abonnés qui viennent avec les vues. « Hasard » tire chaque levier au hasard ; « oracle » connaît la vérité (le plafond).', '',
  '## Vues moyennes par vidéo', '', '| Vidéos | Labo d\'OMNIS | Hasard | Oracle |', '|---|---|---|---|'];
const cuts = [[0, 10], [10, 25], [25, 50], [50, 75], [75, +NV]].filter(([a]) => a < +NV);
for (const [a, b] of cuts) L.push(`| ${a + 1} à ${b} | ${fr(part('labo', a, b))} | ${fr(part('hasard', a, b))} | ${fr(part('oracle', a, b))} |`);
const tot = m => mean(R[m].map(r => r.rows.reduce((s, x) => s + x.vues, 0))), ab = m => mean(R[m].map(r => r.abonnes));
L.push(`| **Total** | **${fr(tot('labo'))}** | ${fr(tot('hasard'))} | ${fr(tot('oracle'))} |`, `| Abonnés à la fin | ${fr(ab('labo'))} | ${fr(ab('hasard'))} | ${fr(ab('oracle'))} |`, '');
const lastQ = m => part(m, Math.floor(+NV * .75), +NV);
L.push(`Sur le dernier quart, le labo fait **×${f2(lastQ('labo') / lastQ('hasard'))}** de vues par rapport au hasard, soit ${Math.round(100 * lastQ('labo') / lastQ('oracle'))} % du plafond (l'oracle).`, '');
/* qualité des choix : part des bras optimaux sur le dernier quart */
L.push('## Ce qu\'il a appris (dernier quart des vidéos)', '', `| Levier | Le meilleur en vrai${SHIFT ? ' (après le changement)' : ''} | Choisi par le labo |`, '|---|---|---|');
for (const l of Object.keys(EFFET)) { const best = SHIFT && l !== 'source' ? Object.entries(EFFET2[l]).sort((x, y) => y[1] - x[1])[0][0] : ORACLE[l], lv = LAB.leviers.find(x => x.id === l), nom = a => (lv.bras.find(x => x.id === a) || {}).nom || a;
  const picks = R.labo.flatMap(r => r.rows.filter(x => x.k >= +NV * .75).map(x => x.ex[l])).filter(Boolean);
  L.push(`| ${lv.nom} | ${nom(best)} | ${Math.round(100 * picks.filter(x => x === best).length / Math.max(1, picks.length))} % du temps |`); }
L.push('', '## Ses découvertes (annoncées par OMNIS à la fin, graine 1)', '');
/* une découverte « meilleur choix » est juste si le bras est vraiment le meilleur (à 0,05 près) ; « à éviter » s'il est vraiment sous le bras médian */
/* source : une tendance choisie est presque toujours fraîche (+0,7), parfois non (+0,1) : environ +0,5 */
const truth = (l, a) => { const t = l === 'source' ? { ...EFFET.source, tendance: .5 } : (SHIFT ? EFFET2 : EFFET)[l]; if (!t || !(a in t)) return null; const o = Object.entries(t).filter(([k]) => k !== a).map(([, v]) => v).sort((x, y) => x - y); return { v: t[a], best: o[o.length - 1], med: o[Math.floor((o.length - 1) / 2)] }; };
const juste = d => { const t = truth(d.levier, d.bras); return t == null ? null : d.gain < 1 ? t.v < t.med : t.v >= t.best - .05; };
for (const d of R.labo[0].decouvertes) { const j = juste(d); L.push(`- ${d.texte}${j == null ? '' : j ? ' — **juste**' : ' — **faux**'}`); }
const allD = R.labo.flatMap(r => r.decouvertes).map(d => juste(d)).filter(x => x != null);
L.push('', `Toutes graines : ${allD.length} découvertes vérifiables, ${allD.filter(Boolean).length} justes.`, '');
if (process.env.LABSIM_JSON) fs.writeFileSync(process.env.LABSIM_JSON, JSON.stringify(Object.fromEntries(modes.map(m => [m, R[m].map(x => x.rows.map(y => ({ k: y.k, vues: y.vues, br: y.ex.bruitages, format: y.format })))]))));
const md = L.join('\n') + '\n'; if (OUT) fs.writeFileSync(OUT, md); console.log(md);
