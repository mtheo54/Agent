/* Les visuels d'OMNIS trouvés sur Internet, quand il ne les génère pas lui-même : sans Claude, sans Gemini, gratuits.
   - Openverse (api.openverse.org, sans clé) : seulement des images CC0 ou du domaine public (licence « cc0,pdm ») :
     aucune condition d'usage, même pour une chaîne qui gagne de l'argent, et rien à créditer (on crédite quand même).
   - Pexels (clé gratuite, facultative) : photos ET vidéos sous licence Pexels (usage libre, modification permise ;
     interdit : montrer une personne reconnaissable sous un jour dégradant, laisser croire qu'elle soutient la chaîne).
     Les règles de l'API demandent de citer Pexels et le photographe : les crédits vont dans la description YouTube.
   Le téléchargement est bridé : https seulement, jamais une adresse du réseau local (le PC ne sert pas de relais),
   taille plafonnée, type vérifié sur les premiers octets. Module sans Electron : testé par test/internet.test.cjs. */
const fs = require('node:fs'), path = require('node:path'), dns = require('node:dns'), net = require('node:net');

const OPENVERSE = 'https://api.openverse.org/v1/images/';
const PEXELS = 'https://api.pexels.com/v1/';
const UA = 'OmnisDiffusion/1.0';
const MAX = { image: 25 * 2 ** 20, video: 120 * 2 ** 20 };
const VIDES = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'with', 'and', 'or', 'at', 'to', 'for', 'from', 'by', 'is', 'its', 'into', 'over', 'under', 'very']);

const mots = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 1 && !VIDES.has(w));
/* la requête : 1 à 6 mots anglais, lettres et chiffres seulement (c'est OMNIS qui l'écrit : rien d'autre ne passe) */
const requete = q => mots(q).slice(0, 6).join(' ');

/* adresse publique ? (refuse boucle locale, réseau privé, lien local, CGNAT/Tailscale, multicast, IPv6 locales) */
function publique(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)));
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    if (x.startsWith('::ffff:')) return publique(x.slice(7));
    return !(x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('ff'));
  }
  return false;
}

/* premiers octets -> type réel du fichier (on ne croit pas l'en-tête Content-Type sur parole) */
function typeReel(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image', ext: '.jpg', mime: 'image/jpeg' };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image', ext: '.png', mime: 'image/png' };
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { type: 'image', ext: '.webp', mime: 'image/webp' };
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp') return { type: 'video', ext: '.mp4', mime: 'video/mp4' };
  return null;
}

