/* Prompts Gemini (images Nano Banana, clips vidéo Gemini Omni / Veo) : longs, précis, justes du premier coup,
   pour ne jamais payer une génération pour rien.
   D'après les guides officiels de Google (Veo 3.1, octobre 2025 ; Nano Banana, décembre 2026 ; Gemini Omni, 2026) :
   - vidéo : [Cinématographie] + [Sujet] + [Action] + [Décor] + [Style et ambiance] ; la caméra d'abord (« le levier
     le plus fort »), un mouvement de caméra par clip, les temps de l'action en timecodes « [00:00-00:03] », le son
     décrit à part (ici : ambiance seulement, jamais de dialogue : OMNIS parle par-dessus) ;
   - image : une scène racontée en phrases, pas une liste de mots-clés ; [Sujet] + [Action] + [Lieu] + [Composition] +
     [Style] ; nommer chaque source de lumière ; décrire ce qu'on veut plutôt que ce qu'on ne veut pas, les « no … »
     gardés pour les exclusions nettes (texte, logos, filigrane) ;
   - STYLES : des styles complets, recopiés mot pour mot dans chaque prompt d'une vidéo (même rendu d'un plan à l'autre) ;
   - verifierPrompt : contrôle automatique AVANT qu'OMNIS le voie et AVANT l'envoi chez Google ; un prompt qui échoue
     est réécrit une fois par Claude, sinon il ne part pas ;
   - cleVisuel : un prompt identique déjà généré est réutilisé (aucune nouvelle génération).
   Fonctions pures (test : test/prompts.test.cjs). */

/* chaque style : un nom pour toi, et le bloc anglais recopié tel quel dans le prompt (sa première phrase sert de signature) */
export const STYLES = {
  omnis: { nom: 'OMNIS (maison)', texte: 'Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean.' },
  cinema: { nom: 'Cinéma réaliste', texte: 'Photoreal cinematic look, shot on a full-frame cinema camera with a 35mm anamorphic lens. Shallow depth of field with soft oval bokeh, subtle organic film grain, teal-and-amber color grade with rich blacks, motivated practical lighting only.' },
  vhs80: { nom: 'Cassette VHS années 80', texte: 'Authentic 1980s home-video aesthetic, as if recorded on a consumer VHS camcorder. Slightly soft image with gentle chroma bleed, faint horizontal scan lines and tape noise, warm oversaturated reds and yellows, harsh on-camera light with hard shadows.' },
  pateamodeler: { nom: 'Pâte à modeler (stop motion)', texte: 'Handmade stop-motion claymation look. Plasticine characters with visible fingerprints and tool marks, a miniature set built from felt, cardboard and painted wood, slightly jittery twelve-frames-per-second motion, warm tungsten practical lights on a tabletop scale.' },
  anime: { nom: 'Animation 2D façon anime', texte: 'Hand-drawn 2D anime-inspired cel animation. Clean confident ink outlines, flat cel shading with one soft shadow tone, painterly watercolor background art, saturated sky gradients, dynamic speed lines reserved for the fastest action.' },
  neon: { nom: 'Néon synthwave', texte: 'Retro-futurist synthwave night aesthetic. Wet asphalt mirroring magenta and cyan neon tubes, low drifting fog, deep violet shadows, a glowing horizon gradient from hot pink to indigo, crisp reflections and light bloom on every edge.' },
  docu: { nom: 'Documentaire caméra à l\'épaule', texte: 'Handheld documentary realism. 28mm lens at eye level, slight natural camera sway, available light only, muted true-to-life colors, gentle highlight roll-off, real textures with dust, scratches and fingerprints left visible.' },
  macro: { nom: 'Macro produit', texte: 'High-end macro product photography. 100mm macro lens, razor-thin depth of field, seamless matte black backdrop, two crisp strip rim lights and a soft overhead softbox, tiny dust motes glinting in the light, every surface texture sharp.' },
  pixel: { nom: 'Pixel art 16 bits', texte: 'Detailed 16-bit pixel art in the style of classic console games. Limited 32-color palette, crisp square pixels with no anti-aliasing, dithered gradients, layered parallax backgrounds, chunky readable silhouettes, warm sunset or cool night palettes, every light shown as stepped bands of color.' },
  papier: { nom: 'Papier découpé', texte: 'Layered paper-cut collage. Visible paper fibers and torn deckled edges, soft drop shadows between stacked layers, muted pastel palette with one bold vermilion accent, gentle diorama depth as if lit from above by a desk lamp.' },
};
const signature = k => STYLES[k].texte.split('.')[0];
/* le style recopié dans un prompt (ou null) */
export function styleDuPrompt(prompt) {
  const p = String(prompt || '').toLowerCase().replace(/\s+/g, ' ');
  return Object.keys(STYLES).find(k => p.includes(signature(k).toLowerCase())) || null;
}

