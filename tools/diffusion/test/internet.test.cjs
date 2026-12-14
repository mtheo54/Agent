/* Les visuels trouvés sur Internet (electron/internet.cjs) : faux Openverse et faux Pexels (fetch injecté), vraie écriture
   dans un pont temporaire. Vérifie le tri, les licences, le crédit, et que le téléchargement ne peut pas servir à
   atteindre le réseau local ni à ramener autre chose qu'une image ou une vidéo.
   Usage : node test/internet.test.cjs */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const NET = require('../electron/internet.cjs');

let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'internet-'));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 2)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(200, 3)]);
const appels = [];
const rep = (corps, o = {}) => new Response(corps, { status: o.status || 200, headers: o.headers || {} });
const fauxFetch = async (url, o = {}) => {
  appels.push({ url, o });
  const u = new URL(url);
  if (u.hostname === 'api.openverse.org') return rep(JSON.stringify({ results: [
    { id: 'a1', url: 'https://upload.example.org/fan.jpg', width: 1080, height: 1920, title: 'Computer fan with smoke', tags: [{ name: 'fan' }], creator: 'Ana', license: 'cc0', license_version: '1.0', foreign_landing_url: 'https://commons.example.org/fan' },
    { id: 'a2', url: 'https://upload.example.org/cat.jpg', width: 1920, height: 1080, title: 'A cat', tags: [], license: 'pdm' },
    { id: 'a3', url: 'https://upload.example.org/mini.jpg', width: 300, height: 500, title: 'computer fan smoke', tags: [], license: 'cc0' },
    { id: 'a4', url: 'https://upload.example.org/smoke.jpg', width: 1200, height: 1600, title: 'smoke', tags: [], license: 'cc0' },
    { id: 'a5', url: 'https://upload.example.org/sw.jpg', width: 1080, height: 1920, title: 'Star Wars robot toy, computer fan smoke', tags: [], license: 'cc0' }] }));
  if (u.hostname === 'api.pexels.com' && u.pathname === '/v1/search') return rep(JSON.stringify({ photos: [
    { id: 7, width: 3000, height: 4500, url: 'https://www.pexels.com/photo/7/', photographer: 'Bo', alt: 'computer fan smoke close up', src: { original: 'https://images.pexels.com/photos/7/x.jpeg' } }] }));
  if (u.hostname === 'api.pexels.com' && u.pathname === '/v1/videos/search') return rep(JSON.stringify({ videos: [
    { id: 9, duration: 12, url: 'https://www.pexels.com/video/9/', tags: ['fan', 'smoke'], user: { name: 'Cy' }, video_files: [
      { link: 'https://videos.pexels.com/9-4k.mp4', file_type: 'video/mp4', width: 2160, height: 3840 },
      { link: 'https://videos.pexels.com/9-hd.mp4', file_type: 'video/mp4', width: 1080, height: 1920 },
      { link: 'https://videos.pexels.com/9-paysage.mp4', file_type: 'video/mp4', width: 1920, height: 1080 }] },
    { id: 10, duration: 90, url: 'https://www.pexels.com/video/10/', tags: ['fan'], user: { name: 'Di' }, video_files: [{ link: 'https://videos.pexels.com/10.mp4', file_type: 'video/mp4', width: 1080, height: 1920 }] }] }));
  if (u.hostname === 'upload.example.org' && u.pathname === '/fan.jpg') return rep(JPG, { headers: { 'content-type': 'image/jpeg' } });
  if (u.hostname === 'upload.example.org' && u.pathname === '/smoke.jpg') return rep(Buffer.from('<html>pas une image</html>'), { headers: { 'content-type': 'image/jpeg' } });
  if (u.hostname === 'upload.example.org' && u.pathname === '/vers-local') return rep('', { status: 302, headers: { location: 'https://intranet.example/secret.png' } });
  if (u.hostname === 'upload.example.org' && u.pathname === '/enorme.png') return rep(PNG, { headers: { 'content-length': String(500 * 2 ** 20) } });
  if (u.hostname === 'images.pexels.com') return rep(PNG);
  if (u.hostname === 'videos.pexels.com') return rep(MP4);
  if (u.hostname === 'intranet.example') return rep(PNG);
  return rep('', { status: 404 });
};
const fauxDns = async h => h === 'intranet.example' ? [{ address: '192.168.1.20' }] : h === 'double.example' ? [{ address: '93.184.216.34' }, { address: '10.0.0.3' }] : [{ address: '93.184.216.34' }];
let cle = '';
const net = NET.creer({ fetch: fauxFetch, lookup: fauxDns, dossier: () => tmp, pexelsCle: () => cle });

