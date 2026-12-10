/* Sous-titres mot à mot sans IA, passages pour l'export en série, mémoire des retouches (src/soustitres.js).
   Usage : node test/soustitres.test.cjs */
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
(async () => {
  const T = await import('../src/soustitres.js');
  check(T.syllabes('ordinateur') === 4 && T.syllabes('chambre') === 1 && T.syllabes('beautiful') === 3 && T.syllabes('120') === 3, 'syllabes (ordinateur 4, chambre 1, beautiful 3, 120 3)');
  /* une « voix » : 6 mots, un silence de 0,8 s au milieu */
  const hop = .02, env = new Float32Array(250), mots = [[.5, .8], [.9, 1.2], [1.3, 1.6], [2.4, 2.7], [2.8, 3.1], [3.2, 3.5]];
  for (let i = 0; i < env.length; i++) env[i] = .02 + (mots.some(([a, b]) => i * hop >= a && i * hop < b) ? .8 : 0);
  const z = T.zonesVoix(env, hop);
  check(z.length === 2 && Math.abs(z[0][0] - .5) < .03 && Math.abs(z[1][0] - 2.4) < .03, `zones de voix : ${z.map(x => x.map(v => v.toFixed(2)).join('→')).join(', ')} (les petits trous entre mots sont fondus)`);
  const pm = T.placerMots('Un deux trois. Quatre cinq six', z, 0, 5);
  check(pm.length === 6 && Math.abs(pm[0].t0 - .5) < .05 && Math.abs(pm[3].t0 - 2.4) < .06 && pm.every((m, k) => !k || m.t0 >= pm[k - 1].t0), `mots posés sur la voix, pas dans le silence (« Quatre » à ${pm[3].t0.toFixed(2)} s, la voix reprend à 2,4 s)`);
  const g = T.grouper(pm, 3);
  check(g.length === 2 && g[0].texte === 'Un deux trois.' && g[1].texte === 'Quatre cinq six' && g[1].mots[0].t === 0 && g[1].mots[2].t > 0, 'groupes de 3 mots, coupés sur la ponctuation, instants des mots gardés');
  check(T.grouper(T.placerMots('a b c d e f g', [[0, 7]], 0, 7), 2).length === 4, 'groupes de 2 mots : 7 mots -> 4 sous-titres');
  const reg = T.placerMots('un deux trois', [], 1, 4);
  check(reg.length === 3 && reg[0].t0 === 1 && reg[2].t1 <= 4.001, 'sans voix détectée : mots répartis sur le passage');
  check(T.placerMots('', z, 0, 5).length === 0 && T.placerMots('x', z, 3, 3).length === 0, 'texte vide ou passage nul : rien');
  /* passages : musique analysée simulée (énergie forte de 20 à 30 s et de 40 à 50 s) */
  const h = .05, e = Array.from({ length: 1200 }, (_, i) => (i * h >= 20 && i * h < 30) ? 1 : (i * h >= 40 && i * h < 50) ? .8 : .1);
  const beats = Array.from({ length: 120 }, (_, k) => k * .5), a = { energie: e, hop: h, beats, mesures: beats.filter((_, k) => k % 4 === 0), duree: 60 };
  const ps = T.passages(a, 10, 3);
  check(ps.length === 3 && Math.abs(ps[0] - 20) < .1 && Math.abs(ps[1] - 40) < .1 && ps.every((p, k) => ps.every((q, j) => j === k || Math.abs(p - q) >= 10)), `3 passages de 10 s sans recouvrement, les plus forts d'abord : ${ps.join(', ')} s`);
  check(T.passages({ ...a, duree: 8 }, 10, 3).join() === '0', 'musique plus courte que le passage : un seul, au début');
  /* retouches */
  let o = {};
  o = T.noter(o, 'stTaille', 90); o = T.noter(o, 'stTaille', 84);
  check(T.appris(o, 'stTaille', 70) === 70, 'deux retouches : pas encore une habitude');
  o = T.noter(o, 'stTaille', 88);
  check(T.appris(o, 'stTaille', 70) === 88, 'trois retouches : taille apprise (médiane 88)');
  o = T.noter(T.noter(T.noter(o, 'stAnim', 'karaoke'), 'stAnim', 'mot'), 'stAnim', 'karaoke');
  check(T.appris(o, 'stAnim', 'mot') === 'mot', 'choix pas assez répété (2 sur 3) : on garde le défaut');
  o = T.noter(o, 'stAnim', 'karaoke');
  check(T.appris(o, 'stAnim', 'mot') === 'karaoke' && T.resumeAppris(o).join(', ') === 'taille 88, entrée « karaoke »', 'habitude retenue et résumée : ' + T.resumeAppris(o).join(', '));
  let p = {}; for (let i = 0; i < 40; i++) p = T.noter(p, 'beatMin', 2);
  check(p.beatMin.length === 30, 'mémoire bornée (30 dernières retouches)');
  if (fails) { console.log(`\n${fails} ÉCHEC(S)`); process.exit(1); } console.log('\nTOUT EST BON');
})();
