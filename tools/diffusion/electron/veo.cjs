/* Clips vidéo par l'API Gemini, quand le mode « API » est choisi dans les réglages.
   (L'autre mode, « Chrome », passe par ton abonnement dans gemini.google.com : tools/veo/omnis_veo.py.)
   Ne part jamais d'ici un prompt qui n'a pas été écrit par Claude ET accepté par OMNIS dans l'atelier (omnis.js).
   Depuis le 22 octobre 2026, Google a fermé Veo 3.1 « preview » dans l'API Gemini et le remplace par Gemini Omni Flash
   (gemini-omni-1.2-flash), appelé par l'API Interactions : 3 à 15 s, 9:16, 360p à 1080p, son toujours généré (coupé au
   montage), facturé à la seconde (environ 0,07 $/s en 720p d'après la page du modèle, décembre 2026 : à revérifier).
   Un modèle « veo-… » réglé à la main passe encore par l'ancien chemin (predictLongRunning, 8 s). */
const API = 'https://generativelanguage.googleapis.com/v1beta';
const OMNI = 'gemini-omni-1.2-flash';
/* qualité -> résolution et prix par seconde (page du modèle Gemini Omni Flash, décembre 2026) */
const RESOLUTION = { lite: '360p', fast: '720p', standard: '1080p' };
const PRIX_SECONDE = { lite: 0.023, fast: 0.07, standard: 0.104 };
const DUREE = 8, DUREE_MIN = 3, DUREE_MAX = 15;
const gamme = q => (PRIX_SECONDE[q] ? q : 'fast');
const duree = d => Math.max(DUREE_MIN, Math.min(DUREE_MAX, Math.round(+d) || DUREE));
const prixClip = (q, d = DUREE) => Math.round(PRIX_SECONDE[gamme(q)] * duree(d) * 1000) / 1000;

let enCours = Promise.resolve();
const err = (m, code) => Object.assign(new Error(m), { code });
const bloque = t => /safety|blocked|policy|filter|prohibited|responsible ai/i.test(t || '');

