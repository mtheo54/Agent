/* Nano Banana (Gemini) : les images des vidéos d'OMNIS.
   Ne part jamais d'ici un prompt qui n'a pas été écrit par Claude ET accepté par OMNIS dans l'atelier (omnis.js).
   L'abonnement Gemini (Google AI Pro) ne couvre pas l'API : une clé API Gemini (Google AI Studio) est facturée à
   l'usage, à part. Les crédits Google Cloud mensuels de l'abonnement Pro peuvent la payer (voir le README).
   Garde-fous : budget mensuel en dollars (estimé), nombre d'images par vidéo borné, une requête à la fois. */
const API = 'https://generativelanguage.googleapis.com/v1beta';
/* modèles d'images connus, du plus récent au plus ancien : utilisés si la liste des modèles est illisible */
const CONNUS = ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3-pro-image', 'gemini-2.5-flash-image'];
/* sortie image facturée au jeton (30 $ par million chez Nano Banana 3 et 2.1, à revérifier sur la page des prix de Google) ;
   sans compte de jetons dans la réponse, une image 1K est comptée 0,04 $ (un peu plus que le prix annoncé : prudence) */
const PRIX_SORTIE = 30, PRIX_ENTREE = 0.5, PRIX_IMAGE = 0.04;

let cacheModele = null; /* { nom, le } : la liste des modèles est relue une fois par jour */
let enCours = Promise.resolve();

const version = n => (String(n).match(/\d+(?:\.\d+)?/g) || []).map(Number);
const plusRecent = (a, b) => { const x = version(a), y = version(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };

/* le modèle Nano Banana le plus récent que cette clé peut appeler (hors « preview » s'il y a mieux) */
async function choisirModele(key, f = fetch) {
  if (cacheModele && Date.now() - cacheModele.le < 864e5) return cacheModele.nom;
  let nom = null;
  try {
    const r = await f(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
    if (r.ok) {
      const j = await r.json(), noms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => String(m.name || '').replace(/^models\//, ''));
      const banane = noms.filter(n => /nano-banana/.test(n)), images = noms.filter(n => /-image(-|$)/.test(n));
      const pool = banane.length ? banane : images, stables = pool.filter(n => !/preview|exp/.test(n));
      nom = (stables.length ? stables : pool).sort(plusRecent).pop() || null;
    }
  } catch { /* réseau : on retombe sur la liste connue */ }
  nom = nom || CONNUS[0];
  cacheModele = { nom, le: Date.now() };
  return nom;
}

/* coût estimé d'une réponse (dollars) */
function cout(usage) {
  if (!usage || !usage.candidatesTokenCount) return PRIX_IMAGE;
  return ((usage.promptTokenCount || 0) * PRIX_ENTREE + usage.candidatesTokenCount * PRIX_SORTIE) / 1e6;
}

/* une image 9:16 pour un prompt. Renvoie { png: Buffer, mime, modele, usd } ou lance une erreur avec un code :
   no_key, budget, bloque (refusé par les filtres de Google), quota, api */
async function image({ key, prompt, modele = 'auto', ratio = '9:16', taille = '1K', budget = null, f = fetch }) {
  if (!key) throw Object.assign(new Error('Aucune clé API Gemini'), { code: 'no_key' });
  if (budget && budget.reste <= PRIX_IMAGE) throw Object.assign(new Error(`Budget Gemini du mois atteint (${budget.max} $)`), { code: 'budget' });
  const texte = String(prompt || '').trim().slice(0, 4000); if (texte.length < 10) throw Object.assign(new Error('Prompt vide'), { code: 'api' });
  const run = async () => {
    const m = modele && modele !== 'auto' ? modele : await choisirModele(key, f);
    const corps = taille => ({ contents: [{ role: 'user', parts: [{ text: texte }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio, ...(taille ? { imageSize: taille } : {}) } } });
    const envoi = body => f(`${API}/models/${encodeURIComponent(m)}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let r = await envoi(corps(taille));
    /* un modèle qui ne connaît pas imageSize répond 400 : on redemande sans (taille par défaut, 1K) */
    if (r.status === 400 && taille) { const t = await r.text(); if (/imageSize|image_size/i.test(t)) r = await envoi(corps(null)); else throw Object.assign(new Error(`Gemini : ${t.slice(0, 300)}`), { code: 'api' }); }
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Clé API Gemini refusée (ou API non activée sur ce projet)'), { code: 'no_key' });
    if (r.status === 404) { cacheModele = null; throw Object.assign(new Error(`Modèle Gemini introuvable : ${m}`), { code: 'api' }); }
    if (r.status === 429) throw Object.assign(new Error('Gemini : trop de demandes ou quota atteint (facturation activée ?)'), { code: 'quota' });
    if (!r.ok) throw Object.assign(new Error(`Gemini : erreur ${r.status} ${(await r.text()).slice(0, 200)}`), { code: 'api' });
    const j = await r.json();
    if (j.promptFeedback && j.promptFeedback.blockReason) throw Object.assign(new Error(`Gemini a refusé le prompt (${j.promptFeedback.blockReason})`), { code: 'bloque' });
    const c = (j.candidates || [])[0], parts = (c && c.content && c.content.parts) || [];
    const img = parts.map(p => p.inlineData || p.inline_data).find(d => d && d.data && /^image\//.test(d.mimeType || d.mime_type || ''));
    if (!img) throw Object.assign(new Error(`Gemini n'a pas rendu d'image${c && c.finishReason ? ` (${c.finishReason})` : ''}`), { code: c && /SAFETY|PROHIBITED|BLOCK/.test(c.finishReason || '') ? 'bloque' : 'api' });
    return { png: Buffer.from(img.data, 'base64'), mime: img.mimeType || img.mime_type, modele: m, usd: cout(j.usageMetadata) };
  };
  /* une requête à la fois (le budget est vérifié entre deux) */
  const p = enCours.then(run, run); enCours = p.catch(() => { }); return p;
}

module.exports = { image, choisirModele, cout, plusRecent, CONNUS, PRIX_IMAGE, _reset: () => { cacheModele = null; } };
