/* Tournage sur le PC : logique pure (src/tournage.js). Usage : node test/tournage.test.cjs */
const path = require('node:path'), { pathToFileURL } = require('node:url');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

(async () => {
  const T = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'tournage.js')).href);

  /* fenêtres : seulement un logiciel autorisé, jamais le bureau ni une messagerie */
  check(T.fenetreOk('FL Studio 2025 - mon beat.flp'), 'FL Studio autorisé');
  check(!T.fenetreOk('Program Manager') && !T.fenetreOk('Bureau') && !T.fenetreOk('Explorateur de fichiers'), 'le bureau et l\'explorateur jamais');
  check(!T.fenetreOk('Discord') && !T.fenetreOk('#général - Discord'), 'jamais une messagerie');
  check(!T.fenetreOk('Google Chrome') && !T.fenetreOk(''), 'un logiciel non autorisé non plus');
  const F = [{ id: 'w1', name: 'Discord' }, { id: 'w2', name: 'FL Studio 2025' }, { id: 'w3', name: 'Blender' }];
  check(T.choisirFenetre(F, 'FL Studio (piano roll)').id === 'w2', 'la bonne fenêtre est choisie');
  check(T.choisirFenetre(F, 'Discord') === null, 'une fenêtre interdite n\'est jamais choisie, même demandée');

  /* notes */
  check(T.noteMidi('C4') === 60 && T.noteMidi('A3') === 57 && T.noteMidi('Eb3') === 51 && T.noteMidi('F#5') === 78, 'notes anglaises');
  check(T.noteMidi('Do4') === 60 && T.noteMidi('Sol#3') === 56 && T.noteMidi('la3') === 57, 'notes françaises');
  check(T.noteMidi('H4') === null && T.noteMidi('C9') === null, 'note illisible ou hors du piano refusée');
  const g = T.lireNotes('A3 B3 C4 D4 E4 F4 G4 A4');
  check(g.temps.length === 8 && !g.erreurs.length && g.temps.map(x => x[0]).join() === '57,59,60,62,64,65,67,69', 'gamme de la mineur naturelle');
  const ac = T.lireNotes('A3+C4+E4 - F3+A3+C4 X9');
  check(ac.temps.length === 3 && ac.temps[0].length === 3 && ac.temps[1].length === 0 && ac.erreurs[0] === 'X9', 'accords, silence, erreur signalée');
  const ev = T.sequence(g.temps, { tempo: 120 });
  const ons = ev.filter(e => e.type === 'on');
  check(ons.length === 8 && Math.abs(ons[1].t - .5) < .02, 'au tempo (120 = une note par demi-seconde), à ±12 ms');
  check(new Set(ons.map(e => e.vel)).size > 3 && ons.every(e => e.vel >= 40 && e.vel <= 120), 'vélocités qui varient (joué comme un humain)');
  check(ons.some(e => Math.abs(e.t * 2 - Math.round(e.t * 2)) > .001), 'pas pile sur la grille');
  const ev2 = T.sequence(g.temps, { tempo: 120 }); check(JSON.stringify(ev) === JSON.stringify(ev2), 'même tournage = même jeu');
  check(ev.every((e, i) => i === 0 || ev[i - 1].t <= e.t), 'événements dans l\'ordre');

  /* raccourcis */
  check(T.raccourci('ctrl+b') === '^b' && T.raccourci('Ctrl+Shift+S') === '^+s' && T.raccourci('f5') === '{F5}' && T.raccourci('alt+entrée') === '%{ENTER}', 'raccourcis traduits');
  check(T.raccourci('alt+f4') === null && T.raccourci('win+d') === null && T.raccourci('ctrl+alt+suppr') === null && T.raccourci('ctrl+w') === null, 'raccourcis dangereux refusés');
  check(T.raccourci('ctrl+truc') === null, 'touche inconnue refusée');

  /* plan de Claude vérifié */
  const p = { titre: 'gamme', format: 'tuto-logiciel', lignes: [{ voix: 'a' }, { voix: 'b' }, { voix: 'c' }] };
  const v = T.verifierPlan({ faisable: true, logiciel: 'FL Studio', avant: '', son: true, pourquoi: '', plans: [
    { ligne: 1, action: 'midi', quoi: 'gamme', notes: 'A3 B3 C4', tempo: 300, touches: '', duree: 30 },
    { ligne: 9, action: 'raccourci', quoi: 'x', notes: '', tempo: 90, touches: 'alt+f4', duree: 3 },
    { ligne: 0, action: 'midi', quoi: 'y', notes: 'Z3', tempo: 90, touches: '', duree: 3 }] }, p);
  check(v.plans[0].ligne === 0 && v.plans[0].action === 'filmer' && v.plans[2].ligne === 2 && v.plans[2].action === 'filmer', 'lignes bornées et triées, étapes illisibles filmées sans action');
  check(v.plans[1].duree === 10 && v.plans[1].tempo === 200 && v.problemes.length === 2, 'durée et tempo bornés, problèmes notés');
  check(T.planPrompt(p).includes('jamais le bureau') && T.planPrompt(p).includes('FL Studio'), 'le prompt du plan dit les limites');

  /* zooms qui suivent les clics : centrés sur le clic, commencés avant, ressortis après */
  const log = { w: 1920, h: 1080, clics: [{ t: 3, x: .75, y: .5 }, { t: 20, x: .2, y: .2 }] };
  const z = T.zoomsClics(log, 1, 5, { z: 2 });
  check(z && z.scale.some(k => k.v === 200) && z.scale[z.scale.length - 1].v === 100, 'zoom avant puis retour');
  const kc = z.scale.findIndex(k => k.v === 200), xs = z.x[kc];
  check(Math.abs(z.scale[kc].t - 2) < .01 && z.scale.some(k => k.v === 100 && Math.abs(k.t - 1.65) < .01), 'zoom commencé 0,35 s avant le clic');
  /* capture 16:9 en cover dans 9:16 : un clic à 3/4 de la largeur est à (0,25 × 1920 × 1920/1080) px du centre */
  const attendu = -(.25 * 1920 * (1920 / 1080) / 1080 * 100) * 2;
  check(Math.abs(xs.v - attendu) < .1 && z.y[kc].v === 0, 'le point cliqué revient au centre de l\'image');
  check(T.zoomsClics(log, 6, 3) === null, 'pas de clic dans le passage : pas de zoom');
  /* clic tout près d'un bord : le zoom ne doit jamais laisser voir le bord de la capture (bande noire) */
  { const W = 1080, H = 1920, sw = 960, sh = 540, z = 1.8, fit = Math.max(W / sw, H / sh), bord = { w: sw, h: sh, clics: [{ t: 2, x: .97, y: .03 }, { t: 4, x: .5, y: .5 }] };
    const k = T.zoomsClics(bord, 0, 6, { z, source: [sw, sh] }), mx = (sw * fit * z - W) / 2 / W * 100, my = (sh * fit * z - H) / 2 / H * 100;
    const at = (kf, t) => kf.find(q => Math.abs(q.t - t) < .01).v;
    check(k.x.every(q => Math.abs(q.v) <= mx + .01) && k.y.every(q => Math.abs(q.v) <= my + .01), 'clic au bord : l\'image zoomée couvre toujours le cadre');
    check(at(k.x, 2) < 0 && Math.abs(at(k.x, 2)) > mx * .9, 'clic au bord : l\'image glisse quand même vers lui, jusqu\'au bord');
    check(Math.abs(at(k.x, 4)) < .01 && Math.abs(at(k.y, 4)) < .01, 'clic au centre : toujours centré'); }
  { const e1 = T.ecranClic({ x: .5, y: .5 }, { source: [960, 540] }), e2 = T.ecranClic({ x: .97, y: .03 }, { source: [960, 540] }), e3 = T.ecranClic({ x: .6, y: .45 }, { source: [960, 540] });
    check(Math.abs(e1.x - 50) < .01 && Math.abs(e1.y - 50) < .01 && Math.abs(e3.x - 50) < .01, 'à l\'écran, un clic loin des bords arrive au centre');
    check(e2.x > 80 && e2.y < 45 && e2.y > 0, 'un clic au bord reste à l\'écran, décalé vers son bord'); }
  check(z.scale.every((k, i) => i === 0 || z.scale[i - 1].t < k.t), 'images clés dans l\'ordre');

  /* passage de la capture pour une ligne : accéléré si la capture est plus longue que la voix */
  const M = [{ ligne: 0, t0: 0, t1: 2 }, { ligne: 1, t0: 2, t1: 10, action: 'midi' }];
  check(T.passage(M, 1, 2.1).rate === 4 && T.passage(M, 0, 2).rate === 1 && T.passage(M, 5, 2) === null, 'rampe de vitesse sur les passages longs');

  console.log(fails ? `tournage : ${fails} ÉCHEC(S)` : 'tournage : tout est bon');
  process.exit(fails ? 1 : 0);
})();
