/* TikTok (API officielle « TikTok for Developers ») : connexion de bureau (PKCE, retour sur 127.0.0.1),
   envoi d'une vidéo dans les BROUILLONS du compte (Content Posting API, « upload » : TikTok envoie une notification,
   il reste à toucher « Publier » dans l'appli), et lecture des chiffres des vidéos publiques (Display API).
   Il faut une application créée sur developers.tiktok.com avec Login Kit (bureau) et Content Posting API,
   les scopes user.info.basic, video.upload, video.publish, video.list, et l'URI de redirection « http://127.0.0.1:PORT/callback/ » avec le port joker (une étoile à la place de PORT).
   Une appli non auditée ne peut pas publier directement en public : le brouillon est le chemin autorisé. */
const http = require('node:http');
const crypto = require('node:crypto');
const { shell } = require('electron');

const SCOPES = ['user.info.basic', 'video.upload', 'video.publish', 'video.list'];
const API = 'https://open.tiktokapis.com';

async function token(body) {
  const r = await fetch(API + '/v2/oauth/token/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error(j.error_description || j.error || 'Connexion TikTok refusée'), { code: 'auth' });
  return j;
}

/* ouvre le navigateur, attend le retour, échange le code (PKCE : défi = SHA-256 du vérificateur, en hexadécimal) */
async function connect({ clientKey, clientSecret }) {
  const verifier = crypto.randomBytes(48).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 64).padEnd(43, 'x');
  const challenge = crypto.createHash('sha256').update(verifier).digest('hex'), state = crypto.randomBytes(16).toString('hex');
  let server, redirect;
  const code = await new Promise((ok, ko) => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/callback/') { res.writeHead(404); res.end(); return; }
      const err = u.searchParams.get('error'), c = u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<meta charset="utf-8"><body style="font:16px system-ui;background:#111214;color:#e6e7e9;display:grid;place-items:center;height:90vh"><div><h2>${err ? 'Connexion annulée' : 'TikTok est connecté'}</h2><p>Tu peux fermer cet onglet et revenir dans Omnis Diffusion.</p></div>`);
      if (u.searchParams.get('state') !== state) return ko(new Error('Réponse inattendue'));
      err ? ko(new Error(u.searchParams.get('error_description') || err)) : ok(c);
    }).listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}/callback/`;
      const q = new URLSearchParams({ client_key: clientKey, response_type: 'code', scope: SCOPES.join(','), redirect_uri: redirect, state, code_challenge: challenge, code_challenge_method: 'S256' });
      shell.openExternal('https://www.tiktok.com/v2/auth/authorize/?' + q);
    });
    setTimeout(() => ko(new Error('Délai dépassé')), 5 * 60 * 1000);
  }).finally(() => setTimeout(() => server && server.close(), 1000));
  const j = await token({ client_key: clientKey, client_secret: clientSecret, code: decodeURIComponent(code), grant_type: 'authorization_code', redirect_uri: redirect, code_verifier: verifier });
  const user = await info(j.access_token).catch(() => null);
  return { refresh: j.refresh_token, user, scopes: String(j.scope || '').split(',') };
}

