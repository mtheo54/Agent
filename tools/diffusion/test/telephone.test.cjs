/* L'appli téléphone (electron/telephone.cjs + web/telephone) : le serveur, sa sécurité, puis la vraie page dans un
   Chromium au format téléphone (appairage, feu vert, vidéo à poster, chiffres).
   Usage : node test/telephone.test.cjs [capture.png] */
const { chromium, devices } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), crypto = require('node:crypto');
const T = require('../electron/telephone.cjs');

let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tel-'));
const mp4 = path.join(tmp, 'OMNIS TikTok.mp4'); fs.writeFileSync(mp4, Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251)));
const maintenant = Math.floor(Date.now() / 1000);
let stock = {}, rep = [], postes = [], chiffres = [], pushs = [], pushPanne = false;
const etat = {
  validations: [{ id: '20261211-histoire-0009', titre: 'Mon PC a pris feu en pleine game', etape: 'visuels', depuis: maintenant - 31 * 60,
    details: { question: 'Préparer des visuels générés (images, clips)', lignes: ['0. Mon PC a pris feu.', '1. Le ventilateur hurlait.'], possible: '2 visuels écrits par OMNIS, générés sur ton PC', prompts: ['Image ligne 0 : A small round robot <img src=x onerror=alert(1)>…', 'Clip ligne 1 : Medium shot…'] } }],
  plan: [{ id: 'omnis|tt|2026-12-12', compte: 'OMNIS', pf: 'tt', at: '2026-12-12T18:00:00Z', st: 'cut', t: 'Mon PC a pris feu', file: mp4, legende: 'La pire game de ma vie', hashtags: '#pcgamer #histoire', prop: '20261211-histoire-0009' },
    { id: 'abrasion|yt|2026-12-13', compte: 'ABRASION', pf: 'yt', at: '2099-12-13T18:00:00Z', st: 'prog', t: 'RAW 2 : écoute ça', url: 'https://youtu.be/x' },
    { id: 'omnis|tt|2026-12-10', compte: 'OMNIS', pf: 'tt', at: '2026-12-10T18:00:00Z', st: 'done', t: 'Le raccourci FL Studio' }],
  generation: { pret: true, gpu: 'AMD Radeon RX 9060 XT' },
};
const tel = T.creer({
  stockage: { lire: () => JSON.parse(JSON.stringify(stock)), ecrire: s => { stock = JSON.parse(JSON.stringify(s)); } },
  etat: () => etat, dossierWeb: path.join(__dirname, '..', 'web', 'telephone'),
  repondre: r => { rep.push(r); etat.validations = etat.validations.filter(v => !(v.id === r.id && v.etape === r.etape)); },
  poste: p => { postes.push(p); etat.plan.find(s => s.id === p.slot).st = 'done'; },
  chiffres: c => chiffres.push(c),
  fichierVideo: slot => { const s = etat.plan.find(x => x.id === slot); return s && s.file ? s.file : null; },
  fetch: async (url, o) => { pushs.push({ url, o }); if (pushPanne) throw new Error('réseau coupé'); return { status: url.includes('perime') ? 410 : 201 }; },
});

