/* Mode autonome, de bout en bout dans la vraie page d'Omnis Diffusion : la vidéo a été jugée par le juge d'OMNIS
   (src/core/Juge.hpp) ; Claude n'est JAMAIS appelé. Omnis Diffusion monte, envoie ses mesures, le juge d'OMNIS
   (tools/sim/atelierstep, mode juge : le même JugeAtelier.hpp que dans OMNIS) retouche le rythme, on remonte, il valide,
   et la vidéo est publiée.
   Usage : node test/autonome.test.cjs <chemin de atelierstep> */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process');
const PONT = require('../electron/pont.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/autonome.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autonome-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

const ID = '20261211-tuto-logiciel-0007', now = Math.floor(Date.now() / 1000);
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify({ schema: 'omnis-pont/1', id: ID, auteur: 'OMNIS', plateforme: 'tiktok', cree: now, version: 1, format: 'tuto-logiciel',
  sujet: 'dupliquer dans FL Studio', titre: 'Le raccourci FL Studio que personne ne connaît', accroche: 'Tu perds 10 minutes par jour dans FL Studio.', lignes: [
    { voix: 'Tu perds 10 minutes par jour dans FL Studio.', ecran: '10 min perdues', t0: 0, t1: 2.2 }, { voix: 'Appuie sur Ctrl et B pour dupliquer ta sélection.', ecran: 'Ctrl + B', t0: 2.5, t1: 4.6 },
    { voix: 'Mais le pire, c\'est que ça marche partout.', ecran: 'partout', t0: 4.9, t1: 6.8 }, { voix: 'Tu le savais, toi ?', ecran: 'à toi', t0: 7.1, t1: 8.2 }],
  legende: 'Le raccourci qui change tout', hashtags: ['#flstudio', '#beatmaking'], voix: '', audio: '', ia: true, duree: 8.2, besoin: 'capture FL Studio', visuel: 'capture écran',
  autonome: true, juge: { par: 'omnis', p: 0.81, note: 8.1, verdict: 'bonne', raisonnement: 'Je la vois bonne.', corrections: [], criteres: [], reglages: {} } }));

/* le juge d'OMNIS a appris des autres comptes (veille) que les vidéos qui marchent changent de plan toutes les 1,6 s */
fs.writeFileSync(path.join(base, 'juge.json'), JSON.stringify({ schema: 'omnis-juge/1', plan_cible: 1.6 }));

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [];
  let claude = 0;
  page.on('pageerror', e => errs.push(e.message));
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    return PONT[fn]();
  });
  await page.exposeFunction('__claude', () => { claude++; return { error: 'Claude ne doit pas être appelé en mode autonome', code: 'api' }; });
  await page.exposeFunction('__log', s => console.log('  page>', s));
  { const d = new Date(); d.setHours(9, 0, 0, 0); await page.clock.install({ time: d }); }
  await page.addInitScript(() => {
    const ab = d => { let s = ''; const u = new Uint8Array(d); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    window.__ret = [];
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: false, hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: 'x', accounts: { omnis: { title: 'OMNIS' } }, privacy: 'private', auto: true }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      pontList: async () => ({ ok: await window.__pont('list') }),
      pontAtelier: async o => ({ ok: await window.__pont('atelier', o) }),
      pontPlanche: async o => ({ ok: await window.__pont('planche', { id: o.id, b64: ab(o.data) }) }),
      pontVeille: async () => ({ ok: await window.__pont('veille') }),
      pontBilans: async () => ({ ok: await window.__pont('bilans') }),
      pontRetour: async o => { window.__ret.push(o); return { ok: await window.__pont('retour', o) }; },
      claude: req => window.__claude(req),
      saveExport: async ({ name, data }) => '/x/' + name,
      ytUpload: async () => ({ ok: { id: 'ytNEW', url: 'https://youtu.be/ytNEW' } }),
      ytStats: async () => ({ ok: { videos: [{ id: 'yt12', views: 1200, likes: 40, comments: 3 }, { id: 'yt3j', views: 9000, likes: 300, comments: 20 }, { id: 'yt2', views: 90, likes: 2, comments: 0 }] } }),
      ytComments: async () => ({ ok: [] }),
      notify: async n => window.__log('notification : ' + n.title + ' — ' + n.body), listCaptures: async () => [],
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file:///' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = () => JSON.parse(fs.readFileSync(path.join(base, 'atelier', ID + '.json'), 'utf8'));
  const prop = () => JSON.parse(fs.readFileSync(path.join(base, 'propositions', ID + '.json'), 'utf8'));
  const omnis = () => console.log('  ' + execFileSync(step, [base, ID, 'juge'], { encoding: 'utf8' }).trim());

  await run();
  check(claude === 0, 'Claude n\'est pas appelé pour le script : le juge d\'OMNIS l\'a déjà noté');
  check(at().etat === 'omnis' && at().etape === 'final' && at().tours.length === 1 && at().tours[0].juge === 'omnis', 'montage rendu et envoyé au juge d\'OMNIS (pas d\'images IA, pas de plan de tournage)');
  const m1 = at().tours[0].montage;
  check(m1 && m1.plan_moyen === 3 && m1.mots === 3 && m1.duree > 0, `mesures du montage envoyées (plans de ${m1 && m1.plan_moyen} s)`);
  omnis();
  check(prop().version === 2 && prop().montage && prop().montage.coupe === 1.8 && at().etat === 'claude' && at().etape === 'montage', 'le juge trouve le rythme trop lent pour ce qui marche en ce moment : plans à 1,8 s (borne du monteur), on remonte (version 2)');
  check(/Mon juge/.test(at().tours[0].omnis.objections) && at().tours[0].omnis.juge.p > 0, 'son raisonnement et ses corrections sont dans l\'atelier');
  await run();
  check(claude === 0 && at().tours.length === 2 && at().tours[1].montage.plan_moyen === 1.8, 'remonté avec ses réglages, toujours sans Claude');
  omnis();
  check(at().etat === 'valide', 'le juge d\'OMNIS valide le montage');
  await run();
  const r = JSON.parse(fs.readFileSync(path.join(base, 'retours', ID + '.json'), 'utf8'));
  check(r.publication && r.publication.publie, 'vidéo publiée');
  check(claude === 0, 'aucun appel à Claude de bout en bout');
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `autonome : ${fails} ÉCHEC(S)` : 'autonome : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
