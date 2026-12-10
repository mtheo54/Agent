/* Atelier OMNIS ↔ Claude de bout en bout, dans la vraie page d'Omnis Diffusion (web/index.html, build à jour).
   - le pont est le vrai electron/pont.cjs, sur un dossier temporaire ;
   - Claude est simulé (réponses écrites à l'avance, une par tour) ;
   - OMNIS est joué par tools/sim/atelierstep (le même Atelier.hpp que dans OMNIS) entre deux passages ;
   - à la fin : publication, puis les chiffres à 12 h et à 3 jours.
   Usage : node test/atelier.test.cjs <chemin de atelierstep>   (Playwright et Chromium installés) */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process');
const PONT = require('../electron/pont.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/atelier.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

const ID = '20261208-tuto-logiciel-0001', now = Math.floor(Date.now() / 1000);
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify({ schema: 'omnis-pont/1', id: ID, auteur: 'OMNIS', plateforme: 'tiktok', cree: now, version: 1, format: 'tuto-logiciel', sujet: 'FL Studio', besoin: 'Filmer le piano roll de FL Studio pendant Ctrl + B.',
  titre: 'Le raccourci FL Studio que personne ne connaît', accroche: 'Tu perds 10 minutes par jour dans FL Studio.', lignes: [
    { voix: 'Tu perds 10 minutes par jour dans FL Studio.', ecran: '10 min perdues', t0: 0, t1: 2.2 }, { voix: 'Appuie sur Ctrl et B pour dupliquer ta sélection.', ecran: 'Ctrl + B', t0: 2.5, t1: 4.6 },
    { voix: 'Bon voilà, c\'est tout.', ecran: '', t0: 4.9, t1: 6 }, { voix: 'Teste maintenant et dis-moi en commentaire.', ecran: 'à toi', t0: 6.3, t1: 8.2 }],
  legende: 'Le raccourci qui change tout', hashtags: ['#flstudio', '#beatmaking'], voix: '', audio: '', ia: true }));
fs.writeFileSync(path.join(base, 'veille', 'resume.json'), JSON.stringify({ videos: 140, mesurees: 90, lecons: ['Les vidéos qui marchent le mieux coupent 8 fois par 10 s (les autres 3).'],
  top: { coupes_par_10s: 8, premiere_coupe: 0.6, duree: 21 }, reste: { coupes_par_10s: 3, duree: 34 } }));

