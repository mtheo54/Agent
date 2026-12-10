/* Clips Veo dans l'atelier, de bout en bout dans la vraie page d'Omnis Diffusion :
   - Claude (simulé) propose un clip, OMNIS (tools/sim/atelierstep, le vrai Atelier.hpp) l'accepte ;
   - la demande part dans le pont (vrai electron/pont.cjs) SEULEMENT après cet accord ;
   - l'atelier attend le clip sans rappeler Claude, puis le programme Chrome (simulé : il écrit comme omnis_veo.py)
     dépose le clip, et le montage le pose sur sa phrase, son coupé ;
   - un clip qui n'arrive pas dans le délai : la vidéo est montée sans ;
   - le module API (electron/veo.cjs) : modèle, 9:16, suivi de l'opération, téléchargement, budget.
   Usage : node test/clips.test.cjs <chemin de atelierstep>   (Playwright, Chromium et ffmpeg installés) */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process');
const PONT = require('../electron/pont.cjs');
const VEO = require('../electron/veo.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/clips.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
/* un vrai petit clip vertical (WebM : lisible par le Chromium de test) */
const clipFichier = path.join(tmp, 'clip.webm');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=24', '-t', '3', '-c:v', 'libvpx-vp9', '-b:v', '200k', clipFichier]);

const ID = '20261210-troll-0101', ID2 = '20261210-histoire-0102', now = Math.floor(Date.now() / 1000);
const prop = (id, format) => ({ schema: 'omnis-pont/1', id, auteur: 'OMNIS', plateforme: 'tiktok', cree: now, version: 1, format, sujet: 'ventilateur', besoin: '', visuel: 'avatar',
  titre: 'Mon ventilateur me déteste', accroche: 'Mon ventilateur a décidé de décoller.', lignes: [
    { voix: 'Mon ventilateur a décidé de décoller.', ecran: 'DÉCOLLAGE', t0: 0, t1: 2.1 }, { voix: 'J\'ai lancé un seul onglet de navigateur.', ecran: '1 ONGLET', t0: 2.4, t1: 4.4 },
    { voix: 'Maintenant le PC chauffe la chambre.', ecran: 'CHAUFFAGE', t0: 4.7, t1: 6.6 }],
  legende: 'Il chauffe plus que mon radiateur', hashtags: ['#pc', '#gaming'], voix: '', audio: '', ia: true });
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify(prop(ID, 'troll')));