/* durée d'un clip lue dans ses timecodes (« [00:06-00:10] » -> 10), ou null */
export function dureePrompt(prompt) {
  const t = segments(prompt); return t.length ? t[t.length - 1][1] : null;
}
function segments(prompt) {
  const s = []; const re = /\[\s*(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})\s*\]/g; let m;
  while ((m = re.exec(String(prompt || '')))) s.push([+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
  return s;
}

export const GABARIT = {
  image: `IMAGE PROMPTS (Nano Banana). English, 90 to 260 words, written as flowing descriptive sentences (a scene told like a photographer's brief, never a keyword list), in this order:
1. Subject: exactly who or what is in frame, with concrete physical details (materials, finish, colors, size, pose, facial expression).
2. Action: the precise moment shown, matching what the voice says on that line.
3. Location and context: where it happens, with two or three specific props that serve the sentence (no generic background).
4. Composition: "vertical 9:16", shot size (close-up, medium shot, wide shot…), camera angle and lens (e.g. "low angle, 24mm lens"), where the subject sits in the frame, and the bottom third kept calm and uncluttered for subtitles.
5. Lighting: name every light source with its direction and color (e.g. "a cold cyan rim light from the left and the warm orange glow of a monitor on the face").
6. Style: copy the chosen style block word for word (same block in every prompt of the video).
7. Last sentence, always: "No text, no letters, no logos, no watermark, no real person."
Describe what you want instead of what you don't (say "an empty desk" rather than "no clutter"). Never use filler words (beautiful, stunning, amazing, epic, high quality, 4k, 8k, masterpiece, trending, hyper-realistic, award-winning): describe the thing itself.`,
  video: (dmax = 10) => `CLIP PROMPTS (Gemini video). English, 130 to 340 words, in this order:
1. Cinematography first: shot size, angle, lens and ONE camera movement for the whole clip ("Medium close-up, eye level, 35mm lens, slow push-in"), plus "vertical 9:16, single continuous shot, no cuts".
2. Subject: who or what is in frame, with concrete physical details.
3. Context: where, with two or three specific props.
4. Action, beat by beat, with timecodes covering the whole clip from 00:00, one line per beat of 2 to 5 seconds: "[00:00-00:03] …", "[00:03-00:06] …". The clip lasts as long as the spoken line it covers (3 to ${dmax} seconds); the last timecode ends at that duration. Describe motion with verbs and speed ("slowly tilts its head", "snaps open"), and what the camera reveals at each beat.
5. Style and ambiance: copy the chosen style block word for word, then the mood and every light source (direction, color).
6. Audio, on its own line: "Audio: no dialogue, no voice, no music. Ambient sound only: …" (two precise sounds), because OMNIS speaks over the clip.
7. Last sentence, always: "No text, no letters, no logos, no watermark, no real person."
Describe what you want instead of what you don't. Never use filler words (beautiful, stunning, amazing, epic, high quality, 4k, 8k, masterpiece, trending, cinematic masterpiece).`,
};

/* la barre de qualité : deux prompts complets écrits selon le gabarit, au style maison */
export const EXEMPLES = {
  image: `A small round robot with a mirror-polished chrome head the size of a grapefruit and two glowing cyan oval eyes sits cross-legged on the edge of a cluttered gaming desk, holding a crumpled sticky note in both tiny hands and staring at it with wide, alarmed eyes, as if it has just read terrible news. Around it, a mechanical keyboard with one missing keycap, a cold mug of coffee with a skin on top, and a tangle of USB cables spilling off the desk. Vertical 9:16, medium close-up, slightly low angle with a 35mm lens, the robot placed in the upper two thirds of the frame, the bottom third kept calm on the dark desk surface for subtitles. A cold cyan rim light from the monitor behind traces the robot's silhouette, while a warm orange desk lamp from the right reflects as a soft highlight across its chrome head. Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. No text, no letters, no logos, no watermark, no real person.`,
  video: `Medium shot, eye level, 35mm lens, slow push-in for the whole clip, vertical 9:16, single continuous shot, no cuts. A small round robot with a mirror-polished chrome head and two glowing cyan oval eyes clings with both arms to the frame of a desktop PC case fan. The scene is a dark bedroom at night: a gaming desk, an energy drink can, a tangle of RGB cables glowing faintly.
[00:00-00:03] The fan starts to spin faster and faster; the robot's eyes widen and its little legs swing in the airflow, loose papers flutter off the desk.
[00:03-00:06] The whole fan lifts off the desk like a tiny rocket, trailing a few sparks; the robot holds on, its eyes squeezed into happy crescents.
[00:06-00:08] The camera finishes its push-in on the robot's face as it rises past the monitor glow, hair-thin cables swaying below.
Stylized 3D animated render with soft clay-like shading and rounded friendly shapes. Palette of deep charcoal, midnight navy and graphite, with electric cyan #4fd1ff as the only accent color, used for glows, screens and eyes. Gentle volumetric haze, smooth subsurface materials, crisp silhouettes, playful but clean. Mood: absurd and triumphant. A cold cyan glow from the monitor on the left, warm orange sparks lighting the robot from below.
Audio: no dialogue, no voice, no music. Ambient sound only: a fan motor whining up to a high pitch, papers rustling.
No text, no letters, no logos, no watermark, no real person.`,
};

const FR = /\b(le|la|les|des|une|avec|dans|sur|pour|est|qui|sans|du|au|aux|et)\b/gi, EN = /\b(the|a|an|with|in|on|of|and|is|no|from|at|its|to)\b/gi;
const VAGUE = /\b(beautiful|stunning|amazing|awesome|epic|high[- ]quality|best quality|ultra[- ]detailed|4k|8k|masterpiece|trending|hyper[- ]?realistic|award[- ]winning)\b/i;
const TEXTE_DANS_IMAGE = /\b(with the (text|words?|caption)|that says|saying ["“']|caption reading|title reading|written ["“'])/i;
const PLUSIEURS_PLANS = /\b(cut to|then cuts?|scene 2|shot 2|second shot|next scene|montage of|split screen|jump cut)\b/i;
const CAMERA = /\b(push[- ]in|pull[- ]out|pull[- ]back|dolly|pan|tilt|tracking|static shot|locked[- ]off|orbit|arc shot|crane|zoom|handheld)\b/i;
const MOUVEMENTS = /\b(push[- ]in|pull[- ]out|pull[- ]back|dolly (in|out|left|right)|pan (left|right)|tilt (up|down)|tracking shot|orbit|arc shot|crane (up|down|shot)|zoom (in|out)|whip pan)\b/gi;
const LUMIERE = /\b(light|lit|lighting|glow|glowing|backlit|rim light|neon|sunlight|lamp|softbox)\b/i;
const CADRAGE = /\b(close[- ]up|medium shot|medium close[- ]up|wide shot|full shot|extreme close|over[- ]the[- ]shoulder|top[- ]down|low angle|high angle|eye[- ]level|eye level)\b/i;
const MARQUES = /\b(apple|iphone|macbook|nike|adidas|coca[- ]cola|pepsi|samsung|google|microsoft|windows logo|playstation|xbox|nintendo|fl studio logo|tiktok logo|youtube logo|disney|pixar|ghibli|marvel|pokemon|mario|red bull|monster energy)\b/i;

const mots = s => String(s || '').trim().split(/\s+/).filter(Boolean);

/* [] si le prompt est bon ; sinon les problèmes, en français, pour Claude (réécriture) et pour toi (affichage).
   o.dureeMax : durée de clip la plus longue permise (10 s par l'abonnement Gemini, 15 s par l'API) */
export function verifierPrompt(prompt, type = 'image', o = {}) {
  const p = String(prompt || '').replace(/\s+/g, ' ').trim(), n = mots(p).length, out = [];
  const [min, max] = type === 'video' ? [130, 340] : [90, 260];
  if (n < min) out.push(`trop court (${n} mots, ${min} au moins) : il manque des détails, Gemini va inventer`);
  if (n > max) out.push(`trop long (${n} mots, ${max} au plus) : Gemini en oublie une partie`);
  const fr = (p.match(FR) || []).length, en = (p.match(EN) || []).length;
  if (fr > en) out.push('pas en anglais');
  if (!/9\s*:\s*16|vertical/i.test(p)) out.push('cadrage vertical 9:16 absent');
  if (!CADRAGE.test(p)) out.push('taille de plan ou angle absent (close-up, medium shot, low angle…)');
  if (!LUMIERE.test(p)) out.push('lumière non décrite (chaque source, sa direction, sa couleur)');
  if (!o.styleLibre && !styleDuPrompt(p)) out.push('bloc de style absent : recopie mot pour mot un des styles proposés');
  if (o.styleLibre && !/\b(stylized|photoreal|illustrat\w*|render\w*|animation|film|painted|pixel|claymation|collage)\b/i.test(p)) out.push('style non décrit (rendu, palette, matières)');
  if (!/\bno text\b/i.test(p)) out.push('« No text » absent : Gemini risque d\'écrire dans l\'image');
  if (!/\bno real person\b/i.test(p)) out.push('« no real person » absent');
  if (VAGUE.test(p)) out.push(`mot vague « ${p.match(VAGUE)[0]} » : il ne dit rien à Gemini, décris plutôt`);
  if (TEXTE_DANS_IMAGE.test(p)) out.push('demande du texte dans l\'image : le montage pose les textes');
  const m = p.match(MARQUES); if (m) out.push(`marque, studio ou personnage protégé « ${m[0]} »`);
  if (type === 'video') {
    const dmax = o.dureeMax || 10, seg = segments(p);
    if (!CAMERA.test(p.split(' ').slice(0, 30).join(' '))) out.push('la caméra doit venir en premier (plan, angle, objectif, un mouvement)');
    const mv = new Set((p.match(MOUVEMENTS) || []).map(x => x.toLowerCase().replace(/[- ]/g, '')));
    if (mv.size > 1) out.push(`plusieurs mouvements de caméra (${[...mv].join(', ')}) : un seul par clip`);
    if (PLUSIEURS_PLANS.test(p)) out.push('plusieurs plans dans un clip : un seul plan continu');
    if (!/single (continuous )?shot|one continuous shot|no cuts/i.test(p)) out.push('« single continuous shot, no cuts » absent');
    if (!/no dialogue|no voice/i.test(p)) out.push('« Audio: no dialogue, no voice » absent (OMNIS parle par-dessus)');
    if (seg.length < 2) out.push('l\'action n\'est pas découpée en timecodes « [00:00-00:03] … » (2 au moins)');
    else {
      if (seg[0][0] !== 0) out.push('le premier timecode doit commencer à 00:00');
      if (seg.some((s, k) => k && s[0] !== seg[k - 1][1])) out.push('timecodes pas bout à bout (trou ou chevauchement)');
      if (seg.some(s => s[1] - s[0] < 1 || s[1] - s[0] > 5)) out.push('un temps d\'action dure moins de 1 s ou plus de 5 s');
      const d = seg[seg.length - 1][1];
      if (d < 3 || d > dmax) out.push(`durée ${d} s : entre 3 et ${dmax} s`);
    }
  }
  return out;
}

/* les prompts d'une même vidéo doivent partager le même style (sinon le rendu change d'un plan à l'autre) */
export function stylesMelanges(prompts) {
  const s = new Set(prompts.map(styleDuPrompt).filter(Boolean)); return s.size > 1 ? [...s] : null;
}

/* même visuel (type + prompt, espaces et casse ignorés) = même clé : on réutilise le fichier au lieu de régénérer */
export function cleVisuel(type, prompt) {
  const s = (type === 'video' ? 'v:' : 'i:') + String(prompt || '').toLowerCase().replace(/\s+/g, ' ').trim();
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/* la liste des styles, telle que Claude la reçoit */
export const stylesTxt = () => Object.entries(STYLES).map(([k, s]) => `- ${k} (${s.nom}) : « ${s.texte} »`).join('\n');

/* la demande de réécriture envoyée à Claude pour les prompts qui ont échoué (une seule fois) */
export function corrigerPrompt(liste, o = {}) {
  const types = [...new Set(liste.map(x => x.type === 'video' ? 'video' : 'image'))];
  return `Certains prompts ne passent pas le contrôle automatique. Réécris SEULEMENT ceux-ci, en gardant leur idée, leur ligne, leur type et leur style, et en suivant exactement le gabarit :\n\n${liste.map(x => `- ${x.type === 'video' ? 'clip' : 'image'} ligne ${x.ligne}${x.duree ? ` (la phrase dure environ ${x.duree} s)` : ''} : « ${x.prompt} »\n  problèmes : ${x.problemes.join(' ; ')}`).join('\n')}\n\n${types.map(t => t === 'video' ? GABARIT.video(o.dureeMax) : GABARIT.image).join('\n\n')}\n\nStyles (recopie le bloc entre guillemets mot pour mot) :\n${stylesTxt()}`;
}

/* ---------- atelier de prompts pour toi : une idée en français -> un prompt long et précis à coller dans Gemini ---------- */
export const PROMPT_SCHEMA = { type: 'object', additionalProperties: false, required: ['prompt', 'explication'], properties: { prompt: { type: 'string' }, explication: { type: 'string' } } };
/* o : { idee, type: 'image'|'video', style (clé de STYLES ou 'libre'), duree (s, clip), dureeMax, precedent, problemes } */
export function demandePrompt(o) {
  const t = o.type === 'video' ? 'video' : 'image', st = STYLES[o.style];
  const libre = !st ? `Style : invente un bloc de style complet de 30 à 50 mots (rendu, palette, matières, grain, lumière dominante) qui sert l'idée, et commence-le par « Stylized » ou « Photoreal » ; il doit être aussi précis que ceux-ci :\n${stylesTxt()}` : `Style imposé, recopie ce bloc MOT POUR MOT : « ${st.texte} »`;
  return `Tu es directeur de la photographie et prompt engineer pour ${t === 'video' ? 'la vidéo de Gemini (Gemini Omni, qui a remplacé Veo)' : 'les images de Gemini (Nano Banana)'}. Le créateur décrit ce qu'il veut, en français, parfois vite : ton travail est d'en faire UN prompt anglais long, hyper précis, qui décrit exactement l'ambiance, le sujet, la lumière et le mouvement, pour obtenir ce qu'il imagine du premier coup (chaque génération coûte, il n'y en aura pas d'autre).
Ne change pas son idée : précise-la. Là où il ne dit rien, choisis ce qui la sert le mieux et dis-le dans l'explication. Format vertical 9:16 (TikTok).${t === 'video' ? ` Le clip dure ${o.duree || 8} s : le dernier timecode finit à ${o.duree || 8} s.` : ''}

Son idée : « ${String(o.idee || '').trim().slice(0, 2000)} »

${libre}

${t === 'video' ? GABARIT.video(o.dureeMax || 10) : GABARIT.image}

Exemple au niveau attendu :
${t === 'video' ? EXEMPLES.video : EXEMPLES.image}
${o.precedent ? `\nTa version précédente ne passait pas le contrôle automatique : « ${o.precedent} »\nProblèmes : ${(o.problemes || []).join(' ; ')}\nCorrige-les sans perdre l'idée.\n` : ''}
Réponds avec prompt (le prompt anglais, rien d'autre dedans) et explication (en français, 2 ou 3 phrases : les choix que tu as faits là où il n'avait rien précisé).`;
}
