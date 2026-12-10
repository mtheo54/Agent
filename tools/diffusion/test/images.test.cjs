/* Étape « images » (Nano Banana) de l'atelier, de bout en bout dans la vraie page d'Omnis Diffusion :
   - Claude (simulé) écrit les prompts, OMNIS (tools/sim/atelierstep, le vrai Atelier.hpp) en refuse un ;
   - Claude réécrit seulement celui-là, OMNIS accepte ;
   - Gemini (simulé : une vraie image PNG écrite dans le pont par le vrai electron/pont.cjs) ne reçoit QUE les prompts
     acceptés par les deux, puis le montage pose les images sur leurs phrases et Claude le juge ;
   - sans clé ou budget atteint : l'étape est sautée, la vidéo se fait comme avant.
   Usage : node test/images.test.cjs <chemin de atelierstep>   (Playwright et Chromium installés) */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), zlib = require('node:zlib'), { execFileSync } = require('node:child_process');
const PONT = require('../electron/pont.cjs');
const GEMINI = require('../electron/gemini.cjs');

const step = process.argv[2];
if (!step) { console.error('usage : node test/images.test.cjs <atelierstep>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'images-')), base = PONT.init(tmp, path.join(tmp, 'pont'));
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };

/* une vraie image PNG 90 x 160 (9:16), unie : de quoi l'importer et la monter */
function png(w, h, rgb) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const ID = '20261210-troll-0001', ID2 = '20261210-histoire-0002', now = Math.floor(Date.now() / 1000);
const prop = (id, format) => ({ schema: 'omnis-pont/1', id, auteur: 'OMNIS', plateforme: 'tiktok', cree: now, version: 1, format, sujet: 'ventilateur', besoin: '', visuel: 'avatar',
  titre: 'Mon ventilateur me déteste', accroche: 'Mon ventilateur a décidé de décoller.', lignes: [
    { voix: 'Mon ventilateur a décidé de décoller.', ecran: 'DÉCOLLAGE', t0: 0, t1: 2.1 }, { voix: 'J\'ai lancé un seul onglet de navigateur.', ecran: '1 ONGLET', t0: 2.4, t1: 4.4 },
    { voix: 'Maintenant le PC chauffe la chambre.', ecran: 'CHAUFFAGE', t0: 4.7, t1: 6.6 }],
  legende: 'Il chauffe plus que mon radiateur', hashtags: ['#pc', '#gaming'], voix: '', audio: '', ia: true });
fs.writeFileSync(path.join(base, 'propositions', ID + '.json'), JSON.stringify(prop(ID, 'troll')));

const P_FUSEE = "A small round robot with a mirror-polished chrome head and two glowing cyan oval eyes clings to a PC case fan that blasts off the desk like a tiny rocket, trailing sparks. Around it, a mechanical keyboard with one missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.";
const P_CHAMBRE = "A cozy dark bedroom where a gaming PC glows red-hot like a heater while a small round chrome robot with glowing cyan eyes warms its tiny hands in front of the side panel. Around it, a mechanical keyboard with one missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.";
const P_FUSEE2 = "Close-up of a gaming PC case fan spinning so fast it lifts off the desk, sparks flying, while a small round chrome robot with cyan eyes holds on with both hands. Around it, a mechanical keyboard with one missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.";
const P_FLOU = 'Stunning epic robot with a fan, 8k, masterpiece, vertical 9:16, no text';
const P_NET = 'Close-up of a small round chrome robot with glowing cyan eyes pressing its face against a spinning PC case fan, its antenna bending in the wind.' + P_CHAMBRE.slice(P_CHAMBRE.indexOf('.') + 1);
/* Claude : réponses dans l'ordre de ses appels */
const IMAGES = [
  { avis: 'Deux images : le décollage et la chambre.', images: [{ ligne: 0, quoi: 'OMNIS accroché au ventilateur qui décolle', prompt: P_FUSEE, pourquoi: 'l\'accroche en image' }, { ligne: 2, quoi: 'le PC radiateur', prompt: P_CHAMBRE, pourquoi: 'la chute' }] },
  { avis: 'Je refais le décollage, plus près du ventilateur.', images: [{ ligne: 0, quoi: 'gros plan du ventilateur qui décolle', prompt: P_FUSEE2, pourquoi: 'il voulait le ventilateur au centre' }, { ligne: 2, quoi: 'doublon', prompt: P_CHAMBRE, pourquoi: 'déjà accepté' }] },
  /* vidéo 3 : un prompt flou (ligne 0), puis la chambre déjà générée en vidéo 1 (ligne 2) */
  { avis: 'Le ventilateur et la chambre.', images: [{ ligne: 0, quoi: 'le ventilateur', prompt: P_FLOU, pourquoi: 'l\'accroche' }, { ligne: 2, quoi: 'le PC radiateur', prompt: P_CHAMBRE, pourquoi: 'la chute' }] },
  /* la réécriture demandée par le contrôle automatique */
  { avis: 'Réécrit.', images: [{ ligne: 0, quoi: 'le ventilateur, en gros plan', prompt: P_NET, pourquoi: 'l\'accroche' }] },
];

(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [], calls = [], gem = [];
  let etat = { ok: true, parVideo: 2, reste: 4.5 };
  page.on('pageerror', e => errs.push(e.message));
  await page.exposeFunction('__pont', (fn, a) => {
    if (fn === 'planche') return PONT.planche(a.id, Buffer.from(a.b64, 'base64'));
    if (fn === 'atelier') return PONT.atelier(a.id, a.data);
    if (fn === 'retour') return PONT.retour(a.id, a.data);
    if (fn === 'read') return fs.readFileSync(a).toString('base64');
    return PONT[fn]();
  });
  await page.exposeFunction('__etat', () => etat);
  await page.exposeFunction('__gemini', o => { gem.push(o); return { ok: { fichier: PONT.image(o.id, o.nom, png(90, 160, [40 + gem.length * 60, 60, 200]), 'image/png'), modele: 'gemini-nano-banana-3', usd: 0.034 } }; });
  await page.exposeFunction('__claude', req => {
    if (req.schema.properties.images) { const r = IMAGES[calls.filter(c => c.etape === 'images').length]; calls.push({ etape: 'images', prompt: req.prompt }); return r ? { plan: r } : { error: 'appel images en trop' }; }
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
      geminiEtat: () => window.__etat(),
      gemini: o => window.__gemini(o),
      listCaptures: async () => [], notify: async () => { },
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2500);
  const run = () => page.evaluate(() => window.ODM.OM.run());
  const at = id => JSON.parse(fs.readFileSync(path.join(base, 'atelier', (id || ID) + '.json'), 'utf8'));
  const pr = id => JSON.parse(fs.readFileSync(path.join(base, 'propositions', (id || ID) + '.json'), 'utf8'));
  const omnis = mode => console.log('  ' + execFileSync(step, [base, ID, mode], { encoding: 'utf8' }).trim());

  /* 1 : script parfait -> Claude écrit les prompts, ils partent chez OMNIS, rien chez Gemini */
  await run();
  check(calls.map(c => c.etape).join(',') === 'script,images' && at().etape === 'images' && at().etat === 'omnis' && at().tours.at(-1).claude.points.length === 2, 'script validé : Claude propose 2 prompts d\'images à OMNIS');
  check(calls[1].prompt.includes('Nano Banana') && calls[1].prompt.includes('pas de logo') && calls[1].prompt.includes('Mon ventilateur a décidé'), 'Claude reçoit le script et les règles d\'images de la chaîne');
  check(gem.length === 0, 'rien n\'est envoyé à Gemini avant l\'accord d\'OMNIS');
  omnis('conteste');
  check((pr().visuels || []).length === 1 && pr().visuels[0].ligne === 2 && pr().visuels[0].prompt === P_CHAMBRE, 'OMNIS refuse le 1er prompt, accepte le 2e (gardé dans « visuels »)');
  /* 2 : Claude réécrit seulement le prompt refusé */
  await run();
  const c2 = calls.at(-1);
  check(c2.etape === 'images' && c2.prompt.includes('REFUSÉ') && c2.prompt.includes('ça trahit ma chute') && c2.prompt.includes('Déjà acceptés'), 'Claude lit le refus et la raison d\'OMNIS');
  check(at().tours.at(-1).claude.points.length === 1 && at().tours.at(-1).claude.points[0].ligne === 0, 'il ne repropose pas l\'image déjà acceptée (doublon écarté)');
  check(gem.length === 0, 'toujours rien chez Gemini');
  omnis('tout');
  /* 3 : tout est accepté -> Gemini reçoit exactement les 2 prompts acceptés, puis montage jugé */
  await run();
  check(gem.length === 2 && gem.map(g => g.prompt).sort().join('|') === [P_CHAMBRE, P_FUSEE2].sort().join('|'), 'Gemini reçoit exactement les 2 prompts acceptés par Claude ET OMNIS (jamais le refusé)');
  check(fs.readdirSync(path.join(base, 'images', ID)).filter(f => f.endsWith('.png')).length === 2, 'les 2 images sont dans le pont (images/<id>/)');
  const cm = calls.at(-1);
  check(cm.etape === 'montage' && cm.images === 6 && cm.prompt.includes('images générées (Nano Banana) sur les lignes 0, 2'), 'montage rendu avec les images, Claude le juge en le sachant');
  check(at().etape === 'final' && Object.keys(at().imagesFaites).length === 2, 'atelier : images notées, montage parti pour la validation d\'OMNIS');
  check(at().tours.filter(t => t.etape === 'images').length === 2, 'tours d\'images gardés dans l\'historique');
  /* les images sont bien posées sur leurs phrases */
  const pose = await page.evaluate(id => {
    const S = window.ODM.state, bak = S.clips, med = S.media.filter(m => m.type === 'image');
    const p = { id, titre: 't', lignes: [{ voix: 'a b c d' }, { voix: 'e f g h' }, { voix: 'i j k l' }] };
    window.ODM.OM.build(p, { ecran: ['', '', ''], voix: p.lignes.map(l => l.voix), couper: [] }, null, null, null, undefined, null, { 0: med[0], 2: med[1] });
    const im = S.clips.filter(c => c.k === 'image' && c.tr === 'v').map(c => ({ s: c.s, l: c.l })); S.clips = bak; return { n: med.length, im };
  }, ID);
  check(pose.n >= 2 && pose.im.length === 2 && pose.im[0].s === 0 && pose.im[1].s > pose.im[0].s + pose.im[0].l - .01, `images posées sur les lignes 0 et 2 (${JSON.stringify(pose.im)})`);
  /* 4 : budget atteint (ou pas de clé) : l'étape est sautée, la vidéo se fait comme avant */
  etat = { ok: false, raison: 'budget Gemini du mois atteint (5 $)' };
  fs.writeFileSync(path.join(base, 'propositions', ID2 + '.json'), JSON.stringify(prop(ID2, 'histoire')));
  const n0 = calls.length;
  await run();
  const a2 = at(ID2);
  check(gem.length === 2 && !calls.slice(n0).some(c => c.etape === 'images') && a2.images && /budget/.test(a2.images.saute) && a2.tours.at(-1).etape === 'final', 'budget atteint : pas de prompts, pas d\'images, montage direct');
  /* 5 : prompt flou -> Claude le réécrit une fois avant OMNIS ; prompt déjà généré -> repris, Google n'est pas rappelé */
  etat = { ok: true, parVideo: 2, reste: 4.4 };
  const ID3 = '20261210-troll-0003';
  fs.writeFileSync(path.join(base, 'propositions', ID3 + '.json'), JSON.stringify(prop(ID3, 'troll')));
  const n3 = calls.length, g3 = gem.length;
  await run();
  const im3 = calls.slice(n3).filter(c => c.etape === 'images');
  check(im3.length === 2 && im3[1].prompt.includes('ligne 0') && im3[1].prompt.includes('mot vague') && !im3[1].prompt.includes('ligne 2 :'), 'prompt flou : renvoyé à Claude une seule fois, avec ses problèmes (le bon prompt ne repart pas)');
  const t3 = at(ID3).tours.at(-1);
  check(t3.etape === 'images' && t3.claude.points.map(x => x.apres).join('|') === [P_NET, P_CHAMBRE].join('|') && t3.controle && t3.controle[0].corrige, 'OMNIS ne voit que des prompts au gabarit (le flou est remplacé), le contrôle est noté');
  console.log('  ' + execFileSync(step, [base, ID3, 'tout'], { encoding: 'utf8' }).trim());
  await run();
  check(gem.length === g3 + 1 && gem.at(-1).prompt === P_NET, 'Gemini ne reçoit que le nouveau prompt : la chambre déjà générée est reprise');
  check(at(ID3).imagesFaites[2].reutilise === true && at(ID3).imagesFaites[2].usd === 0 && at(ID3).imagesFaites[2].fichier === at().imagesFaites[2].fichier, 'image reprise : même fichier, 0 $');
  /* le module Gemini lui-même (requête simulée) : modèle le plus récent, 9:16, budget, refus */
  const req = [];
  const f = async (url, o = {}) => {
    req.push({ url, body: o.body && JSON.parse(o.body) });
    if (url.includes('/models?')) return { ok: true, status: 200, json: async () => ({ models: [{ name: 'models/gemini-nano-banana-2.1', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-nano-banana-3', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-nano-banana-4-preview', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] }] }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png(9, 16, [1, 2, 3]).toString('base64') } }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 1120 } }) };
  };
  GEMINI._reset();
  const g = await GEMINI.image({ key: 'k', prompt: P_FUSEE, f });
  const body = req.at(-1).body;
  check(g.modele === 'gemini-nano-banana-3' && req.at(-1).url.includes('gemini-nano-banana-3:generateContent'), 'modèle auto : le Nano Banana stable le plus récent (pas la preview)');
  check(body.generationConfig.imageConfig.aspectRatio === '9:16' && body.generationConfig.responseModalities[0] === 'IMAGE' && g.png.length > 20 && Math.abs(g.usd - 0.03365) < 1e-4, 'requête 9:16, image reçue, coût estimé (~0,034 $)');
  let code = null; try { await GEMINI.image({ key: 'k', prompt: P_FUSEE, budget: { max: 5, reste: 0.01 }, f }); } catch (e) { code = e.code; }
  check(code === 'budget', 'budget épuisé : aucune requête');
  code = null; try { await GEMINI.image({ key: 'k', prompt: P_FUSEE, f: async () => ({ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) }) }); } catch (e) { code = e.code; }
  check(code === 'bloque', 'prompt refusé par Google : signalé, pas d\'image');
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `images : ${fails} ÉCHEC(S)` : 'images : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
