/* Les visuels écrits par OMNIS, générés sur le PC, de bout en bout : la vraie page d'Omnis Diffusion, le vrai pont, le
   vrai programme Python (tools/generation/omnis_generation.py) et un faux ComfyUI (même API HTTP) qui rend de vraies PNG.
   Tes validations passent par pont/reponses, comme depuis le launcher ou l'appli téléphone. Claude n'est jamais appelé.
   Usage : node test/visuels.test.cjs <chemin de atelierstep> */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), http = require('node:http'), { execFileSync, execFile } = require('node:child_process');
const PONT = require('../electron/pont.cjs'), NET = require('../electron/internet.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/visuels.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'visuels-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const GEN = path.resolve(__dirname, '../../generation/omnis_generation.py');

const ID = '20261211-histoire-0009', now = Math.floor(Date.now() / 1000);
const style = 'Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean.';
const prompt = q => `A small round robot with a mirror-polished chrome head and two glowing cyan oval eyes ${q} on a cluttered gaming desk at night. Vertical 9:16, medium close-up, eye level, 35mm lens. A cold cyan rim light from the monitor on the left. ${style} No text, no letters, no logos, no watermark, no real person.`;
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify({ schema: 'omnis-pont/1', id: ID, auteur: 'OMNIS', plateforme: 'tiktok', cree: now, version: 1, format: 'histoire',
  sujet: 'le PC qui fume', titre: 'Mon PC a pris feu en pleine game', accroche: 'Mon PC a pris feu en pleine game.', lignes: [
    { voix: 'Mon PC a pris feu en pleine game.', ecran: 'EN PLEINE GAME', t0: 0, t1: 2.2 }, { voix: 'Le ventilateur faisait un bruit de fusée.', ecran: '', t0: 2.5, t1: 4.6 },
    { voix: 'Et là, une odeur de plastique.', ecran: '', t0: 4.9, t1: 6.8 }, { voix: 'Abonne-toi pour la suite.', ecran: '', t0: 7.1, t1: 8.2 }],
  legende: 'La pire game de ma vie', hashtags: ['#pcgamer', '#histoire'], voix: '', audio: '', ia: true, duree: 8.2, besoin: '', visuel: 'OMNIS devant un PC qui fume',
  visuels: [{ ligne: 0, type: 'image', quoi: 'OMNIS surpris devant le PC', prompt: prompt('leans back in shock'), par: 'omnis', origine: 'cerveau' },
    { ligne: 2, type: 'video', quoi: 'OMNIS renifle la fumée', prompt: prompt('sniffs a thin ribbon of smoke'), par: 'omnis', origine: 'gabarit', duree: 4 }],
  autonome: true, juge: { par: 'omnis', p: 0.8, note: 8, verdict: 'bonne', raisonnement: 'Je la vois bonne.', corrections: [], criteres: [], reglages: {} } }));