(async () => {
  const port = await tel.demarrer(0, '127.0.0.1'), base = `http://127.0.0.1:${port}`;
  const req = (p, o = {}) => fetch(base + p, o);
  const post = (p, corps, cookie, type = 'application/json') => req(p, { method: 'POST', headers: { 'Content-Type': type, ...(cookie ? { Cookie: cookie } : {}) }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

  /* ---------- le serveur ---------- */
  const page0 = await req('/');
  check(page0.status === 200 && /default-src 'self'/.test(page0.headers.get('content-security-policy')) && page0.headers.get('x-frame-options') === 'DENY', 'la page est servie avec une politique de sécurité stricte');
  check((await req('/api/etat')).status === 401, 'sans appairage : rien');
  for (const p of ['/../electron/main.cjs', '/..%2F..%2Fpackage.json', '/js/app.js', '/telephone.cjs']) check((await req(p)).status === 404, `fichier hors de l'appli refusé (${p})`);
  check((await post('/api/appairer', { code: '000000' })).status === 403, 'appairer sans code affiché sur le PC : refusé');
  let code = tel.nouveauCode();
  const faux = String((+code + 1) % 1e6).padStart(6, '0');
  check((await post('/api/appairer', { code: faux })).status === 403, 'code faux refusé');
  const ok = await post('/api/appairer', { code, nom: 'Pixel <b>de test</b>' }), jo = await ok.json();
  const cookie = (ok.headers.get('set-cookie') || '').split(';')[0];
  check(ok.status === 200 && /HttpOnly/.test(ok.headers.get('set-cookie')) && /SameSite=Strict/.test(ok.headers.get('set-cookie')) && jo.jeton.length >= 40, 'bon code : jeton de 256 bits dans un cookie HttpOnly SameSite=Strict');
  check(jo.nom === 'Pixel bde testb', `nom nettoyé (${jo.nom})`);
  check((await post('/api/appairer', { code })).status === 403, 'un code ne sert qu\'une fois');
  check(JSON.stringify(stock).indexOf(jo.jeton) < 0 && stock.jetons[0].h === crypto.createHash('sha256').update(jo.jeton).digest('hex'), 'le PC ne garde que l\'empreinte du jeton');
  code = tel.nouveauCode(); for (let i = 0; i < 5; i++) await post('/api/appairer', { code: faux });
  check((await post('/api/appairer', { code })).status === 403, 'après 5 essais faux, le code ne vaut plus rien');

  const e = await (await req('/api/etat', { headers: { Cookie: cookie } })).json();
  check(e.validations.length === 1 && e.aPoster.length === 1 && e.aPoster[0].legende === 'La pire game de ma vie' && e.programmees.length === 1 && e.postees.length === 1, 'état : 1 validation, 1 vidéo à poster, 1 YouTube programmée, 1 postée');
  check(!JSON.stringify(e).includes(tmp), 'le chemin des fichiers du PC ne sort pas');
  check((await req('/api/etat', { headers: { Authorization: 'Bearer ' + jo.jeton } })).status === 200, 'le jeton marche aussi en en-tête');

  check((await post('/api/repondre', 'id=x&etape=script&rep=ok', cookie, 'application/x-www-form-urlencoded')).status === 415, 'formulaire d\'un autre site refusé (JSON seulement)');
  check((await post('/api/repondre', { id: '20261211-histoire-0009', etape: 'visuels', rep: 'peut-etre' }, cookie)).status === 400, 'réponse inconnue refusée');
  check((await post('/api/repondre', { id: '20261211-histoire-0009', etape: 'script', rep: 'ok' }, cookie)).status === 409, 'étape qui n\'attend pas : refusée');
  check((await post('/api/repondre', { id: '../x', etape: 'visuels', rep: 'ok' }, cookie)).status === 400, 'identifiant invalide refusé');

  const r1 = await req('/api/video/' + encodeURIComponent('omnis|tt|2026-12-12'), { headers: { Cookie: cookie, Range: 'bytes=100-199' } }), b1 = Buffer.from(await r1.arrayBuffer());
  check(r1.status === 206 && r1.headers.get('content-range') === 'bytes 100-199/5000' && b1.length === 100 && b1[0] === 100 % 251, 'vidéo par plages (lecteur du téléphone)');
  const r2 = await req('/api/video/' + encodeURIComponent('omnis|tt|2026-12-12') + '?dl=1', { headers: { Cookie: cookie } });
  check(r2.status === 200 && /attachment; filename="OMNIS TikTok.mp4"/.test(r2.headers.get('content-disposition')) && (await r2.arrayBuffer()).byteLength === 5000, 'téléchargement complet');
  check((await req('/api/video/' + encodeURIComponent('abrasion|yt|2026-12-13'), { headers: { Cookie: cookie } })).status === 404, 'une vidéo sans fichier de la conduite : 404');
  check((await req('/api/video/' + encodeURIComponent('omnis|tt|2026-12-12'))).status === 401, 'vidéo sans appairage : refusée');

  check((await post('/api/poste', { slot: 'omnis|tt|2026-12-12', url: 'https://evil.example/video/1' }, cookie)).status === 400, 'lien qui n\'est pas TikTok refusé');
  check((await post('/api/chiffres', { slot: 'omnis|tt|2026-12-10', pctEntier: 140 }, cookie)).status === 400, 'chiffre impossible refusé (140 %)');
  check((await post('/api/abonner', { abonnement: { endpoint: 'http://127.0.0.1:9/x', keys: { p256dh: 'a' } } }, cookie)).status === 400, 'notification vers une adresse quelconque refusée');
  /* comme le vrai téléphone : la clé d'abord, l'abonnement ensuite (une nouvelle clé efface les abonnements faits avec l'ancienne) */
  const k = await (await req('/api/vapid', { headers: { Cookie: cookie } })).json();
  check(Buffer.from(k.cle, 'base64url').length === 65, 'clé publique VAPID (P-256)');
  check((await post('/api/abonner', { abonnement: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'a', auth: 'b' } } }, cookie)).status === 200, 'abonnement aux notifications (service de Chrome)');

  /* notifications : une validation attend depuis 31 min -> une notification signée, une seule fois */
  const n1 = await tel.surveiller(30), n2 = await tel.surveiller(30);
  check(n1 === 1 && n2 === 0 && pushs.length === 1, `rappel à 30 min envoyé une fois (${n1}, ${n2})`);
  const h = pushs[0].o.headers, m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h.Authorization);
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(m[4], 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(m[4], 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
  const jwt = JSON.parse(Buffer.from(m[2], 'base64url'));
  check(crypto.verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')) && jwt.aud === 'https://fcm.googleapis.com' && h['Content-Length'] === '0', 'signature VAPID valide, pour le bon service, sans contenu');
  /* un envoi raté (réseau) est retenté à la minute suivante au lieu d'être perdu */
  const autre = { ...etat.validations[0], id: '20261211-pov-0010' };
  etat.validations.push(autre); pushPanne = true;
  const n3 = await tel.surveiller(30); pushPanne = false;
  const n4 = await tel.surveiller(30), n5 = await tel.surveiller(30);
  check(n3 === 0 && n4 === 1 && n5 === 0, `notification ratée retentée une fois (${n3}, ${n4}, ${n5})`);
  etat.validations = etat.validations.filter(v => v !== autre);

  /* ---------- la vraie page, sur un téléphone ---------- */
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', x => errs.push(x.message)); page.on('console', x => { if (x.type() === 'error') errs.push(x.text()); });
  page.on('dialog', d => d.accept());
  await page.goto(base + '/');
  await page.getByLabel('Code à 6 chiffres').waitFor();
  check(await page.getByRole('button', { name: 'Appairer' }).isVisible(), 'premier lancement : écran d\'appairage');
  await page.getByLabel('Code à 6 chiffres').fill(tel.nouveauCode());
  await page.getByRole('button', { name: 'Appairer' }).click();
  await page.getByRole('heading', { name: 'Tes validations' }).waitFor();
  check(await page.getByText('Préparer des visuels générés (images, clips) ?').isVisible(), 'la validation qui attend, avec sa question');
  await page.getByText('Les 2 prompts d\'OMNIS').click();
  check(await page.getByText('<img src=x onerror=alert(1)>', { exact: false }).isVisible(), 'le texte venu du PC est affiché tel quel, jamais interprété');
  if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true });
  await page.getByRole('button', { name: 'Oui, vas-y' }).click();
  await page.getByText('Rien n\'attend ta réponse.').waitFor();
  check(rep.length === 1 && rep[0].rep === 'ok' && rep[0].etape === 'visuels' && rep[0].par === 'Android', 'ton « oui » est transmis au PC (avec le nom du téléphone)');
  await page.getByRole('button', { name: 'Copier la légende' }).click();
  check(await page.evaluate(() => navigator.clipboard.readText()) === 'La pire game de ma vie #pcgamer #histoire', 'légende et hashtags copiés pour TikTok');
  const dl = await page.getByRole('link', { name: 'Télécharger' }).getAttribute('href');
  check(dl === '/api/video/omnis%7Ctt%7C2026-12-12?dl=1', 'bouton de téléchargement de la vidéo');
  check(await page.locator('video').evaluate(v => new Promise(ok => { if (v.readyState || v.error) return ok(true); v.addEventListener('error', () => ok(true)); v.addEventListener('loadedmetadata', () => ok(true)); setTimeout(() => ok(false), 4000); })), 'le lecteur charge la vidéo (même si ce faux fichier n\'est pas lisible)');
  await page.getByLabel(/Lien de la vidéo publiée/).fill('https://www.tiktok.com/@omnis/video/7412345678901234567');
  await page.getByRole('button', { name: 'C\'est posté' }).click();
  await page.getByText('Aucune vidéo à poster pour l\'instant.').waitFor();
  check(postes.length === 1 && postes[0].url.endsWith('7412345678901234567'), 'posté, avec le lien : OMNIS suivra ses chiffres');
  const fl = page.locator('details', { hasText: 'Le raccourci FL Studio' });
  await fl.locator('summary').click();
  await fl.getByLabel('Durée moy. (s)').fill('9.5');
  await fl.getByLabel('Vue en entier (%)').fill('31');
  await fl.getByRole('button', { name: 'Envoyer à OMNIS' }).click();
  await page.waitForTimeout(400);
  check(chiffres.length >= 1 && chiffres[chiffres.length - 1].regardeS === 9.5 && chiffres[chiffres.length - 1].pctEntier === 31 && chiffres[chiffres.length - 1].slot === 'omnis|tt|2026-12-10', 'chiffres TikTok recopiés envoyés à OMNIS');
  const errs2 = errs.filter(x => !/video|media|Failed to load resource/i.test(x)); check(!errs2.length, 'aucune erreur dans la page' + (errs2.length ? ' : ' + errs2.join(' | ') : ''));
  await page.getByText('Ce téléphone', { exact: true }).click();
  await page.getByRole('button', { name: 'Oublier ce téléphone' }).click();
  await page.getByRole('button', { name: 'Appairer' }).waitFor();
  check(stock.jetons.length === 1 && stock.jetons[0].nom === 'Pixel bde testb' && await page.evaluate(() => fetch('/api/etat').then(r => r.status)) === 401, '« Oublier ce téléphone » : son jeton ne vaut plus rien, l\'autre téléphone reste relié');
  tel.retirer(stock.jetons[0].id);
  check((await req('/api/etat', { headers: { Cookie: cookie } })).status === 401, 'retiré depuis le PC : plus d\'accès');
  await b.close(); await tel.arreter(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `téléphone : ${fails} ÉCHEC(S)` : 'téléphone : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