(async () => {
  /* sans clé Pexels : Openverse seul, licences sans condition, tri par pertinence et format vertical, trop petit écarté */
  let l = await net.chercher({ q: 'Computer fan SMOKE <b>!', type: 'image' });
  const ov = new URL(appels.find(a => a.url.includes('openverse')).url);
  check(ov.searchParams.get('license') === 'cc0,pdm' && ov.searchParams.get('q') === 'computer fan smoke', `Openverse : CC0 / domaine public seulement, requête nettoyée (${ov.search})`);
  check(!appels.some(a => a.url.includes('pexels')), 'sans clé, Pexels n\'est pas appelé');
  check(l[0].id === 'openverse:a1' && !l.some(x => x.id === 'openverse:a3'), `meilleur d'abord, trop petit écarté (${l.map(x => x.id).join(', ')})`);
  check(!l.some(x => x.id === 'openverse:a5'), 'franchise protégée (Star Wars) écartée même en CC0');
  check(net.etat().videos === false && (await net.chercher({ q: 'fan', type: 'video' })).length === 0, 'pas de vidéos sans clé Pexels');

  /* avec la clé : photos Pexels (clé brute dans Authorization, recadrage 1080×1920) et vidéos (fichier vertical HD, ni 4K ni paysage, pas trop longue) */
  cle = 'k'.repeat(40); appels.length = 0;
  l = await net.chercher({ q: 'computer fan smoke', type: 'image' });
  const px = appels.find(a => a.url.includes('api.pexels.com'));
  check(px && px.o.headers.Authorization === cle && /orientation=portrait/.test(px.url), 'Pexels : clé dans Authorization, photos verticales');
  check(l.some(x => x.id === 'pexels:7' && /fit=crop&h=1920&w=1080/.test(x.url)), 'photo Pexels recadrée en 1080×1920');
  const vids = await net.chercher({ q: 'fan smoke', type: 'video', duree: 6 });
  check(vids.length === 1 && vids[0].url === 'https://videos.pexels.com/9-hd.mp4', `vidéo : le fichier 1080×1920, pas la 4K ni la trop longue (${vids.map(v => v.url).join(', ')})`);

  /* téléchargement : fichier + crédit, puis plus jamais proposée */
  const d = await net.telecharger({ id: '20261211-histoire-0009', nom: 'l0-v1', choix: l.find(x => x.id === 'openverse:a1') });
  check(fs.existsSync(d.fichier) && d.fichier.endsWith('.jpg') && fs.readFileSync(d.fichier).equals(JPG), 'image téléchargée dans pont/internet/<vidéo>/');
  const cr = JSON.parse(fs.readFileSync(path.join(path.dirname(d.fichier), 'l0-v1.credit.json'), 'utf8'));
  check(cr.auteur === 'Ana' && cr.licence === 'CC0 1.0' && cr.lien === 'https://commons.example.org/fan', 'crédit gardé à côté (auteur, licence, lien)');
  l = await net.chercher({ q: 'computer fan smoke', type: 'image' });
  check(!l.some(x => x.id === 'openverse:a1'), 'une image déjà utilisée n\'est plus proposée');
  const dv = await net.telecharger({ id: '20261211-histoire-0009', nom: 'l2-v1', choix: vids[0] });
  check(dv.type === 'video' && dv.fichier.endsWith('.mp4'), 'vidéo téléchargée (.mp4)');

  /* ce qui doit être refusé */
  const refus = async (choix, motif, m) => { try { await net.telecharger({ id: 'x1', nom: 'n', choix: { id: 'openverse:z', type: 'image', ...choix } }); check(false, m); } catch (e) { check(motif.test(e.message), `${m} (${e.message})`); } };
  await refus({ url: 'http://upload.example.org/fan.jpg' }, /https/, 'http refusé');
  await refus({ url: 'https://127.0.0.1/x.png' }, /réseau local/, 'adresse locale refusée');
  await refus({ url: 'https://[::1]/x.png' }, /réseau local/, 'adresse locale IPv6 refusée');
  await refus({ url: 'https://intranet.example/x.png' }, /réseau local/, 'nom qui pointe vers le réseau local refusé');
  await refus({ url: 'https://double.example/x.png' }, /réseau local/, 'nom avec une adresse locale parmi d\'autres refusé');
  await refus({ url: 'https://upload.example.org/vers-local' }, /réseau local/, 'redirection vers le réseau local refusée');
  await refus({ url: 'https://upload.example.org/enorme.png' }, /trop lourd/, 'fichier trop lourd refusé');
  await refus({ url: 'https://upload.example.org/smoke.jpg' }, /n'est pas une image/, 'page HTML déguisée en image refusée');
  await refus({ url: 'https://videos.pexels.com/9-hd.mp4' }, /n'est pas une image/, 'vidéo à la place d\'une image refusée');
  try { await net.telecharger({ id: '../../x', nom: 'n', choix: l[0] }); check(false, 'identifiant ../ accepté'); } catch { check(true, 'identifiant avec ../ refusé'); }
  check(!fs.existsSync(path.join(tmp, 'internet', 'x1')), 'rien d\'écrit pour les refus');
  check(NET.publique('100.101.1.2') === false && NET.publique('172.20.0.1') === false && NET.publique('8.8.8.8') && NET.publique('::ffff:10.0.0.1') === false && NET.publique('fd00::1') === false, 'plages privées (Tailscale, 172.16/12, IPv6 locales) reconnues');

  /* le crédit pour la description */
  const t = NET.credits([cr, { source: 'pexels', auteur: 'Cy', lien: 'https://www.pexels.com/video/9/' }]);
  check(/Ana, CC0 1\.0/.test(t) && /Cy sur Pexels/.test(t) && /fournies par Pexels/.test(t), 'crédits : ' + t);

  /* ménage du pont : un dossier de vidéo vieux de 61 jours part, le récent et les fichiers à la racine restent */
  const PONT = require('../electron/pont.cjs'); PONT.init(tmp, tmp);
  const vieux = path.join(tmp, 'internet', 'vieille-video'), recent = path.join(tmp, 'internet', '20261211-histoire-0009');
  fs.mkdirSync(vieux, { recursive: true }); fs.writeFileSync(path.join(vieux, 'a.png'), PNG);
  const t61 = (Date.now() - 61 * 86400e3) / 1000; fs.utimesSync(vieux, t61, t61);
  check(PONT.nettoyer(60) === 1 && !fs.existsSync(vieux) && fs.existsSync(recent) && fs.existsSync(path.join(tmp, 'internet', 'utilises.json')), 'ménage : les visuels de plus de 60 jours effacés, le reste gardé');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `internet : ${fails} ÉCHEC(S)` : 'internet : tout est bon'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