function creer(o = {}) {
  const f = o.fetch || fetch;
  const resoudre = o.lookup || (h => dns.promises.lookup(h, { all: true }));
  const cle = () => (o.pexelsCle && o.pexelsCle()) || '';
  const bases = { openverse: o.openverse || OPENVERSE, pexels: o.pexels || PEXELS };
  const dossier = () => path.join(o.dossier(), 'internet');
  const fUtilises = () => path.join(dossier(), 'utilises.json');
  const utilises = () => { try { const j = JSON.parse(fs.readFileSync(fUtilises(), 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; } };
  const noterUtilise = id => { fs.mkdirSync(dossier(), { recursive: true }); const l = utilises().filter(x => x !== id).concat(id).slice(-800); fs.writeFileSync(fUtilises(), JSON.stringify(l)); };

  async function json(url, entetes = {}) {
    const r = await f(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...entetes }, signal: AbortSignal.timeout(20000) });
    if (r.status === 429) throw Object.assign(new Error('trop de recherches : la banque d\'images demande d\'attendre'), { code: 'quota' });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('clé refusée par la banque d\'images'), { code: 'cle' });
    if (!r.ok) throw Object.assign(new Error(`banque d'images : réponse ${r.status}`), { code: 'reseau' });
    return r.json();
  }

  /* marques, franchises et personnages protégés, logos : écartés d'après le titre et les tags (une image CC0 d'une figurine
     Star Wars reste une figurine Star Wars : la licence de la photo ne couvre pas le personnage ni la marque) */
  const PROTEGE = /\b(star ?wars|disney|pixar|marvel|dc comics|batman|spider-?man|pokemon|pikachu|nintendo|mario|zelda|sonic the hedgehog|lego|barbie|hello kitty|transformers|minecraft|fortnite|playstation|xbox|iphone|ipad|macbook|samsung|google|microsoft|coca[- ]?cola|pepsi|nike|adidas|red ?bull|mcdonald'?s|logo|trademark|brand|tiktok|youtube|instagram|facebook)\b/i;
  /* une image se juge sur ses mots (titre, tags), son format (vertical d'abord) et sa taille ; une trop petite est écartée */
  function noter(ws, texte, l, h) {
    if (PROTEGE.test(String(texte || ''))) return -1;
    const t = new Set(mots(texte)), communs = ws.filter(w => t.has(w) || [...t].some(x => x.startsWith(w) || w.startsWith(x) && x.length > 3)).length;
    const court = Math.min(l, h);
    if (court < 600) return -1;
    return communs * 3 + (h >= l * 1.2 ? 2 : h >= l ? 0.5 : 0) + Math.min(2, court / 1080);
  }

  async function openverse(ws, tous = ws) {
    const u = new URL(bases.openverse);
    u.search = new URLSearchParams({ q: ws.join(' '), license: 'cc0,pdm', size: 'large', page_size: '20', mature: 'false' }).toString();
    const d = await json(u.toString());
    return (d.results || []).filter(x => x && x.url && x.id).map(x => ({
      id: 'openverse:' + x.id, source: 'openverse', type: 'image', url: String(x.url), largeur: +x.width || 0, hauteur: +x.height || 0,
      titre: String(x.title || ''), auteur: String(x.creator || ''), lien: String(x.foreign_landing_url || ''), licence: `${String(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim(),
      score: (n => n < 0 ? n : n + ws.length * 0.5)(noter(tous, [x.title, ...(x.tags || []).map(t => t && t.name)].join(' '), +x.width || 0, +x.height || 0)),  /* une requête plus complète compte un peu plus */
    }));
  }
  async function pexelsPhotos(ws) {
    const d = await json(`${bases.pexels}search?${new URLSearchParams({ query: ws.join(' '), orientation: 'portrait', per_page: '20' })}`, { Authorization: cle() });
    return (d.photos || []).filter(x => x && x.src && x.src.original).map(x => ({
      id: 'pexels:' + x.id, source: 'pexels', type: 'image', url: `${x.src.original}?auto=compress&cs=tinysrgb&fit=crop&h=1920&w=1080`, largeur: +x.width || 0, hauteur: +x.height || 0,
      titre: String(x.alt || ''), auteur: String(x.photographer || ''), lien: String(x.url || ''), licence: 'Licence Pexels',
      score: noter(ws, `${x.alt || ''} ${x.url || ''}`, +x.width || 0, +x.height || 0) + 0.5,
    }));
  }
  /* un clip : 3 à 40 s, le fichier mp4 vertical le plus proche du 1080×1920 (pas de 4K : trop lourd pour rien) */
  async function pexelsVideos(ws, duree) {
    const d = await json(`${bases.pexels}videos/search?${new URLSearchParams({ query: ws.join(' '), orientation: 'portrait', size: 'medium', per_page: '20' })}`, { Authorization: cle() });
    return (d.videos || []).filter(x => x && Array.isArray(x.video_files) && +x.duration >= 3 && +x.duration <= 40).map(x => {
      const fic = x.video_files.filter(v => v && v.link && /mp4/.test(v.file_type || '') && +v.height >= +v.width && +v.height >= 960 && +v.height <= 2160)
        .sort((a, b) => Math.abs(+a.height - 1920) - Math.abs(+b.height - 1920))[0];
      if (!fic) return null;
      return { id: 'pexels-video:' + x.id, source: 'pexels', type: 'video', url: String(fic.link), largeur: +fic.width, hauteur: +fic.height, duree: +x.duration,
        titre: (x.tags || []).join(' '), auteur: String((x.user && x.user.name) || ''), lien: String(x.url || ''), licence: 'Licence Pexels',
        score: noter(ws, `${(x.tags || []).join(' ')} ${x.url || ''}`, +fic.width, +fic.height) + (duree && +x.duration >= duree ? 1 : 0) };
    }).filter(Boolean);
  }

  /* les candidats, du meilleur au moins bon ; jamais une image déjà utilisée dans une vidéo de la chaîne */
  async function chercher({ q, type = 'image', duree = 0 } = {}) {
    const ws = mots(requete(q)); if (!ws.length) throw Object.assign(new Error('recherche vide'), { code: 'requete' });
    const deja = new Set(utilises()), lots = [], erreurs = [];
    const essayer = async p => { try { lots.push(...await p); } catch (e) { erreurs.push(e); } };
    if (type === 'video') { if (cle()) await essayer(pexelsVideos(ws, duree)); }
    else {
      /* Openverse veut TOUS les mots : « computer fan smoke » ne trouve rien quand « computer fan » trouve 56 images.
         Si presque rien ne sort : sans le dernier mot, puis sans le premier (souvent un adjectif : « burnt circuit board »
         -> « circuit board »), puis les deux derniers ; 4 requêtes au plus, jamais un seul mot si on en avait plusieurs. */
      const variantes = [ws, ws.slice(0, -1), ws.slice(1), ws.slice(-2)].filter(v => v.length >= Math.min(2, ws.length))
        .filter((v, k, t) => t.findIndex(x => x.join(' ') === v.join(' ')) === k);
      for (const v of variantes) {
        await essayer(openverse(v, ws));
        if (lots.filter(x => x.score >= 0 && !deja.has(x.id)).length >= 3) break;
      }
      if (cle()) await essayer(pexelsPhotos(ws));
    }
    const vus = new Set(), l = lots.filter(x => x.score >= 0 && !deja.has(x.id) && !vus.has(x.id) && vus.add(x.id)).sort((a, b) => b.score - a.score);
    if (!l.length && erreurs.length) throw erreurs[0];
    return l;
  }

  /* une requête vers l'extérieur seulement : https, nom résolu vers des adresses publiques, redirections revérifiées */
  async function recuperer(url, max) {
    for (let saut = 0; saut < 4; saut++) {
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.username || u.password) throw Object.assign(new Error('adresse refusée (https seulement)'), { code: 'adresse' });
      const h = u.hostname.replace(/^\[|\]$/g, '');
      const ips = net.isIP(h) ? [{ address: h }] : await resoudre(h);
      if (!ips.length || !ips.every(a => publique(a.address))) throw Object.assign(new Error('adresse refusée (réseau local)'), { code: 'adresse' });
      const r = await f(u.toString(), { headers: { 'User-Agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(180000) });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).toString(); continue; }
      if (!r.ok) throw Object.assign(new Error(`téléchargement refusé (${r.status})`), { code: 'reseau' });
      if (+r.headers.get('content-length') > max) throw Object.assign(new Error('fichier trop lourd'), { code: 'taille' });
      const morceaux = []; let n = 0;
      for await (const m of r.body) { n += m.length; if (n > max) throw Object.assign(new Error('fichier trop lourd'), { code: 'taille' }); morceaux.push(Buffer.from(m)); }
      return Buffer.concat(morceaux);
    }
    throw Object.assign(new Error('trop de redirections'), { code: 'adresse' });
  }

  /* télécharge le candidat choisi dans pont/internet/<id vidéo>/<nom>.<ext>, avec ses crédits à côté */
  async function telecharger({ id, nom, choix }) {
    if (!/^[\w-]{1,80}$/.test(String(id || '')) || !/^[\w-]{1,40}$/.test(String(nom || ''))) throw Object.assign(new Error('identifiant invalide'), { code: 'requete' });
    if (!choix || !/^(openverse|pexels|pexels-video):[\w-]{1,80}$/.test(String(choix.id || ''))) throw Object.assign(new Error('candidat invalide'), { code: 'requete' });
    const attendu = choix.type === 'video' ? 'video' : 'image';
    const b = await recuperer(String(choix.url || ''), MAX[attendu]);
    const t = typeReel(b);
    if (!t || t.type !== attendu) throw Object.assign(new Error('le fichier reçu n\'est pas une ' + (attendu === 'video' ? 'vidéo mp4' : 'image')), { code: 'type' });
    const d = path.join(dossier(), id); fs.mkdirSync(d, { recursive: true });
    const fichier = path.join(d, nom + t.ext), tmp = fichier + '.tmp';
    fs.writeFileSync(tmp, b); fs.renameSync(tmp, fichier);
    const credit = { source: choix.source, titre: String(choix.titre || '').slice(0, 200), auteur: String(choix.auteur || '').slice(0, 120), lien: String(choix.lien || '').slice(0, 400), licence: String(choix.licence || '').slice(0, 60), id: choix.id };
    fs.writeFileSync(path.join(d, nom + '.credit.json'), JSON.stringify(credit, null, 1));
    noterUtilise(choix.id);
    return { fichier, type: attendu, mime: t.mime, octets: b.length, duree: choix.duree || 0, ...credit };
  }

  const etat = () => ({ ok: true, sources: cle() ? ['openverse', 'pexels'] : ['openverse'], videos: !!cle() });
  return { chercher, telecharger, etat, utilises };
}

/* le crédit, une ligne par visuel, pour la description (Openverse CC0 : pas obligatoire, mais honnête ; Pexels : demandé) */
function credits(liste) {
  const l = (liste || []).filter(c => c && c.source);
  if (!l.length) return '';
  const lignes = l.map(c => c.source === 'pexels' ? `${c.titre ? c.titre.slice(0, 60) + ' — ' : ''}${c.auteur ? 'par ' + c.auteur + ' ' : ''}sur Pexels${c.lien ? ' : ' + c.lien : ''}`
    : `${c.titre ? c.titre.slice(0, 60) + ' — ' : ''}${c.auteur ? c.auteur + ', ' : ''}${c.licence || 'CC0'}${c.lien ? ' : ' + c.lien : ''}`);
  return 'Visuels : ' + lignes.join(' ; ') + (l.some(c => c.source === 'pexels') ? ' (photos et vidéos fournies par Pexels)' : '');
}

module.exports = { creer, credits, publique, typeReel, requete };
