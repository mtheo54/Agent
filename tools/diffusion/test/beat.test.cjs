/* Le beat d'une musique (src/beat.js) : tempo, temps, meilleur passage, calage des coupes, sur des musiques synthétiques.
   Usage : node test/beat.test.cjs */
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const SR = 22050;
/* une boucle : kick sur chaque temps (plus fort sur le 1), charleston entre, bruit ; `fort` : [début, fin] plus fort */
function musique(bpm, sec, { decal = 0, fort = null, swing = 0 } = {}) {
  const ch = new Float32Array(Math.round(sec * SR)), per = 60 / bpm; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < ch.length; i++) ch[i] = rnd() * 0.02;
  for (let k = 0, t = decal; t < sec; k++, t = decal + k * per) {
    const g = (fort && t >= fort[0] && t < fort[1]) ? 1 : 0.35, amp = (k % 4 === 0 ? 1 : 0.7) * g;
    for (let j = 0; j < SR * 0.15; j++) { const i = Math.round(t * SR) + j; if (i >= ch.length) break; ch[i] += amp * Math.sin(2 * Math.PI * 60 * j / SR * (1 + 2 * Math.exp(-j / 400))) * Math.exp(-j / 1500); }
    const th = t + per / 2 + swing; for (let j = 0; j < SR * 0.03; j++) { const i = Math.round(th * SR) + j; if (i >= ch.length) break; ch[i] += 0.15 * g * rnd() * Math.exp(-j / 200); }
  }
  return ch;
}
(async () => {
  const B = await import('../src/beat.js');
  for (const bpm of [90, 100, 128, 140, 174]) {
    const a = B.analyse(musique(bpm, 30, { decal: 0.37 }), SR), per = 60 / bpm;
    const ok = Math.abs(a.bpm - bpm) <= 1.5 || Math.abs(a.bpm * 2 - bpm) <= 2 || Math.abs(a.bpm / 2 - bpm) <= 1;
    const err = a.beats.slice(2, -2).map(b => { const x = (b - 0.37) / (60 / a.bpm); return Math.abs(x - Math.round(x)) * 60 / a.bpm; });
    const moy = err.reduce((s, x) => s + x, 0) / err.length;
    check(ok && (Math.abs(a.bpm - bpm) > 1.5 || moy < 0.02), `${bpm} BPM : trouvé ${a.bpm} BPM, temps à ${Math.round(moy * 1000)} ms près en moyenne`);
  }
  const a = B.analyse(musique(128, 40, { decal: 0.2 }), SR), per = 60 / 128;
  const premier = a.mesures[0], k = Math.round((premier - 0.2) / per);
  check(k % 4 === 0, `la mesure commence sur le temps fort (temps n° ${k})`);
  const f = B.analyse(musique(120, 60, { fort: [32, 48] }), SR), d = B.meilleurPassage(f, 15);
  check(d >= 31 && d <= 34, `meilleur passage de 15 s : commence à ${d.toFixed(2)} s (la partie forte commence à 32 s)`);
  check(B.analyse(new Float32Array(SR), SR) === null, 'musique trop courte : pas d\'analyse');
  /* calage : 4 plans collés, coupes un peu à côté des temps */
  const T = B.tempsTimeline(a, { s: 1, l: 12, i: 0.2 });
  check(T.length > 20 && Math.abs(T[0].t - 1) < 0.02, 'temps reportés sur la timeline (musique posée à 1 s, entrée à 0,2 s)');
  const plans = [{ s: 1, l: 1.3 }, { s: 2.3, l: 0.2 }, { s: 2.5, l: 2.6 }, { s: 5.1, l: 3 }];
  const c = B.caler(plans, T, 1), surTemps = x => T.some(y => Math.abs(y.t - x) < 0.002);
  check(c.every((p, k) => k === 0 || Math.abs(p.s - (c[k - 1].s + c[k - 1].l)) < 0.002), 'les plans restent collés');
  check(c.slice(1).every(p => surTemps(p.s)) && c.slice(0, -1).every(p => surTemps(p.s + p.l)), 'chaque coupe tombe sur un temps');
  check(c.every(p => p.l >= per - 0.01), `aucun plan plus court qu'un temps (${c.map(p => p.l.toFixed(2)).join(', ')})`);
  check(c[0].s === 1 && c[0].di === 0, 'le premier plan garde son début');
  check(B.pulsation(T, T[4].t + 0.01) > 0.5 && B.pulsation(T, T[4].t + per / 2) < 0.1, 'pulsation : un coup sur le temps, retombée avant le suivant');
  console.log(fails ? `beat : ${fails} ÉCHEC(S)` : 'beat : tout est bon'); process.exit(fails ? 1 : 0);
})();
