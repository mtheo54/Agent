/* OMNIS face à une imitation d'ONIRIQUE Cockpit (planificateur à règles fixes), au hasard et à l'oracle, dans le faux
   TikTok dur de dursim.mjs. Les mêmes mondes, la même cadence, le même contenu de départ : seule la stratégie change.
   L'imitation de Cockpit est faite d'après sa page publique seulement (voir COCKPIT dans dursim.mjs).
   Usage : node tools/sim/cockpitsim.mjs rapport dossier cockpitsim_rapport.md
           (dossier/t<talent>/<mode>-<graine>.json, écrits par : dursim.mjs run omnissim 1000 graine mode dossier/t<talent>) */
import fs from 'node:fs';
import path from 'node:path';
import { bilan, reaction } from './dursim.mjs';

const MODES = ['labo', 'cockpit', 'hasard', 'oracle'];
const NOM = { labo: '**OMNIS**', cockpit: 'Imitation de Cockpit', hasard: 'Réglages au hasard', oracle: 'Oracle (le plafond)' };
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const f1 = x => (Math.round(x * 10) / 10).toLocaleString('fr-FR'), fr = n => Math.round(n).toLocaleString('fr-FR'), pc = x => (Math.round(x * 1000) / 10).toLocaleString('fr-FR') + ' %';

