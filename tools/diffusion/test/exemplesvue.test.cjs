/* Le panneau « Ce qu'OMNIS étudie sur TikTok » (src/exemplesvue.js) et sa lecture dans le pont (electron/pont.cjs).
   Usage : node test/exemplesvue.test.cjs */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const PONT = require('../electron/pont.cjs');
(async () => {
  const { vueExemples } = await import('../src/exemplesvue.js');
  let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fiche = (o = {}) => ({ cle: 'k1', url: 'https://www.tiktok.com/@x/video/1', auteur: '@x', accroche: 'Tu fais encore ça ?', accroche_type: 'erreur',
    pourquoi: ['Première coupe à 0,5 s.', 'Coupes calées sur le temps de la musique (95 %, tempo 120).'],
    note: { verdict: 'parfaite', score: 0.82, types: ['parfaite', 'virale', 'durable'], raisons: ['parfaite comme exemple'], criteres: { perf: 0.97, potentiel: 0.1, accroche: 1, rythme: 0.6, risque: 0 } }, ...o });
  const ex = { schema: 'omnis-pont/1', fiches: [fiche(), fiche({ cle: 'k2', auteur: '<img src=x onerror=alert(1)>', url: 'javascript:alert(1)', note: { verdict: 'pepite', score: 0.5, types: ['pepite', 'inconnu'], criteres: { potentiel: 0.7 } } })],
    chantier: { etat: 'sorti', depuis: 'parfaite', fiche: fiche(), tests: [{ score: 0.55 }, { score: 0.71 }, { score: 0.6 }] },
    historique: [{ etat: 'confirme', fiche: { auteur: '@y' }, tests: [{ score: 0.7 }], bilan: { ratio: 2.4 } }] };
  const h = vueExemples(ex, esc);
  check(h.includes('Ce qu\'OMNIS étudie sur TikTok') && h.includes('2 vidéos retenues'), 'titre et nombre de vidéos');
  check(h.includes('<span class="tag">parfaite</span>') && h.includes('<span class="tag">virale</span>') && h.includes('<span class="tag">pépite</span>'), 'types affichés');
  check(!h.includes('inconnu'), 'type inconnu ignoré');
  check(h.includes('performance 9,7') && h.includes('potentiel 7') && h.includes('risque 0'), 'critères notés sur 10');
  check(h.includes('Chantier en cours') && h.includes('3 versions testées, meilleure 7,1/10') && h.includes('attend ses chiffres à 3 jours'), 'chantier et ses tests');
  check(h.includes('recette confirmée') && h.includes('2.4 fois sa médiane'), 'historique des tests');
  check(h.includes('Coupes calées sur le temps'), 'pourquoi elle marche');
  check(!h.includes('<img') && h.includes('&lt;img') && !h.includes('javascript:'), 'texte venu de TikTok échappé, lien douteux retiré');
  check(vueExemples(null, esc) === '' && vueExemples({}, esc) === '', 'rien à montrer : rien');
  check(vueExemples({ fiches: [] }, esc).includes('Pas de chantier en cours'), 'pas de chantier : il le dit');
  /* le pont */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'exv-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
  check(PONT.exemples() === null, 'pont : pas encore de fichier → null');
  fs.writeFileSync(path.join(base, 'exemples.json'), JSON.stringify(ex));
  check(PONT.exemples().fiches.length === 2, 'pont : fichier d\'OMNIS lu');
  fs.writeFileSync(path.join(base, 'exemples.json'), JSON.stringify({ ...ex, schema: 'autre' }));
  check(PONT.exemples() === null, 'pont : schéma inconnu refusé');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} échec(s)` : '\nexemples (vue) : tout est bon'); process.exit(fails ? 1 : 0);
})();
