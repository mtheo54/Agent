/* Contrôle des prompts Gemini (src/prompts.js) : un prompt flou ne part jamais chez Google, un prompt déjà généré est repris.
   Usage : node test/prompts.test.cjs */
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
const IMG = 'A small round chrome robot with a glowing cyan visor and two round eyes sits on the edge of a gaming desk, gripping a PC case fan that has just lifted off like a tiny rocket, with sparks trailing behind it. Setting: a dark bedroom, a tangled RGB cable and an empty energy drink can on the desk. Vertical 9:16, medium shot, eye-level, subject centered, empty space in the bottom third for subtitles. Lighting: cold cyan rim light from the left, warm orange glow from the fan. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No text, no letters, no logos, no watermark, no real person.';
const CLIP = 'A small round chrome robot with a glowing cyan visor clings to a PC case fan on a gaming desk. Over eight seconds the fan spins faster, lifts off the desk and rises slowly while the robot holds on, its eyes widening. Setting: a dark bedroom, a tangled RGB cable and an energy drink can. Camera: slow push-in, single continuous shot, no cuts, vertical 9:16, medium shot. Lighting: cold cyan rim light from the left, warm orange glow from the fan motor. Style: clean illustrated render, dark palette with cyan #4fd1ff accents. No dialogue, no voice. No text, no letters, no logos, no watermark, no real person.';
(async () => {
  const P = await import('../src/prompts.js');
  check(P.verifierPrompt(IMG, 'image').length === 0, 'prompt d\'image au gabarit : accepté');
  check(P.verifierPrompt(CLIP, 'video').length === 0, 'prompt de clip au gabarit : accepté');
  const court = P.verifierPrompt('A robot on a desk, vertical 9:16, no text', 'image');
  check(court.some(x => /trop court/.test(x)) && court.some(x => /lumière/.test(x)) && court.some(x => /style/.test(x)), `prompt court et vague : refusé (${court.length} problèmes)`);
  check(P.verifierPrompt(IMG + ' Stunning, 8k, masterpiece.', 'image').some(x => /mot vague/.test(x)), 'mots creux (stunning, 8k, masterpiece) : refusés');
  check(P.verifierPrompt(IMG.replace('No text, ', ''), 'image').some(x => /No text/.test(x)), '« No text » oublié : refusé');
  check(P.verifierPrompt(IMG.replace('Vertical 9:16, ', ''), 'image').some(x => /9:16/.test(x)), 'cadrage vertical oublié : refusé');
  check(P.verifierPrompt(IMG + ' A poster with the text "OMNIS" on the wall.', 'image').some(x => /texte dans l'image/.test(x)), 'texte demandé dans l\'image : refusé');
  check(P.verifierPrompt(IMG.replace('gaming desk', 'Apple MacBook desk'), 'image').some(x => /marque/.test(x)), 'marque protégée : refusée');
  const fr = 'Un petit robot chromé avec des yeux cyan est assis sur le bureau dans une chambre sombre, il tient le ventilateur du PC qui décolle comme une fusée, plan moyen, vertical 9:16, lumière froide cyan de gauche, style illustré propre, palette sombre avec des accents cyan, pas de texte, no text, no real person, pas de logo et pas de personne réelle dans le cadre pour la vidéo';
  check(P.verifierPrompt(fr, 'image').some(x => /anglais/.test(x)), 'prompt en français : refusé');
  check(P.verifierPrompt(CLIP.replace('slow push-in, ', '') + ' Then cut to a second shot of the window.', 'video').some(x => /plusieurs plans/.test(x)), 'clip avec deux plans : refusé');
  check(P.verifierPrompt(CLIP.replace('No dialogue, no voice. ', ''), 'video').some(x => /dialogue/.test(x)), 'clip sans « no dialogue » : refusé');
  check(P.verifierPrompt(IMG, 'video').some(x => /caméra/.test(x)), 'un prompt d\'image n\'est pas un prompt de clip (pas de mouvement de caméra)');
  check(P.cleVisuel('image', IMG) === P.cleVisuel('image', '  ' + IMG.toUpperCase().replace(/ /g, '  ') + ' '), 'même prompt (casse, espaces) : même clé, donc repris sans régénérer');
  check(P.cleVisuel('image', IMG) !== P.cleVisuel('video', IMG) && P.cleVisuel('image', IMG) !== P.cleVisuel('image', IMG + '.'), 'type ou texte différent : clé différente');
  const c = P.corrigerPrompt([{ type: 'video', ligne: 3, prompt: 'x', problemes: ['trop court'] }]);
  check(c.includes('ligne 3') && c.includes('trop court') && c.includes('ONE simple move') && !c.includes('Write each image prompt'), 'demande de réécriture : seulement les prompts fautifs, avec le bon gabarit');
  if (fails) { console.log(`\n${fails} ÉCHEC(S)`); process.exit(1); } console.log('\nTOUT EST BON');
})();
