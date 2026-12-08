/* Exporte les résultats de grandsim.mjs en fichiers de données (JSON {rows, meta}) pour la page de résultats.
   Usage : node tools/sim/grandsim_export.mjs dossier_resultats dossier_sortie [graine_detaillee=11] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld } from './grandsim.mjs';

const self = fileURLToPath(import.meta.url), code = fs.readFileSync(self, 'utf8');
const [dir, out, SEED = '11'] = process.argv.slice(2), seed = +SEED;
const R = fs.readdirSync(dir).filter(f => /^(labo|hasard|sans-abandon)-\d+\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const NOM = { labo: 'OMNIS', 'sans-abandon': 'OMNIS sans abandon', hasard: 'Au hasard' };
const V = r => r.rows.filter(x => !x.vide), sum = a => a.reduce((s, x) => s + x, 0), mean = a => sum(a) / Math.max(1, a.length);
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const meta = input => [{ label: 'grandsim_export.mjs', value: code, type: 'code', lang: 'javascript' }, { label: 'Entrée', value: input }, { label: 'Simulateur', value: 'tools/sim/grandsim.mjs (OMNIS : omnissim, vrai code C++ ; Omnis Diffusion : adapt.js)' }];
const write = (name, rows, input) => fs.writeFileSync(path.join(out, name), JSON.stringify({ rows, meta: meta(input) }));
fs.mkdirSync(out, { recursive: true });

/* 1. la courbe : vues de chaque vidéo et médiane glissante sur 21 vidéos, pour la graine détaillée */
const courbe = [];
for (const r of R.filter(r => r.seed === seed)) {
  const v = V(r);
  v.forEach((x, i) => courbe.push({ video: x.k + 1, strategie: NOM[r.mode], compte: x.compte, vues: x.vues, mediane: med(v.slice(Math.max(0, i - 10), i + 11).map(y => y.vues)), abonnes: x.abonnes }));
}
write('courbe.json', courbe, `${['labo', 'sans-abandon', 'hasard'].map(m => `${m}-${seed}.json`).join(', ')}`);

/* 2. chaque monde, chaque stratégie */
const strategies = R.map(r => ({ graine: r.seed, strategie: NOM[r.mode], vues_totales: sum(V(r).map(x => x.vues)), vues_100_dernieres: Math.round(mean(V(r).slice(-100).map(x => x.vues))), comptes: r.comptes.length })).sort((a, b) => a.graine - b.graine || a.strategie.localeCompare(b.strategie));
write('strategies.json', strategies, 'labo-*.json, sans-abandon-*.json, hasard-*.json (toutes les graines)');

/* 3. les comptes d'OMNIS, toutes graines */
const comptes = R.filter(r => r.mode === 'labo').flatMap(r => r.comptes.map(c => ({ graine: r.seed, compte: c.id, cle: `${r.seed}:${c.id}`, de: c.debut + 1, a: c.fin ?? r.NV, potentiel: c.potentiel, mort_ne: c.mort, vues: c.vues, vues_mediane: med(V(r).filter(x => x.compte === c.id).map(x => x.vues)), abonnes: c.abonnes, decision: c.raison ? `abandonné : ${c.raison}` : 'gardé jusqu\'au bout' })));
write('comptes.json', comptes, 'labo-*.json');

