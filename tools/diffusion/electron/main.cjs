/* Omnis Diffusion — application Windows (Electron).
   Le processus principal sert l'interface (web/), lit et écrit les fichiers, garde la clé API chiffrée,
   appelle Claude et surveille le dossier des captures brutes. */
const { app, BrowserWindow, Menu, ipcMain, dialog, protocol, net, safeStorage, Notification, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const TELEPHONE = require('./telephone.cjs');

const WEB = path.join(__dirname, '..', 'web');
const SET = () => path.join(app.getPath('userData'), 'reglages.json');
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MODEL = 'claude-opus-5-5';
/* prix par million de jetons (entrée, sortie), pour estimer ce que coûte Claude ; à revérifier sur la page des prix d'Anthropic */
const PRIX = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10] };
const modele = () => { const m = readSet().modele; return PRIX[m] ? m : MODEL; };
/* coût estimé du mois en cours (les recherches web sont comptées à part : elles sont facturées en plus des jetons) */
function compter(m, u) {
  if (!u) return; const s = readSet(), mois = new Date().toISOString().slice(0, 7), [pi, po] = PRIX[m] || PRIX[MODEL];
  const c = s.cout && s.cout.mois === mois ? s.cout : { mois, usd: 0, appels: 0, recherches: 0 };
  const entree = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.05;
  c.usd += (entree * pi + (u.output_tokens || 0) * po) / 1e6; c.appels++; c.recherches += (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  s.cout = c; writeSet(s);
}
const YT = require('./youtube.cjs');
const TT = require('./tiktok.cjs');
const ARBRE = require('./arbre.cjs');
const PONT = require('./pont.cjs');
const INTERNET = require('./internet.cjs');
const TOURNAGE = require('./tournage.cjs');
const GEMINI = require('./gemini.cjs');
const VEO = require('./veo.cjs');

/* ---------- Gemini (Nano Banana) : clé chiffrée, budget du mois ---------- */
const moisNow = () => new Date().toISOString().slice(0, 7);
/* ---------- visuels trouvés sur Internet (Openverse CC0 sans clé ; Pexels avec une clé gratuite, chiffrée) ---------- */
function pexelsKey() {
  const k = (readSet().internet || {}).pexels;
  if (k && safeStorage.isEncryptionAvailable()) { try { return dec(k); } catch { } }
  return process.env.PEXELS_API_KEY || '';
}
let NET = null;
const internet = () => NET || (NET = INTERNET.creer({ dossier: () => PONT.dir(), pexelsCle: pexelsKey, log: t => console.log(t) }));
function geminiKey() {
  const g = readSet().gemini || {};
  if (g.key && safeStorage.isEncryptionAvailable()) { try { return { key: dec(g.key), src: 'chiffrée sur ce PC' }; } catch { } }
  if (process.env.GEMINI_API_KEY) return { key: process.env.GEMINI_API_KEY, src: 'variable GEMINI_API_KEY' };
  return { key: null, src: null };
}
function geminiCfg() {
  const g = readSet().gemini || {}, c = g.cout && g.cout.mois === moisNow() ? g.cout : { mois: moisNow(), usd: 0, images: 0 };
  const budget = Number.isFinite(+g.budget) ? Math.max(0, Math.min(200, +g.budget)) : 5;
  return { on: g.on !== false, modele: g.modele || 'auto', budget, parVideo: Math.max(1, Math.min(8, +g.parVideo || 4)), cout: c };
}
/* prêt : clé, activé, budget restant */
function geminiEtat() {
  const k = geminiKey(), g = geminiCfg();
  if (!k.key) return { ok: false, raison: 'pas de clé API Gemini' };
  if (!g.on) return { ok: false, raison: 'images Gemini coupées dans les réglages' };
  if (g.budget - g.cout.usd <= GEMINI.PRIX_IMAGE) return { ok: false, raison: `budget Gemini du mois atteint (${g.budget} $)` };
  return { ok: true, parVideo: g.parVideo, reste: g.budget - g.cout.usd };
}

/* ---------- Veo : clips vidéo, par ton abonnement dans Chrome (tools/veo/omnis_veo.py) ou par l'API ---------- */
function veoCfg() {
  const v = readSet().veo || {}, c = v.cout && v.cout.mois === moisNow() ? v.cout : { mois: moisNow(), usd: 0, clips: 0 };
  return { on: v.on !== false, mode: v.mode === 'api' ? 'api' : 'chrome', qualite: ['lite', 'fast', 'standard'].includes(v.qualite) ? v.qualite : 'fast',
    budget: Number.isFinite(+v.budget) ? Math.max(0, Math.min(500, +v.budget)) : 10, parVideo: Math.max(1, Math.min(3, +v.parVideo || 1)),
    attenteH: Math.max(1, Math.min(48, +v.attenteH || 6)), cout: c };
}
function veoEtat() {
  const v = veoCfg();
  if (!v.on) return { ok: false, raison: 'clips Veo coupés dans les réglages' };
  if (v.mode === 'chrome') {
    /* le programme Chrome écrit vivant.json toutes les minutes : sans lui depuis 15 min, on ne demande rien (la vidéo n'attend pas) */
    const w = PONT.veoVivant(), age = w ? Date.now() / 1000 - w.le : Infinity;
    if (age > 900) return { ok: false, raison: 'programme Veo (Chrome) pas lancé' };
    if (w.connecte === false) return { ok: false, raison: 'Chrome du programme Veo pas connecté à Gemini' };
    return { ok: true, mode: 'chrome', parVideo: v.parVideo, attenteH: v.attenteH, restantsJour: w.restants, dureeMax: 10 };  /* abonnement Google AI Pro : 10 s au plus dans l'appli Gemini (15 s en Ultra) */
  }
  if (!geminiKey().key) return { ok: false, raison: 'pas de clé API Gemini (mode API)' };
  const prix = VEO.prixClip(v.qualite, VEO.DUREE_MIN);
  if (v.budget - v.cout.usd < prix) return { ok: false, raison: `budget vidéo du mois atteint (${v.budget} $)` };
  return { ok: true, mode: 'api', parVideo: v.parVideo, attenteH: v.attenteH, reste: v.budget - v.cout.usd, dureeMax: VEO.DUREE_MAX };
}
/* le pont dit à OMNIS ce qui marche (sans la clé) : sans ça, son arbre ne savait pas qu'il peut chercher ses visuels sur Internet */
function capacitesPont() { try { PONT.capacites({ gemini: geminiEtat().ok, veo: veoEtat().ok, internet: true, videosInternet: !!pexelsKey() }); } catch (e) { console.warn('capacites', e.message); } }
/* mode API : le clip est fait en tâche de fond, le résultat écrit dans le pont comme le ferait le programme Chrome */
const veoJobs = new Set();
function veoApi(d) {
  const k = d.id + '__' + d.nom; if (veoJobs.has(k)) return; veoJobs.add(k);
  (async () => {
    try {
      const e = veoEtat(); if (!e.ok || e.mode !== 'api') throw Object.assign(new Error(e.raison || 'mode Chrome'), { code: /budget/.test(e.raison || '') ? 'budget' : 'no_key' });
      const v = veoCfg(), r = await VEO.clip({ key: geminiKey().key, prompt: d.prompt, secondes: d.duree || VEO.DUREE, qualite: v.qualite, budget: { max: v.budget, reste: e.reste } });
      const s = readSet(); s.veo = s.veo || {}; const c = veoCfg().cout; c.usd += r.usd; c.clips++; s.veo.cout = c; writeSet(s);
      PONT.veoFait(d.id, d.nom, { prompt: d.prompt, fichier: PONT.veoClip(d.id, d.nom, r.mp4), modele: r.modele, usd: r.usd, par: 'api' });
    } catch (e) { PONT.veoFait(d.id, d.nom, { prompt: d.prompt, erreur: e.message, code: e.code || 'api', par: 'api' }); }
    finally { veoJobs.delete(k); }
  })();
}

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

/* ---------- réglages (la clé est chiffrée par Windows via safeStorage) ---------- */
function readSet() { try { return JSON.parse(fs.readFileSync(SET(), 'utf8')); } catch { return {}; } }
const enc = v => safeStorage.encryptString(v).toString('base64'), dec = v => safeStorage.decryptString(Buffer.from(v, 'base64'));
function writeSet(s) { fs.mkdirSync(path.dirname(SET()), { recursive: true }); fs.writeFileSync(SET(), JSON.stringify(s, null, 1)); }
function apiKey() {
  const s = readSet();
  if (s.key && safeStorage.isEncryptionAvailable()) { try { return { key: safeStorage.decryptString(Buffer.from(s.key, 'base64')), src: 'chiffrée sur ce PC' }; } catch { } }
  if (process.env.ANTHROPIC_API_KEY) return { key: process.env.ANTHROPIC_API_KEY, src: 'variable ANTHROPIC_API_KEY' };
  return { key: null, src: null };
}

/* ---------- Claude ---------- */
let Anthropic = null;
function client() {
  if (!Anthropic) { const m = require('@anthropic-ai/sdk'); Anthropic = m.default || m.Anthropic || m; }
  const { key } = apiKey();
  /* sans clé enregistrée, le client lit la connexion « ant auth login » si elle existe */
  return key ? new Anthropic({ apiKey: key }) : new Anthropic();
}
/* Vérification des faits sur le web (recherche côté Anthropic), en texte libre : la réponse structurée vient ensuite,
   dans un second appel (les citations de la recherche ne se combinent pas avec une sortie JSON imposée). */
async function research(c, prompt) {
  const messages = [{ role: 'user', content: prompt }];
  for (let i = 0; i < 4; i++) {
    const m = modele(), msg = await c.messages.stream({ model: m, max_tokens: 6000, messages, tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }], output_config: { effort: 'medium' } }).finalMessage();
    compter(m, msg.usage);
    if (msg.stop_reason !== 'pause_turn') return msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
    messages.push({ role: 'assistant', content: msg.content }); /* la recherche a été mise en pause : on la laisse reprendre */
  }
  return '';
}
async function askClaude({ prompt, images = [], schema = null, web = null }) {
  let c; try { c = client(); } catch (e) { return { error: 'Aucune clé API Claude', code: 'no_key' }; }
  const content = [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }];
  try {
    if (web) { const notes = await research(c, web).catch(e => { console.warn('recherche web', e.message); return ''; }); content[content.length - 1].text += `\n\n[Vérifications faites sur le web]\n${notes || 'aucune (recherche indisponible) : signale ce qui n\'a pas pu être vérifié.'}`; }
    const params = { model: modele(), max_tokens: 16000, messages: [{ role: 'user', content }], output_config: { effort: 'medium' } };
    if (schema) params.output_config.format = { type: 'json_schema', schema };
    const msg = await c.messages.stream(params).finalMessage();
    compter(params.model, msg.usage);
    if (msg.stop_reason === 'refusal') return { error: 'Claude a refusé cette demande', code: 'refusal' };
    const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
    if (!schema) return { text };
    try { return { plan: JSON.parse(text) }; } catch { return { error: 'Réponse illisible', code: 'parse' }; }
  } catch (e) {
    const st = e && e.status;
    if (!st && /authentication|api.?key|credentials/i.test(String(e && e.message))) return { error: 'Aucune clé API Claude', code: 'no_key' };
    return { error: st === 401 ? 'Clé API refusée' : st === 429 ? 'Trop de demandes' : st === 529 ? 'Claude est surchargé' : (e && e.message) || String(e), code: st === 401 ? 'no_key' : st === 429 ? 'rate_limited' : 'api' };
  }
}

