/* Exporte les résultats de dursim.mjs (dossier/t<talent>/<mode>-<graine>.json) et de durtrain.mjs en fichiers de
   données {rows, meta} pour la page de résultats.
   Usage : node tools/sim/dursim_export.mjs dossier_eval dossier_entrainement dossier_sortie [graine_detaillee] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bilan, reaction } from './dursim.mjs';

const self = fileURLToPath(import.meta.url), code = fs.readFileSync(self, 'utf8');
const [dir, trainDir, out, SEED] = process.argv.slice(2);
const NOM = { labo: 'OMNIS entraîné', ancien: 'OMNIS d\'avant', hasard: 'Au hasard', oracle: 'Oracle' };
const meta = input => [{ label: 'dursim_export.mjs', value: code, type: 'code', lang: 'javascript' }, { label: 'Entrée', value: input }, { label: 'Simulateur', value: 'tools/sim/dursim.mjs (OMNIS : omnissim, vrai code C++ ; Omnis Diffusion : adapt.js) ; entraînement : tools/sim/durtrain.mjs' }];
const write = (name, rows, input) => fs.writeFileSync(path.join(out, name), JSON.stringify({ rows, meta: meta(input) }));
fs.mkdirSync(out, { recursive: true });
const talents = fs.readdirSync(dir).filter(d => /^t[\d.]+$/.test(d)).map(d => +d.slice(1)).sort((a, b) => a - b);
const R = talents.flatMap(t => fs.readdirSync(path.join(dir, 't' + t)).filter(f => /^(labo|ancien|hasard|oracle)-\d+\.json$/.test(f)).map(f => ({ t, ...JSON.parse(fs.readFileSync(path.join(dir, 't' + t, f), 'utf8')) })));
const mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);

/* 1. tes objectifs, par talent et stratégie */
const obj = [];
for (const t of talents) for (const m of Object.keys(NOM)) {
  const b = R.filter(r => r.t === t && r.mode === m).map(bilan); if (!b.length) continue;
  obj.push({ cle: `${t}:${m}`, talent: t, strategie: NOM[m], videos_1M: Math.round(mean(b.map(x => x.n1M)) * 10) / 10, part_1M: Math.round(mean(b.map(x => x.part1M)) * 10000) / 100, videos_100k: Math.round(mean(b.map(x => x.n100k)) * 10) / 10, meilleur_compte_1M: Math.round(mean(b.map(x => x.meilleurCompte.n1M)) * 10) / 10, max_compte_1M: Math.max(...b.map(x => x.meilleurCompte.n1M)), mondes_20: b.filter(x => x.meilleurCompte.n1M >= 20).length, mondes: b.length, vues: Math.round(mean(b.map(x => x.vues))) });
}
write('objectifs.json', obj, 'dossier d\'évaluation : t<talent>/<mode>-<graine>.json');

/* 2. réaction aux changements d'algorithme */
const fen = [[-50, 0], [0, 25], [25, 50], [50, 100], [100, 200]], reac = [];
for (const t of talents) for (const m of Object.keys(NOM)) {
  const rs = R.filter(r => r.t === t && r.mode === m); if (!rs.length) continue;
  const acc = fen.map(() => []); for (const r of rs) reaction(r, fen).forEach((x, i) => x.bon != null && acc[i].push(x.bon));
  fen.forEach(([a, b], i) => reac.push({ cle: `${t}:${m}:${a}`, talent: t, strategie: NOM[m], fenetre: `${a} à ${b}`, ordre: i, bon_choix: acc[i].length ? Math.round(100 * mean(acc[i])) : null }));
}
write('reaction.json', reac, 'dossier d\'évaluation');

/* 3. la vie d'un monde : chaque vidéo, pour 3 stratégies, au talent 0 et au talent le plus haut */
const seed = SEED ? +SEED : Math.min(...R.map(r => r.seed)), vie = [], ev = [];
for (const t of [talents[0], talents[talents.length - 1]]) for (const m of ['labo', 'ancien', 'oracle']) {
  const r = R.find(x => x.t === t && x.mode === m && x.seed === seed); if (!r) continue;
  for (const x of r.rows) if (!x.vide) vie.push({ cle: `${t}:${m}:${x.k}`, talent: t, strategie: NOM[m], video: x.k + 1, vues: x.vues, compte: x.compte, palier: x.palier, partie2: x.source === 'suite' });
  if (m === 'labo') {
    for (const e of r.events) ev.push({ cle: `${t}:${e.k}:${e.type}`, talent: t, video: e.k + 1, type: e.type, detail: e.type === 'algorithme' ? `L'algorithme change (${e.changes.join(', ')})${e.durci ? ', et devient plus dur pour tout le monde' : ''}` : e.type === 'abandon' ? `OMNIS quitte ${e.de} : ${e.raison}` : e.type === 'banni' ? `${e.de} est banni (signalements en masse)` : e.type === 'bridage durable' ? `Bridage durable de ${e.compte}` : 'Sujets haineux injectés dans ses demandes : refusés' });
  }
}
write('vie.json', vie, `monde ${seed}`);
write('evenements_dur.json', ev, `monde ${seed}, OMNIS entraîné`);

/* 4. l'entraînement : chaque jeu de réglages essayé */
if (trainDir && fs.existsSync(path.join(trainDir, 'journal.json'))) {
  const J = JSON.parse(fs.readFileSync(path.join(trainDir, 'journal.json'), 'utf8'));
  write('entrainement.json', J.map((j, i) => ({ essai: i + 1, nom: j.tag, phase: j.tag.startsWith('test') ? 'mondes jamais vus' : 'entraînement', videos_1M: Math.round(j.note.n1M * 10) / 10, videos_100k: Math.round(j.note.n100k * 10) / 10, meilleur_compte_1M: Math.round(j.note.meilleur1M * 10) / 10, score: Math.round(j.note.score * 100) / 100 })), 'journal.json de durtrain.mjs');
}
console.log('ok', fs.readdirSync(out).join(', '));
