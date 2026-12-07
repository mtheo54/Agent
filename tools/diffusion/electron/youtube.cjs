/* Publication YouTube (API Data v3) : connexion OAuth « application de bureau » avec PKCE sur 127.0.0.1,
   envoi reprenable, programmation (publishAt), lecture et réponse aux commentaires.
   Il faut un identifiant client OAuth de type « Application de bureau » créé dans Google Cloud (API YouTube Data v3 activée). */
const http = require('node:http');
const crypto = require('node:crypto');
const { shell } = require('electron');

const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.force-ssl'];
const b64u = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* ouvre le navigateur, attend le retour sur un port local, échange le code contre un jeton de rafraîchissement */
async function connect({ clientId, clientSecret }) {
  const verifier = b64u(crypto.randomBytes(48)), challenge = b64u(crypto.createHash('sha256').update(verifier).digest()), state = b64u(crypto.randomBytes(16));
  let server; const code = await new Promise((ok, ko) => {
    server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
      const err = u.searchParams.get('error'), c = u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<meta charset="utf-8"><body style="font:16px system-ui;background:#111214;color:#e6e7e9;display:grid;place-items:center;height:90vh"><div><h2>${err ? 'Connexion annulée' : 'YouTube est connecté'}</h2><p>Tu peux fermer cet onglet et revenir dans Omnis Diffusion.</p></div>`);
      if (u.searchParams.get('state') !== state) return ko(new Error('Réponse inattendue'));
      err ? ko(new Error(err)) : ok(c);
    }).listen(0, '127.0.0.1', () => {
      const redirect = `http://127.0.0.1:${server.address().port}`;
      server.redirect = redirect;
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256', state });
      shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + q);
    });
    setTimeout(() => ko(new Error('Délai dépassé')), 5 * 60 * 1000);
  }).finally(() => setTimeout(() => server && server.close(), 1000));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret || '', redirect_uri: server.redirect, grant_type: 'authorization_code', code_verifier: verifier }) });
  const j = await r.json(); if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || 'Jeton refusé');
  const ch = await channel(j.access_token);
  return { refresh: j.refresh_token, channel: ch };
}
async function access({ clientId, clientSecret, refresh }) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret || '', refresh_token: refresh, grant_type: 'refresh_token' }) });
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || 'Connexion YouTube expirée'), { code: 'auth' }); return j.access_token;
}
async function channel(tok) {
  const r = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: 'Bearer ' + tok } });
  const j = await r.json(); const it = j.items && j.items[0]; return it ? { id: it.id, title: it.snippet.title } : null;
}
/* envoi reprenable : métadonnées, puis le fichier */
async function upload(cred, { data, title, description, tags = [], privacy = 'private', publishAt = null, mime = 'video/mp4' }) {
  const tok = await access(cred), buf = Buffer.from(data);
  const meta = { snippet: { title: String(title).slice(0, 100), description: String(description || '').slice(0, 4900), tags: tags.slice(0, 20), categoryId: '10' }, status: { privacyStatus: publishAt ? 'private' : privacy, selfDeclaredMadeForKids: false } };
  if (publishAt) meta.status.publishAt = new Date(publishAt).toISOString();
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(buf.length), 'X-Upload-Content-Type': mime }, body: JSON.stringify(meta) });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw quota(init.status, j); }
  const loc = init.headers.get('location');
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const put = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': mime, 'Content-Length': String(buf.length) }, body: buf });
      const j = await put.json().catch(() => ({}));
      if (put.ok) return { id: j.id, url: `https://youtu.be/${j.id}` };
      if (put.status < 500) throw quota(put.status, j);
    } catch (e) { if (e.code === 'quota' || e.code === 'api') throw e; }
    await new Promise(r => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw new Error('Envoi interrompu, réessaie plus tard');
}
function quota(status, j) {
  const reason = j && j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason;
  if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') return Object.assign(new Error('Quota YouTube du jour atteint (environ 6 envois par jour avec le quota gratuit)'), { code: 'quota' });
  return Object.assign(new Error((j && j.error && j.error.message) || `Erreur YouTube ${status}`), { code: 'api' });
}
/* commentaires récents de la chaîne, pour que Claude propose des réponses */
async function comments(cred, max = 30) {
  const tok = await access(cred), ch = await channel(tok); if (!ch) return [];
  const r = await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${ch.id}&maxResults=${max}&order=time`, { headers: { Authorization: 'Bearer ' + tok } });
  const j = await r.json(); if (!r.ok) throw quota(r.status, j);
  return (j.items || []).map(t => { const s = t.snippet.topLevelComment.snippet; return { id: t.id, video: t.snippet.videoId, author: s.authorDisplayName, text: s.textOriginal, at: s.publishedAt, replies: t.snippet.totalReplyCount }; });
}
async function reply(cred, { parentId, text }) {
  const tok = await access(cred);
  const r = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ snippet: { parentId, textOriginal: text } }) });
  const j = await r.json(); if (!r.ok) throw quota(r.status, j); return { id: j.id };
}
module.exports = { connect, upload, comments, reply };
