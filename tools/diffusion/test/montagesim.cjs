/* Banc d'essai du montage : plusieurs versions d'Omnis Diffusion montent les mêmes scripts sur le même faux tournage,
   puis on mesure le résultat contre les règles de montage d'OMNIS (assets/persona/tiktok.json, rubriques montage et humain).
   - faux tournage : une fenêtre de logiciel factice (960×540, 5 min) où chaque clic est un carré magenta pendant 1,2 s ;
     sur les images rendues, on voit donc si le clic est à l'écran, s'il est centré et à quel zoom ;
   - trois cas : tournage (capture + journal des clics et des passages), capture seule (sans journal), sans capture ;
   - mesures sur la timeline (coupes, effets, bruitages, relances) et sur les images exportées (le clic).
   Ce banc mesure si le montage fait ce que disent les règles ; il ne dit pas si une vidéo fera plus de vues.
   Usage : node test/montagesim.cjs <sortie.json> <nom=dossier web> [<nom=dossier web>…]   (Playwright, Chromium, ffmpeg) */
const { chromium } = require('playwright');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const [out, ...vers] = process.argv.slice(2);
if (!out || !vers.length) { console.error('usage : node test/montagesim.cjs <sortie.json> <nom=web> …'); process.exit(2); }
const N_TG = +process.env.N_TG || 10, N_CL = +process.env.N_CL || 24, SEED = +process.env.SEED || 1;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'montagesim-')), shotsDir = process.env.SHOTS || null;

/* hasard reproductible */
let s0 = SEED * 2654435761 >>> 0 || 1; const R = () => { s0 ^= s0 << 13; s0 >>>= 0; s0 ^= s0 >>> 17; s0 ^= s0 << 5; s0 >>>= 0; return s0 / 4294967296; };
const U = (a, b) => a + (b - a) * R(), I = (a, b) => Math.floor(U(a, b + 1));

