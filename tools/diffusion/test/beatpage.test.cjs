/* Le calage sur le beat dans la vraie page d'Omnis Diffusion : une musique à 128 BPM importée (tempo calculé à l'import),
   trois images posées n'importe comment, bouton « ♪ Beat » : chaque coupe tombe sur un temps ; « Meilleur passage » ;
   flash sur le beat visible au rendu. Usage : node test/beatpage.test.cjs */
const { chromium } = require('playwright');
const path = require('node:path');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2000);
  const r = await page.evaluate(async () => {
    const SR = 44100, bpm = 128, sec = 40, per = 60 / bpm, n = SR * sec, d = new Float32Array(n);
    for (let k = 0, t = 0.25; t < sec; k++, t = 0.25 + k * per) { const g = k >= 48 && k < 72 ? 1 : .3;  /* le drop : mesure 13 (temps 48, à 22,75 s) */ for (let j = 0; j < SR * .12; j++) { const i = Math.round(t * SR) + j; if (i < n) d[i] += g * (k % 4 ? .7 : 1) * Math.sin(2 * Math.PI * 55 * j / SR) * Math.exp(-j / 1800); } }
    const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32000, true);
    const png = async col => { const c = document.createElement('canvas'); c.width = 90; c.height = 160; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 90, 160); return new File([await new Promise(r => c.toBlob(r))], col.slice(1) + '.png', { type: 'image/png' }); };
    const S = window.ODM.state; S.clips.length = 0; S.media.length = 0;
    await window.ODM.importAll([new File([buf], 'beat128.wav', { type: 'audio/wav' }), await png('#203040'), await png('#405060'), await png('#806040')]);
    for (let k = 0; k < 80 && !(S.media[0] && S.media[0].beat !== undefined); k++) await new Promise(r => setTimeout(r, 100));
    const [mu, i1, i2, i3] = S.media;
    window.ODM.place('m:' + mu.id, { at: 0, tr: 'm' });
    window.ODM.place('m:' + i1.id, { at: 0, tr: 'v' }); window.ODM.place('m:' + i2.id, { at: 0, tr: 'v' }); window.ODM.place('m:' + i3.id, { at: 0, tr: 'v' });
    const V = S.clips.filter(c => c.tr === 'v').sort((a, z) => a.s - z.s);
    V[0].s = 0; V[0].l = 1.3; V[1].s = 1.3; V[1].l = 1.1; V[2].s = 2.4; V[2].l = 2.9;
    const mc = S.clips.find(c => c.tr === 'm'); mc.l = 8;
    return { bpm: mu.beat && mu.beat.bpm, n: mu.beat && mu.beat.beats.length };
  });
  check(r.bpm && Math.abs(r.bpm - 128) < 1, `tempo calculé à l'import : ${r.bpm} BPM (${r.n} temps)`);
  await page.click('#bBeat'); await page.waitForTimeout(300);
  const c = await page.evaluate(() => ({ v: window.ODM.state.clips.filter(c => c.tr === 'v').sort((a, z) => a.s - z.s).map(c => [c.s, c.l]), msg: document.getElementById('edMsg').textContent }));
  const per = 60 / 128, sur = t => { const x = (t - 0.25) / per; return Math.abs(x - Math.round(x)) * per < 0.02; };
  check(/3 plans calés sur le beat \(128 BPM\)/.test(c.msg), 'bouton « ♪ Beat » : ' + c.msg);
  check(c.v.slice(1).every(([s]) => sur(s)) && c.v.slice(0, -1).every(([s, l]) => sur(s + l)), `chaque coupe sur un temps (${c.v.map(([s, l]) => `${s.toFixed(2)}→${(s + l).toFixed(2)}`).join(', ')})`);
  check(c.v.every(([s, l], k) => !k || Math.abs(s - c.v[k - 1][0] - c.v[k - 1][1]) < 0.002), 'les plans restent collés');
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true })));
  /* meilleur passage, depuis l'inspecteur du clip musique */
  const mp = await page.evaluate(async () => { const S = window.ODM.state, mc = S.clips.find(c => c.tr === 'm'); mc.l = 8; S.selId = mc.id; window.ODM.renderAll(); await new Promise(r => setTimeout(r, 100));
    const bt = document.querySelector('#ins [data-beat="passage"]'); if (!bt) return null; bt.click(); await new Promise(r => setTimeout(r, 100)); return { i: mc.i, ins: document.getElementById('ins').innerText }; });
  check(mp && Math.abs(mp.i - 22.75) < 0.05 && /128 BPM/.test(mp.ins), `« Prendre le meilleur passage » : la musique part de ${mp && mp.i.toFixed(2)} s (le drop est à 22,75 s)`);
  /* flash sur le beat : l'image est plus claire juste sur un temps qu'entre deux temps */
  const fl = await page.evaluate(async () => { const S = window.ODM.state, mc = S.clips.find(c => c.tr === 'm'); mc.i = 0; mc.s = 0; const v = S.clips.find(c => c.tr === 'v'); v.surBeat = 'flash';
    const lum = t => { window.ODM.seek(t); window.ODM.frame(); const cv = document.getElementById('cv') || document.querySelector('canvas'), g = cv.getContext('2d'), p = g.getImageData(cv.width / 2, cv.height / 2, 1, 1).data; return p[0] + p[1] + p[2]; };
    await new Promise(r => setTimeout(r, 200)); const per = 60 / 128; return { sur: lum(0.25 + per + .01), entre: lum(0.25 + per * 1.5) }; });
  check(fl.sur > fl.entre + 40, `flash sur le beat au rendu (luminosité ${fl.sur} sur le temps, ${fl.entre} entre deux)`);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); console.log(fails ? `beat (page) : ${fails} ÉCHEC(S)` : 'beat (page) : tout est bon'); process.exit(fails ? 1 : 0);
})();
