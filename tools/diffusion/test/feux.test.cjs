/* Tes validations, de bout en bout dans la vraie page d'Omnis Diffusion (onglet OMNIS, vrais boutons) :
   avant chaque grande étape (commencer, visuels, envoi chez Google, montage, publication), rien ne part sans ton clic ;
   les échanges Claude ↔ OMNIS dans une étape ne te sont pas demandés. Abandonner, « Sans visuels », réglage coupé.
   Claude simulé, OMNIS = tools/sim/atelierstep (le vrai Atelier.hpp), pont = le vrai electron/pont.cjs.
   Usage : node test/feux.test.cjs <chemin de atelierstep> */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process');
const PONT = require('../electron/pont.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/feux.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'feux-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAkAAAAQCAIAAABLKLgdAAAAEklEQVR4nGNgYPgPRaSzRvUCAMHYD/FWdh+VAAAAAElFTkSuQmCC', 'base64');

const now = Math.floor(Date.now() / 1000);
const prop = (id, n) => ({ schema: 'omnis-pont/1', id, auteur: 'OMNIS', plateforme: 'tiktok', cree: now + n, version: 1, format: 'troll', sujet: 'ventilateur', besoin: '', visuel: 'avatar',
  titre: `Mon ventilateur me déteste ${n}`, accroche: 'Mon ventilateur a décidé de décoller.', lignes: [
    { voix: 'Mon ventilateur a décidé de décoller.', ecran: 'DÉCOLLAGE', t0: 0, t1: 2.1 }, { voix: 'J\'ai lancé un seul onglet.', ecran: '1 ONGLET', t0: 2.4, t1: 4.4 }, { voix: 'Maintenant le PC chauffe la chambre.', ecran: 'CHAUFFAGE', t0: 4.7, t1: 6.6 }],
  legende: 'Il chauffe plus que mon radiateur', hashtags: ['#pc'], voix: '', audio: '', ia: true });
const ID = '20261210-troll-0201', ID2 = '20261210-troll-0202', ID3 = '20261210-troll-0203', ID4 = '20261210-troll-0204';
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify(prop(ID, 1)));
const P_IMG = "A dark bedroom where a gaming PC glows red-hot like a heater, a small round chrome robot with glowing cyan eyes warming its hands in front of it. Around it, a mechanical keyboard with one missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.";
const ESC = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));  /* comme la page de conversation */

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [], calls = [], gem = [], notes = [];
  let validation = true;
  page.on('pageerror', e => errs.push(e.message));
  page.on('dialog', d => d.accept());
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    if (fn === 'validations') return PONT.validations(a);
    if (fn === 'reponseLue') return PONT.reponseLue(a);
    if (fn === 'conversation') return PONT.conversation(a.id, a.html);
    if (fn === 'read') return fs.readFileSync(a).toString('base64');
    return PONT[fn]();
  });
  await page.exposeFunction('__validation', () => validation);
  await page.exposeFunction('__notif', n => notes.push(n));
  await page.exposeFunction('__gemini', o => { gem.push(o); return { ok: { fichier: PONT.image(o.id, o.nom, PNG, 'image/png'), modele: 'gemini-nano-banana-3', usd: 0.034 } }; });
  await page.exposeFunction('__claude', req => {
    if (req.schema.properties.images) { calls.push({ etape: 'images' }); return { plan: { avis: 'Une image pour la chute.', images: [{ type: 'image', ligne: 2, quoi: 'le PC radiateur', prompt: P_IMG, pourquoi: 'la chute' }] } }; }
    const etape = req.schema.properties.notes.required.includes('rythme') ? 'montage' : 'script';
    calls.push({ etape });
    const nt = Object.fromEntries(req.schema.properties.notes.required.map(k => [k, 9]));
    return { plan: { compris: 'Une vanne.', verdict: 'parfait', raison: '', notes: nt, avis: 'Propre.', points: [], titre_youtube: 'Mon PC chauffe', lecon: '' } };
  });
  await page.addInitScript(() => {
    const ab = d => { let s = ''; const u = new Uint8Array(d); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const unb = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; };
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: await window.__validation(), hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: 'x', accounts: { omnis: { title: 'OMNIS' } }, privacy: 'private', auto: true }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      pontList: async () => ({ ok: await window.__pont('list') }),
      pontAtelier: async o => ({ ok: await window.__pont('atelier', o) }),
      pontPlanche: async o => ({ ok: await window.__pont('planche', { id: o.id, b64: ab(o.data) }) }),
      pontRetour: async o => ({ ok: await window.__pont('retour', o) }),
      pontValidations: async l => ({ ok: await window.__pont('validations', l) }),
      pontReponses: async () => ({ ok: await window.__pont('reponses') }),
      pontReponseLue: async f => ({ ok: await window.__pont('reponseLue', f) }),
      pontConversation: async o => ({ ok: await window.__pont('conversation', o) }),
      readFile: async p => unb(await window.__pont('read', p)),
      claude: req => window.__claude(req),
      geminiEtat: async () => ({ ok: true, parVideo: 1, reste: 4 }),
      gemini: o => window.__gemini(o),
      veoEtat: async () => ({ ok: false, raison: 'programme Veo (Chrome) pas lancé' }),
      saveExport: async ({ name }) => '/x/' + name,
      ytUpload: async () => ({ ok: { id: 'ytNEW', url: 'https://youtu.be/ytNEW' } }),
      ytStats: async () => ({ ok: { videos: [] } }), ytComments: async () => ({ ok: [] }),
      listCaptures: async () => [], notify: async n => window.__notif(n),
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  /* créneaux du jour : la page vit à 9 h du matin, sinon le prochain créneau d'OMNIS dépend de l'heure du test */
  { const d = new Date(); d.setHours(9, 0, 0, 0); await page.clock.install({ time: d }); }
  await page.goto('file:///' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = id => { try { return JSON.parse(fs.readFileSync(path.join(base, 'atelier', (id || ID) + '.json'), 'utf8')); } catch { return null; } };
  const ret = id => { try { return JSON.parse(fs.readFileSync(path.join(base, 'retours', (id || ID) + '.json'), 'utf8')); } catch { return null; } };
  const enAttente = id => page.evaluate(i => { const f = window.ODM.OM.feuEnAttente(i); return f && f.etape; }, id || ID);
  const omnis = (mode, id) => console.log('  ' + execFileSync(step, [base, id || ID, mode], { encoding: 'utf8' }).trim());
  /* ton clic, sur le vrai bouton de l'onglet OMNIS */
  const clic = async (id, r) => {
    await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(300);
    const sel = `#omList [data-feu="${id}"][data-r="${r}"]`; if (!(await page.locator(sel).count())) return false;
    await page.evaluate(s => document.querySelector(s).click(), sel);
    for (let k = 0; k < 120 && await page.evaluate(() => window.ODM.OM.busy()); k++) await page.waitForTimeout(250);
    await page.waitForTimeout(300); return true;
  };

  /* 1 : une nouvelle idée : rien ne commence sans toi */
  await run();
  check(calls.length === 0 && await enAttente() === 'script', 'nouvelle idée : Claude ne commence pas, ton feu vert est demandé');
  check(notes.some(n => /feu vert/.test(n.title) && n.body.includes('Mon ventilateur me déteste 1')), 'une notification te prévient');
  const val = JSON.parse(fs.readFileSync(path.join(base, 'validations.json'), 'utf8'));
  check(val.attente.length === 1 && val.attente[0].id === ID && val.attente[0].etape === 'script', 'validations.json pour le launcher (1 vidéo attend)');
  await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(300);
  const boite = await page.locator('#omList').innerText();
  check(boite.includes('Ton feu vert') && boite.includes('Mon ventilateur a décidé de décoller') && boite.includes('attend ton feu vert'), 'l\'onglet OMNIS montre l\'idée et ses boutons');
  await run(); check(calls.length === 0 && notes.filter(n => /feu vert/.test(n.title)).length === 1, 'tant que tu n\'as pas répondu : rien, et une seule notification');
  /* 2 : oui -> Claude juge le script (avec OMNIS si besoin), puis s'arrête avant les visuels */
  check(await clic(ID, 'ok'), 'clic « Oui, vas-y »');
  check(calls.map(c => c.etape).join(',') === 'script' && await enAttente() === 'visuels' && at().scriptOk, 'script validé par Claude, arrêt avant les visuels (script validé gardé)');
  await run(); check(calls.length === 1, 'en attente : le script n\'est pas rejugé (rien payé deux fois)');
  /* 3 : oui aux visuels -> Claude et OMNIS discutent les prompts sans te demander, puis arrêt avant Google */
  await clic(ID, 'ok');
  check(calls.at(-1).etape === 'images' && at().etat === 'omnis', 'visuels : Claude propose un prompt à OMNIS (sans te demander)');
  omnis('tout');
  await run();
  check(gem.length === 0 && await enAttente() === 'generation', 'prompt accepté par OMNIS : arrêt avant l\'envoi chez Google');
  await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(300);
  const b2 = await page.locator('#omList').innerText();
  check(b2.includes(P_IMG) && /0,03 \$/.test(b2), 'tu vois le prompt exact et le coût avant d\'envoyer');
  if (process.env.SHOT) { const el = page.locator('#omList .ytcm').first(); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: process.env.SHOT }); }
  /* 4 : oui, cette fois depuis le launcher d'OMNIS (il écrit pont/reponses/<id>__<etape>.json, comme Validations.hpp) -> l'image est générée */
  const R = path.join(base, 'reponses'); fs.mkdirSync(R, { recursive: true });
  const repL = (id, etape, rep) => fs.writeFileSync(path.join(R, `${id}__${etape}.json`), JSON.stringify({ schema: 'omnis-pont/1', id, etape, rep, par: 'launcher', le: now }));
  repL(ID, 'montage', 'sans');          /* « sans » n'existe pas pour le montage : ignoré */
  repL(ID, 'publication', 'ok');        /* pas encore demandé : ignoré (sinon elle partirait plus tard sans toi) */
  fs.writeFileSync(path.join(R, 'pas-une-reponse__x.json'), '{');
  repL(ID, 'generation', 'ok');
  await run();
  check(fs.readdirSync(R).length === 0, 'réponses du launcher lues puis effacées (y compris les invalides)');
  check(!(await page.evaluate(i => (window.ODM.OM.feuEnAttente(i) || {}).rep, ID)) && !JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('od-omnis') || '{}'))).includes('"publication":{"rep"'), 'une réponse à une étape pas encore demandée n\'est pas gardée');
  check(gem.length === 1 && gem[0].prompt === P_IMG && await enAttente() === 'montage' && !calls.some(c => c.etape === 'montage'), 'feu vert du launcher : image générée, arrêt avant le montage (le « sans » invalide n\'a rien sauté)');
  /* la conversation, pour le launcher et l'onglet OMNIS */
  const cf = path.join(base, 'conversations', ID + '.html'), conv = fs.existsSync(cf) ? fs.readFileSync(cf, 'utf8') : '';
  check(conv.includes('Claude ↔ OMNIS') && conv.includes('Tour 1') && conv.includes(ESC(P_IMG)) && conv.includes('Image reçue') && conv.includes('gemini-nano-banana-3'), 'conversation écrite dans le pont : tours Claude ↔ OMNIS et échange avec Gemini');
  check(conv.includes('Envoyer les prompts acceptés chez Google') && /oui<\/span>/.test(conv) && conv.includes('Monter la vidéo') && conv.includes('attend ta réponse'), 'la conversation montre tes réponses et ce qui t\'attend');
  check(!/<script/i.test(conv) && conv.includes("default-src 'none'"), 'page de conversation sans script');
  const x = await page.evaluate(() => window.ODM.OM.conversation({ id: 'z', titre: '<img src=x onerror=alert(1)>', lignes: [{ voix: '</p><script>alert(1)</script>' }] }, { tours: [{ tour: 1, etape: 'script', claude: { avis: '<b>gras</b>', points: [] } }] }));
  check(!x.includes('<img src=x') && !x.includes('<script>alert') && !x.includes('<b>gras') && x.includes('&lt;img'), 'tout le texte est échappé');
  await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(300);
  await page.evaluate(i => document.querySelector(`#omList [data-conv="${i}"]`).click(), ID); await page.waitForTimeout(400);
  const cd = await page.evaluate(() => ({ ouvert: !document.getElementById('convDlg').hidden, html: document.getElementById('convF').srcdoc, sb: document.getElementById('convF').getAttribute('sandbox') }));
  check(cd.ouvert && cd.html.includes(ESC(P_IMG)) && cd.sb === '', '« Voir la conversation » dans l\'onglet OMNIS (cadre isolé)');
  if (process.env.CONV) { const f = page.frameLocator('#convF'); await page.waitForTimeout(300); await page.locator('#convDlg .dlgb').screenshot({ path: process.env.CONV }); }
  await page.evaluate(() => document.getElementById('convClose').click());
  /* 5 : oui -> montage jugé, OMNIS valide, arrêt avant la publication */
  await clic(ID, 'ok');
  check(calls.at(-1).etape === 'montage' && at().etape === 'final', 'montage fait et jugé, OMNIS doit le valider');
  omnis('tout');
  await run();
  check(at().etat === 'valide' && !ret() && await enAttente() === 'publication', 'validée par Claude et OMNIS : rien n\'est publié sans toi');
  /* « Voir la vidéo » : rendue, montrée, pas publiée */
  await page.evaluate(() => window.ODM.renderOmnis()); await page.waitForTimeout(300);
  await page.evaluate(i => document.querySelector(`#omList [data-apercu="${i}"]`).click(), ID);
  for (let k = 0; k < 240 && await page.evaluate(() => document.getElementById('dlg').hidden); k++) await page.waitForTimeout(250);
  const dlg = await page.evaluate(() => ({ ouvert: !document.getElementById('dlg').hidden, src: document.getElementById('dlgV').src, t: document.getElementById('dlgT').textContent }));
  check(dlg.ouvert && dlg.src.startsWith('blob:') && dlg.t.includes('rien n\'est publié') && !ret(), 'aperçu : la vidéo finale s\'affiche, toujours rien de publié');
  await page.evaluate(() => { document.getElementById('dlg').hidden = true; });
  await clic(ID, 'ok');
  const r1 = ret();
  check(r1 && r1.publication.publie && at().etat === 'publie', 'clic « Publier » : publiée');

  /* 6 : « Abandonner la vidéo » dès l'idée : OMNIS le sait */
  fs.writeFileSync(path.join(base, 'propositions', ID2 + '.json'), JSON.stringify(prop(ID2, 2)));
  const n2 = calls.length; await run();
  await clic(ID2, 'non');
  const r2 = ret(ID2);
  check(calls.length === n2 && r2 && r2.verdict === 'refuse' && /abandonnée par toi/.test(r2.raison) && at(ID2).etat === 'abandon', 'abandonnée par toi : rien chez Claude, OMNIS reçoit le refus');
  /* 7 : « Sans visuels » : on passe au montage (qui attend encore ton feu vert) */
  fs.writeFileSync(path.join(base, 'propositions', ID3 + '.json'), JSON.stringify(prop(ID3, 3)));
  await run(); await clic(ID3, 'ok');
  const g3 = gem.length, n3 = calls.filter(c => c.etape === 'images').length;
  check(await clic(ID3, 'sans'), 'clic « Sans visuels »');
  check(gem.length === g3 && calls.filter(c => c.etape === 'images').length === n3 && /ton choix/.test(at(ID3).images.saute) && await enAttente(ID3) === 'montage', 'sans visuels : ni prompts ni Google, arrêt avant le montage');
  /* 8 : réglage coupé : tout s'enchaîne comme avant */
  validation = false;
  fs.writeFileSync(path.join(base, 'propositions', ID4 + '.json'), JSON.stringify(prop(ID4, 4)));
  const n4 = calls.length; await run();
  check(calls.slice(n4).some(c => c.etape === 'script') && !(await enAttente(ID4)), 'réglage « me demander » coupé : plus aucune attente');

  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `feux : ${fails} ÉCHEC(S)` : 'feux : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