/* ---------- le faux tournage ---------- */
const W = 960, H = 540, DUR = 300, BOX = 36, HALO = .6;
const clics = []; for (let t = 1.5; t < DUR - 2; t += U(2.2, 5)) clics.push({ t: +t.toFixed(2), x: +U(.08, .92).toFixed(3), y: +U(.12, .88).toFixed(3) });
/* RUSH=chemin : réutilise un faux tournage déjà généré avec la même graine (sinon ffmpeg le refait, ~2 min) */
const rush = process.env.RUSH && fs.existsSync(process.env.RUSH) ? process.env.RUSH : path.join(tmp, 'tournage-faux.webm');
const boxes = clics.map(c => `drawbox=x=${Math.round(c.x * W - BOX / 2)}:y=${Math.round(c.y * H - BOX / 2)}:w=${BOX}:h=${BOX}:color=0xff00ff@1:t=fill:enable='between(t,${(c.t - HALO).toFixed(2)},${(c.t + HALO).toFixed(2)})'`).join(',');
fs.writeFileSync(path.join(tmp, 'f.txt'), `drawgrid=w=60:h=40:t=1:c=0x3a3d45,drawbox=x=0:y=0:w=${W}:h=34:color=0x2b2d33:t=fill,drawbox=x=0:y=34:w=140:h=${H - 34}:color=0x26282d:t=fill,${boxes}`);
if (rush.startsWith(tmp)) execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=0x1c1d21:s=${W}x${H}:r=30:d=${DUR}`, '-filter_script:v', path.join(tmp, 'f.txt'), '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '600k', '-y', rush]);

/* bruitages (la version actuelle les prend en entrée de build) */
(async () => {
  const MT = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'montage.js')).href);
  const wavs = MT.SFX.map(k => { const f = path.join(tmp, `omnis-${k}.wav`); fs.writeFileSync(f, Buffer.from(MT.sfxWav(k))); return f; });

  /* ---------- les scripts ---------- */
  const MOTS = 'tu sélectionnes tes notes puis Ctrl B et elles sont dupliquées juste après au bon endroit sans rien caler à la main ça marche aussi sur les patterns et dans la playlist teste sur ton prochain beat la plupart des gens font ça à la souris pendant dix minutes'.split(' ');
  const phrase = n => Array.from({ length: n }, () => MOTS[I(0, MOTS.length - 1)]).join(' ');
  const ECR = ['CTRL + B', 'DUPLIQUE', 'AU BON ENDROIT', 'PATTERNS AUSSI', 'TESTE ÇA', '10 MIN → 2 S'];
  const segDe = lignes => { let pos = 0; return lignes.map(l => { const len = Math.max(1, l.voix.split(/\s+/).filter(Boolean).length / 2.7), x = { s: pos, l: len }; pos += len + .25; return x; }); };
  function script(k, tournage) {
    let lignes; do { const n = I(3, 6); lignes = Array.from({ length: n }, (_, i) => ({ voix: phrase(i === 0 ? I(5, 9) : I(4, 20)), ecran: i === 0 ? 'Le raccourci que personne ne connaît' : R() < .5 ? ECR[I(0, ECR.length - 1)] : '' })); }
    while (segDe(lignes).reduce((a, x) => Math.max(a, x.s + x.l), 0) > 26);
    const seg = segDe(lignes), p = { id: `sim-${k}`, titre: 'sim', lignes }, v = { ecran: lignes.map(l => l.ecran), voix: lignes.map(l => l.voix), couper: [] };
    let log = null;
    if (tournage) {
      /* l'opérateur (OMNIS) met plus de temps à faire que la voix à dire : ×0,8 à ×3,5, avec des pauses */
      const lens = seg.map(x => x.l * U(.8, 3.5)), gaps = seg.map(() => U(.3, 1.5)), tot = lens.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
      let t = U(2, DUR - tot - 2); const marques = seg.map((x, i) => { const m = { ligne: i, t0: +t.toFixed(2), t1: +(t + lens[i]).toFixed(2), action: 'filmer' }; t += lens[i] + gaps[i]; return m; });
      log = { logiciel: 'FL Studio (faux)', son: false, w: W, h: H, marques, souris: [], clics };
    }
    return { p, v, seg, log };
  }
  const cas = [...Array.from({ length: N_TG }, (_, k) => ({ cas: 'tournage', ...script(k, true) })), ...Array.from({ length: N_CL }, (_, k) => ({ cas: 'capture', ...script(100 + k, false) })), ...Array.from({ length: N_CL }, (_, k) => ({ cas: 'sans', ...script(200 + k, false) }))];

  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), res = { seed: SEED, clics: clics.length, clics_liste: clics, versions: {} };
  for (const vv of vers) {
    const [nom, web] = vv.split('=');
    const page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(() => {
      window.odNative = new Proxy({ getSettings: async () => ({ validation: false, hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: '', accounts: {}, privacy: 'private', auto: false }, tt: { clientKey: '', accounts: {}, auto: false } }), listCaptures: async () => [], listTournages: async () => [], notify: async () => { } },
        { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
    });
    await page.goto(pathToFileURL(path.join(web, 'index.html')).href); await page.waitForTimeout(2500);
    await page.setInputFiles('#file', [rush, ...wavs]);
    await page.waitForFunction(() => { const S = window.ODM.state, r = S.media.find(m => m.name === 'tournage-faux.webm'); return r && r.dur > 1 && S.media.filter(m => /^omnis-.*\.wav$/.test(m.name)).length === 3; }, null, { timeout: 60000 });
    const lignes = [];
    for (const [k, c] of cas.entries()) {
      const r = await page.evaluate(({ c, avecRush }) => {
        const S = window.ODM.state, rush = S.media.find(m => m.name === 'tournage-faux.webm'), fx = {};
        for (const m of S.media) { const q = /^omnis-(whoosh|pop|clic)\.wav$/.exec(m.name); if (q) fx[q[1]] = m; }
        rush.tournage = c.log;
        const T = window.ODM.OM.build(c.p, c.v, null, avecRush ? rush : null, null, undefined, fx);
        return { T, clips: S.clips.map(x => ({ k: x.k, tr: x.tr, s: x.s, l: x.l, i: x.i, rate: x.rate || 1, m: x.m === rush.id ? 'rush' : x.m ? (Object.entries(fx).find(([, f]) => f.id === x.m) || ['autre'])[0] : null, tin: x.tin, zoom: x.zoom, mode: x.mode, fxk: x.fxk, style: x.style, vol: x.vol, kf: x.kf ? { scale: x.kf.scale } : null, cibles: x.cibles ? x.cibles.length : 0 })) };
      }, { c, avecRush: c.cas !== 'sans' });
      const ligne = { cas: c.cas, seg: c.seg, log: c.log ? { marques: c.log.marques } : null, ...r };
      if (c.cas === 'tournage' && !process.env.NOIMG) { /* NOIMG=1 : timeline seulement, sans rendu */
        /* rendu réel, une image toutes les 0,2 s : où est le carré magenta (le clic) */
        const times = Array.from({ length: Math.floor((r.T - .1) / .2) }, (_, j) => +(.1 + j * .2).toFixed(2));
        ligne.images = await page.evaluate(async ({ times, garder }) => {
          const o = await window.ODM.runExport({ snaps: times }); if (!o || !o.snaps) return null;
          const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), res = [];
          for (const sn of o.snaps) {
            const im = new Image(); im.src = 'data:image/jpeg;base64,' + sn.jpeg; await im.decode(); cv.width = im.width; cv.height = im.height; g.drawImage(im, 0, 0);
            const d = g.getImageData(0, 0, cv.width, cv.height).data; const rows = new Uint32Array(cv.height), cols = new Uint32Array(cv.width); let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sx = 0, sy = 0;
            for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; if (d[i] < 12 && d[i + 1] < 12 && d[i + 2] < 12) { rows[y]++; cols[x]++; } if (d[i] > 170 && d[i + 2] > 170 && d[i + 1] < 90) { n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
            res.push({ t: sn.t, w: cv.width, h: cv.height, n, /* bande noire : lignes ou colonnes noires à 90 % ou plus (le contour noir d'un texte n'en fait pas) */ noir: (rows.filter(r => r >= .9 * cv.width).length + cols.filter(c => c >= .9 * cv.height).length) / Math.min(cv.width, cv.height), cx: n ? sx / n : 0, cy: n ? sy / n : 0, bw: n ? x1 - x0 + 1 : 0, jpeg: garder ? sn.jpeg : undefined });
          }
          return res;
        }, { times, garder: !!shotsDir && k < 2 });
        if (shotsDir && ligne.images) { fs.mkdirSync(shotsDir, { recursive: true }); ligne.images.forEach(im => { if (im.jpeg) { fs.writeFileSync(path.join(shotsDir, `${nom}-${k}-${im.t.toFixed(1)}.jpg`), Buffer.from(im.jpeg, 'base64')); delete im.jpeg; } }); }
      }
      lignes.push(ligne); process.stdout.write(`\r${nom} : ${k + 1}/${cas.length}   `);
    }
    console.log(errs.length ? `\n${nom} : erreurs page : ${errs.slice(0, 3).join(' | ')}` : '');
    res.versions[nom] = lignes; await page.close();
  }
  await b.close();
  fs.writeFileSync(out, JSON.stringify(res)); console.log('écrit', out);
})().catch(e => { console.error(e); process.exit(1); });
