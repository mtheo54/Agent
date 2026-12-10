/* Arborescence vidéo d'OMNIS (electron/arbre.cjs) : Claude comble les trous, ses règles sont vérifiées avant d'être
   déposées, et — si le binaire de test C++ est fourni (ARBRETEST=chemin) — la boucle complète est jouée :
   OMNIS dépose un trou -> Claude (simulé) propose une règle -> OMNIS la vérifie, la greffe et n'a plus de trou.
   Usage : [ARBRETEST=/chemin/arbretest] node test/arbre.test.cjs */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const A = require('../electron/arbre.cjs');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

(async () => {
  check(A.conditionValide('format = troll et duree >= 12') && A.conditionValide('pas voix') && !A.conditionValide('Format = x') && !A.conditionValide('= x'), 'conditions : même syntaxe qu\'OMNIS');
  const trou = { schema: A.SCHEMA, id: 'format-abc', noeud: 'format', but: 'fixer le format', faits: { format: 'unboxing' }, regles: [{ si: 'format = troll', alors: 'Troll : 10 à 20 s.' }] };
  check(A.verifier(trou, { si: '', alors: 'une décision assez longue' }) !== '', 'refusée : règle sans condition');
  check(A.verifier(trou, { si: 'format = troll', alors: 'une décision assez longue' }) !== '', 'refusée : condition déjà dans le nœud');
  check(/fausse/.test(A.verifier(trou, { si: 'format = pov', alors: 'une décision assez longue' })), 'refusée : condition qui ne comble pas le trou');
  check(A.verifier(trou, { si: 'format = unboxing', alors: 'voir https://exemple.fr' }) !== '', 'refusée : lien');
  check(A.verifier(trou, { si: 'format = unboxing', alors: 'une décision assez longue', aller: 'format' }) !== '', 'refusée : boucle');
  check(A.verifier(trou, { si: 'format = unboxing', alors: 'Unboxing : objet visible dès l\'image 1, 15 à 30 s.', pose: { duree_cible: '22' } }) === '', 'acceptée : règle précise qui comble le trou');
  check(A.demande(trou).includes('format = unboxing') && A.demande(trou).includes('Troll'), 'la demande à Claude montre la situation et les règles existantes');

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'arbre-'));
  const bin = process.env.ARBRETEST, arbre = path.join(__dirname, '..', '..', '..', 'assets', 'arbre', 'video.json');
  if (bin) execFileSync(bin, ['trous', arbre, base], { stdio: 'inherit' });
  else { fs.mkdirSync(path.join(base, 'arbre', 'trous'), { recursive: true }); fs.writeFileSync(path.join(base, 'arbre', 'trous', 'format-abc.json'), JSON.stringify(trou)); }
  const t = A.trous(base);
  check(t.length === 1 && t[0].noeud === 'format' && t[0].faits.format === 'unboxing', `trou lu dans le pont (${bin ? 'déposé par le vrai moteur C++' : 'écrit par le test'})`);

  // Claude simulé : 1re réponse refusée (condition trop large), 2e bonne.
  const vus = []; let n = 0;
  const ask = async ({ prompt, schema }) => {
    vus.push(prompt); n++;
    if (!schema) return { error: 'schéma attendu' };
    return n === 1 ? { plan: { si: '', alors: 'Unboxing rapide', aller: '', pose: [], pourquoi: '' } }
                   : { plan: { si: 'format = unboxing', alors: 'Unboxing : l\'objet visible dès l\'image 1, ouverture en 3 s, verdict avant 25 s.', aller: '', pose: [{ cle: 'duree_cible', valeur: '22' }], pourquoi: 'format nouveau sur la chaîne' } };
  };
  const r = await A.combler(base, ask);
  check(n === 2 && /refusée/.test(vus[1]), 'refus expliqué à Claude, qui corrige au 2e essai');
  const g = A.greffes(base);
  check(g.length === 1 && g[0].etat === 'proposee' && g[0].regle.si === 'format = unboxing' && g[0].regle.pose.duree_cible === '22', 'greffe proposée déposée dans le pont');
  check(A.trous(base).length === 0, 'un trou déjà comblé n\'est pas redemandé');
  check((await A.combler(base, ask)).fait.length === 0 && n === 2, 'pas de second appel à Claude');
  if (bin) {
    let ok = true; try { execFileSync(bin, ['greffes', arbre, base], { stdio: 'inherit' }); } catch { ok = false; }
    check(ok, 'OMNIS (moteur C++) garde la greffe et n\'a plus de trou');
  } else console.log('(boucle C++ non jouée : ARBRETEST absent)');

  // erreur de Claude (pas de clé) : rien n'est écrit, l'erreur remonte
  const b2 = fs.mkdtempSync(path.join(os.tmpdir(), 'arbre-')); fs.mkdirSync(path.join(b2, 'arbre', 'trous'), { recursive: true });
  fs.writeFileSync(path.join(b2, 'arbre', 'trous', 'format-abc.json'), JSON.stringify(trou));
  const e = await A.combler(b2, async () => ({ error: 'Aucune clé API Claude', code: 'no_key' }));
  check(e.code === 'no_key' && A.greffes(b2).length === 0 && A.trous(b2).length === 1, 'sans clé : erreur remontée, trou gardé pour plus tard');

  console.log(fails ? `${fails} échec(s)` : 'arbre : tout est bon'); process.exit(fails ? 1 : 0);
})();