const P_CLIP = 'A small round chrome robot with glowing cyan eyes clings to a PC fan that lifts off the desk like a rocket. Setting: a dark bedroom, a tangled RGB cable and an energy drink can. Camera: slow push-in, single continuous shot, no cuts, vertical 9:16, medium shot. Lighting: cold cyan rim light from the left, warm orange glow. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No dialogue, no voice. No text, no letters, no logos, no watermark, no real person.';
const P_IMG = 'A dark bedroom where a gaming PC glows red-hot like a heater, a small chrome robot warming its hands. Setting: a dark bedroom, a tangled RGB cable and an energy drink can on the desk. Vertical 9:16, medium shot, subject centered, empty bottom third for subtitles. Lighting: cold cyan rim light from the left, warm orange glow. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No text, no letters, no logos, no watermark, no real person.';
const VISUELS = [
  { avis: 'Un clip pour le décollage (le mouvement fait la vanne), une image pour la chambre.', images: [{ type: 'video', ligne: 0, quoi: 'OMNIS accroché au ventilateur qui décolle', prompt: P_CLIP, pourquoi: 'le décollage doit bouger' }, { type: 'image', ligne: 2, quoi: 'le PC radiateur', prompt: P_IMG, pourquoi: 'la chute' }, { type: 'video', ligne: 1, quoi: 'clip en trop', prompt: 'A browser tab opening in slow motion. Setting: a dark bedroom, a tangled RGB cable and an energy drink can. Camera: slow push-in, single continuous shot, no cuts, vertical 9:16, medium shot. Lighting: cold cyan rim light from the left, warm orange glow. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No dialogue, no voice. No text, no letters, no logos, no watermark, no real person.', pourquoi: 'au-delà du maximum' }] },
  { avis: 'Un clip.', images: [{ type: 'video', ligne: 1, quoi: 'un onglet qui s\'ouvre', prompt: 'A single browser tab opens and the room starts shaking. Setting: a dark bedroom, a tangled RGB cable and an energy drink can. Camera: slow push-in, single continuous shot, no cuts, vertical 9:16, medium shot. Lighting: cold cyan rim light from the left, warm orange glow. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No dialogue, no voice. No text, no letters, no logos, no watermark, no real person.', pourquoi: 'l\'onglet' }] },
];

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [], calls = [], dem = [];
  let veoEtat = { ok: true, mode: 'chrome', parVideo: 1, attenteH: 6 }, gemEtat = { ok: false, raison: 'pas de clé API Gemini' };
  page.on('pageerror', e => errs.push(e.message));
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    if (fn === 'read') return fs.readFileSync(a).toString('base64');
    return PONT[fn]();
  });
  await page.exposeFunction('__etats', () => ({ veo: veoEtat, gem: gemEtat }));
  /* ce que fait main.cjs : demande écrite dans le pont, résultat relu dans le pont */
  await page.exposeFunction('__veo', (fn, o) => {
    if (fn === 'demande') { dem.push(o); PONT.veoDemande(o.id, o.nom, o.prompt, veoEtat.mode); return { ok: { mode: veoEtat.mode } }; }
    const r = PONT.veoResultat(o.id, o.nom); return { ok: r && r.prompt === o.prompt ? r : null };
  });
  await page.exposeFunction('__gemini', o => ({ ok: { fichier: PONT.image(o.id, o.nom, fs.readFileSync(path.join(__dirname, '..', 'web', 'favicon.png')), 'image/png'), modele: 'x', usd: 0.03 } }));
  await page.exposeFunction('__claude', req => {
    if (req.schema.properties.images) { const r = VISUELS[calls.filter(c => c.etape === 'images').length]; calls.push({ etape: 'images', prompt: req.prompt }); return r ? { plan: r } : { error: 'appel visuels en trop' }; }
    const etape = req.schema.properties.notes.required.includes('rythme') ? 'montage' : 'script';
    calls.push({ etape, images: req.images.length, prompt: req.prompt });
    const notes = Object.fromEntries(req.schema.properties.notes.required.map(k => [k, 9]));
    return { plan: { compris: 'Une vanne sur un PC qui chauffe.', verdict: 'parfait', raison: '', notes, avis: 'Propre.', points: [], titre_youtube: 'Mon PC chauffe la chambre', lecon: '' } };
  });
  await page.addInitScript(() => {
    const ab = d => { let s = ''; const u = new Uint8Array(d); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const unb = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; };
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: false, hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: '', accounts: {}, privacy: 'private', auto: false }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      pontList: async () => ({ ok: await window.__pont('list') }),
      pontAtelier: async o => ({ ok: await window.__pont('atelier', o) }),
      pontPlanche: async o => ({ ok: await window.__pont('planche', { id: o.id, b64: ab(o.data) }) }),
      pontRetour: async o => ({ ok: await window.__pont('retour', o) }),
      readFile: async p => unb(await window.__pont('read', p)),
      claude: req => window.__claude(req),
      geminiEtat: async () => (await window.__etats()).gem,
      gemini: o => window.__gemini(o),
      veoEtat: async () => (await window.__etats()).veo,
      veoDemande: o => window.__veo('demande', o),
      veoResultat: o => window.__veo('resultat', o),
      listCaptures: async () => [], notify: async () => { },
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = id => JSON.parse(fs.readFileSync(path.join(base, 'atelier', (id || ID) + '.json'), 'utf8'));
  const pr = id => JSON.parse(fs.readFileSync(path.join(base, 'propositions', (id || ID) + '.json'), 'utf8'));
  const omnis = (mode, id) => console.log('  ' + execFileSync(step, [base, id || ID, mode], { encoding: 'utf8' }).trim());
  const demandeF = (id, nom) => path.join(base, 'veo', 'demandes', `${id}__${nom}.json`);

  /* 1 : sans clé Gemini (pas d'images) mais Veo prêt : Claude propose seulement des clips, 1 au plus */
  await run();
  const c1 = calls.find(c => c.etape === 'images');
  check(!!c1 && c1.prompt.includes('Veo') && c1.prompt.includes('au plus 1 clip') && !c1.prompt.includes('image fixe'), 'Claude sait qu\'il peut proposer 1 clip et pas d\'image (pas de clé Gemini)');
  const pts = at().tours.at(-1).claude.points;
  check(at().etat === 'omnis' && pts.length === 1 && pts[0].cible === 'video' && pts[0].ligne === 0 && pts[0].apres === P_CLIP, 'un seul clip proposé à OMNIS (l\'image et le clip en trop sont écartés)');
  check(dem.length === 0 && !fs.existsSync(demandeF(ID, 'l0')), 'aucune demande à Gemini avant l\'accord d\'OMNIS');
  omnis('tout');
  check((pr().visuels || []).length === 1 && pr().visuels[0].type === 'video' && pr().visuels[0].prompt === P_CLIP, 'OMNIS accepte : le clip rejoint « visuels » (type video)');
  /* 2 : la demande part, l'atelier attend */
  const n0 = calls.length;
  await run();
  const d = fs.existsSync(demandeF(ID, 'l0')) ? JSON.parse(fs.readFileSync(demandeF(ID, 'l0'), 'utf8')) : {};
  check(dem.length === 1 && d.prompt === P_CLIP && d.mode === 'chrome' && d.schema === 'omnis-veo/1', 'la demande part dans le pont avec le prompt accepté, pour le programme Chrome');
  check(calls.length === n0 && at().etape === 'images' && at().clipsFaits[0].demande, 'l\'atelier attend le clip (pas de montage, pas d\'appel à Claude)');
  await run();
  check(dem.length === 1 && calls.length === n0, 'pendant l\'attente : rien n\'est redemandé, Claude n\'est pas rappelé');
  /* 3 : le programme Chrome dépose le clip */
  const f = PONT.veoClip(ID, 'l0', fs.readFileSync(clipFichier));
  PONT.veoFait(ID, 'l0', { prompt: P_CLIP, fichier: f, modele: 'Veo (appli Gemini)', usd: 0, par: 'chrome' });
  await run();
  const cm = calls.at(-1);
  check(cm.etape === 'montage' && cm.prompt.includes('clips vidéo générés (Veo, 8 s, son coupé) sur les lignes 0'), 'clip reçu : montage rendu avec lui, Claude le sait');
  check(at().etape === 'final' && at().clipsFaits[0].fichier === f, 'atelier : clip noté, montage parti pour la validation d\'OMNIS');
  const pose = await page.evaluate(fichier => {
    const S = window.ODM.state, m = S.media.find(x => x.path === fichier && x.type === 'video'), bak = S.clips;
    const p = { id: 'x', titre: 't', lignes: [{ voix: 'a b c d' }, { voix: 'e f g h' }, { voix: 'i j k l' }] };
    window.ODM.OM.build(p, { ecran: ['', '', ''], voix: p.lignes.map(l => l.voix), couper: [] }, null, null, null, undefined, null, { 0: m });
    const v = S.clips.filter(c => c.k === 'video' && c.m === (m && m.id)).map(c => ({ s: c.s, l: c.l, vol: c.vol, rate: c.rate })); S.clips = bak; return { m: !!m, dur: m && m.dur, v };
  }, f);
  check(pose.m && pose.v.length === 1 && pose.v[0].s === 0 && pose.v[0].vol === 0 && pose.v[0].rate >= .5 && pose.v[0].rate <= 1, `clip importé et posé sur la ligne 0, son coupé (${JSON.stringify(pose)})`);
  /* 4 : un clip qui n'arrive jamais : au-delà du délai, montage sans */
  fs.writeFileSync(path.join(base, 'propositions', ID2 + '.json'), JSON.stringify(prop(ID2, 'histoire')));
  await run();
  omnis('tout', ID2);
  await run();
  check(dem.length === 2 && at(ID2).etape === 'images', '2e vidéo : clip demandé, l\'atelier attend');
  const a2 = at(ID2); a2.clipsFaits[1].demande = Date.now() - 7 * 3600e3; PONT.atelier(ID2, a2);
  await run();
  check(at(ID2).etape === 'final' && /pas de clip en 6 h/.test(at(ID2).clipsFaits[1].erreur) && !calls.at(-1).prompt.includes('clips vidéo générés'), 'au-delà de 6 h sans clip : montage sans, la vidéo n\'est pas bloquée');
  /* 5 : programme Chrome arrêté et pas de clé : l'étape est sautée */
  veoEtat = { ok: false, raison: 'programme Veo (Chrome) pas lancé' };
  const ID3 = '20261210-troll-0103'; fs.writeFileSync(path.join(base, 'propositions', ID3 + '.json'), JSON.stringify(prop(ID3, 'troll')));
  const n3 = calls.filter(c => c.etape === 'images').length;
  await run();
  check(calls.filter(c => c.etape === 'images').length === n3 && /Chrome/.test(at(ID3).images.saute) && at(ID3).tours.at(-1).etape === 'final', 'ni Gemini ni Veo : pas de visuels, montage direct');

  /* le module API (veo.cjs) avec un faux Google */
  const req = []; let polls = 0;
  const fk = async (url, o = {}) => {
    req.push({ url, body: o.body && JSON.parse(o.body), key: o.headers && o.headers['x-goog-api-key'] });
    if (url.includes('/models?')) return { ok: true, status: 200, json: async () => ({ models: [{ name: 'models/veo-3.1-generate-preview', supportedGenerationMethods: ['predictLongRunning'] }, { name: 'models/veo-3.1-fast-generate-preview', supportedGenerationMethods: ['predictLongRunning'] }, { name: 'models/veo-3.0-fast-generate-001', supportedGenerationMethods: ['predictLongRunning'] }, { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] }] }) };
    if (url.endsWith(':predictLongRunning')) return { ok: true, status: 200, json: async () => ({ name: 'models/veo-3.1-fast-generate-preview/operations/abc', done: false }) };
    if (url.includes('/operations/')) { polls++; return { ok: true, status: 200, json: async () => polls < 2 ? { name: 'models/veo-3.1-fast-generate-preview/operations/abc', done: false } : { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri: 'https://generativelanguage.googleapis.com/v1beta/files/zz:download?alt=media' } }] } } } }; }
    if (url.includes('/files/')) return { ok: true, status: 200, arrayBuffer: async () => fs.readFileSync(clipFichier) };
    return { ok: false, status: 500, text: async () => 'inattendu' };
  };
  VEO._reset();
  const r = await VEO.clip({ key: 'k', prompt: P_CLIP, f: fk, attente: 5 });
  const post = req.find(x => x.url.endsWith(':predictLongRunning'));
  check(r.modele === 'veo-3.1-fast-generate-preview' && post.url.includes('veo-3.1-fast-generate-preview:predictLongRunning'), 'API : Veo « fast » le plus récent choisi');
  check(post.body.instances[0].prompt === P_CLIP && post.body.parameters.aspectRatio === '9:16', 'API : prompt accepté envoyé tel quel, format 9:16');
  check(polls === 2 && r.mp4.equals(fs.readFileSync(clipFichier)) && req.every(x => x.key === 'k') && Math.abs(r.usd - 0.8) < 1e-9, 'API : opération suivie, clip téléchargé avec la clé, coût 0,80 $');
  let code = null; try { await VEO.clip({ key: 'k', prompt: P_CLIP, budget: { max: 10, reste: 0.5 }, f: fk, attente: 5 }); } catch (e) { code = e.code; }
  check(code === 'budget', 'API : budget insuffisant pour un clip, rien n\'est envoyé');
  code = null; polls = 0;
  try { await VEO.clip({ key: 'k', prompt: P_CLIP, f: async (u, o) => u.includes('/operations/') ? { ok: true, status: 200, json: async () => ({ done: true, response: { generateVideoResponse: { raiMediaFilteredCount: 1, raiMediaFilteredReasons: ['filtré'] } } }) } : fk(u, o), attente: 5 }); } catch (e) { code = e.code; }
  check(code === 'bloque', 'API : clip filtré par Google signalé');

  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `clips : ${fails} ÉCHEC(S)` : 'clips : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