/* ---------- dossier surveillé ---------- */
let watcher = null; const seen = new Set();
function startWatch(win) {
  if (watcher) { watcher.close(); watcher = null; }
  const s = readSet(); if (!s.watch || !s.auto || !fs.existsSync(s.watch)) return;
  (s.done || []).forEach(f => seen.add(f));
  fs.readdirSync(s.watch).forEach(f => { if (VIDEO.test(f)) seen.add(f); }); /* seules les nouvelles captures sont montées */
  watcher = fs.watch(s.watch, (ev, f) => {
    if (!f || !VIDEO.test(f) || seen.has(f)) return; const full = path.join(s.watch, f);
    /* attendre que l'enregistrement soit terminé (taille stable pendant 3 s) */
    let last = -1, stable = 0;
    const poll = setInterval(() => {
      let size; try { size = fs.statSync(full).size; } catch { clearInterval(poll); return; }
      if (size === last && size > 0) { if (++stable >= 3) { clearInterval(poll); if (seen.has(f)) return; seen.add(f); const cur = readSet(); cur.done = [...(cur.done || []), f].slice(-500); writeSet(cur); win.webContents.send('capture', { path: full, name: f, data: fs.readFileSync(full).buffer }); } }
      else { stable = 0; last = size; }
    }, 1000);
  });
}
/* captures brutes du dossier surveillé, pour préparer les vidéos à l'avance */
function listCaptures() { const s = readSet(); if (!s.watch || !fs.existsSync(s.watch)) return []; return fs.readdirSync(s.watch).filter(f => VIDEO.test(f)).map(f => { const p = path.join(s.watch, f), st = fs.statSync(p); return { name: f, path: p, size: st.size, at: st.mtimeMs }; }).sort((a, b) => b.at - a.at); }
const ACCS = ['abrasion', 'omnis', 'perso'];
/* ancienne connexion unique → compte ABRASION (les pubs des plugins) */
function migrateYt(s) { const y = s.yt; if (y && y.refresh) { y.accounts = y.accounts || {}; if (!y.accounts.abrasion) y.accounts.abrasion = { refresh: y.refresh, channel: y.channel || null }; delete y.refresh; delete y.channel; } return s; }
function ttPublic(s) { const t = s.tt || {}, acc = t.accounts || {}; return { clientKey: t.clientKey || '', hasSecret: !!t.secret, auto: t.auto !== false, mode: t.mode === 'direct' ? 'direct' : 'brouillon', privacy: t.privacy || '', accounts: Object.fromEntries(ACCS.map(a => [a, acc[a] && acc[a].refresh ? acc[a].user || { title: 'compte connecté' } : null])) }; }
function exportDir() { const s = readSet(); const d = s.watch ? path.join(s.watch, 'Montages') : path.join(app.getPath('videos'), 'Omnis Diffusion'); fs.mkdirSync(d, { recursive: true }); return d; }
const toAB = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