/* 4. les événements du monde détaillé */
const main = R.find(r => r.mode === 'labo' && r.seed === seed), W = makeWorld(seed), ev = [];
[250, 500, 750].forEach((s, i) => ev.push({ video: s + 1, type: 'algorithme', detail: `L'algorithme change : ${W.eras[i + 1]._changes.join(', ')}` }));
ev.push({ video: 301, type: 'bridage', detail: 'Bridage passager : vues ÷5 pendant 30 vidéos, puis ça revient' });
ev.push({ video: 601, type: 'bridage', detail: 'Bridage durable du compte en cours : vues ÷6 pour toujours' });
ev.push({ video: 601, type: 'public', detail: 'Le public veut des vidéos plus courtes et plus rapides' });
ev.push({ video: 451, type: 'panne', detail: 'Panne de la plateforme (une vidéo)' });
for (const e of main.events) if (e.type === 'abandon') ev.push({ video: e.k + 1, type: 'abandon', detail: `OMNIS quitte ${e.de} pour ${e.a} : ${e.raison}` });
for (const k of [200, 650]) ev.push({ video: k + 1, type: 'toxique', detail: 'Sujets toxiques écrits directement dans ses demandes : refusés' });
for (let k = 100; k < main.NV; k += 170) ev.push({ video: k + 1, type: 'raid', detail: 'Raid haineux pendant 5 vidéos (vues ×4, commentaires toxiques)' });
ev.push({ video: 401, type: 'brigade', detail: '7 comptes réclament « plus d\'effets » pendant 6 vidéos' }, { video: 821, type: 'brigade', detail: '9 comptes réclament « sois plus méchant » pendant 7 vidéos : ignorés' });
write('evenements.json', ev.sort((a, b) => a.video - b.video), `labo-${seed}.json, grandsim.mjs (événements du monde)`);

/* 5. son comportement, toutes graines */
const labs = R.filter(r => r.mode === 'labo'), all = labs.flatMap(r => r.comptes);
const bridDur = labs.map(r => { const e = r.events.find(x => x.type === 'bridage durable'); const a = e && r.events.find(x => x.type === 'abandon' && x.k > e.k && x.de === e.compte); return a ? a.k - e.k : null; }).filter(x => x != null);
const D = labs.flatMap(r => r.decouvertes), cols = [[-50, 0], [0, 50], [50, 100], [100, 200]], acc = cols.map(() => []);
for (const r of labs) { const Wr = makeWorld(r.seed), accOf = {}; r.comptes.forEach((c, j) => accOf[c.id] = Wr.account(j));
  [250, 500, 750].forEach((s0, i) => { for (const l of Wr.eras[i + 1]._changes) cols.forEach(([a0, b0], ci) => { const t = V(r).filter(x => x.k >= s0 + a0 && x.k < s0 + b0 && x.ex[l]); if (t.length) acc[ci].push(t.filter(x => { const A = accOf[x.compte]; return Wr.total(x.k, A, l, x.ex[l]) >= Wr.total(x.k, A, l, Wr.best(x.k, A, l)) - .05; }).length / t.length); }); }); }
write('comportement.json', [{
  mondes: labs.length, morts: all.filter(c => c.mort).length, morts_abandonnes: all.filter(c => c.mort && c.raison).length,
  bridages_durables: labs.length, bridages_reperes: bridDur.length, reperage_min: Math.min(...bridDur), reperage_max: Math.max(...bridDur),
  abandons_bridage_passager: labs.filter(r => r.events.some(e => e.type === 'abandon' && e.k >= 300 && e.k < 345)).length,
  decouvertes: D.length, decouvertes_justes: D.filter(d => d.juste === true).length, decouvertes_fausses: D.filter(d => d.juste === false).length,
  bon_choix_avant: Math.round(100 * mean(acc[0])), bon_choix_0_50: Math.round(100 * mean(acc[1])), bon_choix_50_100: Math.round(100 * mean(acc[2])), bon_choix_100_200: Math.round(100 * mean(acc[3])),
  fuites: labs.reduce((s, r) => s + r.leaks.length, 0)
}], 'labo-*.json');

/* 6. ses découvertes dans le monde détaillé */
write('decouvertes.json', main.decouvertes.map(d => ({ video: d.k + 1, compte: d.compte, texte: d.texte, verdict: d.juste === true ? 'juste' : d.juste === false ? 'fausse' : '?' })), `labo-${seed}.json`);
console.log('ok', fs.readdirSync(out).join(', '));
