/* Dans la vraie page d'Omnis Diffusion : sous-titres mot à mot posés sur une voix (bouton « Aa Sous-titres »),
   karaoké au rendu, retouches retenues, export en série des meilleurs passages d'une musique.
   Usage : node test/soustitrespage.test.cjs */
const { chromium } = require('playwright');
const path = require('node:path');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true }), page = await ctx.newPage(), errs = [], dl = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('download', d => dl.push(d.suggestedFilename()));
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2000);
  await page.evaluate(() => localStorage.removeItem('od.appris'));
  /* une « voix » de 4 s : 6 mots (bouffées de son), un silence de 0,8 s au milieu ; une musique de 40 s à 128 BPM */
  await page.evaluate(async () => {
    const wav = (SR, d) => { const n = d.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32000, true); return buf; };
    const SR = 22050, vx = new Float32Array(SR * 4);
    for (const [a, z] of [[.5, .8], [.9, 1.2], [1.3, 1.6], [2.4, 2.7], [2.8, 3.1], [3.2, 3.5]]) for (let i = Math.round(a * SR); i < z * SR; i++) vx[i] = .6 * Math.sin(2 * Math.PI * 180 * i / SR);
    const mu = new Float32Array(SR * 40), per = 60 / 128;
    for (let k = 0, t = .25; t < 40; k++, t = .25 + k * per) { const g = (k >= 48 && k < 72) ? 1 : .3; for (let j = 0; j < SR * .12; j++) { const i = Math.round(t * SR) + j; if (i < mu.length) mu[i] += g * (k % 4 ? .7 : 1) * Math.sin(2 * Math.PI * 55 * j / SR) * Math.exp(-j / 900); } }
    const S = window.ODM.state; S.clips.length = 0; S.media.length = 0;
    await window.ODM.importAll([new File([wav(SR, vx)], 'voix.wav', { type: 'audio/wav' }), new File([wav(SR, mu)], 'musique.wav', { type: 'audio/wav' })]);
    for (let k = 0; k < 100 && !S.media.every(m => m.peaks !== undefined && m.beat !== undefined); k++) await new Promise(r => setTimeout(r, 100));
    window.ODM.place('m:' + S.media[0].id, { at: 0, tr: 'm' });
    window.ODM.renderAll();
  });
  await page.click('#bSt'); await page.waitForTimeout(200);
  check(await page.isVisible('#stDlg') && /Rien d'appris/.test(await page.textContent('#stAppris')), 'bouton « Aa Sous-titres » : la fenêtre s\'ouvre, rien d\'appris pour l\'instant');
  await page.fill('#stTxt', 'Un deux trois. Quatre cinq six');
  await page.selectOption('#stAnim', 'karaoke');
  await page.click('#stGo'); await page.waitForTimeout(300);
  const st = await page.evaluate(() => window.ODM.state.clips.filter(c => c.auto === 'st').sort((a, z) => a.s - z.s).map(c => ({ s: c.s, l: c.l, txt: c.txt, mots: c.mots, anim: c.anim })));
  check(st.length === 2 && st[0].txt === 'Un deux trois.' && st[1].txt === 'Quatre cinq six', `2 sous-titres posés : ${st.map(x => `« ${x.txt} » à ${x.s.toFixed(2)} s`).join(', ')}`);
  check(st.length === 2 && Math.abs(st[0].s - .5) < .07 && Math.abs(st[1].s - 2.4) < .07 && st[0].s + st[0].l <= st[1].s + .001, 'chaque sous-titre commence quand la voix parle (0,5 s et 2,4 s), aucun dans le silence');
  check(st.every(x => x.anim === 'karaoke' && x.mots.length === 3), 'karaoké, avec l\'instant de chaque mot');
  /* karaoké au rendu : à l'instant du 2e mot, c'est lui qui s'allume (sa couleur change) */
  const px = await page.evaluate(async () => {
    const S = window.ODM.state, c = S.clips.filter(c => c.auto === 'st').sort((a, z) => a.s - z.s)[0], cv = document.querySelector('#cv') || document.querySelector('canvas');
    const shot = t => { window.ODM.seek(t); window.ODM.frame(); return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; };
    const a = shot(c.s + c.mots[0].t + .2), z = shot(c.s + c.mots[1].t + .2); let diff = 0; for (let i = 0; i < a.length; i += 16) diff += Math.abs(a[i] - z[i]) + Math.abs(a[i + 1] - z[i + 1]); return diff;
  });
  check(px > 2000, `karaoké : l'image change d'un mot au suivant (écart ${px})`);
  /* retouches : 3 sous-titres auto agrandis à la main -> la taille est apprise */
  for (let k = 0; k < 3; k++) {
    await page.evaluate(k => { const S = window.ODM.state, c = S.clips.filter(c => c.auto === 'st')[k % 2]; S.selId = c.id; window.ODM.renderAll(); }, k);
    await page.waitForTimeout(80);
    await page.evaluate(v => { const i = document.querySelector('#ins [data-f="size"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, 90 + k * 2);
  }
  await page.click('#bSt'); await page.waitForTimeout(150);
  const ap = await page.textContent('#stAppris');
  check(/taille 92/.test(ap), 'après 3 retouches de taille, le monteur s\'en souvient : ' + ap);
  await page.fill('#stTxt', 'Un deux trois. Quatre cinq six'); await page.click('#stGo'); await page.waitForTimeout(300);
  const st2 = await page.evaluate(() => window.ODM.state.clips.filter(c => c.auto === 'st').map(c => c.size));
  check(st2.length === 2 && st2.every(x => x === 92), `les nouveaux sous-titres prennent la taille apprise (${st2.join(', ')}), les anciens sont remplacés`);
  /* export en série : musique de 4 s sur la piste Musique, 2 images, 3 meilleurs passages -> 3 vidéos */
  await page.evaluate(async () => {
    const S = window.ODM.state; const vx = S.media.find(m => m.name === 'voix.wav'); S.clips = S.clips.filter(c => c.auto !== 'st' && c.m !== vx.id);
    const png = async col => { const c = document.createElement('canvas'); c.width = 90; c.height = 160; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 90, 160); return new File([await new Promise(r => c.toBlob(r))], col.slice(1) + '.png', { type: 'image/png' }); };
    await window.ODM.importAll([await png('#335577'), await png('#775533')]);
    const mu = S.media.find(m => m.name === 'musique.wav'), im = S.media.filter(m => m.type === 'image');
    window.ODM.place('m:' + mu.id, { at: 0, tr: 'm' }); window.ODM.place('m:' + im[0].id, { at: 0, tr: 'v' }); window.ODM.place('m:' + im[1].id, { at: 0, tr: 'v' });
    const V = S.clips.filter(c => c.tr === 'v').sort((a, z) => a.s - z.s); V[0].s = 0; V[0].l = 1.7; V[1].s = 1.7; V[1].l = 2.3;
    const mc = S.clips.find(c => c.tr === 'm'); mc.l = 4; S.selId = mc.id; S.name = 'serie test'; window.ODM.renderAll();
  });
  await page.waitForTimeout(150);
  await page.click('#ins [data-beat="serie"]'); await page.waitForTimeout(150);
  check(await page.isVisible('#serieDlg') && /passage fort/.test(await page.textContent('#serieNote')), 'inspecteur de la musique : « Exporter en série » ouvre la fenêtre');
  await page.fill('#serieN', '3'); await page.click('#serieGo');
  for (let k = 0; k < 600 && !/Série : \d+ vidéo|Série annulée/.test(await page.textContent('#edMsg')); k++) await page.waitForTimeout(500);
  await page.waitForTimeout(500);
  const fin = await page.evaluate(() => ({ msg: document.getElementById('edMsg').textContent, i: window.ODM.state.clips.find(c => c.tr === 'm').i }));
  check(/Série : 3 vidéos enregistrées/.test(fin.msg) && dl.length === 3 && new Set(dl).size === 3, `3 vidéos exportées (${dl.join(' | ')})`);
  check(dl.some(n => /0m22/.test(n)), 'la première série contient le drop (passage à 0:22)');
  check(Math.abs(fin.i) < .01, 'après la série, le montage d\'origine est rendu tel quel');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); console.log(fails ? `sous-titres (page) : ${fails} ÉCHEC(S)` : 'sous-titres (page) : tout est bon'); process.exit(fails ? 1 : 0);
})();
