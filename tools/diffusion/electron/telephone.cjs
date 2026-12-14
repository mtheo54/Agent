/* L'appli téléphone d'Omnis Diffusion : une petite page (PWA) servie par le PC, pour tout gérer depuis ton téléphone
   quand tu n'es pas devant l'écran (boulot, lycée) :
   - tes feux verts : ce qui attend ta réponse, avec le script, les prompts des visuels ou la légende ; « Oui », « Sans »,
     « Abandonner » (écrit dans pont/reponses, exactement comme le launcher d'OMNIS) ;
   - les vidéos TikTok prêtes à poster : tu la télécharges, tu copies la légende et les hashtags, tu postes dans l'appli
     TikTok, puis « C'est posté » (avec le lien, OMNIS suit ses chiffres par l'API TikTok) ;
   - les chiffres que l'API TikTok ne donne pas (part regardée) : tu les recopies en 10 s, son juge apprend avec ;
   - une notification sur le téléphone quand une validation attend depuis 30 min (réglable) ou qu'une vidéo est prête.

   Sécurité :
   - appairage : un code à 6 chiffres affiché dans Omnis Diffusion (10 min, 5 essais), échangé contre un jeton de 256 bits ;
     seul son empreinte SHA-256 est gardée sur le PC ; chaque téléphone se retire dans les Réglages ;
   - le jeton voyage dans un cookie HttpOnly SameSite=Strict (ou l'en-tête Authorization) ; toute requête qui modifie
     quelque chose doit être en JSON (pas de formulaire d'un autre site) ;
   - la page ne sert que ses propres fichiers et les vidéos de la conduite (chemins vérifiés), rien d'autre du disque ;
   - pas de TLS ici : à utiliser chez toi en Wi-Fi, ou de partout par Tailscale (réseau privé chiffré entre ton PC et
     ton téléphone) ; « tailscale serve » ajoute le HTTPS, nécessaire pour installer l'appli et recevoir les notifications.
   - notifications Web Push sans contenu (rien de privé ne passe par Google ou Apple) : le téléphone vient lire l'état.
   Node pur (http, crypto) : testé sans Electron (test/telephone.test.cjs). */
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ETAPES = ['script', 'visuels', 'generation', 'montage', 'publication'], REPS = ['ok', 'sans', 'non'];
const safeId = id => /^[\w.-]{1,80}$/.test(String(id || '')) ? String(id) : null;
const slotOk = id => /^[\w.|:-]{1,120}$/.test(String(id || '')) ? String(id) : null;
const b64u = b => Buffer.from(b).toString('base64url');
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
/* services de notification des navigateurs (Chrome/Android, Firefox, Safari/iPhone, Edge) : on n'écrit à aucun autre */
const PUSH_OK = /^(fcm\.googleapis\.com|android\.googleapis\.com|[\w.-]*\.push\.services\.mozilla\.com|[\w.-]*\.push\.apple\.com|[\w.-]*\.notify\.windows\.com)$/;

