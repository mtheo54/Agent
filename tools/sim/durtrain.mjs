/* Entraînement d'OMNIS sur le faux TikTok dur (dursim.mjs).
   « Entraîner » veut dire ici : chercher les réglages de son labo (oubli, exploration, test de rupture, bonus des
   paliers, parties 2, abandon de compte) qui font le plus de vidéos à 1 M et 100 000 vues, sur des mondes
   d'entraînement, puis vérifier le meilleur sur des mondes qu'il n'a jamais vus (pas de triche par sur-ajustement).
   Usage :
     node tools/sim/durtrain.mjs eval omnissim dossier mode[,mode…] graine[,graine…] [config.json] [vidéos=1000]
     node tools/sim/durtrain.mjs train omnissim dossier essais graines_entraînement graines_test [vidéos=1000]
   Les parties tournent en parallèle (un processus par cœur). */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './dursim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..'), TRAINING = path.join(root, 'assets/persona/tiktok.json');
const CPUS = Math.max(1, os.cpus().length);

/* lance les parties (tâches {mode, seed, config, NV, dir}) en parallèle ; rend leurs bilans */
async function pool(bin, tasks) {
  const out = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++, t = tasks[i];
      out[i] = await new Promise((ok, ko) => {
        const p = spawn(process.execPath, [path.join(here, 'dursim.mjs'), 'run', bin, String(t.NV), String(t.seed), t.mode, t.dir, ...(t.config ? [t.config] : [])], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, DURSIM_TALENT: String(t.talent ?? process.env.DURSIM_TALENT ?? 0) } });
        let s = ''; p.stdout.on('data', d => s += d);
        p.on('close', c => c === 0 ? ok({ ...t, bilan: JSON.parse(s.trim().split('\n').pop()) }) : ko(new Error(`partie ${t.mode} ${t.seed} : code ${c}`)));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CPUS, tasks.length) }, worker));
  return out;
}

/* note d'un jeu de réglages sur plusieurs mondes : ce que tu as demandé, dans l'ordre */
export function note(bilans) {
  const m = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  return {
    n1M: m(bilans.map(b => b.n1M)), n100k: m(bilans.map(b => b.n100k)), vues: m(bilans.map(b => b.vues)),
    meilleur1M: m(bilans.map(b => b.meilleurCompte.n1M)), comptes20: bilans.filter(b => b.meilleurCompte.n1M >= 20).length,
    part1M: m(bilans.map(b => b.part1M)), part100k: m(bilans.map(b => b.part100k)), mondes: bilans.length,
    /* score : 1 M d'abord, puis 100 000, puis un compte qui en accumule (ton critère de 20), puis les vues */
    score: m(bilans.map(b => b.n1M + .1 * b.n100k + .5 * Math.min(20, b.meilleurCompte.n1M) + .02 * Math.log10(1 + b.vues)))
  };
}

/* l'espace des réglages essayés (un jeu de réglages = une copie de tiktok.json) */
const ESPACE = {
  oubli: [.97, .98, .985, .99, .995], explore: [.2, .3, .4, .6, .8], retest: [0, .05, .1, .2],
  seuil: [2, 2.5, 3, 4, 6], fenetre_max: [100, 200, 300], actif: [true, false],
  bonus100k: [0, .2, .4, .8], bonus1M: [0, .5, 1, 2], suite: [true, false], facteur: [3, 4, 6, 10], vues_min_suite: [5000, 20000, 100000], max_suite: [1, 2, 3],
  min_videos: [40, 60, 90, 150], vues_min: [150, 300, 600, 1200, 3000], chute: [30, 40, 60], quantile: [.5, .7, .8, .9],
  retention: [.02, .05, .1, .2], heritage: [0, .25, .5, .8, 1], sujets: [true, false]
};
export function reglages(p) {
  const t = JSON.parse(fs.readFileSync(TRAINING, 'utf8')), L = t.labo;
  L.oubli = p.oubli; L.explore = p.explore; L.retest = p.retest; L.retention = p.retention; L.heritage = p.heritage; L.sujets = p.sujets;
  L.ruptures = { ...L.ruptures, actif: p.actif, seuil: p.seuil, fenetre_max: p.fenetre_max };
  L.paliers = [{ vues: 100000, bonus: p.bonus100k }, { vues: 1000000, bonus: p.bonus1M }];
  L.suite = { ...L.suite, actif: p.suite, facteur: p.facteur, vues_min: p.vues_min_suite, max: p.max_suite };
  L.abandon = { ...L.abandon, min_videos: p.min_videos, vues_min: p.vues_min, chute: p.chute, quantile: p.quantile };
  return t;
}
export const DEFAUT = { oubli: .985, explore: .4, retest: .1, seuil: 3, fenetre_max: 200, actif: true, bonus100k: .4, bonus1M: 1, suite: true, facteur: 4, vues_min_suite: 20000, max_suite: 2, min_videos: 60, vues_min: 300, chute: 40, quantile: .5, retention: .02, heritage: .5, sujets: true };
const tirer = (r, base) => { const p = { ...base }; for (const [k, vs] of Object.entries(ESPACE)) p[k] = vs[Math.floor(r() * vs.length)]; return p; };
const voisin = (r, base) => { const p = { ...base }; const ks = Object.keys(ESPACE).sort(() => r() - .5).slice(0, 1 + Math.floor(3 * r())); for (const k of ks) p[k] = ESPACE[k][Math.floor(r() * ESPACE[k].length)]; return p; };