/* ---------- fenêtre ---------- */
/* ---------- appli téléphone (electron/telephone.cjs) ----------
   Réglages dans reglages.json, bloc « tel » : on, port, delaiMin, téléphones appairés (empreintes des jetons), abonnements
   aux notifications ; la clé privée des notifications est chiffrée par Windows comme les autres secrets. */
const telCfg = () => { const t = readSet().tel || {}; return { on: !!t.on, port: Math.max(1024, Math.min(65535, +t.port || 8787)), delaiMin: Math.max(5, Math.min(240, +t.delaiMin || 30)) }; };
/* sans chiffrement Windows, la clé privée reste en mémoire (jamais en clair sur le disque) : avant, elle était perdue à chaque lecture
   et une nouvelle clé était faite à chaque appel, donc aucune notification ne passait */
let telVapidMemoire = null;
const telStockage = {
  lire() { const t = { ...(readSet().tel || {}) }; if (t.vapidChiffre && safeStorage.isEncryptionAvailable()) { try { t.vapid = JSON.parse(dec(t.vapidChiffre)); } catch { } } if (!t.vapid && telVapidMemoire) t.vapid = telVapidMemoire; delete t.vapidChiffre; return t; },
  ecrire(t) { const s = readSet(), o = { ...(s.tel || {}), jetons: t.jetons || [], abonnements: t.abonnements || [] };
    if (t.vapid && safeStorage.isEncryptionAvailable()) o.vapidChiffre = enc(JSON.stringify(t.vapid)); else if (t.vapid) telVapidMemoire = t.vapid;
    s.tel = o; writeSet(s); },
};
/* la conduite telle que la page l'a envoyée (créneaux, fichiers des montages, légendes) : gardée pour répondre au téléphone même avant que la page ne s'ouvre */
const TEL_PLAN = () => path.join(app.getPath('userData'), 'telephone-plan.json');
let telPlan = null;
const telPlanLu = () => { if (telPlan) return telPlan; try { telPlan = JSON.parse(fs.readFileSync(TEL_PLAN(), 'utf8')); } catch { telPlan = []; } return telPlan; };
/* les adresses où le téléphone peut joindre ce PC : Wi-Fi de la maison, et Tailscale (100.x) pour le reste du monde */
const telAdresses = port => Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => ({ url: `http://${a.address}:${port}`, tailscale: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) }));
function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 1100, minHeight: 700, backgroundColor: '#111214', title: 'Omnis Diffusion', show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: false, nodeIntegration: false, backgroundThrottling: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadURL('app://omnis/index.html#montage');
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  const send = a => () => win.webContents.send('menu', a);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Fichier', submenu: [{ label: 'Ouvrir un projet…', accelerator: 'CmdOrCtrl+O', click: send('open') }, { label: 'Enregistrer le projet', accelerator: 'CmdOrCtrl+S', click: send('save') }, { type: 'separator' }, { label: 'Exporter la vidéo…', accelerator: 'CmdOrCtrl+E', click: send('export') }, { type: 'separator' }, { label: 'Réglages…', accelerator: 'CmdOrCtrl+,', click: send('settings') }, { label: 'Ouvrir le dossier des montages', click: () => shell.openPath(exportDir()) }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] },
    { label: 'Édition', submenu: [{ label: 'Annuler', accelerator: 'CmdOrCtrl+Z', click: send('undo') }, { label: 'Rétablir', accelerator: 'CmdOrCtrl+Y', click: send('redo') }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
    { label: 'Affichage', submenu: [{ role: 'reload', label: 'Recharger' }, { role: 'toggleDevTools', label: 'Outils de développement' }, { type: 'separator' }, { role: 'resetZoom', label: 'Taille réelle' }, { role: 'zoomIn', label: 'Zoom avant' }, { role: 'zoomOut', label: 'Zoom arrière' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Plein écran' }] }
  ]));
  win.webContents.on('did-finish-load', () => startWatch(win));
  return win;
}

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const p = decodeURIComponent(new URL(req.url).pathname), f = path.normalize(path.join(WEB, p));
    if (!f.startsWith(WEB)) return new Response('interdit', { status: 403 });
    return net.fetch(pathToFileURL(f).toString());
  });
  const win = createWindow();

  ipcMain.handle('claude', (_e, req) => askClaude(req));
  ipcMain.handle('readFile', (_e, p) => toAB(fs.readFileSync(p)));
  ipcMain.handle('saveFile', async (_e, { name, data }) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(exportDir(), name), filters: [{ name: 'Vidéo', extensions: [path.extname(name).slice(1) || 'mp4'] }] });
    if (r.canceled || !r.filePath) return null; fs.writeFileSync(r.filePath, Buffer.from(data)); return r.filePath;
  });
  ipcMain.handle('saveExport', (_e, { name, data }) => { let f = path.join(exportDir(), name), i = 2; while (fs.existsSync(f)) f = path.join(exportDir(), name.replace(/(\.\w+)$/, ` (${i++})$1`)); fs.writeFileSync(f, Buffer.from(data)); return f; });
  ipcMain.handle('saveProject', async (_e, { name, json }) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: (name || 'montage').replace(/[\\/:*?"<>|]+/g, '') + '.omnis', filters: [{ name: 'Projet Omnis Diffusion', extensions: ['omnis'] }] });
    if (r.canceled || !r.filePath) return null; fs.writeFileSync(r.filePath, json); return r.filePath;
  });
  ipcMain.handle('openProject', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Projet Omnis Diffusion', extensions: ['omnis'] }] });
    if (r.canceled || !r.filePaths[0]) return null; const json = fs.readFileSync(r.filePaths[0], 'utf8'), p = JSON.parse(json), files = {};
    for (const m of p.media || []) if (m.path && fs.existsSync(m.path)) files[m.id] = toAB(fs.readFileSync(m.path));
    return { json, files };
  });
  ipcMain.handle('pickFolder', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  ipcMain.handle('getSettings', () => { const s = migrateYt(readSet()), k = apiKey(), y = s.yt || {}, acc = y.accounts || {}; return { hasKey: !!k.key, keySource: k.src, watch: s.watch || null, auto: !!s.auto, prep: s.prep !== false, ahead: Math.max(2, s.ahead || 2), login: app.getLoginItemSettings().openAtLogin, yt: { clientId: y.clientId || '', hasSecret: !!y.secret, accounts: Object.fromEntries(ACCS.map(a => [a, acc[a] && acc[a].refresh ? acc[a].channel || { title: 'chaîne connectée' } : null])), privacy: y.privacy || 'private', auto: !!y.auto }, tt: ttPublic(s), pont: PONT.dir(), modele: modele(), cout: s.cout && s.cout.mois === new Date().toISOString().slice(0, 7) ? s.cout : null, tournage: { apps: s.tournageApps || [], midi: s.midiPort || '' }, validation: readSet().validation !== false, internet: { hasPexels: !!pexelsKey() }, gemini: (() => { const g = geminiCfg(), k = geminiKey(); return { hasKey: !!k.key, keySource: k.src, on: g.on, modele: g.modele, budget: g.budget, parVideo: g.parVideo, cout: g.cout }; })(), veo: (() => { const v = veoCfg(), w = PONT.veoVivant(); return { ...v, vivant: w ? { le: w.le, connecte: w.connecte, restants: w.restants } : null }; })() }; });
  ipcMain.handle('setSettings', (_e, { key, watch, auto, yt, tt, prep, ahead, login, modele: mo, tournage, gemini, veo, validation, internet: inet }) => {
    const s = migrateYt(readSet());
    if (mo !== undefined && PRIX[mo]) s.modele = mo;
    if (tournage) { s.tournageApps = (tournage.apps || []).map(String).filter(Boolean).slice(0, 30); s.midiPort = String(tournage.midi || '').slice(0, 60); }
    if (prep !== undefined) s.prep = !!prep; if (ahead !== undefined) s.ahead = Math.max(2, Math.min(14, +ahead || 2));
    if (login !== undefined) app.setLoginItemSettings({ openAtLogin: !!login });
    if (key) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement indisponible sur ce PC'); s.key = enc(key); }
    if (inet) {
      s.internet = s.internet || {};
      if (inet.pexels) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement indisponible sur ce PC'); if (!/^[\w-]{20,120}$/.test(String(inet.pexels).trim())) throw new Error('clé Pexels invalide'); s.internet.pexels = enc(String(inet.pexels).trim()); }
      if (inet.effacer) delete s.internet.pexels;
    }
    if (gemini) {
      s.gemini = s.gemini || {};
      if (gemini.key) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement indisponible sur ce PC'); s.gemini.key = enc(gemini.key); }
      if (gemini.effacer) delete s.gemini.key;
      if (gemini.on !== undefined) s.gemini.on = !!gemini.on;
      if (gemini.budget !== undefined && Number.isFinite(+gemini.budget)) s.gemini.budget = Math.max(0, Math.min(200, +gemini.budget));
      if (gemini.parVideo !== undefined) s.gemini.parVideo = Math.max(1, Math.min(8, +gemini.parVideo || 4));
      if (gemini.modele !== undefined) s.gemini.modele = /^[\w.-]{1,60}$/.test(gemini.modele) ? gemini.modele : 'auto';
    }
    if (validation !== undefined) s.validation = !!validation;
    if (veo) {
      s.veo = s.veo || {};
      if (veo.on !== undefined) s.veo.on = !!veo.on;
      if (veo.mode !== undefined) s.veo.mode = veo.mode === 'api' ? 'api' : 'chrome';
      if (veo.qualite !== undefined) s.veo.qualite = ['lite', 'fast', 'standard'].includes(veo.qualite) ? veo.qualite : 'fast';
      if (veo.budget !== undefined && Number.isFinite(+veo.budget)) s.veo.budget = Math.max(0, Math.min(500, +veo.budget));
      if (veo.parVideo !== undefined) s.veo.parVideo = Math.max(1, Math.min(3, +veo.parVideo || 1));
      if (veo.attenteH !== undefined) s.veo.attenteH = Math.max(1, Math.min(48, +veo.attenteH || 6));
    }
    s.watch = watch; s.auto = !!auto;
    if (yt) { s.yt = s.yt || {}; if (yt.clientId !== undefined && yt.clientId !== s.yt.clientId) { s.yt.clientId = yt.clientId; delete s.yt.accounts; } if (yt.secret) s.yt.secret = enc(yt.secret); s.yt.privacy = yt.privacy || 'private'; s.yt.auto = !!yt.auto; }
    if (tt) { s.tt = s.tt || {}; if (tt.clientKey !== undefined && tt.clientKey !== s.tt.clientKey) { s.tt.clientKey = tt.clientKey; delete s.tt.accounts; } if (tt.secret) s.tt.secret = enc(tt.secret); if (tt.auto !== undefined) s.tt.auto = !!tt.auto; if (tt.mode !== undefined) s.tt.mode = tt.mode === 'direct' ? 'direct' : 'brouillon'; if (tt.privacy !== undefined) s.tt.privacy = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'].includes(tt.privacy) ? tt.privacy : ''; }
    writeSet(s); startWatch(win); capacitesPont(); return true;
  });
  /* YouTube : les secrets restent chiffrés dans les réglages, la page ne les voit jamais */
  const NAMES = { abrasion: 'ABRASION', omnis: 'OMNIS', perso: 'perso' };
  const ytCred = acc => { const y = migrateYt(readSet()).yt || {}, a = (y.accounts || {})[acc || 'abrasion']; if (!y.clientId || !a || !a.refresh) throw Object.assign(new Error(`La chaîne YouTube du compte ${NAMES[acc] || acc} n'est pas connectée`), { code: 'auth' }); return { clientId: y.clientId, clientSecret: y.secret ? dec(y.secret) : '', refresh: dec(a.refresh) }; };
  const wrap = f => async (_e, a) => { try { return { ok: await f(a) }; } catch (e) { return { error: e.message || String(e), code: e.code || 'api' }; } };
  ipcMain.handle('ytConnect', wrap(async acc => { if (!ACCS.includes(acc)) throw new Error('Compte inconnu'); const s = migrateYt(readSet()), y = s.yt || {}; if (!y.clientId) throw new Error('Renseigne d\'abord l\'identifiant client OAuth'); const r = await YT.connect({ clientId: y.clientId, clientSecret: y.secret ? dec(y.secret) : '' });
    const other = Object.entries(y.accounts || {}).find(([k, v]) => k !== acc && v.channel && r.channel && v.channel.id === r.channel.id); if (other) throw new Error(`Cette chaîne est déjà reliée au compte ${NAMES[other[0]]} : choisis une autre chaîne Google`);
    y.accounts = y.accounts || {}; y.accounts[acc] = { refresh: enc(r.refresh), channel: r.channel }; s.yt = y; writeSet(s); return r.channel; }));
  ipcMain.handle('ytDisconnect', wrap(async acc => { const s = migrateYt(readSet()); if (s.yt && s.yt.accounts) delete s.yt.accounts[acc]; writeSet(s); return true; }));
  ipcMain.handle('ytUpload', wrap(async o => { const y = readSet().yt || {}; return YT.upload(ytCred(o.acc), { privacy: y.privacy || 'private', ...o }); }));
  ipcMain.handle('ytComments', wrap(acc => YT.comments(ytCred(acc))));
  ipcMain.handle('ytReply', wrap(o => YT.reply(ytCred(o.acc), o)));
  ipcMain.handle('ytStats', wrap(acc => YT.stats(ytCred(acc))));
  ipcMain.handle('ytUpdate', wrap(o => YT.update(ytCred(o.acc), o)));
  /* TikTok : brouillons et chiffres ; le jeton de rafraîchissement change à chaque usage, il est réenregistré chiffré */
  const ttCred = acc => { const t = readSet().tt || {}, a = (t.accounts || {})[acc || 'omnis']; if (!t.clientKey || !a || !a.refresh) throw Object.assign(new Error(`Le compte TikTok ${NAMES[acc] || acc} n'est pas connecté`), { code: 'auth' });
    return { clientKey: t.clientKey, clientSecret: t.secret ? dec(t.secret) : '', refresh: dec(a.refresh), onRefresh: r => { const s = readSet(); if (s.tt && s.tt.accounts && s.tt.accounts[acc]) { s.tt.accounts[acc].refresh = enc(r); writeSet(s); } } }; };
  ipcMain.handle('ttConnect', wrap(async acc => { if (!ACCS.includes(acc)) throw new Error('Compte inconnu'); const s = readSet(), t = s.tt || {}; if (!t.clientKey || !t.secret) throw new Error('Renseigne d\'abord la clé client et le secret de ton appli TikTok');
    const r = await TT.connect({ clientKey: t.clientKey, clientSecret: dec(t.secret) });
    const other = Object.entries(t.accounts || {}).find(([k, v]) => k !== acc && v.user && r.user && v.user.id === r.user.id); if (other) throw new Error(`Ce compte TikTok est déjà relié à ${NAMES[other[0]]}`);
    t.accounts = t.accounts || {}; t.accounts[acc] = { refresh: enc(r.refresh), user: r.user, scopes: r.scopes }; s.tt = t; writeSet(s); return r.user; }));
  ipcMain.handle('ttDisconnect', wrap(async acc => { const s = readSet(); if (s.tt && s.tt.accounts) delete s.tt.accounts[acc]; writeSet(s); return true; }));
  ipcMain.handle('ttUpload', wrap(o => TT.upload(ttCred(o.acc), o)));
  ipcMain.handle('ttPost', wrap(o => { const t = readSet().tt || {}; return TT.post(ttCred(o.acc), { ...o, privacy: t.privacy }); }));
  ipcMain.handle('ttInfo', wrap(acc => TT.creatorInfo(ttCred(acc))));
  ipcMain.handle('ttStatus', wrap(o => TT.status(ttCred(o.acc), o.publishId)));
  ipcMain.handle('ttStats', wrap(acc => TT.stats(ttCred(acc))));
  /* pont avec OMNIS */
  PONT.init(app.getPath('videos'), readSet().pont || null);
  capacitesPont(); setInterval(capacitesPont, 10 * 60e3);
  const menage = () => { try { const n = PONT.nettoyer(60); if (n) console.log(`pont : ${n} dossier(s) de visuels de plus de 60 jours effacé(s)`); } catch (e) { console.warn('ménage', e.message); } };
  setTimeout(menage, 60e3); setInterval(menage, 24 * 3600e3);
  PONT.watch(id => win.webContents.send('pont', id));
  /* appli téléphone : tes feux verts écrits dans pont/reponses (comme le launcher), le reste transmis à la page */
  const TEL = TELEPHONE.creer({
    stockage: telStockage, dossierWeb: path.join(WEB, 'telephone'), log: t => console.log(t),
    etat: () => { let v = []; try { const j = JSON.parse(fs.readFileSync(path.join(PONT.dir(), 'validations.json'), 'utf8')); v = Array.isArray(j.attente) ? j.attente : []; } catch { }
      const g = PONT.genEtat(); return { validations: v, plan: telPlanLu(), generation: g ? { pret: !!g.pret && Date.now() / 1000 - g.le < 180, gpu: g.gpu || '' } : null }; },
    repondre: ({ id, etape, rep, par }) => { const d = path.join(PONT.dir(), 'reponses'); fs.mkdirSync(d, { recursive: true });
      const f = path.join(d, `${id}__${etape}.json`), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ schema: PONT.SCHEMA, id, etape, rep, par: 'telephone', tel: par, le: Math.floor(Date.now() / 1000) })); fs.renameSync(tmp, f); },
    poste: ({ slot, url }) => { const s = telPlanLu().find(x => x.id === slot); if (s) s.st = 'done'; win.webContents.send('telephone', { action: 'poste', slot, url }); },
    chiffres: c => win.webContents.send('telephone', { action: 'chiffres', ...c }),
    fichierVideo: slot => { const s = telPlanLu().find(x => x.id === slot); if (!s || !s.file || !VIDEO.test(s.file)) return null;
      const f = path.resolve(s.file), ok = [exportDir(), PONT.dir()].some(d => f.startsWith(path.resolve(d) + path.sep)); return ok ? f : null; },
  });
  const telLancer = async () => { const c = telCfg(); if (!c.on) { await TEL.arreter(); return null; }
    try { return await TEL.demarrer(c.port); } catch (e) { console.warn('appli téléphone : ' + e.message); return null; } };
  telLancer();
  setInterval(() => { if (TEL.enMarche()) TEL.surveiller(telCfg().delaiMin).catch(() => { }); }, 60e3);
  ipcMain.handle('telEtat', () => { const c = telCfg(); return { ...c, enMarche: TEL.enMarche(), adresses: telAdresses(c.port), telephones: TEL.telephones() }; });
  ipcMain.handle('telCode', wrap(async () => { if (!TEL.enMarche() && !(await telLancer())) throw new Error('active d\'abord l\'appli téléphone (ou le port est déjà pris)'); return TEL.nouveauCode(); }));
  ipcMain.handle('telRetirer', wrap(async id => { TEL.retirer(String(id || '')); return true; }));
  ipcMain.handle('telReglages', wrap(async o => { const s = readSet(); s.tel = { ...(s.tel || {}), on: !!o.on, port: Math.max(1024, Math.min(65535, +o.port || 8787)), delaiMin: Math.max(5, Math.min(240, +o.delaiMin || 30)) };
    writeSet(s); await TEL.arreter(); return telLancer(); }));
  ipcMain.handle('telPlan', (_e, l) => { if (!Array.isArray(l)) return false;
    telPlan = l.slice(0, 400).filter(x => x && typeof x.id === 'string').map(x => ({ id: String(x.id).slice(0, 120), compte: String(x.compte || '').slice(0, 40), pf: x.pf === 'yt' ? 'yt' : 'tt', at: String(x.at || ''), st: String(x.st || ''), t: String(x.t || '').slice(0, 150),
      file: x.file ? String(x.file) : null, url: x.url ? String(x.url).slice(0, 300) : null, legende: String(x.legende || '').slice(0, 2200), hashtags: String(x.hashtags || '').slice(0, 300), prop: x.prop ? String(x.prop).slice(0, 80) : null }));
    try { fs.writeFileSync(TEL_PLAN(), JSON.stringify(telPlan)); } catch { } return true; });
  /* arborescence vidéo d'OMNIS : Claude comble ses trous (au démarrage, à chaque nouveau trou, et toutes les 30 min) */
  let arbreEnCours = false, arbreAttente = null;
  const arbrePasse = async () => {
    if (arbreEnCours) return; arbreEnCours = true;
    try { const r = await ARBRE.combler(PONT.dir(), askClaude); if (r.fait.length) win.webContents.send('arbre', r.fait.map(g => ({ id: g.id, noeud: g.noeud, etat: g.etat }))); if (r.erreur) console.warn('arbre', r.erreur); }
    catch (e) { console.warn('arbre', e.message); } finally { arbreEnCours = false; }
  };
  setTimeout(arbrePasse, 20000); setInterval(arbrePasse, 30 * 60000);
  try { fs.mkdirSync(path.join(PONT.dir(), 'arbre', 'trous'), { recursive: true }); fs.watch(path.join(PONT.dir(), 'arbre', 'trous'), () => { clearTimeout(arbreAttente); arbreAttente = setTimeout(arbrePasse, 3000); }); } catch (e) { console.warn('arbre', e.message); }
  ipcMain.handle('arbreGreffes', wrap(async () => ARBRE.greffes(PONT.dir())));
  ipcMain.handle('arbreTrous', wrap(async () => ARBRE.trous(PONT.dir())));
  ipcMain.handle('pontList', wrap(() => PONT.list()));
  ipcMain.handle('pontRetour', wrap(o => PONT.retour(o.id, o.data)));
  ipcMain.handle('pontDemande', wrap(async t => PONT.demande(t)));
  ipcMain.handle('pontLabo', wrap(async () => PONT.labo()));
  ipcMain.handle('pontAtelier', wrap(async o => PONT.atelier(o.id, o.data)));
  ipcMain.handle('pontPlanche', wrap(async o => PONT.planche(o.id, o.data)));
  ipcMain.handle('pontVeille', wrap(async () => PONT.veille()));
  ipcMain.handle('pontBilans', wrap(async () => PONT.bilans()));
  ipcMain.handle('pontExemples', wrap(async () => PONT.exemples()));
  ipcMain.handle('pontValidations', wrap(async l => PONT.validations(l)));
  ipcMain.handle('pontReponses', wrap(async () => PONT.reponses()));
  ipcMain.handle('cerveauDemande', wrap(async o => PONT.cerveauDemande(o)));
  ipcMain.handle('cerveauLire', wrap(async id => PONT.cerveauLire(id)));
  ipcMain.handle('pontReponseLue', wrap(async f => PONT.reponseLue(f)));
  ipcMain.handle('pontConversation', wrap(async o => PONT.conversation(o.id, o.html)));
  ipcMain.handle('pontAudio', (_e, name) => { const b = PONT.audio(name); return b ? toAB(b) : null; });
  ipcMain.handle('openPont', () => shell.openPath(PONT.dir()));
  ipcMain.handle('listCaptures', () => listCaptures());
  /* tournage d'OMNIS sur le PC : une fenêtre de logiciel autorisé, jamais le bureau (voir electron/tournage.cjs) */
  TOURNAGE.setup({ win, ipcMain, readSet, tournageDir: () => { const s = readSet(); return path.join(s.watch || path.join(app.getPath('videos'), 'Omnis Diffusion'), 'Tournages'); } });
  /* Nano Banana : appelé seulement par l'atelier, avec un prompt écrit par Claude et accepté par OMNIS */
  ipcMain.handle('geminiEtat', () => geminiEtat());
  ipcMain.handle('gemini', wrap(async ({ id, nom, prompt }) => {
    const e = geminiEtat(); if (!e.ok) throw Object.assign(new Error(e.raison), { code: /budget/.test(e.raison) ? 'budget' : 'no_key' });
    const g = geminiCfg(), r = await GEMINI.image({ key: geminiKey().key, prompt, modele: g.modele, budget: { max: g.budget, reste: e.reste } });
    const s = readSet(); s.gemini = s.gemini || {}; const c = geminiCfg().cout; c.usd += r.usd; c.images++; s.gemini.cout = c; writeSet(s);
    const fichier = PONT.image(id, nom, r.png, r.mime);
    return { fichier, modele: r.modele, usd: r.usd };
  }));
  /* Veo : appelé seulement par l'atelier, avec un prompt écrit par Claude et accepté par OMNIS */
  ipcMain.handle('veoEtat', () => veoEtat());
  ipcMain.handle('veoDemande', wrap(async ({ id, nom, prompt, duree }) => {
    const e = veoEtat(); if (!e.ok) throw Object.assign(new Error(e.raison), { code: /budget/.test(e.raison) ? 'budget' : 'no_key' });
    const d = PONT.veoDemande(id, nom, prompt, e.mode, duree);
    if (e.mode === 'api' && !PONT.veoResultat(id, nom)) veoApi(d);
    return { mode: e.mode };
  }));
  /* null : pas encore fait ; { fichier } ou { erreur, code } */
  ipcMain.handle('veoResultat', wrap(async ({ id, nom, prompt }) => {
    const r = PONT.veoResultat(id, nom);
    if (r && (!prompt || r.prompt === undefined || r.prompt === String(prompt).trim().slice(0, 4000))) return r;
    /* mode API et Omnis Diffusion relancé pendant le rendu : la demande est refaite */
    if (!r && veoCfg().mode === 'api' && prompt) { const e = veoEtat(); if (e.ok) veoApi({ id, nom, prompt: String(prompt).trim().slice(0, 4000) }); }
    return null;
  }));
  /* générateur d'images sur le PC (ComfyUI piloté par tools/generation) : vu dans les 3 dernières minutes = prêt */
  ipcMain.handle('localEtat', () => { const e = PONT.genEtat(), age = e ? Date.now() / 1000 - e.le : Infinity;
    if (age > 180) return { ok: false, raison: 'générateur d\'images du PC pas lancé (tools/generation)' };
    if (!e.pret) return { ok: false, raison: 'ComfyUI ne répond pas au générateur du PC' };
    return { ok: true, video: !!e.video, gpu: String(e.gpu || ''), modele: String(e.modele || ''), attenteH: 3 }; });
  ipcMain.handle('localDemande', wrap(async ({ id, nom, type, prompt, duree }) => PONT.genDemande(id, nom, type, prompt, duree)));
  ipcMain.handle('localResultat', wrap(async ({ id, nom }) => PONT.genResultat(id, nom)));
  /* visuels trouvés sur Internet : chercher (liste de candidats), puis télécharger celui choisi dans le pont */
  ipcMain.handle('internetEtat', () => internet().etat());
  ipcMain.handle('internetChercher', wrap(async ({ q, type, duree }) => (await internet().chercher({ q: String(q || '').slice(0, 120), type: type === 'video' ? 'video' : 'image', duree: +duree || 0 })).slice(0, 12)));
  ipcMain.handle('internetTelecharger', wrap(async ({ id, nom, choix }) => internet().telecharger({ id, nom, choix })));
  ipcMain.handle('notify', (_e, { title, body }) => { if (Notification.isSupported()) new Notification({ title, body }).show(); });
});
app.on('will-quit', () => { try { require('electron').globalShortcut.unregisterAll(); } catch { } });
app.on('window-all-closed', () => app.quit());