/* Claude : un jugement par tour, dans l'ordre */
const P = (cible, ligne, apres, quoi, cle = '', gravite = 2) => ({ cible, cle, ligne, quoi, avant: '', apres, pourquoi: quoi, gravite });
const JUGES = [
  { etape: 'script', notes: { sujet: 8, accroche: 6, script: 5 }, points: [P('voix', 3, 'Teste. Si ça marche pas, je te dois un beat.', 'la chute est plate'), P('couper', 2, '', 'ligne vide'), P('legende', -1, 'Tu connaissais Ctrl + B ?', 'légende sans question')] },
  { etape: 'script', notes: { sujet: 9, accroche: 9, script: 9 }, points: [] },
  { etape: 'montage', notes: { montage: 8, rythme: 6, lisibilite: 9, accroche_visuelle: 7 }, points: [P('style', -1, '2.2', 'plans trop longs', 'coupe'), P('ecran', 0, '-10 MIN', 'texte trop long')] },
  /* il ne reste qu'un détail (gravité 1) : pas de tour de plus, OMNIS l'applique en validant */
  { etape: 'montage', notes: { montage: 9, rythme: 9, lisibilite: 9, accroche_visuelle: 9 }, points: [P('hashtags', -1, '#flstudio #beatmaking #astuce', 'un hashtag de niche en plus', '', 1)] },
  /* 2e vidéo : sujet trop faible, Claude ne voit rien à corriger -> elle ne sort pas */
  { etape: 'script', notes: { sujet: 4, accroche: 5, script: 6 }, points: [], avis: 'Personne ne cherche ça.' },
  /* 3e vidéo : elle retente un sujet raté à 12 h */
  { etape: 'script', notes: { sujet: 8, accroche: 7, script: 8 }, points: [P('accroche', -1, 'Ctrl + B. Ta boucle, doublée.', 'promesse trop lente')] },
];

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [], calls = [], plans = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    return PONT[fn]();
  });
  await page.exposeFunction('__claude', req => {
    /* plan de tournage (tuto logiciel : OMNIS veut filmer le PC) */
    if (req.schema.properties.plans) { plans.push(req.prompt); return { plan: { faisable: true, logiciel: 'FL Studio', avant: 'Ouvre un projet vide.', plans: [{ ligne: 0, action: 'filmer', quoi: 'le piano roll', notes: '', tempo: 90, touches: '', duree: 4 }, { ligne: 1, action: 'raccourci', quoi: 'dupliquer', notes: '', tempo: 90, touches: 'ctrl+b', duree: 3 }, { ligne: 2, action: 'raccourci', quoi: 'fermer', notes: '', tempo: 90, touches: 'alt+f4', duree: 3 }], son: true, pourquoi: 'montrer le vrai raccourci' } }; }
    const etape = req.schema.properties.notes.required.includes('rythme') ? 'montage' : 'script', j = JUGES[calls.length];
    calls.push({ etape, images: req.images.length, web: !!req.web, prompt: req.prompt });
    if (!j || j.etape !== etape) return { error: `jugement inattendu : ${etape} (appel ${calls.length})` };
    return { plan: { compris: 'Un tuto rapide sur la duplication.', verdict: j.points.length ? 'a-revoir' : 'parfait', raison: '', notes: j.notes, avis: j.avis || 'Direct.', points: j.points, titre_youtube: 'Ctrl + B dans FL Studio', lecon: 'Une chute qui promet quelque chose.' } };
  });
  await page.exposeFunction('__log', s => console.log('  page>', s));
  const H = 36e5, ages = { yt12: 13, yt3j: 80, yt2: 2 };
  /* créneaux du jour : la page vit à 9 h du matin, sinon le prochain créneau d'OMNIS dépend de l'heure du test */
  { const d = new Date(); d.setHours(9, 0, 0, 0); await page.clock.install({ time: d }); }
  await page.addInitScript(ages => {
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
    const old = new Date(Date.now() - 100 * 36e5).toISOString(), m = {};
    for (const [id, h] of Object.entries(ages)) m['old-' + id] = { yt: id, pubAt: new Date(Date.now() - h * 36e5).toISOString(), duree: 20 };
    localStorage.setItem('od-omnis', JSON.stringify(m));
  }, ages);
  await page.goto('file:///' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  /* un créneau OMNIS libre (YouTube) pour la publication */
  await page.evaluate(() => { const s = window.OD.slots().find(x => x.acc === 'omnis' && x.on && x.st === 'todo' && x.pf === 'yt'); if (!s) throw new Error('pas de créneau OMNIS YouTube'); });
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = () => JSON.parse(fs.readFileSync(path.join(base, 'atelier', ID + '.json'), 'utf8'));
  const prop = () => JSON.parse(fs.readFileSync(path.join(base, 'propositions', ID + '.json'), 'utf8'));
  const omnis = mode => console.log('  ' + execFileSync(step, [base, ID, mode], { encoding: 'utf8' }).trim());

  /* tour 1 : script jugé, OMNIS conteste la chute */
  await run();
  check(at().etat === 'omnis' && at().tours.length === 1 && at().tours[0].claude.points.length === 3, 'tour 1 : script renvoyé à OMNIS avec 3 points');
  check(calls[0].web && calls[0].prompt.includes('140 vidéos regardées') && calls[0].prompt.includes('coupent 8 fois'), 'Claude voit la veille TikTok et vérifie les faits sur le web');
  await run(); check(calls.length === 1, 'pendant le tour d\'OMNIS, Claude attend');
  omnis('conteste');
  if (process.env.SHOT) { await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(400); await page.locator('#omBox').scrollIntoViewIfNeeded(); await page.locator('#omBox').screenshot({ path: process.env.SHOT }); }
  check(prop().version === 2 && prop().lignes.length === 3 && prop().legende === 'Tu connaissais Ctrl + B ?' && prop().lignes[2].voix.startsWith('Teste maintenant'), 'OMNIS : coupe et légende acceptées, chute gardée (version 2)');
  /* tour 2 : Claude lit l'objection, le script est parfait ; c'est un tuto logiciel : OMNIS demande d'abord un tournage */
  await run();
  const tg = await page.evaluate(id => window.ODM.OM.tournage(id), ID);
  check(plans.length === 1 && plans[0].includes('FL Studio') && calls.length === 2 && tg && tg.etat === 'attente', 'tuto logiciel : plan de tournage demandé, le montage attend le créateur');
  check(tg && tg.plan.plans[1].action === 'raccourci' && tg.plan.plans[2].action === 'filmer' && tg.plan.problemes.some(x => x.includes('alt+f4')), 'plan vérifié : Alt+F4 refusé, Ctrl+B gardé');
  await run(); check(calls.length === 2 && plans.length === 1, 'tant que le créateur n\'a pas tourné, rien ne bouge');
  await page.evaluate(id => window.ODM.OM.sansTournage(id), ID);
  /* « Sans tournage » : montage jugé dans la foulée */
  await run();
  check(calls[1].prompt.includes('ça trahit ma chute') && calls[1].prompt.includes('la chute doit rester la mienne'), 'tour 2 : Claude lit le refus et l\'objection d\'OMNIS');
  check(calls[2] && calls[2].etape === 'montage' && calls[2].images === 6, 'tour 3 : montage rendu et jugé sur 6 images clés');
  /* le rendu remet ensuite ta propre timeline : on rejoue le montage avec les bruitages importés pour le regarder */
  const sfx = await page.evaluate(() => {
    const S = window.ODM.state, med = k => S.media.find(m => m.name === `omnis-${k}.wav`), fx = { whoosh: med('whoosh'), pop: med('pop'), clic: med('clic') };
    if (!fx.whoosh || !fx.pop || !fx.clic) return { importes: false };
    const bak = S.clips, lignes = [{ voix: 'Tu connais Ctrl B dans FL Studio ?' }, { voix: 'Sélectionne tes notes, Ctrl B, et elles sont dupliquées juste après, au bon endroit, sans rien caler.' }, { voix: 'Teste maintenant.' }];
    window.ODM.OM.build({ id: 'x', titre: 't', lignes }, { ecran: ['CTRL + B', 'DUPLIQUE', ''], voix: lignes.map(l => l.voix), couper: [] }, null, null, null, undefined, fx);
    const ids = new Set(Object.values(fx).map(m => m.id)), c = S.clips.filter(x => x.k === 'audio' && ids.has(x.m));
    const r = { importes: true, n: c.length, vmax: Math.max(0, ...c.map(x => x.vol)), plans: S.clips.filter(x => x.tr === 'v').length, plasma: S.clips.filter(x => x.k === 'gen' && x.mode === 'plasma').length };
    S.clips = bak; return r;
  });
  check(sfx.importes && sfx.n >= 2 && sfx.vmax <= .35 && !sfx.plasma && sfx.plans >= 3, `bruitages synthétisés importés et posés bas (${sfx.n}), ${sfx.plans} plans calés sur les phrases, pas de fond plasma`);
  const ppm = fs.readFileSync(path.join(base, 'atelier', ID + '.ppm')), head = ppm.subarray(0, 20).toString('latin1').split('\n');
  check(head[0] === 'P6' && ppm.length === head.slice(0, 3).join('\n').length + 1 + head[1].split(' ').reduce((a, x) => a * +x, 3), `planche PPM pour OMNIS (${head[1]})`);
  check(at().etat === 'omnis' && at().etape === 'montage', 'montage renvoyé à OMNIS');
  omnis('tout');
  check(prop().montage && prop().montage.coupe === 2.2 && prop().lignes[0].ecran === '-10 MIN', 'OMNIS applique le rythme et le texte à l\'écran');
  /* tour 4 : Claude ne trouve plus rien -> vérification finale d'OMNIS */
  await run();
  check(at().etat === 'omnis' && at().etape === 'final' && at().tours.at(-1).claude.points.length === 1, 'tour 4 : plus qu\'un détail, Claude satisfait : OMNIS doit valider le montage final (pas de tour de plus)');
  check(!fs.existsSync(path.join(base, 'retours', ID + '.json')), 'rien n\'est publié avant la validation d\'OMNIS');
  omnis('tout');
  check(at().etat === 'valide' && prop().hashtags.includes('#astuce'), 'OMNIS valide, avec le détail appliqué');
  /* publication */
  await run();
  const r = JSON.parse(fs.readFileSync(path.join(base, 'retours', ID + '.json'), 'utf8'));
  check(r.publication.publie && r.verdict === 'corrige' && r.corrections.length === 5 && r.atelier.tours === 3 && r.atelier.jugements === 4,
    `publié après ${r.atelier.tours} allers-retours avec OMNIS (${r.atelier.jugements} jugements de Claude), ${r.corrections.length} corrections acceptées`);
  check(at().etat === 'publie', 'atelier clos');
  /* chiffres : < 12 h rien, 12 h, 3 jours */
  const ret = await page.evaluate(() => window.__ret);
  const by = id => ret.filter(x => x.id === id).map(x => x.data);
  check(by('old-yt12').some(d => d.stats12h && d.stats12h.vues === 1200) && !by('old-yt12').some(d => d.stats3j), 'vidéo de 13 h : chiffres à 12 h enregistrés');
  check(by('old-yt3j').some(d => d.stats3j && d.stats3j.vues === 9000), 'vidéo de 80 h : chiffres à 3 jours enregistrés');
  check(!by('old-yt2').some(d => d.stats12h || (d.stats && d.stats.vues != null)), 'vidéo de 2 h : pas de chiffres envoyés à OMNIS');
  await run();
  check((await page.evaluate(() => window.__ret)).filter(x => x.id === 'old-yt12' && x.data.stats12h).length === 1, 'les chiffres à 12 h ne sont pris qu\'une fois');
  /* une vidéo que Claude ne sait pas sauver : refusée, OMNIS sait pourquoi */
  const ID2 = '20261208-tech-lol-0002', p2 = { ...prop(), id: ID2, version: 1, montage: undefined, format: 'tech-lol', titre: 'Mon clavier est cassé' };
  fs.writeFileSync(path.join(base, 'propositions', ID2 + '.json'), JSON.stringify(p2));
  await run();
  const r2 = JSON.parse(fs.readFileSync(path.join(base, 'retours', ID2 + '.json'), 'utf8')), a2 = JSON.parse(fs.readFileSync(path.join(base, 'atelier', ID2 + '.json'), 'utf8'));
  check(r2.verdict === 'refuse' && !r2.publication.publie && a2.etat === 'abandon' && /sous 9/.test(r2.raison) && r2.raison.includes('Personne ne cherche'), `notes basses sans correction possible : pas publiée (« ${r2.raison} »)`);
  /* le bilan d'OMNIS (écrit par lui dans bilans.json) : Claude sait ce qui a raté, le panneau le montre */
  fs.writeFileSync(path.join(base, 'bilans.json'), JSON.stringify({
    [ID]: { a12h: { verdict: 'mauvaise', debut: false, cause: 'accroche', pourquoi: 'les gens partent tout de suite : 22 % regardés en moyenne, contre 48 % d\'habitude.', analyse: 'Ma première phrase annonce un problème sans le montrer.', action: 'refaire', titre: 'Le raccourci FL Studio que personne ne connaît', le: now } },
    _regles: ['Accroche : la promesse ou le résultat dans la première seconde.'] }));
  const ID3 = '20261209-tuto-logiciel-0003';
  fs.writeFileSync(path.join(base, 'propositions', ID3 + '.json'), JSON.stringify({ ...prop(), id: ID3, version: 1, montage: undefined, refait: ID, cree: now + 10 }));
  await run();
  const c3 = calls.at(-1);
  check(c3.prompt.includes('CETTE VIDÉO RETENTE') && c3.prompt.includes('22 % regardés') && c3.prompt.includes('Ma première phrase'), 'nouvelle version d\'une vidéo ratée : Claude lit la cause trouvée par OMNIS');
  await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(400);
  const txt = await page.locator('#omList').innerText();
  check(txt.includes('Bilan d\'OMNIS à 12 h : ratée') && txt.includes('Il retente le sujet autrement'), 'le panneau montre le bilan à 12 h et ce qu\'OMNIS en fait');
  if (process.env.SHOT2) { await page.locator('#omBox').scrollIntoViewIfNeeded(); await page.locator('#omBox').screenshot({ path: process.env.SHOT2 }); }
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `atelier : ${fails} ÉCHEC(S)` : 'atelier : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
