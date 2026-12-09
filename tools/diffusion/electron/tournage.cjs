/* Tournage d'OMNIS sur le PC (processus principal). La page prépare le plan et enregistre ; ici on garde la main sur ce
   qui est sensible :
   - la liste des fenêtres filmables est filtrée ici (electron/fenetres.cjs) : jamais le bureau, jamais une messagerie ;
   - l'image ne part vers la page que pour LA fenêtre choisie, et seulement pendant un tournage demandé
     (setDisplayMediaRequestHandler refuse tout le reste) ;
   - la souris et les clics viennent de electron/fenetre.ps1, relatifs à la fenêtre filmée ;
   - les raccourcis ne partent que vers la fenêtre filmée, si elle a le focus ;
   - Échap arrête le tournage, où que soit le focus. */
const { desktopCapturer, globalShortcut, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const FEN = require('./fenetres.cjs');

let enCours = null; /* { source, son, aide, souris: [], clics: [], dernierB } */

function autorises(readSet) { const s = readSet(); return Array.isArray(s.tournageApps) && s.tournageApps.length ? s.tournageApps : FEN.AUTORISES; }
/* l'identifiant Windows de la fenêtre est dans celui de la source : « window:<hwnd>:0 » */
const hwndDe = id => { const m = /^window:(\d+):/.exec(String(id || '')); return m ? m[1] : null; };

function aide() {
  if (process.platform !== 'win32') return null;
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'fenetre.ps1')], { windowsHide: true });
  const att = []; let buf = '';
  p.stdout.on('data', d => {
    buf += d.toString('utf8'); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue;
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (j.s && enCours) {
        const [x, y, b, fg] = j.s, t = Date.now();
        if (enCours.souris.length < 60 * 60 * 10) enCours.souris.push({ t, x, y });
        if (b && !enCours.dernierB && fg && x >= 0 && x <= 1 && y >= 0 && y <= 1) enCours.clics.push({ t, x, y });
        enCours.dernierB = b; enCours.w = j.s[4]; enCours.h = j.s[5];
      } else if (att.length) att.shift()(j);
    }
  });
  p.on('error', () => { });
  const dire = cmd => new Promise(res => { att.push(res); try { p.stdin.write(cmd + '\n'); } catch { att.pop(); res({ err: 'aide' }); } setTimeout(() => { const k = att.indexOf(res); if (k >= 0) { att.splice(k, 1); res({ err: 'délai' }); } }, 4000); });
  return { dire, fin: () => { try { p.stdin.write('fin\n'); } catch { } setTimeout(() => { try { p.kill(); } catch { } }, 1500); } };
}

function setup({ win, ipcMain, readSet, tournageDir }) {
  /* l'image de l'écran : uniquement la source préparée, uniquement pendant un tournage */
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    if (!enCours || !enCours.source) return cb({});
    cb(enCours.son ? { video: enCours.source, audio: 'loopback' } : { video: enCours.source });
  });
  const wrap = f => async (_e, a) => { try { return { ok: await f(a) }; } catch (e) { return { error: e.message || String(e), code: e.code || 'tournage' }; } };
  ipcMain.handle('tournageFenetres', wrap(async () => {
    const aut = autorises(readSet), src = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: false });
    return src.filter(s => FEN.fenetreOk(s.name, aut)).map(s => ({ id: s.id, name: s.name, apercu: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : '' }));
  }));
  ipcMain.handle('tournagePrepare', wrap(async ({ id, son }) => {
    if (enCours) throw new Error('un tournage est déjà en cours');
    const src = (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).find(s => s.id === id);
    if (!src || !FEN.fenetreOk(src.name, autorises(readSet))) throw new Error('fenêtre introuvable ou non autorisée');
    enCours = { source: src, son: !!son, souris: [], clics: [], dernierB: 0, aide: aide(), w: 0, h: 0 };
    let rect = null;
    if (enCours.aide && hwndDe(src.id)) { const r = await enCours.aide.dire('cible ' + hwndDe(src.id)); rect = r.rect || null; await enCours.aide.dire('suivre'); }
    globalShortcut.register('Escape', () => win.webContents.send('tournageStop'));
    return { name: src.name, rect, souris: !!enCours.aide };
  }));
  ipcMain.handle('tournageTouches', wrap(async keys => {
    if (!enCours || !enCours.aide) throw new Error('pas de tournage, ou raccourcis indisponibles sur ce système');
    if (typeof keys !== 'string' || keys.length > 24 || /[{]\s*(LWIN|RWIN)/i.test(keys)) throw new Error('raccourci refusé');
    const r = await enCours.aide.dire('touches ' + keys); if (r.err) throw new Error(r.err === 'focus' ? 'la fenêtre filmée n\'a pas le focus : rien n\'a été tapé' : r.err); return true;
  }));
  /* fin : la souris et les clics (temps absolus), puis on lâche tout */
  ipcMain.handle('tournageFin', wrap(async () => {
    globalShortcut.unregister('Escape');
    if (!enCours) return null; const e = enCours; enCours = null;
    if (e.aide) { await e.aide.dire('arreter').catch(() => { }); e.aide.fin(); }
    return { souris: e.souris, clics: e.clics, w: e.w, h: e.h, name: e.source.name };
  }));
  /* enregistrement : dans un sous-dossier « Tournages » (le dossier surveillé ne le voit pas : pas de montage de pub lancé) */
  ipcMain.handle('tournageSave', wrap(async ({ name, data, log }) => {
    const d = tournageDir(); fs.mkdirSync(d, { recursive: true });
    const base = String(name || 'tournage').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80), f = path.join(d, base + '.webm');
    fs.writeFileSync(f, Buffer.from(data)); fs.writeFileSync(path.join(d, base + '.json'), JSON.stringify(log || {}));
    return f;
  }));
  ipcMain.handle('listTournages', () => {
    const d = tournageDir(); if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter(f => /\.webm$/i.test(f)).map(f => { const p = path.join(d, f), j = p.replace(/\.webm$/i, '.json'); let log = null; try { log = JSON.parse(fs.readFileSync(j, 'utf8')); } catch { } return { name: f, path: p, at: fs.statSync(p).mtimeMs, log }; }).sort((a, b) => b.at - a.at);
  });
}
module.exports = { setup };
