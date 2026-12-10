/* Prompts Gemini (src/prompts.js) : gabarit tiré des guides officiels de Google, contrôle avant tout envoi,
   style unique par vidéo, durée du clip lue dans ses timecodes, reprise d'un visuel déjà généré.
   Usage : node test/prompts.test.cjs */
let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
(async () => {
  const P = await import('../src/prompts.js');
  const IMG = P.EXEMPLES.image, CLIP = P.EXEMPLES.video;
  check(P.verifierPrompt(IMG, 'image').length === 0, `exemple d'image au gabarit : accepté (${IMG.split(/\s+/).length} mots)`);
  check(P.verifierPrompt(CLIP, 'video').length === 0, `exemple de clip au gabarit : accepté (${CLIP.split(/\s+/).length} mots)`);
  check(Object.values(P.STYLES).every(s => s.texte.split(/\s+/).length >= 30) && Object.keys(P.STYLES).length >= 8, `${Object.keys(P.STYLES).length} styles complets (30 mots au moins chacun)`);
  check(Object.keys(P.STYLES).every(k => P.styleDuPrompt(IMG.replace(P.STYLES.omnis.texte, P.STYLES[k].texte)) === k), 'chaque style est reconnu dans un prompt qui le recopie');
  for (const k of Object.keys(P.STYLES)) { const v = CLIP.replace(P.STYLES.omnis.texte, P.STYLES[k].texte), pb = P.verifierPrompt(v, 'video'); if (pb.length) check(false, `style ${k} : ${pb.join(' ; ')}`); }
  check(true, 'le clip d\'exemple passe le contrôle avec chacun des styles');
  const court = P.verifierPrompt('A robot on a desk, vertical 9:16, no text', 'image');
  check(court.some(x => /trop court/.test(x)) && court.some(x => /lumière/.test(x)) && court.some(x => /style/.test(x)), `prompt court et vague : refusé (${court.length} problèmes)`);
  check(P.verifierPrompt(IMG + ' Stunning, 8k, masterpiece.', 'image').some(x => /mot vague/.test(x)), 'mots creux (stunning, 8k, masterpiece) : refusés');
  check(P.verifierPrompt(IMG.replace('No text, ', ''), 'image').some(x => /No text/.test(x)), '« No text » oublié : refusé');
  check(P.verifierPrompt(IMG.replace('Vertical 9:16, ', ''), 'image').some(x => /9:16/.test(x)), 'cadrage vertical oublié : refusé');
  check(P.verifierPrompt(IMG.replace(P.STYLES.omnis.texte, 'Nice style.'), 'image').some(x => /style absent/.test(x)), 'bloc de style absent : refusé');
  check(P.verifierPrompt(IMG + ' A poster with the text "OMNIS" on the wall.', 'image').some(x => /texte dans l'image/.test(x)), 'texte demandé dans l\'image : refusé');
  check(P.verifierPrompt(IMG.replace('gaming desk', 'Apple desk'), 'image').some(x => /marque/.test(x)) && P.verifierPrompt(IMG.replace('Stylized', 'Pixar-like stylized'), 'image').some(x => /studio/.test(x)), 'marque ou studio protégé : refusé');
  check(P.verifierPrompt(IMG.replace(/\b(the|a|with|and|on|of|in)\b/g, 'le'), 'image').some(x => /anglais/.test(x)), 'prompt pas en anglais : refusé');
  /* clips */
  check(P.dureePrompt(CLIP) === 8 && P.dureePrompt(IMG) === null, 'durée du clip lue dans ses timecodes (8 s)');
  check(P.verifierPrompt(CLIP.replace('[00:06-00:08]', '[00:06-00:12]'), 'video', { dureeMax: 10 }).some(x => /durée 12 s/.test(x)), 'clip de 12 s refusé par l\'abonnement (10 s au plus)…');
  check(P.verifierPrompt(CLIP.replace('[00:06-00:08]', '[00:06-00:11]'), 'video', { dureeMax: 15 }).length === 0, '… accepté par l\'API (15 s au plus)');
  check(P.verifierPrompt(CLIP.replace('[00:03-00:06]', '[00:04-00:06]'), 'video').some(x => /bout à bout/.test(x)), 'timecodes avec un trou : refusés');
  check(P.verifierPrompt(CLIP.replace(/\[00:0\d-00:0\d\] /g, ''), 'video').some(x => /timecodes/.test(x)), 'action sans timecodes : refusée');
  check(P.verifierPrompt(CLIP.replace('[00:03-00:06]', '[00:03-00:09]').replace('[00:06-00:08]', '[00:09-00:10]'), 'video').some(x => /plus de 5 s/.test(x)), 'un temps d\'action de plus de 5 s : refusé');
  check(P.verifierPrompt(CLIP.replace('Medium shot, eye level, 35mm lens, slow push-in for the whole clip, ', '') .replace('papers rustling.', 'papers rustling. Medium shot, slow push-in.'), 'video').some(x => /caméra doit venir en premier/.test(x)), 'caméra pas en premier : refusé');
  check(P.verifierPrompt(CLIP.replace('slow push-in for the whole clip', 'slow push-in then a whip pan'), 'video').some(x => /plusieurs mouvements/.test(x)), 'deux mouvements de caméra : refusé');
  check(P.verifierPrompt(CLIP + ' Then cut to a second shot of the window.', 'video').some(x => /un seul plan/.test(x)), 'clip avec deux plans : refusé');
  check(P.verifierPrompt(CLIP.replace('no dialogue, no voice, ', ''), 'video').some(x => /dialogue/.test(x)), 'clip sans « no dialogue » : refusé');
  check(P.verifierPrompt(IMG, 'video').some(x => /timecodes/.test(x)), 'un prompt d\'image n\'est pas un prompt de clip');
  /* style unique par vidéo */
  check(P.stylesMelanges([IMG, CLIP]) === null && P.stylesMelanges([IMG, CLIP.replace(P.STYLES.omnis.texte, P.STYLES.vhs80.texte)]).join() === 'omnis,vhs80', 'deux styles dans la même vidéo : repéré');
  /* reprise et réécriture */
  check(P.cleVisuel('image', IMG) === P.cleVisuel('image', '  ' + IMG.toUpperCase().replace(/ /g, '  ') + ' '), 'même prompt (casse, espaces) : même clé, donc repris sans régénérer');
  check(P.cleVisuel('image', IMG) !== P.cleVisuel('video', IMG) && P.cleVisuel('image', IMG) !== P.cleVisuel('image', IMG + '.'), 'type ou texte différent : clé différente');
  const c = P.corrigerPrompt([{ type: 'video', ligne: 3, prompt: 'x', problemes: ['trop court'], duree: 6 }], { dureeMax: 10 });
  check(c.includes('ligne 3') && c.includes('environ 6 s') && c.includes('trop court') && c.includes('3 to 10 seconds') && !c.includes('IMAGE PROMPTS') && c.includes(P.STYLES.neon.texte), 'demande de réécriture : seulement les prompts fautifs, leur durée, le bon gabarit et les styles');
  if (fails) { console.log(`\n${fails} ÉCHEC(S)`); process.exit(1); } console.log('\nTOUT EST BON');
})();