export function rapport(dir, OUT) {
  const talents = fs.readdirSync(dir).filter(d => /^t[\d.]+$/.test(d)).map(d => +d.slice(1)).sort((a, b) => a - b);
  const R = {};
  for (const t of talents) for (const f of fs.readdirSync(path.join(dir, 't' + t))) {
    const m = /^(labo|cockpit|hasard|oracle)-(\d+)\.json$/.exec(f); if (!m) continue;
    const r = JSON.parse(fs.readFileSync(path.join(dir, 't' + t, f), 'utf8'));
    ((R[t] ||= {})[m[1]] ||= []).push({ seed: +m[2], b: bilan(r), reac: reaction(r), r });
  }
  for (const t of talents) for (const m of MODES) (R[t][m] ||= []).sort((a, b) => a.seed - b.seed);
  const seeds = [...new Set(talents.flatMap(t => MODES.flatMap(m => R[t][m].map(x => x.seed))))].sort((a, b) => a - b);
  const L = [];
  L.push('# OMNIS face à une imitation d\'ONIRIQUE Cockpit', '');
  L.push(`Faux TikTok dur (\`tools/sim/dursim.mjs\`) : ${seeds.length} mondes (graines ${seeds.join(', ')}), 1 000 vidéos chacun, soit environ 17 mois à 2 vidéos par jour. L'algorithme change sans prévenir, une formule répétée lasse, des comptes naissent morts, il y a des raids, des brigades et des bridages. Chaque stratégie joue les mêmes mondes. OMNIS tourne avec son vrai code (Lab.hpp, ContentPlan.hpp, adapt.js).`, '');
  L.push('**À lire avant les chiffres.** Le fonctionnement interne de Cockpit est inconnu : seules ses pages publiques ont été lues, sans connexion à ton compte. L\'imitation reprend ce qu\'elles annoncent :', '');
  L.push('- un plan par semaine avec des règles fixes (Lancer / Préparer / Attendre) ;', '- des réglages pris seulement parmi les bonnes pratiques connues ;', '- chaque semaine, il garde ce qui a le mieux marché sur 4 semaines, en essayant d\'abord ce qu\'il n\'a pas encore essayé ;', '- il alterne ses deux meilleures accroches, fins et premières images pour ne pas lasser ;', '- une tendance fraîche une vidéo sur trois.', '');
  L.push('Pour ne comparer que la planification (les réglages et les sujets), tout le reste est pareil pour tout le monde : le montage s\'ajuste aux commentaires et un compte mort-né est quitté avec la même règle. Un premier essai, où l\'imitation gardait un montage figé et ne quittait jamais un compte, la mettait sous le hasard : c\'était ce biais qui était mesuré, pas Cockpit.', '');
  L.push('Cette imitation est généreuse. Le vrai Cockpit fait peut-être mieux (son IA de conseil, sur leur serveur, n\'est pas simulable), ou moins bien. Ce que la simulation ne mesure pas : sa règle « jamais deux jours manqués de suite ». Ici, tout le monde publie 2 fois par jour sans faute ; dans la vraie vie, la régularité est son point fort. Son éditeur CUT, calé sur le rythme, n\'est pas simulé non plus.', '');
  L.push('« Talent » = la qualité du contenu au-delà des réglages (idées, voix, montage). 0 = un créateur moyen ; à 0, en réglant tout au hasard, 1 vidéo sur 365 dépasse 100 000 vues, comme sur le vrai TikTok.', '');
  L.push('## Le classement', '');
  L.push('| Talent | Stratégie | Vues (moyenne par monde) | Médiane | Vidéos à 100 000 | Vidéos à 1 M | Meilleur compte : vidéos à 1 M |', '|---|---|---|---|---|---|---|');
  for (const t of talents) for (const m of MODES) { const b = R[t][m].map(x => x.b); if (!b.length) continue; L.push(`| ${f1(t)} | ${NOM[m]} | ${fr(mean(b.map(x => x.vues)))} | ${fr(mean(b.map(x => x.mediane)))} | ${f1(mean(b.map(x => x.n100k)))} | ${f1(mean(b.map(x => x.n1M)))} | ${f1(mean(b.map(x => x.meilleurCompte.n1M)))} |`); }
  L.push('');
  L.push('## Où se place OMNIS', '', 'Part de l\'écart entre « au hasard » (0 %) et l\'oracle (100 %) que chaque stratégie comble, sur le total de vues et sur les vidéos à 100 000 :', '');
  L.push('| Talent | OMNIS (vues) | Cockpit (vues) | OMNIS (vidéos à 100 000) | Cockpit (vidéos à 100 000) | Mondes où OMNIS fait plus de vues que Cockpit |', '|---|---|---|---|---|---|');
  const gap = (t, m, k) => { const h = mean(R[t].hasard.map(x => x.b[k])), o = mean(R[t].oracle.map(x => x.b[k])), v = mean(R[t][m].map(x => x.b[k])); return o - h > 0 ? (v - h) / (o - h) : null; };
  for (const t of talents) {
    if (!R[t].hasard.length || !R[t].oracle.length) continue;
    const both = R[t].labo.filter(x => R[t].cockpit.some(y => y.seed === x.seed)), gagne = both.filter(x => x.b.vues > R[t].cockpit.find(y => y.seed === x.seed).b.vues).length;
    const g = (m, k) => { const x = gap(t, m, k); return x == null ? '-' : pc(x); };
    L.push(`| ${f1(t)} | ${g('labo', 'vues')} | ${g('cockpit', 'vues')} | ${g('labo', 'n100k')} | ${g('cockpit', 'n100k')} | ${gagne} / ${both.length} |`);
  }
  L.push('');
  L.push('## Quand l\'algorithme change', '', 'Part des vidéos où un levier qui vient d\'être rebattu reçoit le vrai meilleur réglage du moment, avant et après le changement. Les changements arrivent sans prévenir, tous les 90 à 250 vidéos :', '');
  const fen = R[talents[0]].labo[0]?.reac.map(x => `${x.de} à ${x.a}`) || [];
  L.push(`| Talent | Stratégie | ${fen.join(' | ')} |`, `|---|---|${fen.map(() => '---').join('|')}|`);
  for (const t of talents) for (const m of ['labo', 'cockpit', 'hasard']) { const rs = R[t][m]; if (!rs.length) continue; const cols = fen.map((_, i) => { const v = rs.map(x => x.reac[i].bon).filter(x => x != null); return v.length ? pc(mean(v)) : '-'; }); L.push(`| ${f1(t)} | ${NOM[m]} | ${cols.join(' | ')} |`); }
  L.push('');
  L.push('## Comptes', '');
  L.push('| Talent | Stratégie | Comptes par monde | Comptes bannis (signalements en masse) | Comptes mort-nés quittés |', '|---|---|---|---|---|');
  for (const t of talents) for (const m of ['labo', 'cockpit']) { const rs = R[t][m]; if (!rs.length) continue; const all = rs.flatMap(x => x.r.comptes); L.push(`| ${f1(t)} | ${NOM[m]} | ${f1(mean(rs.map(x => x.r.comptes.length)))} | ${all.filter(c => c.banni).length} | ${all.filter(c => c.mort && c.raison && !c.banni).length} / ${all.filter(c => c.mort).length} |`); }
  L.push('');
  fs.writeFileSync(OUT, L.join('\n') + '\n');
  console.log(`rapport écrit : ${OUT}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'rapport') rapport(args[0], args[1]);