fs.writeFileSync(path.join(base, 'juge.json'), JSON.stringify({ schema: 'omnis-juge/1', plan_cible: 3 }));
const repondre = (etape, rep) => fs.writeFileSync(path.join(base, 'reponses', `${ID}__${etape}.json`), JSON.stringify({ schema: 'omnis-pont/1', id: ID, etape, rep, par: 'telephone', le: Math.floor(Date.now() / 1000) }));

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  /* une vraie PNG 9:16 pour le faux ComfyUI */
  const p0 = await b.newPage();
  const png = Buffer.from(await p0.evaluate(() => { const c = document.createElement('canvas'); c.width = 216; c.height = 384; const g = c.getContext('2d'); g.fillStyle = '#0b1020'; g.fillRect(0, 0, 216, 384); g.fillStyle = '#4fd1ff'; g.beginPath(); g.arc(108, 160, 50, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await p0.close();
  const recus = [], cherches = [];
  /* un faux Openverse (même forme de réponse) qui rend la vraie PNG */
  const internet = NET.creer({ dossier: () => base, lookup: async () => [{ address: '93.184.216.34' }], fetch: async url => {
    const u = new URL(url);
    if (u.hostname === 'api.openverse.org') { cherches.push(u.searchParams.get('q')); return new Response(JSON.stringify({ results: [{ id: 'img' + cherches.length, url: `https://upload.example.org/${cherches.length}.png`, width: 1080, height: 1920, title: u.searchParams.get('q'), license: 'cc0', license_version: '1.0', creator: 'Ana', foreign_landing_url: 'https://commons.example.org/x' }] })); }
    return new Response(png);
  } });
  const comfy = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), j = o => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); };
    if (u.pathname === '/system_stats') return j({ devices: [{ name: 'AMD Radeon RX 9060 XT', vram_total: 16 * 2 ** 30 }] });
    if (u.pathname === '/prompt') { let s = ''; q.on('data', d => s += d); q.on('end', () => { recus.push(JSON.parse(s).prompt); j({ prompt_id: 'p' + recus.length, node_errors: {} }); }); return; }
    if (u.pathname.startsWith('/history/')) { const id = u.pathname.split('/').pop(); return j({ [id]: { status: { status_str: 'success' }, outputs: { 9: { images: [{ filename: `omnis_${id}.png`, subfolder: '', type: 'output' }] } } } }); }
    if (u.pathname === '/view') { r.end(png); return; }
    r.statusCode = 404; r.end();
  });
  await new Promise(ok => comfy.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${comfy.address().port}`;
  /* le générateur tourne à côté (pas execFileSync : le faux ComfyUI vit dans ce processus et doit pouvoir répondre) */
  const generateur = () => new Promise((ok, ko) => execFile('python3', ['-I', GEN, '--pont', base, '--comfy', url, '--une-fois'], { encoding: 'utf8' }, (e, out) => e ? ko(e) : ok(out.trim())));
  await generateur();  /* il démarre : etat.json dit qu'il est prêt */

  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [];
  let claude = 0, google = 0, validations = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    if (fn === 'validations') { validations = a; return PONT.validations(a); }
    if (fn === 'reponseLue') return PONT.reponseLue(a);
    if (fn === 'localDemande') return PONT.genDemande(a.id, a.nom, a.type, a.prompt, a.duree);
    if (fn === 'localResultat') return PONT.genResultat(a.id, a.nom);
    if (fn === 'localEtat') { const e = PONT.genEtat(); return e && e.pret && Date.now() / 1000 - e.le < 180 ? { ok: true, video: !!e.video, gpu: e.gpu, attenteH: 3 } : { ok: false, raison: 'générateur pas lancé' }; }
    if (fn === 'readFile') return fs.readFileSync(a).toString('base64');
    if (fn === 'internetEtat') return internet.etat();
    if (fn === 'internetChercher') return internet.chercher(a).then(ok => ({ ok }), e => ({ error: e.message, code: e.code }));
    if (fn === 'internetTelecharger') return internet.telecharger(a).then(ok => ({ ok }), e => ({ error: e.message, code: e.code }));
    return PONT[fn]();
  });
  await page.exposeFunction('__claude', () => { claude++; return { error: 'Claude ne doit pas être appelé', code: 'api' }; });
  await page.exposeFunction('__google', () => { google++; return { error: 'rien ne doit partir chez Google', code: 'api' }; });
  await page.exposeFunction('__log', s => console.log('  page>', s));
  { const d = new Date(); d.setHours(9, 0, 0, 0); await page.clock.install({ time: d }); }
  await page.addInitScript(() => {
    const ab = d => { let s = ''; const u = new Uint8Array(d); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const buf = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: true, hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: 'x', accounts: { omnis: { title: 'OMNIS' } }, privacy: 'private', auto: true }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      pontList: async () => ({ ok: await window.__pont('list') }),
      pontAtelier: async o => ({ ok: await window.__pont('atelier', o) }),
      pontPlanche: async o => ({ ok: await window.__pont('planche', { id: o.id, b64: ab(o.data) }) }),
      pontVeille: async () => ({ ok: await window.__pont('veille') }),
      pontBilans: async () => ({ ok: await window.__pont('bilans') }),
      pontRetour: async o => ({ ok: await window.__pont('retour', o) }),
      pontValidations: async l => ({ ok: await window.__pont('validations', l) }),
      pontReponses: async () => ({ ok: await window.__pont('reponses') }),
      pontReponseLue: async f => ({ ok: await window.__pont('reponseLue', f) }),
      localEtat: async () => window.__pont('localEtat'),
      localDemande: async o => ({ ok: await window.__pont('localDemande', o) }),
      localResultat: async o => ({ ok: await window.__pont('localResultat', o) }),
      internetEtat: async () => window.__pont('internetEtat'), internetChercher: async o => window.__pont('internetChercher', o), internetTelecharger: async o => window.__pont('internetTelecharger', o),
      readFile: async f => buf(await window.__pont('readFile', f)),
      geminiEtat: async () => ({ ok: true, parVideo: 4 }), veoEtat: async () => ({ ok: true, mode: 'api', parVideo: 1 }),
      gemini: o => window.__google(o), veoDemande: o => window.__google(o),
      claude: req => window.__claude(req),
      saveExport: async ({ name }) => '/x/' + name,
      ytUpload: async () => ({ ok: { id: 'ytNEW', url: 'https://youtu.be/ytNEW' } }),
      ytStats: async () => ({ ok: { videos: [] } }), ytComments: async () => ({ ok: [] }),
      notify: async n => window.__log('notification : ' + n.title + ' — ' + n.body), listCaptures: async () => [],
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file:///' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = () => JSON.parse(fs.readFileSync(path.join(base, 'atelier', ID + '.json'), 'utf8'));
  const omnis = () => console.log('  ' + execFileSync(step, [base, ID, 'juge'], { encoding: 'utf8' }).trim());
  const attend = () => validations.length === 1 ? validations[0] : null;

  await run();
  check(attend() && attend().etape === 'script', 'la vidéo attend ton feu vert pour commencer');
  repondre('script', 'ok'); await run();
  const v = attend();
  check(v && v.etape === 'visuels' && v.details.prompts.length === 2 && /sur ton PC/.test(v.details.possible), 'feu « visuels » : les 2 prompts écrits par OMNIS, générés sur ton PC (ce que verra le téléphone)');
  check(v && /Image ligne 0/.test(v.details.prompts[0]) && /Clip ligne 2/.test(v.details.prompts[1]), 'chaque prompt montré avec sa ligne et son type');
  repondre('visuels', 'ok'); await run();
  const dem = fs.readdirSync(path.join(base, 'generation', 'demandes')).sort();
  check(dem.length === 2 && dem[0] === `${ID}__l0-v1.json`, `2 demandes au générateur du PC (${dem.join(', ')})`);
  check(at().etape === 'images' && Object.keys(at().localFaits || {}).length === 2, 'la vidéo attend ses visuels (sans bloquer)');
  console.log('  ' + (await generateur()).split('\n').filter(l => /prête|échec/.test(l)).join(' / '));
  check(recus.length === 2 && !/No text/.test(recus[0]['6'].inputs.text) && /^text, letters/.test(recus[0]['7'].inputs.text), 'ComfyUI reçoit le prompt nettoyé (les « No … » passent en négatif)');
  await run();
  const a1 = at();
  check(a1.imagesFaites && a1.imagesFaites[0] && a1.imagesFaites[0].par === 'local' && a1.imagesFaites[2] && a1.imagesFaites[2].usd === 0, 'images reçues (le clip devient une image : pas de workflow vidéo), 0 $');
  check(attend() && attend().etape === 'montage', 'feu « montage » demandé');
  repondre('montage', 'ok'); await run();
  const m = at().tours.length ? at().tours[at().tours.length - 1].montage : null;
  check(m && m.visuels && m.visuels.images.includes(0) && m.visuels.images.includes(2), `montage rendu avec les images générées sur les lignes ${m && m.visuels && m.visuels.images.join(', ')}`);
  omnis();
  check(at().etat === 'valide', 'le juge d\'OMNIS valide le montage');
  await run();
  check(attend() && attend().etape === 'publication' && attend().details.legende === 'La pire game de ma vie', 'feu « publication » avec la légende (à copier depuis le téléphone)');
  repondre('publication', 'ok'); await run();
  const r = JSON.parse(fs.readFileSync(path.join(base, 'retours', ID + '.json'), 'utf8'));
  check(r.publication && r.publication.publie, 'vidéo publiée');
  check(claude === 0 && google === 0, `ni Claude ni Google appelés (${claude}, ${google})`);

  /* 2) le générateur du PC éteint : OMNIS cherche ses visuels sur Internet (images libres de droits), toujours sans Claude ni Google */
  const ID2 = '20261212-histoire-0010';
  fs.writeFileSync(path.join(base, 'generation', 'etat.json'), JSON.stringify({ schema: 'omnis-generation/1', pret: true, le: now - 3600 }));
  const prop = JSON.parse(fs.readFileSync(path.join(base, 'propositions', ID + '.json'), 'utf8'));
  prop.visuels = [{ ...prop.visuels[0], source: 'internet', recherche: 'computer fan smoke' }, { ...prop.visuels[1], source: 'genere', recherche: '' }];
  fs.writeFileSync(path.join(base, 'propositions', ID2 + '.json'), JSON.stringify({ ...prop, id: ID2, cree: now + 10 }));
  const at2 = () => JSON.parse(fs.readFileSync(path.join(base, 'atelier', ID2 + '.json'), 'utf8'));
  const rep2 = (etape, r) => fs.writeFileSync(path.join(base, 'reponses', `${ID2}__${etape}.json`), JSON.stringify({ schema: 'omnis-pont/1', id: ID2, etape, rep: r, par: 'telephone', le: Math.floor(Date.now() / 1000) }));
  await run(); rep2('script', 'ok'); await run();
  const v2 = attend();
  check(v2 && v2.etape === 'visuels' && /Internet/.test(v2.details.possible) && /cherché sur Internet : « computer fan smoke »/.test(v2.details.prompts[0]), 'feu « visuels » : ce qu\'OMNIS va chercher sur Internet');
  rep2('visuels', 'ok'); await run();
  const a2 = at2();
  check(cherches[0] === 'computer fan smoke' && cherches.some(q => /robot/.test(q)) && cherches.every(q => /^[a-z0-9 ]+$/.test(q)) && cherches.length <= 8, `recherches : celle d'OMNIS d'abord, puis une tirée de son prompt, assouplies si peu de résultats (${cherches.join(' | ')})`);
  check(a2.imagesFaites && a2.imagesFaites[0] && a2.imagesFaites[0].par === 'internet' && a2.imagesFaites[0].credit.licence === 'CC0 1.0' && fs.existsSync(a2.imagesFaites[0].fichier), 'image de la ligne 0 trouvée sur Internet, avec son crédit');
  check(a2.imagesFaites[2] && a2.imagesFaites[2].par === 'internet', 'le visuel qu\'il voulait faire lui-même vient d\'Internet quand le générateur est éteint');
  check(!fs.readdirSync(path.join(base, 'generation', 'demandes')).some(f => f.startsWith(ID2)), 'rien demandé au générateur éteint');
  check(attend() && attend().etape === 'montage', 'feu « montage » demandé');
  rep2('montage', 'ok'); await run();
  const m2 = at2().tours.length ? at2().tours[at2().tours.length - 1].montage : null;
  check(m2 && m2.visuels && m2.visuels.images.includes(0) && m2.visuels.images.includes(2), `montage avec les images d'Internet (lignes ${m2 && m2.visuels && m2.visuels.images.join(', ')})`);
  check(claude === 0 && google === 0, `toujours ni Claude ni Google (${claude}, ${google})`);
  check(!fs.readdirSync(path.join(base, 'reponses')).length, 'tes réponses ont été appliquées puis effacées');
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); comfy.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `visuels : ${fails} ÉCHEC(S)` : 'visuels : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