/* ---------- Web Push (RFC 8030 / 8292) sans contenu : seulement une signature VAPID (ES256) ---------- */
function vapidCles() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const j = publicKey.export({ format: 'jwk' });
  return { publique: b64u(Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')])), privee: privateKey.export({ format: 'jwk' }) };
}
function vapidEntete(endpoint, cles, maintenant = Date.now()) {
  const aud = new URL(endpoint).origin;
  const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), p = b64u(JSON.stringify({ aud, exp: Math.floor(maintenant / 1000) + 12 * 3600, sub: 'mailto:omnis-diffusion@localhost.invalid' }));
  const sig = crypto.sign('sha256', Buffer.from(`${h}.${p}`), { key: crypto.createPrivateKey({ key: cles.privee, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${cles.publique}`;
}

/* o : {
     stockage: { lire() -> objet, ecrire(objet) }   (jetons, abonnements, clés VAPID ; gardés dans les réglages)
     etat() -> { validations: [...], plan: [...], generation: {...} }      (ce que voit le téléphone)
     repondre({ id, etape, rep })          ta réponse à un feu (écrite dans pont/reponses par l'appelant)
     poste({ slot, url })                  la vidéo a été postée à la main
     chiffres({ slot, vues, pctVu, regardeS })
     fichierVideo(slotId) -> chemin ou null (vérifié par l'appelant : seulement les montages de la conduite)
     dossierWeb : web/telephone
     fetch : pour les notifications (injectable) ; log(texte) } */
function creer(o) {
  const st = () => { const s = o.stockage.lire() || {}; s.jetons = s.jetons || []; s.abonnements = s.abonnements || []; return s; };
  const garder = s => o.stockage.ecrire(s);
  let code = null, srv = null; const deja = new Map();  /* notifications déjà envoyées : clé -> date */

  function nouveauCode() { code = { v: String(crypto.randomInt(0, 1e6)).padStart(6, '0'), jusqua: Date.now() + 10 * 60e3, essais: 0 }; return code.v; }
  function telephones() { return st().jetons.map(j => ({ id: j.id, nom: j.nom, cree: j.cree, vu: j.vu || null })); }
  function retirer(id) { const s = st(); s.jetons = s.jetons.filter(j => j.id !== id); s.abonnements = s.abonnements.filter(a => a.tel !== id); garder(s); }

  function jetonDe(req) {
    const a = /^Bearer ([\w-]{20,})$/.exec(req.headers.authorization || '');
    if (a) return a[1];
    const c = /(?:^|;\s*)omnis=([\w-]{20,})/.exec(req.headers.cookie || ''); return c ? c[1] : null;
  }
  function qui(req) {
    const t = jetonDe(req); if (!t) return null;
    const h = sha(t), s = st(), j = s.jetons.find(x => crypto.timingSafeEqual(Buffer.from(x.h, 'hex'), Buffer.from(h, 'hex')));
    if (j && (!j.vu || Date.now() - j.vu > 60e3)) { j.vu = Date.now(); garder(s); }
    return j || null;
  }
  const envoyer = (res, code, corps, entetes = {}) => {
    const b = Buffer.isBuffer(corps) ? corps : Buffer.from(typeof corps === 'string' ? corps : JSON.stringify(corps));
    res.writeHead(code, { 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      ...(typeof corps === 'object' && !Buffer.isBuffer(corps) ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...entetes });
    res.end(b);
  };
  const lireJson = req => new Promise((ok, ko) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return ko(Object.assign(new Error('JSON attendu'), { status: 415 }));
    let n = 0; const morceaux = [];
    req.on('data', d => { n += d.length; if (n > 64e3) { ko(Object.assign(new Error('trop gros'), { status: 413 })); req.destroy(); } else morceaux.push(d); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8') || '{}')); } catch { ko(Object.assign(new Error('JSON illisible'), { status: 400 })); } });
  });

  /* ce que voit le téléphone : rien d'autre que ça ne sort du PC */
  function vue() {
    const e = o.etat() || {}, plan = Array.isArray(e.plan) ? e.plan : [];
    const court = s => ({ slot: s.id, compte: s.compte, plateforme: s.pf === 'yt' ? 'YouTube' : 'TikTok', quand: s.at, titre: s.t, legende: s.legende || '', hashtags: s.hashtags || '', url: s.url || null, etat: s.st, prop: s.prop || null });
    return {
      maj: Date.now(),
      validations: (e.validations || []).map(v => ({ id: v.id, titre: v.titre, etape: v.etape, depuis: v.depuis, details: v.details || {} })),
      aPoster: plan.filter(s => s.pf === 'tt' && s.file && s.st === 'cut').map(s => ({ ...court(s), video: true })),
      programmees: plan.filter(s => s.pf === 'yt' && s.st === 'prog' && new Date(s.at) > Date.now()).map(court).slice(0, 20),
      postees: plan.filter(s => s.st === 'done' || (s.st === 'prog' && new Date(s.at) <= Date.now())).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 15).map(court),
      generation: e.generation || null,
    };
  }

  async function api(req, res, u, tel) {
    const p = u.pathname;
    if (p === '/api/etat' && req.method === 'GET') return envoyer(res, 200, vue());
    if (p === '/api/vapid' && req.method === 'GET') { const s = st(); if (!s.vapid) { s.vapid = vapidCles(); s.abonnements = []; garder(s); }  /* nouvelle clé : les anciens abonnements ne marchent plus avec elle */ return envoyer(res, 200, { cle: s.vapid.publique }); }
    if (p.startsWith('/api/video/') && req.method === 'GET') return video(req, res, decodeURIComponent(p.slice(11)));
    if (req.method !== 'POST') return envoyer(res, 405, { erreur: 'méthode' });
    const b = await lireJson(req);
    if (p === '/api/repondre') {
      const id = safeId(b.id), etape = ETAPES.includes(b.etape) ? b.etape : null, rep = REPS.includes(b.rep) ? b.rep : null;
      if (!id || !etape || !rep || (rep === 'sans' && !['visuels', 'generation'].includes(etape))) return envoyer(res, 400, { erreur: 'réponse invalide' });
      const attend = (o.etat().validations || []).some(v => v.id === id && v.etape === etape);
      if (!attend) return envoyer(res, 409, { erreur: 'cette étape n\'attend plus ta réponse' });
      await o.repondre({ id, etape, rep, par: tel.nom }); return envoyer(res, 200, { ok: true });
    }
    if (p === '/api/poste') {
      const slot = slotOk(b.slot), url = String(b.url || '').trim();
      if (!slot) return envoyer(res, 400, { erreur: 'vidéo inconnue' });
      if (url && !/^https:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\/[\w@./?=&%-]{1,300}$/.test(url)) return envoyer(res, 400, { erreur: 'ce n\'est pas un lien TikTok' });
      if (!vue().aPoster.some(s => s.slot === slot)) return envoyer(res, 409, { erreur: 'cette vidéo n\'attend plus d\'être postée' });
      await o.poste({ slot, url: url || null }); return envoyer(res, 200, { ok: true });
    }
    if (p === '/api/chiffres') {
      const slot = slotOk(b.slot), n = (v, max) => v === '' || v == null ? undefined : Number.isFinite(+v) && +v >= 0 && +v <= max ? +v : NaN;
      const c = { vues: n(b.vues, 1e10), pctVu: n(b.pctVu, 100), regardeS: n(b.regardeS, 600), pctEntier: n(b.pctEntier, 100) };
      if (!slot || Object.values(c).some(Number.isNaN) || Object.values(c).every(v => v === undefined)) return envoyer(res, 400, { erreur: 'chiffres invalides' });
      await o.chiffres({ slot, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) }); return envoyer(res, 200, { ok: true });
    }
    if (p === '/api/abonner') {
      const a = b.abonnement || {}, ep = String(a.endpoint || '');
      let hote = ''; try { const x = new URL(ep); hote = x.protocol === 'https:' ? x.hostname : ''; } catch { }
      if (!PUSH_OK.test(hote) || !a.keys || !a.keys.p256dh) return envoyer(res, 400, { erreur: 'abonnement refusé' });
      const s = st(); s.abonnements = s.abonnements.filter(x => x.endpoint !== ep && x.tel !== tel.id).concat({ endpoint: ep, tel: tel.id, le: Date.now() }).slice(-10); garder(s);
      return envoyer(res, 200, { ok: true });
    }
    if (p === '/api/oublier') { retirer(tel.id); return envoyer(res, 200, { ok: true }, { 'Set-Cookie': 'omnis=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict' }); }
    return envoyer(res, 404, { erreur: 'inconnu' });
  }

  /* la vidéo, par morceaux (le lecteur du téléphone et le téléchargement demandent des plages) */
  function video(req, res, slot) {
    const f = slotOk(slot) && o.fichierVideo(slot);
    if (!f || !fs.existsSync(f)) return envoyer(res, 404, { erreur: 'vidéo introuvable' });
    const taille = fs.statSync(f).size, nom = path.basename(f).replace(/[^\w .()-]+/g, '_');
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const base = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      ...(u => u.searchParams.get('dl') ? { 'Content-Disposition': `attachment; filename="${nom}"` } : {})(new URL(req.url, 'http://x')) };
    if (m && (m[1] || m[2])) {
      let a = m[1] ? +m[1] : Math.max(0, taille - +m[2]), z = m[1] && m[2] ? Math.min(+m[2], taille - 1) : taille - 1;
      if (a >= taille || a > z) { res.writeHead(416, { 'Content-Range': `bytes */${taille}` }); return res.end(); }
      res.writeHead(206, { ...base, 'Content-Range': `bytes ${a}-${z}/${taille}`, 'Content-Length': z - a + 1 });
      return fs.createReadStream(f, { start: a, end: z }).pipe(res);
    }
    res.writeHead(200, { ...base, 'Content-Length': taille });
    fs.createReadStream(f).pipe(res);
  }

  function statique(req, res, u) {
    const nom = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    if (!/^[\w-]+\.(html|js|css|webmanifest|svg|png)$/.test(nom)) return envoyer(res, 404, 'introuvable');
    const f = path.join(o.dossierWeb, nom); if (!fs.existsSync(f)) return envoyer(res, 404, 'introuvable');
    envoyer(res, 200, fs.readFileSync(f), { 'Content-Type': MIME[path.extname(nom)], 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'X-Frame-Options': 'DENY',
      ...(nom === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) });
  }

  async function gerer(req, res) {
    const u = new URL(req.url, 'http://x');
    try {
      if (u.pathname === '/api/appairer' && req.method === 'POST') {
        const b = await lireJson(req);
        if (!code || Date.now() > code.jusqua || code.essais >= 5) { code = null; return envoyer(res, 403, { erreur: 'pas de code en cours : affiche-en un dans Omnis Diffusion (Réglages → Téléphone)' }); }
        if (String(b.code || '') !== code.v) { code.essais++; return envoyer(res, 403, { erreur: `code faux (${5 - code.essais} essai${5 - code.essais > 1 ? 's' : ''} restant${5 - code.essais > 1 ? 's' : ''})` }); }
        code = null;
        const t = b64u(crypto.randomBytes(32)), s = st(), j = { id: b64u(crypto.randomBytes(6)), h: sha(t), nom: String(b.nom || 'Téléphone').replace(/[^\p{L}\p{N} '._-]/gu, '').slice(0, 40) || 'Téléphone', cree: Date.now() };
        s.jetons = s.jetons.concat(j).slice(-5); garder(s); o.log && o.log(`Téléphone appairé : ${j.nom}`);
        return envoyer(res, 200, { ok: true, nom: j.nom, jeton: t }, { 'Set-Cookie': `omnis=${t}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict` });
      }
      if (u.pathname.startsWith('/api/')) {
        const tel = qui(req); if (!tel) return envoyer(res, 401, { erreur: 'téléphone pas appairé' });
        return await api(req, res, u, tel);
      }
      if (req.method !== 'GET') return envoyer(res, 405, 'méthode');
      return statique(req, res, u);
    } catch (e) { return envoyer(res, e.status || 500, { erreur: e.status ? e.message : 'erreur du PC' }); }
  }

  /* une notification à chaque téléphone abonné (sans contenu : il vient lire l'état) ; cle évite de répéter la même */
  const essais = new Map();
  async function notifier(cle) {
    if (cle) { if (deja.has(cle)) return 0; deja.set(cle, Date.now()); if (deja.size > 500) deja.delete(deja.keys().next().value); }
    const s = st(); if (!s.vapid || !s.abonnements.length) return 0;
    const f = o.fetch || fetch; let n = 0, change = false;
    for (const a of [...s.abonnements]) {
      try {
        const r = await f(a.endpoint, { method: 'POST', headers: { TTL: '3600', Urgency: 'high', 'Content-Length': '0', Authorization: vapidEntete(a.endpoint, s.vapid) } });
        if (r.status === 404 || r.status === 410) { s.abonnements = s.abonnements.filter(x => x !== a); change = true; } else if (r.status < 300) n++;
        else o.log && o.log(`notification téléphone refusée (${r.status})${r.status === 403 ? ' : clé changée ? réactive les notifications sur le téléphone' : ''}`);
      } catch (e) { o.log && o.log('notification téléphone : ' + (e.message || e)); }
    }
    if (change) garder(s);
    return n;
  }
  /* toutes les minutes : une validation qui attend depuis plus de delaiMin, une vidéo prête à poster */
  async function surveiller(delaiMin = 30, maintenant = Date.now()) {
    const v = vue(), cles = [];
    for (const x of v.validations) if (x.depuis && maintenant / 1000 - x.depuis >= delaiMin * 60) cles.push(`val:${x.id}:${x.etape}`);
    for (const x of v.aPoster) cles.push(`poster:${x.slot}`);
    const nouvelles = cles.filter(k => !deja.has(k));
    if (!nouvelles.length) return 0;
    const s = st(), marquer = () => nouvelles.forEach(k => { deja.set(k, maintenant); essais.delete(k); });
    /* sans abonnement, rien à renvoyer (la page ouverte se met à jour seule) ; un envoi raté est retenté à la minute suivante, 5 fois au plus */
    if (!s.vapid || !s.abonnements.length) { marquer(); return 0; }
    const n = await notifier(null);
    if (n > 0) marquer();
    else nouvelles.forEach(k => { const e = (essais.get(k) || 0) + 1; if (e >= 5) { deja.set(k, maintenant); essais.delete(k); } else essais.set(k, e); });
    return n;
  }

  function demarrer(port = 8787, hote = '0.0.0.0') {
    return new Promise((ok, ko) => {
      if (srv) return ok(srv.address().port);
      srv = http.createServer((q, r) => { gerer(q, r); });
      srv.on('error', e => { srv = null; ko(e); });
      srv.listen(port, hote, () => ok(srv.address().port));
    });
  }
  function arreter() { return new Promise(ok => { if (!srv) return ok(); srv.close(() => ok()); srv.closeAllConnections && srv.closeAllConnections(); srv = null; }); }

  return { demarrer, arreter, nouveauCode, telephones, retirer, notifier, surveiller, vue, enMarche: () => !!srv };
}

module.exports = { creer, vapidCles, vapidEntete, PUSH_OK };
