/* Montage motion design : logique pure (src/montage.js). Usage : node test/montage.test.cjs */
const path = require('node:path'), { pathToFileURL } = require('node:url');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

(async () => {
  const M = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'montage.js')).href);

  /* coupes sur les phrases */
  const seg = [{ s: 0, l: 1.8 }, { s: 1.9, l: 6.2 }, { s: 8.2, l: 1.4 }, { s: 9.7, l: 2.1 }], T = 12.3;
  const cs = M.coupes(seg, T, { graine: 5 });
  const fin = cs[cs.length - 1];
  check(cs[0].s === 0 && Math.abs(fin.s + fin.l - T) < .01, 'les plans couvrent tout le montage');
  check(cs.every((x, k) => !k || Math.abs(cs[k - 1].s + cs[k - 1].l - x.s) < .01), 'aucun trou ni chevauchement');
  check([1.9, 8.2, 9.7].every(b => cs.some(x => Math.abs(x.s - b) < .01)), 'chaque phrase commence un plan');
  const dansLongue = cs.filter(x => x.s >= 1.9 - .01 && x.s < 8.2 - .01);
  check(dansLongue.length >= 2 && dansLongue.length <= 3, 'une phrase longue (6 s) fait 2 ou 3 plans');
  const ls = dansLongue.map(x => x.l);
  check(Math.max(...ls) - Math.min(...ls) > .1, 'ces plans sont de longueurs inégales (pas au chronomètre)');
  check(cs.every(x => x.l >= .5), 'aucun plan trop court');
  check(JSON.stringify(M.coupes(seg, T, { graine: 5 })) === JSON.stringify(cs), 'même graine, même montage');
  const d = M.coupes(seg, T, { debut: 1.2, graine: 5 });
  check(d[0].s === 1.2, 'début décalé respecté (ouverture « résultat »)');

  /* bruitages synthétisés */
  for (const k of M.SFX) {
    const w = new DataView(M.sfxWav(k)), tag = String.fromCharCode(w.getUint8(0), w.getUint8(1), w.getUint8(2), w.getUint8(3));
    const n = (w.byteLength - 44) / 2; let pic = 0; for (let i = 0; i < n; i++) pic = Math.max(pic, Math.abs(w.getInt16(44 + i * 2, true)));
    check(tag === 'RIFF' && w.getUint32(24, true) === 44100 && Math.abs(n / 44100 - M.SFX_DUREE[k]) < .002, `${k} : WAV valide de ${M.SFX_DUREE[k]} s`);
    check(pic > 3000 && pic <= 32767, `${k} : audible sans saturer`);
  }
  let err = false; try { M.sfxEchantillons('explosion'); } catch { err = true; }
  check(err, 'bruitage inconnu refusé');

  /* placement des bruitages */
  const b = M.bruitages({ coupes: cs, textes: [0, 1.9, 8.2], clics: [3.1, 3.2, 5.0], T, graine: 2 });
  check(b.every((x, k) => !k || x.t - b[k - 1].t >= .3), 'jamais deux bruitages à moins de 0,3 s');
  check(b.filter(x => x.kind === 'clic').length >= 1 && b.some(x => x.kind === 'pop'), 'clics et textes ont leur bruitage');
  const wh = b.filter(x => x.kind === 'whoosh').length;
  check(wh < cs.length - 1, 'un souffle sur certaines coupes seulement, pas toutes');
  check(b.every(x => x.vol > 0 && x.vol <= .35), 'volume bas, sous la voix');
  check(new Set(b.map(x => x.vol)).size > 1, 'volume un peu variable');
  check(b.every(x => x.t >= 0 && x.t < T), 'tout tombe dans le montage');
  const dense = M.bruitages({ textes: Array.from({ length: 60 }, (_, i) => i * .35), T: 20, graine: 1 });
  check(dense.length <= 30, 'pas un bruitage sur tout : 1,5 par seconde au plus');

  /* anneaux de clic */
  const log = { clics: [{ t: 10, x: .2, y: .3 }, { t: 14, x: .5, y: .5 }, { t: 30, x: .9, y: .9 }] };
  const c = M.cibles(log, 9, 4, 2);
  check(c.length === 2 && c[0].t === .5 && c[1].t === 2.5 && c[0].x === .2, 'anneaux au bon moment dans un passage accéléré ×2');
  check(M.cibles({}, 0, 5).length === 0, 'sans clics, pas d\'anneau');

  console.log(fails ? `\n${fails} échec(s)` : '\nmontage : tout est bon'); process.exit(fails ? 1 : 0);
})();