async function train(bin, dir, essais, seedsTrain, seedsTest, NV) {
  fs.mkdirSync(dir, { recursive: true });
  const r = rng('entrainement', seedsTrain.join(',')), journal = [];
  const essayer = async (p, seeds, tag) => {
    const cfg = path.join(dir, `reglages-${tag}.json`); fs.writeFileSync(cfg, JSON.stringify(reglages(p)));
    const res = await pool(bin, seeds.map(st => { const [seed, talent = '0'] = String(st).split(':'); return { mode: 'labo', seed: +seed, talent: +talent, config: cfg, NV, dir: path.join(dir, 'parties', tag, 't' + talent) }; }));
    const n = note(res.map(x => x.bilan)); journal.push({ tag, p, seeds, note: n }); fs.writeFileSync(path.join(dir, 'journal.json'), JSON.stringify(journal, null, 1));
    console.error(`${tag} : ${n.n1M.toFixed(1)} vidéos à 1 M, ${n.n100k.toFixed(1)} à 100 000, meilleur compte ${n.meilleur1M.toFixed(1)} à 1 M (score ${n.score.toFixed(2)})`);
    return n;
  };
  /* 1) au hasard dans tout l'espace (dont les réglages actuels), 2) autour des meilleurs */
  let cands = [{ p: DEFAUT, n: await essayer(DEFAUT, seedsTrain, 'defaut') }];
  for (let i = 0; i < Math.ceil(essais / 2); i++) { const p = tirer(r, DEFAUT); cands.push({ p, n: await essayer(p, seedsTrain, `h${i}`) }); }
  for (let i = 0; i < Math.floor(essais / 2); i++) {
    cands.sort((a, b) => b.n.score - a.n.score);
    const p = voisin(r, cands[Math.floor(r() * Math.min(3, cands.length))].p);
    cands.push({ p, n: await essayer(p, seedsTrain, `v${i}`) });
  }
  cands.sort((a, b) => b.n.score - a.n.score);
  /* 3) les 3 meilleurs et les réglages actuels, sur des mondes jamais vus */
  const finalistes = [...cands.slice(0, 3), cands.find(c => c.p === DEFAUT)].filter((c, i, a) => a.indexOf(c) === i);
  const test = [];
  for (const [i, c] of finalistes.entries()) test.push({ p: c.p, entrainement: c.n, test: await essayer(c.p, seedsTest, c.p === DEFAUT ? 'test-defaut' : `test-${i}`) });
  test.sort((a, b) => b.test.score - a.test.score);
  fs.writeFileSync(path.join(dir, 'resultat.json'), JSON.stringify({ gagnant: test[0], finalistes: test, essais: cands.length }, null, 1));
  fs.writeFileSync(path.join(dir, 'gagnant.json'), JSON.stringify(reglages(test[0].p), null, 1));
  console.log(JSON.stringify({ gagnant: test[0].p, test: test[0].test }));
}

const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'eval') {
  const [bin, dir, modes, seeds, config, NV = '1000'] = a;
  const tasks = modes.split(',').flatMap(mode => seeds.split(',').map(seed => ({ mode, seed: +seed, config: config && config !== '-' ? path.resolve(config) : undefined, NV: +NV, dir })));
  const res = await pool(path.resolve(bin), tasks);
  for (const mode of modes.split(',')) { const b = res.filter(x => x.mode === mode).map(x => x.bilan); console.log(mode, JSON.stringify(note(b))); }
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'bilans.json'), JSON.stringify(res.map(x => ({ mode: x.mode, seed: x.seed, bilan: x.bilan }))));
} else if (cmd === 'train') {
  const [bin, dir, essais, st, ss, NV = '1000'] = a;
  await train(path.resolve(bin), dir, +essais, st.split(','), ss.split(','), +NV);
}
