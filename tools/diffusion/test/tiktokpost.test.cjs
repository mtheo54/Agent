/* Publication TikTok (electron/tiktok.cjs) avec un faux TikTok : commentaires fermés quand OMNIS le demande (raid,
   percée), ouverts sinon ; un compte qui les a déjà fermés le reste. Usage : node test/tiktokpost.test.cjs */
const TT = require('../electron/tiktok.cjs');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
let inits = [], fermeCompte = false;
const json = o => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
global.fetch = async (url, o = {}) => {
  if (url.includes('/oauth/token/')) return json({ access_token: 'tok', refresh_token: 'r1' });
  if (url.includes('/creator_info/')) return json({ data: { privacy_level_options: ['SELF_ONLY'], max_video_post_duration_sec: 600, comment_disabled: fermeCompte }, error: { code: 'ok' } });
  if (url.includes('/video/init/')) { inits.push(JSON.parse(o.body)); return json({ data: { publish_id: 'p1', upload_url: 'https://upload.example/u' }, error: { code: 'ok' } }); }
  if (url.startsWith('https://upload.example/')) return new Response('', { status: 201 });
  throw new Error('inattendu : ' + url);
};
(async () => {
  const cred = { clientKey: 'k', clientSecret: 's', refresh: 'r0' }, data = new Uint8Array(1000);
  await TT.post(cred, { data, title: 't', privacy: 'SELF_ONLY', durationSec: 20 });
  check(inits[0].post_info.disable_comment === false && inits[0].post_info.is_aigc === true, 'par défaut : commentaires ouverts, étiquetée IA');
  await TT.post(cred, { data, title: 't', privacy: 'SELF_ONLY', durationSec: 20, commentairesFermes: true });
  check(inits[1].post_info.disable_comment === true, 'OMNIS demande de fermer : commentaires fermés');
  fermeCompte = true; await TT.post(cred, { data, title: 't', privacy: 'SELF_ONLY', durationSec: 20 });
  check(inits[2].post_info.disable_comment === true, 'compte réglé commentaires fermés : il le reste');
  console.log(fails ? `\n${fails} échec(s)` : '\ntiktok : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
