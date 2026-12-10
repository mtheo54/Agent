/* Prompts Gemini (images Nano Banana, clips Veo) : pointus du premier coup, pour ne jamais payer une génération pour rien.
   - GABARIT : la structure exigée de Claude (sujet, action, décor, caméra, lumière, style, contraintes) ;
   - verifierPrompt : contrôle automatique AVANT qu'OMNIS le voie et AVANT l'envoi chez Google (pas un mot vague, pas de
     texte dans l'image, cadrage 9:16, un seul plan pour un clip…) ; un prompt qui échoue est réécrit une fois par Claude,
     sinon il ne part pas ;
   - cleVisuel : un prompt identique déjà généré est réutilisé (aucune nouvelle génération).
   Fonctions pures (test : test/prompts.test.cjs). */

export const GABARIT = {
  image: `Write each image prompt in English, 50 to 150 words, as ONE paragraph that follows this order:
1. Subject: who/what is in frame, with concrete details (materials, colors, size, pose, expression).
2. Action or state: what is happening at this exact moment of the sentence.
3. Setting: where, with 2 or 3 precise props that serve the sentence (no generic background).
4. Framing: "vertical 9:16", shot size (close-up, medium shot…), angle, subject centered, empty space at the bottom third for subtitles.
5. Lighting: source, direction and color (e.g. "cold cyan rim light from the left, warm monitor glow on the face").
6. Style: the channel style (clean illustrated render, dark palette with cyan #4fd1ff accents), consistent across the video.
7. Constraints, always last: "No text, no letters, no logos, no watermark, no real person."
Never use filler words (beautiful, stunning, amazing, high quality, 4k, 8k, masterpiece, trending, hyper-realistic).`,
  video: `Write each clip prompt in English, 60 to 170 words, as ONE paragraph that follows this order:
1. Subject: who/what is in frame, with concrete details (materials, colors, pose).
2. Action over the 8 seconds: ONE continuous action, beginning → end (e.g. "slowly turns its head toward the camera, eyes brighten").
3. Setting: where, with 2 or 3 precise props.
4. Camera: ONE simple move for the whole clip ("slow push-in", "static shot", "slow dolly left"), "single continuous shot, no cuts", "vertical 9:16".
5. Lighting: source, direction and color.
6. Style: the channel style (clean illustrated render, dark palette with cyan #4fd1ff accents).
7. Audio: "No dialogue, no voice" (OMNIS speaks over it).
8. Constraints, always last: "No text, no letters, no logos, no watermark, no real person."
Never use filler words (beautiful, stunning, amazing, high quality, 4k, 8k, masterpiece, trending, cinematic masterpiece).`,
};

