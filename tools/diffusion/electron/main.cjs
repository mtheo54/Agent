/* Omnis Diffusion — application Windows (Electron).
   Le processus principal sert l'interface (web/), lit et écrit les fichiers, garde la clé API chiffrée,
   appelle Claude et surveille le dossier des captures brutes. */
const { app, BrowserWindow, Menu, ipcMain, dialog, protocol, net, safeStorage, Notification, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const WEB = path.join(__dirname, '..', 'web');
const SET = () => path.join(app.getPath('userData'), 'reglages.json');
const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;
const MODEL = 'claude-opus-5-5';

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

/* ---------- réglages (la clé est chiffrée par Windows via safeStorage) ---------- */
function readSet() { try { return JSON.parse(fs.readFileSync(SET(), 'utf8')); } catch { return {}; } }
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
async function askClaude({ prompt, images = [], schema = null }) {
  let c; try { c = client(); } catch (e) { return { error: 'Aucune clé API Claude', code: 'no_key' }; }
  const content = [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }];
  try {
    const params = { model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content }], output_config: { effort: 'medium' } };
    if (schema) params.output_config.format = { type: 'json_schema', schema };
    const msg = await c.messages.stream(params).finalMessage();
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
function exportDir() { const s = readSet(); const d = s.watch ? path.join(s.watch, 'Montages') : path.join(app.getPath('videos'), 'Omnis Diffusion'); fs.mkdirSync(d, { recursive: true }); return d; }
const toAB = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

/* ---------- fenêtre ---------- */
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
  ipcMain.handle('getSettings', () => { const s = readSet(), k = apiKey(); return { hasKey: !!k.key, keySource: k.src, watch: s.watch || null, auto: !!s.auto }; });
  ipcMain.handle('setSettings', (_e, { key, watch, auto }) => {
    const s = readSet();
    if (key) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Chiffrement indisponible sur ce PC'); s.key = safeStorage.encryptString(key).toString('base64'); }
    s.watch = watch; s.auto = !!auto; writeSet(s); startWatch(win); return true;
  });
  ipcMain.handle('notify', (_e, { title, body }) => { if (Notification.isSupported()) new Notification({ title, body }).show(); });
});
app.on('window-all-closed', () => app.quit());
