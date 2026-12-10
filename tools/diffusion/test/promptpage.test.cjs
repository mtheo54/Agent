/* « ✦ Prompt Gemini » dans la vraie page : ton idée -> Claude (simulé) écrit un prompt, le contrôle le refuse,
   Claude le réécrit une fois, le prompt final s'affiche avec ses explications. Usage : node test/promptpage.test.cjs */
const { chromium } = require('playwright');
const path = require('node:path');
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
(async () => {
  const P = await import('../src/prompts.js');
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = [], calls = [];
  page.on('pageerror', e => errs.push(e.message));
  const reponses = [{ prompt: 'Stunning epic robot flying, 8k, vertical 9:16', explication: 'Premier jet.' }, { prompt: P.EXEMPLES.video.replace(P.STYLES.omnis.texte, P.STYLES.vhs80.texte), explication: 'J\'ai choisi une poussée lente et deux sons d\'ambiance.' }];
  await page.exposeFunction('__claude', req => { calls.push(req.prompt); return { plan: reponses[calls.length - 1] }; });
  await page.addInitScript(() => {
    window.odNative = new Proxy({
      getSettings: async () => ({ validation: false, hasKey: true, watch: null, auto: false, prep: false, ahead: 2, login: false, yt: { clientId: '', accounts: {}, privacy: 'private', auto: false }, tt: { clientKey: '', accounts: {}, auto: false }, pont: '/x' }),
      claude: req => window.__claude(req), listCaptures: async () => [], notify: async () => { }, pontList: async () => ({ ok: [] }),
    }, { get: (t, k) => k in t ? t[k] : (k.startsWith('on') ? () => { } : async () => ({ ok: null })) });
  });
  await page.goto('file://' + path.resolve(__dirname, '../web/index.html')); await page.waitForTimeout(2000);
  await page.evaluate(() => { document.querySelectorAll('.dlg').forEach(d => { d.hidden = true; }); });
  await page.click('#bPrompt');
  check(await page.isVisible('#prDlg') && (await page.$$eval('#prStyle option', o => o.length)) === Object.keys(P.STYLES).length + 1, 'bouton « ✦ Prompt Gemini » : la fenêtre s\'ouvre, avec les styles');
  await page.fill('#prIdee', 'mon robot qui se fait éjecter de sa chaise de gamer quand le PC surchauffe, façon vieille cassette');
  await page.selectOption('#prStyle', 'vhs80'); await page.fill('#prDuree', '8');
  await page.click('#prGo');
  await page.waitForFunction(() => !document.getElementById('prOut').hidden && /Contrôle|Attention|Échec/.test(document.getElementById('prInfo').textContent), null, { timeout: 10000 });
  const out = await page.evaluate(() => ({ txt: document.getElementById('prTxt').value, info: document.getElementById('prInfo').textContent }));
  check(calls.length === 2 && calls[0].includes('éjecter de sa chaise') && calls[0].includes(P.STYLES.vhs80.texte) && calls[0].includes('dure 8 s'), 'Claude reçoit ton idée, le style choisi (bloc complet) et la durée');
  check(calls[1].includes('ne passait pas le contrôle') && calls[1].includes('mot vague'), 'premier jet flou : renvoyé une fois à Claude avec ses défauts');
  check(out.txt === reponses[1].prompt && /Contrôle automatique : bon/.test(out.info) && /poussée lente/.test(out.info), `prompt final affiché (${out.txt.split(/\s+/).length} mots), contrôle bon, explications de Claude`);
  await page.selectOption('#prType', 'image');
  check(await page.$eval('#prDuree', e => e.disabled), 'image : pas de durée');
  if (process.env.SHOT) { await page.selectOption('#prType', 'video'); await page.screenshot({ path: process.env.SHOT }); }
  const e = errs.filter(x => !/woff|font/i.test(x)); check(!e.length, 'aucune erreur dans la page' + (e.length ? ' : ' + e.join(' | ') : ''));
  await b.close(); console.log(fails ? `prompt (page) : ${fails} ÉCHEC(S)` : 'prompt (page) : tout est bon'); process.exit(fails ? 1 : 0);
})();