const FR = /\b(le|la|les|des|une|avec|dans|sur|pour|est|qui|sans|du|au|aux|et)\b/gi, EN = /\b(the|a|an|with|in|on|of|and|is|no|from|at|its|to)\b/gi;
const VAGUE = /\b(beautiful|stunning|amazing|awesome|epic|high[- ]quality|best quality|ultra[- ]detailed|4k|8k|masterpiece|trending|hyper[- ]?realistic|award[- ]winning)\b/i;
const TEXTE_DANS_IMAGE = /\b(with the (text|words?|caption)|that says|saying ["“']|caption reading|title reading|written ["“'])/i;
const PLUSIEURS_PLANS = /\b(cut to|then cuts?|scene 2|shot 2|second shot|next scene|montage of|split screen)\b/i;
const CAMERA = /\b(push[- ]in|pull[- ]out|dolly|pan|tilt|tracking|static shot|locked[- ]off|orbit|crane|zoom)\b/i;
const LUMIERE = /\b(light|lit|lighting|glow|glowing|backlit|rim light|neon|sunlight|lamp)\b/i;
const STYLE = /\b(style|illustrat\w*|render\w*|cartoon|3d|flat|stylized|painted|cel[- ]shaded)\b/i;
const CADRAGE = /\b(close[- ]up|medium shot|wide shot|full shot|extreme close|over[- ]the[- ]shoulder|top[- ]down|low angle|high angle|eye[- ]level)\b/i;
const MARQUES = /\b(apple|iphone|macbook|nike|adidas|coca[- ]cola|pepsi|samsung|google|microsoft|windows logo|playstation|xbox|nintendo|fl studio logo|tiktok logo|youtube logo|disney|marvel|pokemon|mario)\b/i;

const mots = s => String(s || '').trim().split(/\s+/).filter(Boolean);

/* [] si le prompt est bon ; sinon les problèmes, en français, pour Claude (réécriture) et pour toi (affichage) */
export function verifierPrompt(prompt, type = 'image') {
  const p = String(prompt || '').replace(/\s+/g, ' ').trim(), n = mots(p).length, out = [];
  const [min, max] = type === 'video' ? [60, 170] : [50, 150];
  if (n < min) out.push(`trop court (${n} mots, ${min} au moins) : il manque des détails, Gemini va inventer`);
  if (n > max) out.push(`trop long (${n} mots, ${max} au plus) : Gemini en oublie une partie`);
  const fr = (p.match(FR) || []).length, en = (p.match(EN) || []).length;
  if (fr > en) out.push('pas en anglais');
  if (!/9\s*:\s*16|vertical/i.test(p)) out.push('cadrage vertical 9:16 absent');
  if (!CADRAGE.test(p)) out.push('taille de plan absente (close-up, medium shot…)');
  if (!LUMIERE.test(p)) out.push('lumière non décrite (source, direction, couleur)');
  if (!STYLE.test(p)) out.push('style non précisé (celui de la chaîne)');
  if (!/\bno text\b/i.test(p)) out.push('« No text » absent : Gemini risque d\'écrire dans l\'image');
  if (!/\bno (real )?(person|people|human)|no real person/i.test(p)) out.push('« no real person » absent');
  if (VAGUE.test(p)) out.push(`mot vague « ${p.match(VAGUE)[0]} » : il ne dit rien à Gemini, décris plutôt`);
  if (TEXTE_DANS_IMAGE.test(p)) out.push('demande du texte dans l\'image : le montage pose les textes');
  const m = p.match(MARQUES); if (m) out.push(`marque ou personnage protégé « ${m[0]} »`);
  if (type === 'video') {
    if (!CAMERA.test(p)) out.push('mouvement de caméra absent (un seul : slow push-in, static shot…)');
    if (PLUSIEURS_PLANS.test(p)) out.push('plusieurs plans dans un clip de 8 s : un seul plan continu');
    if (!/single (continuous )?shot|one continuous shot|no cuts/i.test(p)) out.push('« single continuous shot, no cuts » absent');
    if (!/no (dialogue|voice|speech)/i.test(p)) out.push('« no dialogue, no voice » absent (OMNIS parle par-dessus)');
  }
  return out;
}

/* même visuel (type + prompt, espaces et casse ignorés) = même clé : on réutilise le fichier au lieu de régénérer */
export function cleVisuel(type, prompt) {
  const s = (type === 'video' ? 'v:' : 'i:') + String(prompt || '').toLowerCase().replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/* la demande de réécriture envoyée à Claude pour les prompts qui ont échoué (une seule fois) */
export function corrigerPrompt(liste) {
  return `Certains prompts ne passent pas le contrôle automatique. Réécris SEULEMENT ceux-ci, en gardant leur idée, leur ligne et leur type, et en suivant exactement le gabarit :\n\n${liste.map(x => `- ${x.type === 'video' ? 'clip' : 'image'} ligne ${x.ligne} : « ${x.prompt} »\n  problèmes : ${x.problemes.join(' ; ')}`).join('\n')}\n\n${[...new Set(liste.map(x => x.type === 'video' ? 'video' : 'image'))].map(t => GABARIT[t]).join('\n\n')}`;
}