/* la vidéo dans une réponse Interactions : { data (base64) } ou { uri }, où qu'elle soit (steps[].content[], outputs…) */
function trouverVideo(o, n = 0) {
  if (!o || typeof o !== 'object' || n > 8) return null;
  const mime = o.mime_type || o.mimeType || '';
  if ((o.type === 'video' || /^video\//.test(mime)) && (o.data || o.uri || o.file_uri)) return { data: o.data, uri: o.uri || o.file_uri };
  for (const v of Array.isArray(o) ? o : Object.values(o)) { const r = trouverVideo(v, n + 1); if (r) return r; }
  return null;
}

/* un clip 9:16 de `secondes` (3 à 15). Renvoie { mp4: Buffer, modele, usd, duree } ou lance une erreur codée :
   no_key, budget, bloque, quota, api, temps */
async function clip({ key, prompt, secondes = DUREE, modele = 'auto', qualite = 'fast', budget = null, f = fetch, attente = 2e4, maxMs = 12 * 60e3 }) {
  if (!key) throw err('Aucune clé API Gemini', 'no_key');
  const texte = String(prompt || '').trim().slice(0, 6000); if (texte.length < 10) throw err('Prompt vide', 'api');
  const veo = /^veo-/.test(modele || ''), d = veo ? DUREE : duree(secondes), q = gamme(qualite), usd = prixClip(q, d);
  const run = async () => {
    if (budget && budget.reste < usd) throw err(`Budget vidéo du mois atteint (${budget.max} $)`, 'budget');
    const h = { 'x-goog-api-key': key, 'content-type': 'application/json' };
    const mp4 = veo ? await viaVeo(f, h, modele, texte, attente, maxMs) : await viaOmni(f, h, texte, d, q, attente, maxMs);
    return { mp4, modele: veo ? modele : OMNI, usd, duree: d };
  };
  const p = enCours.then(run, run); enCours = p.catch(() => { }); return p;
}

async function verifier(r, nom) {
  if (r.status === 401 || r.status === 403) throw err(`Clé API refusée pour ${nom} (API non activée, ou facturation absente)`, 'no_key');
  if (r.status === 404) throw err(`Modèle ${nom} introuvable pour cette clé`, 'api');
  if (r.status === 429) throw err(`${nom} : quota atteint (facturation activée ?)`, 'quota');
  if (!r.ok) { const t = await r.text(); throw err(`${nom} : ${r.status} ${t.slice(0, 300)}`, bloque(t) ? 'bloque' : 'api'); }
}

async function viaOmni(f, h, texte, d, q, attente, maxMs) {
  const r = await f(`${API}/interactions`, { method: 'POST', headers: h, body: JSON.stringify({ model: OMNI, input: texte, response_format: { type: 'video', aspect_ratio: '9:16', resolution: RESOLUTION[q], duration: `${d}s` } }) });
  await verifier(r, 'Gemini Omni');
  let j = await r.json(); const t0 = Date.now();
  /* réponse directe la plupart du temps ; sinon on relit l'interaction jusqu'à la fin */
  while (!trouverVideo(j) && j.id && /progress|queued|running|pending/i.test(j.status || '')) {
    if (Date.now() - t0 > maxMs) throw err('Gemini Omni : pas de clip au bout de 12 min', 'temps');
    await new Promise(res => setTimeout(res, attente));
    const s = await f(`${API}/interactions/${encodeURIComponent(j.id)}`, { headers: h }); await verifier(s, 'Gemini Omni'); j = await s.json();
  }
  if (/fail|error|cancel/i.test(j.status || '') || j.error) { const m = (j.error && j.error.message) || j.status; throw err(`Gemini Omni : ${m}`, bloque(m) ? 'bloque' : 'api'); }
  const v = trouverVideo(j);
  if (!v) throw err(`Gemini Omni n'a pas rendu de clip${j.status ? ` (${j.status})` : ''}`, bloque(JSON.stringify(j).slice(0, 2000)) ? 'bloque' : 'api');
  if (v.data) return Buffer.from(v.data, 'base64');
  const dl = await f(v.uri, { headers: { 'x-goog-api-key': h['x-goog-api-key'] }, redirect: 'follow' });
  if (!dl.ok) throw err(`Gemini Omni : téléchargement impossible (${dl.status})`, 'api');
  return Buffer.from(await dl.arrayBuffer());
}

/* ancien chemin (modèle veo-… réglé à la main) */
async function viaVeo(f, h, m, texte, attente, maxMs) {
  const r = await f(`${API}/models/${encodeURIComponent(m)}:predictLongRunning`, { method: 'POST', headers: h, body: JSON.stringify({ instances: [{ prompt: texte }], parameters: { aspectRatio: '9:16', resolution: '720p' } }) });
  await verifier(r, 'Veo');
  let op = await r.json(); const t0 = Date.now();
  while (!op.done) {
    if (Date.now() - t0 > maxMs) throw err('Veo : pas de clip au bout de 12 min', 'temps');
    await new Promise(res => setTimeout(res, attente));
    const q = await f(`${API}/${op.name}`, { headers: h }); await verifier(q, 'Veo'); op = await q.json();
  }
  if (op.error) throw err(`Veo : ${op.error.message || 'échec'}`, bloque(op.error.message) ? 'bloque' : 'api');
  const rep = (op.response || {}).generateVideoResponse || {}, s = (rep.generatedSamples || [])[0], uri = s && s.video && s.video.uri;
  if (!uri) throw err(`Veo n'a pas rendu de clip${rep.raiMediaFilteredReasons ? ` (${[].concat(rep.raiMediaFilteredReasons).join(', ')})` : ''}`, rep.raiMediaFilteredCount ? 'bloque' : 'api');
  const d = await f(uri, { headers: { 'x-goog-api-key': h['x-goog-api-key'] }, redirect: 'follow' });
  if (!d.ok) throw err(`Veo : téléchargement impossible (${d.status})`, 'api');
  return Buffer.from(await d.arrayBuffer());
}

module.exports = { clip, prixClip, gamme, duree, trouverVideo, OMNI, RESOLUTION, PRIX_SECONDE, DUREE, DUREE_MIN, DUREE_MAX };
