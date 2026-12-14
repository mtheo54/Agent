/* Réponses aux commentaires et visibilité par le cerveau local d'OMNIS (plus par Claude) :
   - la page confie les commentaires à OMNIS : une demande par commentaire dans pont/cerveau (le spam est trié sur place) ;
   - OMNIS est joué par tools/sim/cerveautest (le même CerveauPont.hpp que dans OMNIS, faux cerveau) ;
   - au passage suivant, la page récupère les réponses : la plus simple part seule (option cochée), l'idée de vidéo
     devient un brouillon et une demande pour OMNIS ; le titre et les tags proposés s'appliquent sur YouTube ;
   - Claude n'est jamais appelé.
   Usage : node test/cerveau.test.cjs <chemin de cerveautest>   (Playwright et Chromium installés) */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const PONT = require('../electron/pont.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/cerveau.test.cjs <cerveautest>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cerveau-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const fichiers = () => fs.readdirSync(path.join(base, 'cerveau')).filter(f => f.endsWith('.json'));
const omnis = () => console.log('  OMNIS a traité ' + execFileSync(step, [base], { encoding: 'utf8' }).trim() + ' demande(s)');

/* 1) le pont seul */
{
  let err = ''; try { PONT.cerveauDemande({ tache: 'pirater', prompt: 'x'.repeat(20) }); } catch (e) { err = e.message; }
  check(err === 'tâche inconnue', 'pont : tâche inconnue refusée');
  err = ''; try { PONT.cerveauDemande({ tache: 'reponse', prompt: '  ' }); } catch (e) { err = e.message; }
  check(err === 'demande vide', 'pont : demande vide refusée');
  const id = PONT.cerveauDemande({ tache: 'reponse', prompt: 'Commentaire de a : « trop bien »', eviter: ['Bonne Journée', 3] });
  const j = JSON.parse(fs.readFileSync(path.join(base, 'cerveau', id + '.json'), 'utf8'));
  check(j.schema === 'omnis-pont/1' && j.etat === 'attente' && JSON.stringify(j.eviter) === '["bonne journée"]', 'pont : demande écrite (formules en minuscules, rien d\'autre que du texte)');
  check(PONT.cerveauLire(id).etat === 'attente', 'pont : en attente tant qu\'OMNIS n\'a pas répondu');
  check(PONT.cerveauLire('../../etc/passwd') === null && PONT.cerveauLire('cinconnu123') === null, 'pont : identifiant invalide ou inconnu → rien');
  omnis();
  const r = PONT.cerveauLire(id);
  check(r.etat === 'fait' && r.sortie.simple === true && r.sortie.reponse.includes('kick'), 'pont : réponse d\'OMNIS lue');
  check(!fs.existsSync(path.join(base, 'cerveau', id + '.json')) && PONT.cerveauLire(id) === null, 'pont : la réponse n\'est rendue qu\'une fois');
  const vieux = PONT.cerveauDemande({ tache: 'visibilite', prompt: 'Vidéo : « kick » ……' }), f = path.join(base, 'cerveau', vieux + '.json');
  fs.utimesSync(f, new Date(Date.now() - 4 * 86400e3), new Date(Date.now() - 4 * 86400e3));
  PONT.nettoyer(60); check(!fs.existsSync(f), 'pont : demande de plus de 3 jours effacée par le ménage');
}

/* 2) la page */
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [];
  page.on('pageerror', e => errs.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join(' ')));
  const appels = { claude: 0, reply: [], demandes: [], update: [] };
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'cerveauDemande') return PONT.cerveauDemande(a);
    if (fn === 'cerveauLire') return PONT.cerveauLire(a);
    if (fn === 'claude') { appels.claude++; return null; }
    if (fn === 'reply') { appels.reply.push(a); return true; }
    if (fn === 'demande') { appels.demandes.push(a); return true; }
    if (fn === 'update') { appels.update.push(a); return true; }
    return null;
  });
  await page.clock.install({ time: new Date() });
  await page.addInitScript(() => {
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: false, hasKey: false, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: 'x', accounts: { perso: { title: 'Moi' } }, privacy: 'private', auto: false }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      cerveauDemande: async o => ({ ok: await window.__pont('cerveauDemande', o) }),
      cerveauLire: async id => ({ ok: await window.__pont('cerveauLire', id) }),
      claude: async () => { await window.__pont('claude'); return { error: 'Claude ne doit pas être appelé' }; },
      ytComments: async () => ({ ok: [
        { id: 'Ug1-a', author: 'lea', text: 'trop bien le kick, ça tape', at: new Date().toISOString(), replies: 0 },
        { id: 'Ug2_b', author: 'max', text: 'tu peux faire une vidéo sur le sidechain stp', at: new Date().toISOString(), replies: 0 },
        { id: 'Ug3', author: 'bot', text: 'check mon profil pour gagner 100€', at: new Date().toISOString(), replies: 0 }] }),
      ytReply: async o => ({ ok: await window.__pont('reply', o) }),
      ytStats: async () => ({ ok: { videos: [{ id: 'v1', title: 'mon kick', views: 300, likes: 20, comments: 4, tags: ['beat'], description: 'un kick' }] } }),
      ytUpdate: async o => ({ ok: await window.__pont('update', o) }),
      pontDemande: async t => ({ ok: await window.__pont('demande', t) }),
      pontList: async () => ({ ok: [] }), listCaptures: async () => [],
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file:///' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2000);
  const avant = fichiers().length;
  await page.evaluate(() => { const s = document.getElementById('ytAcc'); if (![...s.options].some(o => o.value === 'perso')) s.add(new Option('Moi', 'perso')); s.value = 'perso'; document.getElementById('autoRep').checked = true; document.getElementById('ytLoad').click(); });
  await page.waitForTimeout(300);
  check(await page.locator('#ytCms .ytcm').count() === 3, 'page : 3 commentaires chargés');
  check((await page.locator('#ytCms').innerText()).includes('Tout confier à OMNIS') && !(await page.locator('#ytCms').innerText()).includes('Claude'), 'page : les boutons parlent d\'OMNIS, plus de Claude');
  await page.evaluate(() => document.getElementById('ytAll').click()); await page.waitForTimeout(500);
  check(fichiers().length - avant === 2, 'page : 2 demandes envoyées à OMNIS (le spam est trié sur place)');
  const tags = await page.locator('#ytCms .tag').allInnerTexts();
  check(tags[0] === 'OMNIS rédige…' && tags[2] === 'spam · ignoré', 'page : « OMNIS rédige… » et spam ignoré');
  const d0 = JSON.parse(fs.readFileSync(path.join(base, 'cerveau', fichiers()[0]), 'utf8'));
  check(d0.prompt.includes('Commentaire de') && d0.eviter.includes("n'hésite pas") && d0.prompt.includes('JSON'), 'page : la demande garde la voix, les règles et les formules interdites');
  await page.evaluate(() => document.getElementById('ytAll').click()); await page.waitForTimeout(300);
  await page.evaluate(() => document.getElementById('ytLoad').click()); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-yd="0"]').click()); await page.waitForTimeout(300);
  check(fichiers().length - avant === 2, 'page : pas de deuxième demande pour un commentaire déjà confié');
  /* OMNIS fait sa séance, puis la page repasse (toutes les minutes) */
  omnis();
  await page.clock.runFor(61e3); await page.waitForTimeout(800);
  if (process.env.DEBUG) console.log(await page.evaluate(() => JSON.stringify([localStorage.getItem('od-ytcerveau'), localStorage.getItem('od-ytbrouillons'), localStorage.getItem('od-ytdone')])));
  check(appels.reply.length === 1 && appels.reply[0].parentId === 'Ug1-a' && appels.reply[0].text.includes('kick'), 'page : la réponse simple d\'OMNIS part seule (option cochée)');
  check(appels.demandes.includes('le sidechain dans FL Studio') === false, 'page : sur la chaîne perso, l\'idée n\'est pas envoyée à OMNIS comme sujet');
  await page.evaluate(() => document.getElementById('ytLoad').click()); await page.waitForTimeout(300);
  const ta = await page.locator('#ytCms textarea').evaluateAll(t => t.map(x => x.value));
  check(ta.some(v => v.includes('sidechain')), 'page : l\'idée devient un brouillon à relire (pas envoyée seule)');
  check(!fichiers().some(f => JSON.parse(fs.readFileSync(path.join(base, 'cerveau', f), 'utf8')).tache === 'reponse'), 'pont : demandes de réponse lues puis effacées');
  /* le même chemin sur le compte d'OMNIS : l'idée de vidéo devient une demande pour lui */
  await page.evaluate(() => { const s = document.getElementById('ytAcc'); s.add(new Option('OMNIS', 'omnis')); s.value = 'omnis'; localStorage.removeItem('od-ytbrouillons'); localStorage.removeItem('od-ytdone'); document.getElementById('ytLoad').click(); });
  await page.waitForTimeout(300); await page.evaluate(() => document.getElementById('ytAll').click()); await page.waitForTimeout(500);
  omnis(); await page.clock.runFor(61e3); await page.waitForTimeout(800);
  check(appels.demandes.includes('le sidechain dans FL Studio'), 'page : sur le compte d\'OMNIS, l\'idée de vidéo lui revient en demande');
  /* visibilité */
  await page.evaluate(() => { document.getElementById('visBox').hidden = false; document.getElementById('visGo').click(); }); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-vd="0"]').click()); await page.waitForTimeout(300);
  check((await page.locator('#visList').innerText()).includes('OMNIS réfléchit'), 'visibilité : demande confiée à OMNIS');
  omnis(); await page.clock.runFor(61e3); await page.waitForTimeout(800);
  check((await page.locator('#visList').innerText()).includes('Mon kick sonne enfin pro'), 'visibilité : titre d\'OMNIS affiché');
  await page.evaluate(() => document.querySelector('[data-va="0"]').click()); await page.waitForTimeout(300);
  check(appels.update.length === 1 && appels.update[0].title === 'Mon kick sonne enfin pro' && appels.update[0].tags.includes('808'), 'visibilité : appliqué sur YouTube');
  /* bilan quotidien : demandé à OMNIS, bilan sans modèle en attendant, remplacé par celui d'OMNIS */
  await page.evaluate(() => window.OD.bilan('perso')); await page.waitForTimeout(300);
  const lb = () => page.evaluate(() => JSON.parse(localStorage.getItem('od-learn') || '{}').perso || null);
  check((await lb()) && !String((await lb()).src || '').startsWith('OMNIS'), 'bilan : en attendant OMNIS, le bilan fait sans modèle');
  const dem = fichiers().map(f => JSON.parse(fs.readFileSync(path.join(base, 'cerveau', f), 'utf8'))).filter(j => j.tache === 'bilan');
  check(dem.length === 1 && dem[0].prompt.includes('Garde-fou') && dem[0].prompt.length < 12000, 'bilan : une demande à OMNIS (garde-fou compris, assez courte pour son contexte)');
  await page.evaluate(() => window.OD.bilan('perso')); await page.waitForTimeout(300);
  check(fichiers().filter(f => JSON.parse(fs.readFileSync(path.join(base, 'cerveau', f), 'utf8')).tache === 'bilan').length === 1, 'bilan : pas de deuxième demande tant qu\'OMNIS n\'a pas répondu');
  omnis(); await page.clock.runFor(61e3); await page.waitForTimeout(800);
  const l = await lb();
  check(l && l.src === 'OMNIS · YouTube' && l.resume.includes('tutos courts') && l.idees.includes('le sidechain'), 'bilan : celui d\'OMNIS remplace le bilan sans modèle');
  check((await page.locator('#learn').innerText()).includes('tutos courts'), 'bilan : affiché dans la page Bilan');
  check(appels.claude === 0, 'Claude n\'a jamais été appelé');
  check(!errs.length, 'aucune erreur dans la page' + (errs.length ? ' : ' + errs.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n${fails} échec(s)` : '\ncerveau : tout passe'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
