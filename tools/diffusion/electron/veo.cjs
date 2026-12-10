/* Veo par l'API Gemini : les clips vidéo des vidéos d'OMNIS, quand le mode « API » est choisi dans les réglages.
   (L'autre mode, « Chrome », passe par ton abonnement dans gemini.google.com : tools/veo/omnis_veo.py.)
   Ne part jamais d'ici un prompt qui n'a pas été écrit par Claude ET accepté par OMNIS dans l'atelier (omnis.js).
   L'API est facturée à la seconde de vidéo, à part de l'abonnement Google AI Pro (ses crédits Cloud peuvent la payer).
   Appel long : predictLongRunning rend une opération qu'on relit jusqu'à ce qu'elle soit finie, puis on télécharge. */
const API = 'https://generativelanguage.googleapis.com/v1beta';
const { plusRecent } = require('./gemini.cjs');
/* modèles connus, du meilleur choix au plus ancien, si la liste des modèles est illisible */
const CONNUS = ['veo-3.1-fast-generate-preview', 'veo-3.1-generate-preview', 'veo-3.1-lite-generate-preview'];
/* dollars par seconde en 720p (prix publiés en octobre 2026, à revérifier) ; un clip fait 8 s */
const PRIX_SECONDE = { lite: 0.05, fast: 0.10, standard: 0.40 };
const DUREE = 8;
const gamme = m => /lite/.test(m) ? 'lite' : /fast/.test(m) ? 'fast' : 'standard';
const prixClip = m => PRIX_SECONDE[gamme(m)] * DUREE;

let cacheModele = null;
let enCours = Promise.resolve();
const err = (m, code) => Object.assign(new Error(m), { code });

/* le Veo le plus récent de la gamme voulue (fast par défaut : 4 fois moins cher que standard) */
async function choisirModele(key, qualite = 'fast', f = fetch) {
  if (cacheModele && cacheModele.qualite === qualite && Date.now() - cacheModele.le < 864e5) return cacheModele.nom;
  let nom = null;
  try {
    const r = await f(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
    if (r.ok) {
      const j = await r.json(), noms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('predictLongRunning')).map(m => String(m.name || '').replace(/^models\//, '')).filter(n => /^veo-/.test(n));
      const pool = noms.filter(n => gamme(n) === qualite), tous = pool.length ? pool : noms;
      nom = tous.sort(plusRecent).pop() || null;
    }
  } catch { /* réseau : liste connue */ }
  nom = nom || CONNUS.find(n => gamme(n) === qualite) || CONNUS[0];
  cacheModele = { nom, qualite, le: Date.now() };
  return nom;
}

/* un clip 9:16 de 8 s. Renvoie { mp4: Buffer, modele, usd } ou lance une erreur codée : no_key, budget, bloque, quota, api, temps */
async function clip({ key, prompt, modele = 'auto', qualite = 'fast', budget = null, f = fetch, attente = 2e4, maxMs = 12 * 60e3 }) {
  if (!key) throw err('Aucune clé API Gemini', 'no_key');
  const texte = String(prompt || '').trim().slice(0, 4000); if (texte.length < 10) throw err('Prompt vide', 'api');
  const run = async () => {
    const m = modele && modele !== 'auto' ? modele : await choisirModele(key, qualite, f), usd = prixClip(m);
    if (budget && budget.reste < usd) throw err(`Budget Veo du mois atteint (${budget.max} $)`, 'budget');
    const h = { 'x-goog-api-key': key, 'content-type': 'application/json' };
    const envoi = parametres => f(`${API}/models/${encodeURIComponent(m)}:predictLongRunning`, { method: 'POST', headers: h, body: JSON.stringify({ instances: [{ prompt: texte }], parameters: parametres }) });
    let r = await envoi({ aspectRatio: '9:16', resolution: '720p' });
    /* un modèle qui refuse un paramètre répond 400 : on redemande avec le seul format vertical */
    if (r.status === 400) { const t = await r.text(); if (/resolution/i.test(t)) r = await envoi({ aspectRatio: '9:16' }); else throw err(`Veo : ${t.slice(0, 300)}`, /safety|blocked|policy/i.test(t) ? 'bloque' : 'api'); }
    if (r.status === 401 || r.status === 403) throw err('Clé API refusée pour Veo (API non activée, ou facturation absente)', 'no_key');
    if (r.status === 404) { cacheModele = null; throw err(`Modèle Veo introuvable : ${m}`, 'api'); }
    if (r.status === 429) throw err('Veo : quota atteint (facturation activée ?)', 'quota');
    if (!r.ok) throw err(`Veo : erreur ${r.status} ${(await r.text()).slice(0, 200)}`, 'api');
    let op = await r.json(); const t0 = Date.now();
    while (!op.done) {
      if (Date.now() - t0 > maxMs) throw err('Veo : pas de clip au bout de 12 min', 'temps');
      await new Promise(res => setTimeout(res, attente));
      const q = await f(`${API}/${op.name}`, { headers: { 'x-goog-api-key': key } });
      if (!q.ok) throw err(`Veo : suivi impossible (${q.status})`, 'api');
      op = await q.json();
    }
    if (op.error) throw err(`Veo : ${op.error.message || 'échec'}`, /safety|blocked|policy|filter/i.test(op.error.message || '') ? 'bloque' : 'api');
    const rep = (op.response || {}).generateVideoResponse || {}, s = (rep.generatedSamples || [])[0];
    const uri = s && s.video && s.video.uri;
    if (!uri) throw err(`Veo n'a pas rendu de clip${rep.raiMediaFilteredReasons ? ` (${[].concat(rep.raiMediaFilteredReasons).join(', ')})` : ''}`, rep.raiMediaFilteredCount ? 'bloque' : 'api');
    const d = await f(uri, { headers: { 'x-goog-api-key': key }, redirect: 'follow' });
    if (!d.ok) throw err(`Veo : téléchargement impossible (${d.status})`, 'api');
    return { mp4: Buffer.from(await d.arrayBuffer()), modele: m, usd };
  };
  const p = enCours.then(run, run); enCours = p.catch(() => { }); return p;
}

module.exports = { clip, choisirModele, prixClip, gamme, CONNUS, PRIX_SECONDE, DUREE, _reset: () => { cacheModele = null; } };