/* jeton d'accès (2 h) ; le jeton de rafraîchissement TOURNE : le nouveau doit être gardé (onRefresh) */
async function access(cred) {
  const j = await token({ client_key: cred.clientKey, client_secret: cred.clientSecret, grant_type: 'refresh_token', refresh_token: cred.refresh });
  if (j.refresh_token && j.refresh_token !== cred.refresh && cred.onRefresh) cred.onRefresh(j.refresh_token);
  return j.access_token;
}
async function call(tok, url, body, method = 'POST') {
  const r = await fetch(API + url, { method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json; charset=UTF-8' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.error && j.error.code && j.error.code !== 'ok')) {
    const c = j.error && j.error.code;
    throw Object.assign(new Error(c === 'spam_risk_too_many_pending_share' ? 'TikTok : déjà 5 brouillons en attente sur 24 h, publie-les d\'abord' : c === 'scope_not_authorized' ? 'TikTok : autorisation manquante, reconnecte le compte' : (j.error && j.error.message) || `TikTok ${r.status}`), { code: r.status === 401 ? 'auth' : r.status === 429 ? 'rate_limited' : 'api' });
  }
  return j.data || {};
}
async function info(tok) { const d = await call(tok, '/v2/user/info/?fields=open_id,display_name', null, 'GET'); return d.user ? { id: d.user.open_id, title: d.user.display_name || 'compte TikTok' } : null; }

/* envoi du fichier : morceaux de 10 Mo (le dernier absorbe le reste ; un seul morceau sous 5 Mo) */
const plan = size => { const chunk = size < 5e6 ? size : 10e6; return { chunk, count: Math.max(1, Math.floor(size / chunk)) }; };
async function sendChunks(uploadUrl, buf, mime) {
  const size = buf.length, { chunk, count } = plan(size);
  for (let i = 0; i < count; i++) {
    const a = i * chunk, b = i === count - 1 ? size : a + chunk;
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': mime, 'Content-Length': String(b - a), 'Content-Range': `bytes ${a}-${b - 1}/${size}` }, body: buf.subarray(a, b) });
      if (r.status === 201 || r.status === 206) break;
      if (r.status < 500 || attempt >= 3) throw Object.assign(new Error(`TikTok : envoi refusé (${r.status})`), { code: 'api' });
      await new Promise(ok => setTimeout(ok, 2000 * 2 ** attempt));
    }
  }
}
const sourceInfo = size => { const { chunk, count } = plan(size); return { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: count }; };
/* brouillon : la vidéo arrive dans la boîte de réception TikTok, il reste à publier dans l'appli */
async function upload(cred, { data, mime = 'video/mp4' }) {
  const tok = await access(cred), buf = Buffer.from(data);
  const d = await call(tok, '/v2/post/publish/inbox/video/init/', { source_info: sourceInfo(buf.length) });
  await sendChunks(d.upload_url, buf, mime); return { publishId: d.publish_id };
}
/* ce que le compte permet : visibilités autorisées, durée maximale, et s'il peut publier maintenant */
async function creatorInfo(cred, tok) {
  tok = tok || await access(cred); const d = await call(tok, '/v2/post/publish/creator_info/query/', {});
  return { name: d.creator_nickname || d.creator_username || '', privacy: d.privacy_level_options || [], maxSec: d.max_video_post_duration_sec || 0, commentOff: !!d.comment_disabled, duetOff: !!d.duet_disabled, stitchOff: !!d.stitch_disabled };
}
/* publication directe (Direct Post), étiquetée « générée par IA ». La visibilité est celle choisie dans les réglages et
   doit faire partie de celles que TikTok propose pour ce compte ; une appli non auditée n'a que SELF_ONLY (privé). */
/* commentairesFermes : OMNIS ferme les commentaires d'une vidéo pendant un raid de haine ou juste après une percée */
async function post(cred, { data, mime = 'video/mp4', title, privacy, durationSec, commentairesFermes = false }) {
  const tok = await access(cred), info = await creatorInfo(cred, tok); /* un seul rafraîchissement : le jeton tourne */
  if (!privacy || !info.privacy.includes(privacy)) throw Object.assign(new Error(info.privacy.length ? `TikTok : la visibilité choisie n'est pas permise pour ce compte (permises : ${info.privacy.join(', ')})` : 'TikTok : ce compte ne peut pas publier pour l\'instant'), { code: 'privacy', options: info.privacy });
  if (info.maxSec && durationSec && durationSec > info.maxSec) throw Object.assign(new Error(`TikTok : vidéo trop longue pour ce compte (${info.maxSec} s au plus)`), { code: 'api' });
  const buf = Buffer.from(data);
  const d = await call(tok, '/v2/post/publish/video/init/', { post_info: { title: String(title || '').slice(0, 2200), privacy_level: privacy, disable_comment: info.commentOff || !!commentairesFermes, disable_duet: info.duetOff, disable_stitch: info.stitchOff, video_cover_timestamp_ms: 1000, is_aigc: true }, source_info: sourceInfo(buf.length) });
  await sendChunks(d.upload_url, buf, mime); return { publishId: d.publish_id };
}
/* état d'un envoi : SEND_TO_USER_INBOX (dans tes brouillons), PUBLISH_COMPLETE (publié), FAILED… */
async function status(cred, publishId) {
  const tok = await access(cred), d = await call(tok, '/v2/post/publish/status/fetch/', { publish_id: publishId });
  return { status: d.status, reason: d.fail_reason || null, postIds: (d.publicaly_available_post_id || []).map(String) };
}
/* vidéos publiques et leurs chiffres (les vidéos privées ne sont pas rendues) */
async function stats(cred, max = 40) {
  const tok = await access(cred), fields = 'id,title,video_description,create_time,share_url,duration,view_count,like_count,comment_count,share_count';
  const videos = []; let cursor;
  while (videos.length < max) {
    const d = await call(tok, '/v2/video/list/?fields=' + fields, { max_count: 20, ...(cursor ? { cursor } : {}) });
    for (const v of d.videos || []) videos.push({ id: String(v.id), title: v.title || v.video_description || '', url: v.share_url, at: new Date((v.create_time || 0) * 1000).toISOString(), duration: v.duration, views: v.view_count || 0, likes: v.like_count || 0, comments: v.comment_count || 0, shares: v.share_count || 0 });
    if (!d.has_more || !d.cursor) break; cursor = d.cursor;
  }
  return { videos };
}

module.exports = { connect, upload, post, creatorInfo: cred => creatorInfo(cred), status, stats };
