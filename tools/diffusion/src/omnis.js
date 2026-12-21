/* OMNIS fait ses vidéos, Claude les juge, et ils les retravaillent ensemble (le pont : Vidéos\Omnis Diffusion\OMNIS).
   1. atelier, étape script : Claude juge le sujet, l'accroche et le script sans complaisance (notes sur 10), vérifie les
      faits sur le web, et donne chaque correction (« points »). OMNIS accepte ou conteste chaque point pendant sa
      séance, applique ce qu'il accepte (voix refaite) et renvoie. On recommence jusqu'à ce que Claude ne trouve plus rien ;
   2. atelier, étape montage : le montage 9:16 est rendu, Claude le juge sur ses images clés (rythme, lisibilité, accroche
      visuelle), même boucle ; quand Claude est satisfait, OMNIS regarde le montage final et c'est LUI qui valide ;
      sans accord en N tours, la vidéo ne sort pas ;
   3. export, créneau OMNIS suivant : YouTube (Shorts, programmé) ou TikTok (brouillon ou publication directe) ;
   4. retour écrit pour OMNIS : ce qui a été changé et pourquoi, puis les vrais chiffres, à 12 h et à 3 jours. */
import TT from '../../../assets/persona/tiktok.json';
import { S, add, snap, clearHist } from './state.js';
import { fr } from './util.js';
import { regularite } from './regularite.js';
import { conversationHtml } from './conversation.js';
import { GABARIT, EXEMPLES, STYLES, stylesTxt, verifierPrompt, corrigerPrompt, cleVisuel, stylesMelanges, dureePrompt } from './prompts.js';
import * as AD from './adapt.js';
import { PLAN_SCHEMA, planPrompt, verifierPlan, zoomsClics, ecranClic, passage, AUTORISES } from './tournage.js';
import { tourner } from './tournage-run.js';
import { coupes, bruitages, cibles, sfxWav, SFX, SFX_DUREE } from './montage.js';

const FACTS = new Set(['tech-lol', 'tuto-logiciel', 'top', 'mythe-vrai', 'serie']);
/* atelier : seuil de « parfait » (chaque note), tours au plus avant d'abandonner, images clés montrées */
const AT = { seuil: 9, toursMax: 8, images: 6, tournageH: 8, ...(TT.atelier ? { seuil: +TT.atelier.seuil || 9, toursMax: +TT.atelier.tours_max || 8, images: +TT.atelier.images || 6, tournageH: +TT.atelier.attente_tournage_h || 8 } : {}) };
/* images Nano Banana (Gemini) : prompts écrits par Claude, acceptés par OMNIS, puis seulement générés */
const IA = { max: 4, toursMax: 3, regles: [], ...((TT.atelier && TT.atelier.images_ia) ? { max: +TT.atelier.images_ia.max || 4, toursMax: +TT.atelier.images_ia.tours_max || 3, regles: TT.atelier.images_ia.regles || [] } : {}) };
/* clips vidéo (Gemini Omni, ex-Veo ; 3 à 10 s par l'abonnement, 15 s par l'API) : même chemin, Claude écrit, OMNIS accepte, puis seulement envoyés (abonnement par Chrome, ou API) */
const VC = { max: 2, regles: [], ...((TT.atelier && TT.atelier.clips_veo) ? { max: +TT.atelier.clips_veo.max || 2, regles: TT.atelier.clips_veo.regles || [] } : {}) };
const IMG_SCHEMA = { type: 'object', additionalProperties: false, required: ['avis', 'images'], properties: {
  avis: { type: 'string' },
  images: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['type', 'ligne', 'quoi', 'prompt', 'pourquoi'], properties: {
    type: { type: 'string', enum: ['image', 'video'] }, ligne: { type: 'integer' }, quoi: { type: 'string' }, prompt: { type: 'string' }, pourquoi: { type: 'string' } } } } } };
const POINT = { type: 'object', additionalProperties: false, required: ['cible', 'cle', 'ligne', 'quoi', 'avant', 'apres', 'pourquoi', 'gravite'], properties: {
  cible: { type: 'string', enum: ['titre', 'accroche', 'legende', 'hashtags', 'voix', 'ecran', 'couper', 'style'] }, cle: { type: 'string', enum: ['', 'coupe', 'mots', 'accroche', 'sousTitre', 'fx'] },
  ligne: { type: 'integer' }, quoi: { type: 'string' }, avant: { type: 'string' }, apres: { type: 'string' }, pourquoi: { type: 'string' }, gravite: { type: 'integer', enum: [1, 2, 3] } } };
const NOTES = { script: ['sujet', 'accroche', 'script'], montage: ['montage', 'rythme', 'lisibilite', 'accroche_visuelle'] };
const jugeSchema = etape => ({ type: 'object', additionalProperties: false, required: ['compris', 'verdict', 'raison', 'notes', 'avis', 'points', 'titre_youtube', 'lecon'], properties: {
  compris: { type: 'string' }, verdict: { type: 'string', enum: ['parfait', 'a-revoir', 'refuse'] }, raison: { type: 'string' },
  notes: { type: 'object', additionalProperties: false, required: NOTES[etape], properties: Object.fromEntries(NOTES[etape].map(k => [k, { type: 'integer' }])) },
  avis: { type: 'string' }, points: { type: 'array', items: POINT }, titre_youtube: { type: 'string' }, lecon: { type: 'string' } } });
const ACCENT = '#4fd1ff';
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);

export function makeOmnis(h) {
  const { NAT, OD, msg, doImport, runExport, setRatio, renderAll, save, REC, recentMedia, ytOn, ttOn, ytAuto, ttAuto } = h, ttCfg = () => (h.ttCfg && h.ttCfg()) || {};
  /* le compte TikTok qui publie (open_id) : OMNIS juge chaque compte à part et peut conseiller d'en changer */
  const ttCompte = () => { const a = (ttCfg().accounts || {}).omnis; return a && a.id ? { compte: String(a.id) } : {}; };
  const mem = () => OD().store.get('od-omnis', {}), setMem = (id, patch) => { const m = mem(); m[id] = { ...(m[id] || {}), ...patch }; OD().store.set('od-omnis', m); return m[id]; };
  let busy = false;
  /* style de montage appris des commentaires (borné, voir adapt.js) */
  const adState = () => OD().store.get('od-omadapt', null), styleNow = () => ({ ...AD.STYLE0, ...((adState() || {}).style || {}) });

  /* ---------- 1. atelier : Claude juge, OMNIS répond ---------- */
  /* ce que la veille TikTok a vu (programme Python, tools/veille) : normes de montage des vidéos qui marchent */
  async function veilleNotes() {
    if (!NAT || !NAT.pontVeille) return ''; const r = await NAT.pontVeille().catch(() => null), v = r && r.ok; if (!v || !v.videos) return '';
    const T = v.top, B = v.reste, f = x => x == null ? '?' : x;
    return `Ce que la veille d'OMNIS a vu sur TikTok (${v.videos} vidéos regardées, ${v.mesurees || 0} avec leurs chiffres) :\n${(v.lecons || []).map(x => '- ' + x).join('\n')}${T && B ? `\n- Vidéos qui marchent le mieux : ${f(T.coupes_par_10s)} coupes par 10 s, 1re coupe à ${f(T.premiere_coupe)} s, ${f(T.duree)} s ; les autres : ${f(B.coupes_par_10s)} coupes par 10 s, ${f(B.duree)} s.` : ''}\nC'est une observation, pas une loi : juge d'abord la vidéo elle-même.\n`;
  }
  /* ce qu'OMNIS a conclu de ses vidéos publiées : les ratées et pourquoi, les confirmées à 3 jours */
  async function bilansNotes(p) {
    if (!NAT || !NAT.pontBilans) return ''; const r = await NAT.pontBilans().catch(() => null), all = r && r.ok; if (!all) return '';
    const vids = Object.entries(all).filter(([k, v]) => k !== '_regles' && v && v.a12h).sort((a, b) => (b[1].a12h.le || 0) - (a[1].a12h.le || 0));
    const rates = vids.filter(([, v]) => v.a12h.verdict === 'mauvaise' && v.a12h.cause !== 'debut').slice(0, 5), bons = vids.filter(([, v]) => v.a3j && v.a3j.verdict === 'confirmee').slice(0, 3);
    let s = '';
    if (p.refait && all[p.refait] && all[p.refait].a12h) { const a = all[p.refait].a12h; s += `CETTE VIDÉO RETENTE « ${a.titre} », qui a raté à 12 h. Cause trouvée par OMNIS : ${a.pourquoi}${a.analyse ? ' ' + a.analyse : ''} Vérifie que la nouvelle version corrige vraiment ça, sinon c'est ton premier point.\n`; }
    if (rates.length) s += `Vidéos d'OMNIS ratées à 12 h, avec la cause qu'OMNIS a déduite des chiffres :\n${rates.map(([, v]) => `- « ${v.a12h.titre} » (sujet ${v.a12h.sujet || '?'}) : ${v.a12h.pourquoi}${v.a12h.analyse ? ' Son analyse : ' + v.a12h.analyse : ''}`).join('\n')}\nAttention : une cause déduite des chiffres d'UNE vidéo est souvent fausse (en simulation, à peine 1 fois sur 3 juste : quelques centaines de vues, c'est surtout du hasard). Ne la recopie pas : compare ces vidéos ratées entre elles et au script que tu juges, cherche ce qu'elles ont VRAIMENT en commun (accroche, longueur, chute, sujet, légende) et dis-le si tu le retrouves ici.\n`;
    if (bons.length) s += `Confirmées à 3 jours (à prendre en modèle) :\n${bons.map(([, v]) => `- « ${v.a12h.titre} » : ${v.a3j.texte}`).join('\n')}\n`;
    return s;
  }
  const lignesTxt = p => p.lignes.map((l, i) => `${i}. [${(+l.t0 || 0).toFixed(1)}–${(+l.t1 || 0).toFixed(1)} s] voix : « ${l.voix} » | écran : « ${l.ecran || ''} »`).join('\n');
  /* l'historique de l'atelier : ce que Claude a déjà demandé, ce qu'OMNIS a accepté ou contesté (et pourquoi) */
  function histoire(at) {
    if (!at || !at.tours || !at.tours.length) return '';
    return 'Tours précédents de l\'atelier :\n' + at.tours.map(t => {
      const o = t.omnis || {}, av = o.avis || [];
      const pts = (t.claude.points || []).map((x, k) => `  - ${x.quoi} → « ${x.apres} » : OMNIS ${av[k] ? (av[k].accord ? 'accepte' : `refuse (${av[k].pourquoi})`) : 'n\'a pas répondu'}`).join('\n');
      return `Tour ${t.tour} (${t.etape}) : notes ${Object.entries(t.claude.notes || {}).map(([k, v]) => `${k} ${v}`).join(', ')}${pts ? '\n' + pts : ''}${o.objections ? `\n  Objection d'OMNIS : ${o.objections}` : ''}`;
    }).join('\n') + '\nNe redemande pas un point refusé sans argument nouveau : soit tu le lâches, soit tu expliques mieux pourquoi. Si OMNIS a raison, dis-le.\n';
  }
  /* levier « bruitages » du labo : ce que chaque bras met dans le montage */
  const brArm = p => { const b = dif(p, 'bruitages'); return b && ['aucun', 'complet'].includes(b.bras) ? b.bras : 'complet'; };
  const BRUIT = { aucun: 'aucun bruitage (expérience du labo)', complet: 'bruitages très bas sous la voix : souffle sur certaines coupes, pop sur les textes, clic sur les clics filmés' };
  function montageTxt(p, d) {
    const st = d.style;
    return `Montage rendu (${d.T.toFixed(1)} s, 9:16) : image ${d.tournage ? `tournage fait sur le PC (« ${d.rush} ») : chaque ligne montre son passage filmé, zooms qui suivent les clics, passages longs accélérés` : d.rush ? `capture « ${d.rush} » coupée sur les phrases (une phrase longue fait 2 ou 3 plans inégaux, ${st.coupe} s au plus), zooms alternés` : `fond génératif calme, coupé sur les phrases`}${d.ia && d.ia.length ? `, images générées (Nano Banana) sur les lignes ${d.ia.join(', ')}, zoom lent` : ''}${d.clips && d.clips.length ? `, clips vidéo générés (Gemini, durée de la phrase, son coupé) sur les lignes ${d.clips.join(', ')}` : ''}${d.model ? ', modèle 3D d\'OMNIS les 3 premières secondes' : ''} ; ouverture « ${d.ouv} » ; accroche à l'écran taille ${st.accroche} ; un bandeau de texte par ligne ; sous-titres de ${st.mots} mots (taille ${st.sousTitre}) ; coupes franches, une transition sur trois changements de phrase ; aberration ${st.fx} % deux fois au plus ; grain léger ; ${BRUIT[d.bruit] || BRUIT.complet}.
Réglages que tu peux changer (cible « style », « cle », valeur dans « apres ») : coupe ${AD.BORNES.coupe[0]}–${AD.BORNES.coupe[1]} s, mots ${AD.BORNES.mots[0]}–${AD.BORNES.mots[1]}, accroche ${AD.BORNES.accroche[0]}–${AD.BORNES.accroche[1]}, sousTitre ${AD.BORNES.sousTitre[0]}–${AD.BORNES.sousTitre[1]}, fx ${AD.BORNES.fx[0]}–${AD.BORNES.fx[1]}. Le texte à l'écran se change ligne par ligne (cible « ecran »).
Images jointes, dans l'ordre : ${d.snaps.map(x => x.t + ' s').join(', ')}.\n`;
  }
  /* le savoir de départ d'OMNIS (assets/persona/tiktok.json) : ne pas faire « IA jetable », et le métier du montage */
  function humainTxt(etape) {
    const h = TT.humain, m = TT.montage; if (!h) return '';
    let s = `OMNIS est une IA et le dit (étiquette IA activée) : le but n'est pas de le cacher, c'est de ne pas faire de la vidéo d'IA jetable, que les gens zappent.\nCe qui trahit l'IA jetable (chaque cas = un point à corriger) :\n${h.a_eviter.map(x => '- ' + x).join('\n')}\nCe qui fait vrai :\n${h.a_faire.map(x => '- ' + x).join('\n')}\n`;
    if (etape === 'script' && h.voix) s += `Le script est lu à voix haute :\n${h.voix.map(x => '- ' + x).join('\n')}\n`;
    if (etape !== 'script' && m) s += `Métier du montage (motion design) :\n${m.regles.map(x => '- ' + x).join('\n')}\n`;
    return s;
  }
  async function jugePrompt(p, etape, at, hasAudio, d) {
    const f = TT.formats.find(x => x.id === p.format) || {}, ch = TT.chaine;
    return `Tu es le juge le plus exigeant de la chaîne TikTok d'OMNIS, et son co-auteur. OMNIS est un compagnon IA (une IA chromée qui vit dans le PC de son créateur, un gamer et beatmaker) : il a écrit cette vidéo LUI-MÊME. Vous allez la retravailler ensemble, tour après tour, jusqu'à ce qu'elle soit parfaite pour vous deux. Toi, tu dois être radical et honnête : pas de politesse, pas de note gonflée. 9 veut dire « je la posterais sur une chaîne qui vise le million de vues », 10 « rien à toucher ». Une accroche moyenne, une phrase molle, un plan trop long, un texte illisible : tu le dis et tu donnes la correction exacte. Mais tu gardes SON idée, SA voix et son humour : tu améliores sa vidéo, tu n'en écris pas une autre.
Chaîne : ${ch.promesse}
Ton : ${ch.ton}
Lignes rouges (si une est franchie sans remède : verdict « refuse ») :
${ch.lignes_rouges.map(x => '- ' + x).join('\n')}
Méthode TikTok :
${TT.methode.map(x => '- ' + x.regle).join('\n')}
${humainTxt(etape)}Format « ${f.nom || p.format} » : ${(f.duree || []).join(' à ')} s. Structure : ${(f.structure || []).join(' → ')}. À vérifier : ${f.verif || '-'}.
${OD().lessons('omnis') ? `Leçons tirées des chiffres et des commentaires de la chaîne :\n${OD().lessons('omnis')}\n` : ''}${await veilleNotes()}${await bilansNotes(p)}Durée visée : environ ${p.cible || styleNow().duree} s.
${expPrompt(p)}${histoire(at)}
Proposition ${p.id}, version ${p.version || 1} (${p.format}, sujet : ${p.sujet || '-'}) — titre « ${p.titre} », accroche « ${p.accroche} »
${lignesTxt(p)}
Légende : « ${p.legende || ''} » · Hashtags : ${(p.hashtags || []).join(' ')}
Visuel voulu : ${p.visuel || '-'} · Sources lues par OMNIS : ${(p.sources || []).join(', ') || 'aucune'}
${hasAudio ? 'La voix est enregistrée : si tu changes des mots (cible « voix » ou « accroche »), OMNIS réenregistre la ligne (il peut refuser). Une coupe (cible « couper ») ne demande rien.' : 'Pas de voix : le texte des lignes est libre.'}
${etape === 'script' ? `ÉTAPE : le sujet et le script. Notes sur 10 : sujet (a-t-il une vraie chance de faire des vues, pour qui), accroche (arrête-t-elle le pouce en 1 s), script (rythme, chaque phrase utile, chute ; s'il sonne comme une vidéo d'IA jetable, 6 au plus).` : `ÉTAPE : le montage. Le script est déjà validé ; regarde les images comme un spectateur qui scrolle. Notes sur 10 : montage (cohérence avec le propos ; un fond générique sans rapport ou des coupes au chronomètre, c'est 6 au plus), rythme (plans, coupes), lisibilite (texte à l'écran lisible en 1 s, rien qui se chevauche ou sort du cadre), accroche_visuelle (la première image donne-t-elle envie de rester).\n${montageTxt(p, d)}`}

Réponds en JSON :
- compris : en une phrase, ce qu'OMNIS veut faire et pour qui ;
- notes : tes notes sur 10, entières, honnêtes ;
- avis : ton jugement en 2 à 4 phrases, direct ;
- points : chaque correction concrète, une par point : cible (titre, accroche, legende, hashtags, voix, ecran, couper, style), ligne (numéro pour voix, ecran, couper ; -1 sinon), cle (réglage pour style, vide sinon), quoi (le problème), avant, apres (le texte exact qui remplace, ou la valeur ; vide pour couper ; hashtags séparés par des espaces), pourquoi (une règle courte qu'OMNIS pourra réappliquer seul), gravite (1 détail, 2 important, 3 bloquant). Seulement ce qui rend la vidéo vraiment meilleure. Donne TOUTES tes corrections dès ce tour, jamais au compte-gouttes : chaque tour attend la réponse d'OMNIS (des heures), et une vidéo doit sortir toutes les 12 h ;
- verdict : « parfait » si TOUTES les notes sont à ${AT.seuil} ou plus et qu'il ne reste aucun point important (gravité 2 ou 3) ; les détails (gravité 1) qui restent, OMNIS les applique ou non en validant, sans nouveau tour ; « a-revoir » sinon (et alors des points qui feraient monter les notes) ; « refuse » si elle est impubliable sans remède (faux, ligne rouge, ou sujet trop faible pour être sauvé) ; raison : pourquoi, en une phrase ;
- titre_youtube : titre du Short YouTube (60 caractères au plus, sans #shorts) ;
- lecon : une phrase pour OMNIS, la chose la plus importante à retenir de ce tour.`;
  }
  /* l'expérience du labo d'OMNIS : ce qu'il teste sur cette vidéo (accroche, fin…) se garde, sinon la mesure ne veut plus rien dire */
  const dif = (p, l) => (p.diffusion && p.diffusion[l] && p.diffusion[l].consigne) ? p.diffusion[l] : null;
  function expPrompt(p) {
    const e = p.experience; if (!e || typeof e !== 'object') return '';
    const L = (TT.labo && TT.labo.leviers) || [], nom = (l, a) => { const x = L.find(y => y.id === l), b = x && x.bras.find(y => y.id === a); return b ? `${x.nom} « ${b.nom} »` : `${l} « ${a} »`; };
    const keep = ['accroche', 'fin'].filter(l => e[l]).map(l => nom(l, e[l]));
    const regles = ['legende', 'hashtags'].filter(l => dif(p, l)).map(l => `${l} : ${dif(p, l).consigne}`);
    return `Expérience du labo d'OMNIS sur cette vidéo : ${Object.entries(e).map(([l, a]) => nom(l, a)).join(', ')}. Il mesure ce qui fait des vues sur SA chaîne : ${keep.length ? `garde ${keep.join(' et ')} tels qu'il les a voulus (améliore-les sans en changer le type)` : 'respecte ses choix'}${regles.length ? ` ; ${regles.join(' ; ')}` : ''}${dif(p, 'ouverture') ? ' ; l\'ouverture du montage est testée, ne la change pas' : ''}${dif(p, 'bruitages') ? ` ; les bruitages sont testés (« ${brArm(p)} ») : ne les juge pas, ne demande ni d'en ajouter ni d'en retirer` : ''}.\n`;
  }
  function webPrompt(p) {
    return `Vérifie les faits techniques de ce script de vidéo TikTok écrit par une IA, pour la version ACTUELLE des logiciels et du jeu (nous sommes le ${new Date().toLocaleDateString('fr-FR')}). Pour chaque affirmation vérifiable (raccourci clavier, nom de menu ou d'option, chiffre, règle de jeu, mécanique du patch), dis si elle est juste, fausse ou invérifiable, avec la source. Sois bref.\nSujet : ${p.sujet || '-'} · Format : ${p.format}\n${p.lignes.map((l, i) => `${i}. ${l.voix}${l.ecran ? ` (écran : ${l.ecran})` : ''}`).join('\n')}`;
  }
  /* un tour de jugement ; parfait = toutes les notes au seuil et rien à changer */
  async function juge(p, etape, at, hasAudio, d = null) {
    const premier = !(at.tours || []).some(t => t.etape === etape);
    const r = await NAT.claude({ schema: jugeSchema(etape), prompt: await jugePrompt(p, etape, at, hasAudio, d), images: d ? d.snaps.map(x => x.jpeg) : [], web: etape === 'script' && premier && FACTS.has(p.format) ? webPrompt(p) : null });
    if (r.error) throw Object.assign(new Error(r.error), { code: r.code });
    const j = r.plan, n = p.lignes.length;
    for (const k of NOTES[etape]) j.notes[k] = Math.max(0, Math.min(10, Math.round(+j.notes[k] || 0)));
    j.points = (j.points || []).filter(x => (['voix', 'ecran', 'couper'].includes(x.cible) ? Number.isInteger(x.ligne) && x.ligne >= 0 && x.ligne < n : true) && (x.cible !== 'style' || x.cle))
      .map((x, k) => ({ ...x, id: k, ligne: ['voix', 'ecran', 'couper'].includes(x.cible) ? x.ligne : -1, apres: String(x.apres || '').trim() }));
    const bas = NOTES[etape].filter(k => j.notes[k] < AT.seuil);
    /* les détails (gravité 1) ne relancent pas un tour (un tour = des heures d'attente) : au montage, OMNIS les applique ou non
       en validant ; au script, ils sont laissés (le montage sera jugé de toute façon) */
    j.parfait = j.verdict !== 'refuse' && !bas.length && !j.points.some(x => x.gravite >= 2);
    /* des notes sous le seuil sans rien à corriger : Claude ne voit pas comment la sauver, on ne tourne pas en rond */
    if (j.verdict !== 'refuse' && bas.length && !j.points.length) { j.verdict = 'refuse'; j.raison = j.raison || `${bas.join(', ')} sous ${AT.seuil} sans correction possible : ${j.avis}`; }
    return j;
  }
  /* le script tel qu'OMNIS l'a validé, dans la forme que le montage attend */
  const vOf = (p, at) => {
    const last = [...(at.tours || [])].reverse().find(t => t.claude && t.claude.titre_youtube);
    return { ecran: p.lignes.map(l => l.ecran || ''), voix: p.lignes.map(l => l.voix), couper: [], legende: p.legende || '', hashtags: p.hashtags || [], titre_youtube: last ? last.claude.titre_youtube : p.titre };
  };
  /* réglages de montage décidés à l'atelier, bornés comme l'adaptation au public */
  const styleOf = p => { const st = { ...styleNow() }; for (const [k, v] of Object.entries(p.montage || {})) if (AD.BORNES[k] && Number.isFinite(+v)) { const [lo, hi] = AD.BORNES[k]; st[k] = Math.max(lo, Math.min(hi, +v)); } return st; };

  /* ---------- 2. montage ---------- */
  async function pickVisual(p) {
    /* d'abord le tournage fait pour CETTE vidéo (avec où la souris a cliqué et quand chaque ligne est montrée) */
    if (NAT && NAT.listTournages) {
      const lt = await NAT.listTournages().catch(() => []), t = (Array.isArray(lt) ? lt : []).find(x => x && x.name && x.name.startsWith(p.id + ' '));
      if (t) { const have = S.media.find(m => m.path === t.path) || await doImport(new File([await NAT.readFile(t.path)], t.name, { type: 'video/webm' }), t.path); if (have) have.tournage = t.log || null; return have; }
    }
    if (!NAT || !NAT.listCaptures) return null;
    const caps = await NAT.listCaptures().catch(() => []); if (!caps.length) return null;
    const keys = [p.sujet, ...(p.hashtags || [])].join(' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 2);
    const n = c => c.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const hit = caps.find(c => keys.some(k => n(c).includes(k))); if (!hit) return null;
    const have = S.media.find(m => m.path === hit.path); if (have) return have;
    return doImport(new File([await NAT.readFile(hit.path)], hit.name), hit.path);
  }
  async function omnisModel() {
    const e = REC.list(['model']).find(x => /omnis/i.test(x.label || '')); return e ? recentMedia(e).catch(() => null) : null;
  }
  /* pose le montage ; renvoie la durée */
  /* les bruitages synthétisés, importés une fois comme médias */
  async function sfxMedia() {
    const o = {};
    for (const k of SFX) { const name = `omnis-${k}.wav`; o[k] = S.media.find(m => m.name === name && m.type === 'audio') || await doImport(new File([sfxWav(k)], name, { type: 'audio/wav' })); if (!o[k]) return null; }
    return o;
  }
  const graineDe = id => { let h = 2166136261; for (const ch of String(id || '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) || 1; };
  let bruitJoue = 'aucun';
  function build(p, v, voice, rush, model, style = styleNow(), sfx = null, ia = {}) {
    const st = { ...AD.STYLE0, ...style }, cut = st.coupe, nw = st.mots, ouv = (p.diffusion && p.diffusion.ouverture && p.diffusion.ouverture.bras) || 'promesse';
    snap(); S.clips = []; S.ratio = '9:16'; setRatio();
    const keep = p.lignes.map((l, i) => ({ ...l, i, ecran: v.ecran[i], voix: v.voix[i] })).filter(l => !v.couper.includes(l.i));
    let pos = 0; const seg = [];
    for (const l of keep) {
      const a = voice ? Math.max(0, +l.t0 || 0) : 0, len = voice ? Math.max(.4, (+l.t1 || 0) - a + .08) : Math.max(1, words(l.voix).length / 2.7);
      seg.push({ ...l, s: fr(pos), l: fr(len), a }); pos += len + (voice ? .12 : .25);
    }
    const T = fr(pos + .5);
    /* voix : une prise par ligne gardée (les coupes de Claude retirent juste le morceau) */
    if (voice) seg.forEach(x => add({ k: 'audio', tr: 'm', s: x.s, l: x.l, i: x.a, m: voice.id, vol: 1, fade: 0 }));
    /* image : la capture qui colle au sujet, sinon un fond génératif qui change toutes les 3 s (rythme) */
    /* ouverture « résultat » : la première seconde montre la fin de la capture (le résultat), puis la démonstration */
    if (rush && ouv === 'resultat') { const l0 = Math.min(1.2, T); add({ k: 'video', tr: 'v', s: 0, l: fr(l0), i: Math.max(0, rush.dur - l0 - .2), m: rush.id, rate: 1, zoom: 'punch', vol: 0 }); }
    const v0 = rush && ouv === 'resultat' ? Math.min(1.2, T) : 0;
    /* plans (pour les bruitages), clics filmés et textes posés, en temps du montage */
    const plans = [], clicsAbs = [], textesAbs = [], clicsEcran = [], g0 = graineDe(p.id);
    const tg = rush && rush.tournage && rush.tournage.marques && rush.tournage.marques.length ? rush.tournage : null;
    if (tg) {
      /* tournage : chaque ligne montre SON passage filmé (accéléré s'il est plus long que la voix), zooms sur les clics */
      let dernier = { i: 0, rate: 1 };
      seg.forEach((x, k) => {
        const s0 = k === 0 ? v0 : x.s, l = (k + 1 < seg.length ? seg[k + 1].s : T) - s0; if (l <= .05) return;
        const ps = passage(tg.marques, x.i, l) || { i: Math.min(rush.dur - .5, dernier.i + l * dernier.rate), rate: 1 };
        const i = Math.max(0, Math.min(rush.dur - .2, ps.i)), c = add({ k: 'video', tr: 'v', s: fr(s0), l: fr(l), i, m: rush.id, rate: ps.rate, zoom: 'aucun', tin: k % 3 === 2 ? 'glisse' : undefined, tinD: .25, vol: tg.son && ps.action === 'midi' && ps.rate === 1 ? .8 : 0 });
        const z = zoomsClics(tg, i, l, { rate: ps.rate, source: [tg.w, tg.h] }); if (z) c.kf = z; else if (ps.rate === 1) c.zoom = 'lent';
        const cb = cibles(tg, i, l, ps.rate); if (cb.length) { c.cibles = cb; cb.forEach(q => { clicsAbs.push(s0 + q.t); if (z) clicsEcran.push({ k, y: ecranClic(q, { source: [tg.w, tg.h] }).y }); }); }
        plans.push({ s: s0, l });
        dernier = { i: i + l * ps.rate, rate: ps.rate };
      });
    } else if (rush) {
      /* capture : les coupes tombent sur les phrases (une ligne longue fait 2 ou 3 plans inégaux), la capture avance dans l'ordre ;
         coupes franches, une transition sur trois changements de phrase (une transition à chaque coupe, c'est la signature d'un montage automatique) */
      let nPh = 0;
      coupes(seg, T, { debut: v0, max: Math.max(1.6, cut), graine: g0 }).forEach((x, k) => {
        const i = Math.max(0, Math.min(rush.dur - x.l - .1, (x.s / T) * Math.max(0, rush.dur - x.l)));
        const phrase = k && seg.some(y => Math.abs(y.s - x.s) < .02); if (phrase) nPh++;
        const tin = phrase && nPh % 3 === 2 ? (nPh % 2 ? 'zoom' : 'glisse') : undefined;
        add({ k: 'video', tr: 'v', s: fr(x.s), l: fr(x.l), i, m: rush.id, rate: 1, zoom: k % 3 === 1 ? 'punch' : 'lent', tin, tinD: .22, vol: 0 }); plans.push(x);
      });
    } else {
      /* pas de capture : fond génératif calme (ondes, grille), pas de plasma qui crie « fond d'IA » ; coupes sur les phrases */
      const modes = ['ondes', 'grille'];
      coupes(seg, T, { max: 4, graine: g0 }).forEach((x, k) => { add({ k: 'gen', tr: 'v', s: fr(x.s), l: fr(x.l), mode: modes[k % 2], speed: .7 + (k % 2) * .2, react: 45, p: OD().PROD[0].id }); plans.push(x); });
    }
    /* images Nano Banana : chacune couvre la phrase qu'elle illustre, par-dessus la capture ou le fond (zoom lent, entrée punch une fois sur deux) */
    seg.forEach((x, k) => { const m = ia[x.i]; if (!m) return; const s0 = k === 0 ? v0 : x.s, l = (k + 1 < seg.length ? seg[k + 1].s : T) - s0; if (l <= .05) return;
      /* clip Veo : joué depuis le début, ralenti (jusqu'à ×0,5) si la phrase dure plus que le clip, son coupé (la voix d'OMNIS passe) */
      if (m.type === 'video') add({ k: 'video', tr: 'v', s: fr(s0), l: fr(l), i: 0, m: m.id, rate: Math.max(.5, Math.min(1, (m.dur || 8) / l)), zoom: 'aucun', tin: k ? 'glisse' : undefined, tinD: .22, vol: 0 });
      else add({ k: 'image', tr: 'v', s: fr(s0), l: fr(l), i: 0, m: m.id, zoom: k % 2 ? 'punch' : 'lent', tin: k ? 'glisse' : undefined, tinD: .22 }); if (!plans.some(q => Math.abs(q.s - s0) < .02)) plans.push({ s: s0, l }); });
    if (model) add({ k: 'd3', tr: 'd', k3: 'modele', m: model.id, s: 0, l: fr(Math.min(3.2, T)), mat: 'origine', anim: 'flottement', scale: ouv === 'omnis' ? 150 : 90, x: 0, y: ouv === 'omnis' ? 0 : 8, shadow: true, react: 30, speed3: 1, anim3: 0 });
    /* texte à l'écran : l'accroche en gros, puis un bandeau par ligne ; sous-titres de toute la voix, 3 mots à la fois */
    seg.forEach((x, k) => {
      if (x.ecran) { const w = words(x.ecran), hl = [...w].sort((a, b) => b.length - a.length)[0] || '';
        /* ouverture : la promesse en gros dès l'image 0 ; « résultat » ou « OMNIS » : le texte arrive juste après */
        const d0 = k === 0 && ouv !== 'promesse' ? Math.min(.8, x.l / 2) : 0;
        /* le texte ne doit pas cacher le clic montré pendant la même phrase : s'il tomberait dessus, il passe sous les sous-titres */
        const y0 = k === 0 ? 22 : 30, cache = clicsEcran.some(q => q.k === k && Math.abs(q.y - y0) < 12), y = cache ? 82 : y0;
        add({ k: 'text', tr: 't', s: fr(x.s + d0), l: fr(Math.max(1.2, x.l - d0)), txt: x.ecran.slice(0, 60), hl, style: k === 0 ? 'accroche' : 'encadre', anim: 'pop', size: k === 0 ? st.accroche : 62, y, color: ACCENT }); textesAbs.push(x.s + d0); }
      const ws = words(x.voix), n = Math.max(1, Math.ceil(ws.length / nw));
      for (let j = 0; j < n; j++) { const part = ws.slice(j * nw, j * nw + nw).join(' '); if (!part) continue; const a = x.s + x.l * j / n, b = x.s + x.l * (j + 1) / n;
        add({ k: 'text', tr: 't', s: fr(a), l: fr(Math.max(.3, b - a)), txt: part, hl: '', style: 'sous-titre', anim: 'mot', size: st.sousTitre, y: 66, color: ACCENT }); }
    });
    /* effet fort (aberration) : 2 fois au plus, sur les moments forts (un texte qui entre, sinon la 2e phrase), jamais à chaque phrase */
    if (st.fx > 0) { const forts = seg.filter((x, k) => k && x.ecran), choix = (forts.length ? forts : seg.slice(1, 2)).filter((x, j, a) => j === 0 || j === a.length - 1).slice(0, 2);
      choix.forEach(x => add({ k: 'fx', tr: 'x', fxk: 'aberration', s: fr(Math.max(0, x.s - .05)), l: .3, amt: st.fx, react: 50 })); }
    add({ k: 'fx', tr: 'x', fxk: 'grain', s: 0, l: T, amt: 18, react: 30 });
    /* bruitages : souffle sur certaines coupes, pop sur les textes, clic sur les clics filmés ; très bas, sous la voix */
    /* le bras du labo décide : aucun ou complet (un bras « clics seuls » apprenait deux fois moins vite : tools/sim/labsim_bruitages.md) */
    const br = brArm(p);
    /* ce qui est VRAIMENT joué, pour le labo : sans bruitage disponible, c'est « aucun » */
    bruitJoue = !sfx || br === 'aucun' ? 'aucun' : br; /* son coupé : rien n'a joué, le labo doit le savoir */
    if (sfx && br !== 'aucun') bruitages({ coupes: br === 'complet' ? plans : [], textes: br === 'complet' ? textesAbs : [], clics: clicsAbs, T, graine: g0 }).forEach(b => { const m = sfx[b.kind]; if (m) add({ k: 'audio', tr: 'm', s: fr(b.t), l: fr(SFX_DUREE[b.kind] + .02), i: 0, m: m.id, vol: b.vol, fade: 0 }); });
    S.name = String(p.titre || 'OMNIS').slice(0, 90); S.selId = null; S.t = 0; clearHist();
    return T;
  }

  /* ---------- 3. publication ---------- */
  const nextSlot = () => OD().slots().filter(s => s.acc === 'omnis' && s.on && s.st === 'todo' && new Date(s.at) > Date.now() + 30 * 60e3).sort((a, b) => a.at < b.at ? -1 : 1)[0] || null;
  /* bras « heure » du labo : le créneau OMNIS libre passe à cette heure-là (le lendemain si c'est trop proche) */
  function slotFor(p) {
    const s = nextSlot(), h = p.diffusion && p.diffusion.heure ? parseInt(p.diffusion.heure.bras, 10) : NaN; if (!s || !(h >= 0 && h <= 23)) return s;
    const d = new Date(s.at); d.setHours(h, 0, 0, 0); if (d < Date.now() + 30 * 60e3) d.setDate(d.getDate() + 1);
    return { ...s, at: d.toISOString() };
  }
  const caption = (v, p) => `${v.legende || p.legende || ''} ${(v.hashtags.length ? v.hashtags : p.hashtags || []).join(' ')}`.trim();
  async function publish(p, v, blob, slot, at = null) {
    if (slot.pf === 'yt' && ytAuto() && ytOn('omnis')) {
      const r = await NAT.ytUpload({ acc: 'omnis', data: await blob.arrayBuffer(), publishAt: slot.at, mime: 'video/mp4', title: `${(v.titre_youtube || p.titre).slice(0, 88)} #shorts`, description: `${caption(v, p)}\n\nOMNIS est une IA : ${p.autonome && p.juge && p.juge.par === 'omnis' ? 'script, voix et montage faits et jugés par OMNIS lui-même, validés par un humain' : 'script et voix générés par IA, relus par un humain et Claude'}.${at && creditsDe(at) ? '\n\n' + creditsDe(at) : ''}`, tags: ['OMNIS', 'IA', ...(v.hashtags || []).map(t => t.slice(1))] });
      if (r.error) return { err: 'YouTube : ' + r.error };
      setMem(p.id, { yt: r.ok.id, pubAt: slot.at }); OD().published(r.ok.id, { acc: 'omnis', t: p.titre, prop: p.id });
      await NAT.pontRetour({ id: p.id, data: { publication: { publie: true, plateforme: 'youtube', id: r.ok.id, url: r.ok.url, le: Math.floor(new Date(slot.at) / 1000) } } });
      return { st: 'prog', url: r.ok.url };
    }
    return { err: slot.pf === 'tt' ? (ttOn('omnis') && ttAuto() ? 'Envoyée dans les brouillons TikTok à l\'heure du créneau.' : 'À poster sur TikTok à l\'heure du créneau (fichier prêt, légende dans la fiche). Active l\'étiquette « contenu généré par IA ».') : null };
  }
  /* à l'heure d'un créneau TikTok prêt : publication directe (étiquetée IA, visibilité choisie dans les réglages),
     sinon brouillon dans le compte (TikTok envoie une notification pour publier) */
  /* un seul envoi à la fois : un envoi long (plus de 5 min) relancé par la minuterie publiait la vidéo deux fois */
  let ttEnvoi = false;
  async function ttDrafts() {
    if (!NAT || !ttOn('omnis') || !ttAuto() || ttEnvoi) return;
    ttEnvoi = true;
    try { await ttDrafts1(); } finally { ttEnvoi = false; }
  }
  async function ttDrafts1() {
    const c = ttCfg(), direct = c.mode === 'direct' && c.privacy;
    /* après un échec, on attend avant de réessayer (5 min, 10, 20… jusqu'à 6 h) au lieu de frapper TikTok toutes les 5 min */
    for (const s of OD().slots().filter(x => x.acc === 'omnis' && x.pf === 'tt' && x.st === 'cut' && x.file && x.prop && new Date(x.at) - Date.now() < 10 * 60e3 && !(x.reessai && x.reessai > Date.now()))) {
      const data = await NAT.readFile(s.file).catch(() => null); if (!data) { OD().setSlot(s.id, { err: 'Fichier introuvable : ' + s.file, reessai: Date.now() + 3600e3 }); continue; }
      let r = null, how = 'brouillon';
      if (direct) { r = await NAT.ttPost({ acc: 'omnis', data, mime: 'video/mp4', title: s.legende || s.cut, durationSec: (mem()[s.prop] || {}).duree, commentairesFermes: !!(mem()[s.prop] || {}).fermes }); how = 'direct'; if (r.error && r.code === 'privacy') { msg(r.error + ' : envoi en brouillon à la place.'); r = null; } }
      if (!r) { r = await NAT.ttUpload({ acc: 'omnis', data, mime: 'video/mp4' }); how = 'brouillon'; }
      if (r.error) { const n = (s.echecs || 0) + 1; OD().setSlot(s.id, { err: r.error, echecs: n, reessai: Date.now() + Math.min(6 * 3600e3, 5 * 60e3 * 2 ** (n - 1)) }); continue; }
      OD().setSlot(s.id, { echecs: 0, reessai: null });
      setMem(s.prop, { tt: r.ok.publishId, ttLe: Date.now() });
      if (how === 'direct') { setMem(s.prop, { pubAt: new Date().toISOString() }); OD().setSlot(s.id, { st: 'prog', err: null }); NAT.notify({ title: 'TikTok d\'OMNIS publié', body: `« ${s.cut} » part sur TikTok (${c.privacy === 'SELF_ONLY' ? 'en privé : l\'appli n\'est pas encore auditée' : 'visibilité choisie'}), étiqueté IA.` }); }
      else { OD().setSlot(s.id, { st: 'prog', err: 'Dans tes brouillons TikTok : ouvre la notification, colle la légende, active l\'étiquette IA, publie.' }); NAT.notify({ title: 'TikTok d\'OMNIS prêt', body: `« ${s.cut} » est dans tes brouillons TikTok. Légende : ${s.legende || ''}` }); }
    }
  }
  /* chiffres réels -> retours pour OMNIS (YouTube : vues, rétention ; TikTok : vues, partages, une fois publié) */
  async function stats() {
    if (!NAT) return; const m = mem(), byYt = {}, byTt = {};
    Object.entries(m).forEach(([id, x]) => { if (x.yt) byYt[x.yt] = id; if (x.ttPost) byTt[x.ttPost] = id; });
    /* un brouillon jamais publié n'est plus interrogé au bout de 7 jours (sinon une requête TikTok par heure, sans fin) */
    for (const [id, x] of Object.entries(m)) if (x.tt && !x.ttPost && ttOn('omnis') && !(x.ttLe && Date.now() - x.ttLe > 7 * 864e5)) {
      const r = await NAT.ttStatus({ acc: 'omnis', publishId: x.tt }); if (r.error) continue;
      if (r.ok.status === 'PUBLISH_COMPLETE' && r.ok.postIds[0]) { setMem(id, { ttPost: r.ok.postIds[0], pubAt: x.pubAt || new Date().toISOString() }); byTt[r.ok.postIds[0]] = id; await NAT.pontRetour({ id, data: { publication: { publie: true, plateforme: 'tiktok', id: r.ok.postIds[0], le: Math.floor(Date.now() / 1000), ...ttCompte() } } }); }
      if (r.ok.status === 'FAILED') { setMem(id, { tt: null }); await NAT.pontRetour({ id, data: { publication: { publie: false, echec: r.ok.reason } } }); }
    }
    const vids = {}, put = (id, o) => { vids[id] = { id, duree: (m[id] || {}).duree, style: (m[id] || {}).style, labo: !!(m[id] || {}).labo, ...(vids[id] || {}), ...o, stats: { ...((vids[id] || {}).stats || {}), ...(o.stats || {}) } }; };
    /* chiffres recopiés depuis le téléphone (ce que l'API TikTok ne donne pas : la part regardée) ; l'API passe par-dessus pour le reste */
    for (const [id, x] of Object.entries(m)) if (x.manuel && x.pubAt) put(id, { stats: Object.fromEntries(Object.entries({ vues: x.manuel.vues, pctVu: x.manuel.pctVu }).filter(([, v]) => v != null)) });
    if (ytOn('omnis') && Object.keys(byYt).length) {
      const r = await NAT.ytStats('omnis'); if (r.ok) for (const v of r.ok.videos) if (byYt[v.id]) put(byYt[v.id], { stats: { vues: v.views, pctVu: v.retention ?? undefined, likes: v.likes, commentaires: v.comments, partages: v.shares ?? undefined } });
      const c = await NAT.ytComments('omnis'); if (c.ok) for (const x of c.ok) if (byYt[x.video]) { const id = byYt[x.video]; put(id, {}); (vids[id].comments = vids[id].comments || []).push({ author: x.author, text: x.text }); }
    }
    /* TikTok ne donne pas les commentaires aux applis : seulement les chiffres */
    if (ttOn('omnis') && Object.keys(byTt).length) { const r = await NAT.ttStats('omnis'); if (r.ok) for (const v of r.ok.videos) if (byTt[v.id]) put(byTt[v.id], { stats: { vues: v.views, likes: v.likes, commentaires: v.comments, partages: v.shares } }); }
    if (!Object.keys(vids).length) return;
    /* Les stats prouvent : la vraie mesure d'une vidéo, ce sont ses vues à 3 jours. Ses 12 premières heures servent à
       ajuster tout de suite les suivantes (OMNIS les projette à 3 jours). Avant 12 h, les chiffres ne disent rien :
       ils ne partent pas chez OMNIS (les commentaires, si). */
    const now = Date.now();
    for (const [id, v] of Object.entries(vids)) {
      const x = m[id] || {}, age = x.pubAt ? (now - new Date(x.pubAt)) / 36e5 : null;
      if (age == null || !(v.stats && v.stats.vues != null)) continue;
      if (age < 12) { v.stats = {}; continue; }
      const snap = { ...v.stats, ageH: Math.round(age) };
      if (!x.s12) { await NAT.pontRetour({ id, data: { stats12h: snap } }); setMem(id, { s12: true }); }
      if (age >= 72 && !x.s3j) { await NAT.pontRetour({ id, data: { stats3j: snap } }); setMem(id, { s3j: true }); }
    }
    const out = AD.cycle(adState(), Object.values(vids)); OD().store.set('od-omadapt', out.state);
    for (const [id, r] of Object.entries(out.retours)) await NAT.pontRetour({ id, data: r });
    for (const d of out.demandes) await NAT.pontDemande(d).catch(() => { });
    if (out.changes.length) msg(`Montage d'OMNIS ajusté d'après le public : ${AD.conseils(out.changes).join(' ; ')}`);
  }

  /* ---------- la boucle : chaque proposition sans retour ---------- */
  const saveAt = (id, at) => NAT.pontAtelier({ id, data: at }).then(r => { if (r.error) throw new Error(r.error); return r.ok; });
  /* la vidéo ne sort pas : refus de Claude, ou pas d'accord en N tours ; OMNIS reçoit pourquoi */
  async function abandon(p, at, raison, j) {
    at.etat = 'abandon'; at.raison = raison; await saveAt(p.id, at);
    await NAT.pontRetour({ id: p.id, data: { format: p.format, sujet: p.sujet, titre: p.titre, verdict: 'refuse', raison, compris: j ? j.compris : '', corrections: [], lecon: j ? j.lecon : '', publication: { publie: false }, atelier: { tours: at.tours.length }, ...(p.experience ? { experience: p.experience } : {}) } });
    setMem(p.id, { refuse: true }); NAT.notify({ title: 'Vidéo d\'OMNIS pas publiée', body: `« ${p.titre} » : ${raison}` }); msg(`Vidéo d'OMNIS pas publiée : ${raison}`);
  }
  async function tour(p, at, etape, j, extra = {}) {
    at.tours.push({ tour: at.tours.length + 1, version: p.version || 1, etape, le: Math.floor(Date.now() / 1000), claude: { notes: j.notes, avis: j.avis, points: j.points, compris: j.compris, lecon: j.lecon, titre_youtube: j.titre_youtube, verdict: j.verdict }, ...extra });
    at.etat = 'omnis'; at.etape = etape === 'final' ? 'final' : at.etape; await saveAt(p.id, at);
  }
  /* ---------- tes validations ----------
     Avant chaque grande étape, la vidéo s'arrête et attend ton clic dans l'onglet OMNIS : lancer le travail sur l'idée,
     préparer des visuels, envoyer les prompts acceptés chez Google, monter, publier. Les allers-retours entre Claude
     et OMNIS à l'intérieur d'une étape ne te sont pas demandés. Pas de délai : sans ta réponse, la vidéo attend. */
  const ETAPES = { script: 'Commencer le travail sur cette idée', visuels: 'Préparer les visuels (faits par OMNIS ou trouvés sur Internet)', generation: 'Envoyer les prompts acceptés chez Google', montage: 'Monter la vidéo', publication: 'Publier la vidéo' };
  let feuxOn = true;
  const feuxDe = id => (mem()[id] || {}).feux || {};
  const setFeu = (id, etape, patch) => { const f = { ...feuxDe(id) }; f[etape] = { ...(f[etape] || {}), ...patch }; setMem(id, { feux: f }); };
  /* 'ok', 'sans' (étape sautée), 'non' (vidéo abandonnée), ou null : on attend ta réponse */
  function feu(p, etape, details) {
    if (!feuxOn) return 'ok';
    const f = feuxDe(p.id)[etape];
    if (f && f.rep) return f.rep;
    if (!f) {
      setFeu(p.id, etape, { depuis: Date.now(), details });
      NAT.notify({ title: 'OMNIS attend ton feu vert', body: `« ${p.titre} » : ${ETAPES[etape]} ? Ouvre Omnis Diffusion, onglet OMNIS.` });
      msg(`« ${p.titre} » attend ta validation : ${ETAPES[etape].toLowerCase()}.`);
    } else if (JSON.stringify(f.details) !== JSON.stringify(details)) setFeu(p.id, etape, { details });
    return null;
  }
  /* ta réponse (boutons de l'onglet OMNIS) */
  function repondre(id, etape, r) { if (!ETAPES[etape] || !['ok', 'sans', 'non'].includes(r)) return; setFeu(id, etape, { rep: r, le: Date.now() }); }
  /* la première étape qui attend ta réponse, pour l'affichage */
  const feuEnAttente = id => { const f = feuxDe(id); const e = Object.keys(ETAPES).find(k => f[k] && !f[k].rep); return e ? { etape: e, titre: ETAPES[e], ...f[e] } : null; };
  const toiNon = async (p, at, etape) => { await abandon(p, at, `abandonnée par toi (étape : ${ETAPES[etape].toLowerCase()})`); return 'abandon'; };

  /* ---------- images Nano Banana (Gemini) ---------- */
  /* Après le script : Claude écrit un prompt par image utile, OMNIS accepte ou conteste chacun pendant sa séance
     (les prompts acceptés vont dans p.visuels), et rien ne part chez Gemini sans l'accord des deux. */
  const geminiPret = async () => { if (!NAT || !NAT.geminiEtat) return { ok: false, raison: 'Omnis Diffusion trop ancien' }; return NAT.geminiEtat().catch(() => ({ ok: false, raison: 'réglages illisibles' })); };
  const veoPret = async () => { if (!NAT || !NAT.veoEtat) return { ok: false, raison: 'Omnis Diffusion trop ancien' }; return NAT.veoEtat().catch(() => ({ ok: false, raison: 'réglages illisibles' })); };
  const typeOf = v => v.type === 'video' ? 'video' : 'image';
  const visuelsOf = p => (Array.isArray(p.visuels) ? p.visuels : []).filter(v => v && Number.isInteger(v.ligne) && v.ligne >= 0 && v.ligne < p.lignes.length && String(v.prompt || '').trim().length >= 10);
  const styleDe = l => { const k = l.map(v => Object.keys(STYLES).find(s => String(v.prompt).toLowerCase().includes(STYLES[s].texte.split('.')[0].toLowerCase()))).find(Boolean); return k || null; };
  /* durée dite d'une ligne, en secondes entières (3 au moins), pour la durée du clip */
  const dureeLigne = (p, k) => { const l = p.lignes[k] || {}; return Math.max(3, Math.round((+l.t1 || 0) - (+l.t0 || 0)) || 4); };
  function imagesPrompt(p, at, cap, deja) {
    const h = at.tours.filter(t => t.etape === 'images'), last = h[h.length - 1];
    const repl = last && last.omnis ? (last.claude.points || []).map((x, k) => { const a = (last.omnis.avis || [])[k] || {}; return `- ${x.cible === 'video' ? 'clip' : 'image'} ligne ${x.ligne} : ${a.accord ? 'ACCEPTÉ' : 'REFUSÉ'}${a.pourquoi ? ` (« ${a.pourquoi} »)` : ''}\n  prompt : ${x.apres}`; }).join('\n') : '';
    const nI = cap.image, nV = cap.video;
    const quoi = [nI ? `au plus ${nI} image${nI > 1 ? 's' : ''} fixe${nI > 1 ? 's' : ''} (type « image », Nano Banana)` : '', nV ? `au plus ${nV} clip${nV > 1 ? 's' : ''} vidéo de 3 à ${cap.dmax || 10} s (type « video », Gemini)` : ''].filter(Boolean).join(' et ');
    return `Tu prépares les visuels générés d'une vidéo TikTok verticale d'OMNIS, une IA chromée qui a sa propre chaîne. ${nI ? 'Les images sont générées par Nano Banana (Gemini) puis montées sous la voix, avec un zoom lent. ' : ''}${nV ? `Les clips sont générés par Gemini (vidéo de 3 à ${cap.dmax || 10} s, vrai mouvement, de la durée de la phrase) et montés sous la voix, son coupé. ` : ''}Textes et sous-titres sont posés par-dessus au montage.

Vidéo : « ${p.titre} » (format ${p.format}, sujet : ${p.sujet}). Visuel prévu par OMNIS : ${p.visuel || '-'}.${voudraitFilmer(p) ? ' Une partie sera filmée sur le vrai logiciel : ne propose un visuel que pour une phrase qu\'une capture ne peut pas montrer.' : ''}
Script validé (une ligne = une phrase dite) :
${lignesTxt(p)}

Règles des images de la chaîne :
${IA.regles.map(x => '- ' + x).join('\n')}
${nV ? `Règles des clips :\n${VC.regles.map(x => '- ' + x).join('\n')}\n` : ''}Lignes rouges : ${((TT.chaine || {}).lignes_rouges || []).join(' ; ')}.

${deja.length ? `Déjà acceptés par OMNIS (ne les repropose pas, et pas d'autre visuel sur ces lignes) :\n${deja.map(v => `- ${typeOf(v) === 'video' ? 'clip' : 'image'} ligne ${v.ligne} : ${v.prompt}`).join('\n')}\n` : ''}${repl ? `Ton tour précédent et la réponse d'OMNIS :\n${repl}${last.omnis.objections ? `\nCe qui le gêne encore : ${last.omnis.objections}` : ''}\nRéécris seulement ce qu'il a refusé, en tenant compte de sa raison (ou abandonne le visuel s'il n'est pas indispensable).\n` : ''}
Choisis ${quoi}, seulement là où un visuel fait vraiment mieux comprendre ou rire (zéro est une bonne réponse : une vidéo de tuto vit de la capture). Un clip seulement si le MOUVEMENT compte pour la phrase (une action, une transformation, une réaction d'OMNIS) : il coûte bien plus qu'une image. Un visuel par ligne au plus. Pour chacun : type, ligne (numéro), quoi (ce qu'on voit, en français, une phrase), prompt (gabarit ci-dessous), pourquoi (en quoi il sert la phrase). avis : ton plan de visuels en deux phrases.

Chaque prompt part UNE seule fois chez Google (aucune régénération automatique, chaque essai coûte) : il doit être juste du premier coup. Un contrôle automatique le vérifie avant OMNIS ; un prompt flou est renvoyé une fois, puis abandonné.
Un seul style pour toute la vidéo, choisi parmi ceux-ci selon le ton (style maison « omnis » par défaut ; un autre seulement si le sujet l'appelle, une parodie années 80 par exemple). Son bloc entre guillemets est recopié MOT POUR MOT dans chaque prompt${deja.length && styleDe(deja) ? ` ; déjà choisi pour cette vidéo : « ${styleDe(deja)} »` : ''} :
${stylesTxt()}

${nI ? `${GABARIT.image}\n\nExemple au niveau attendu (image) :\n${EXEMPLES.image}\n\n` : ''}${nV ? `${GABARIT.video(cap.dmax || 10)}\n\nExemple au niveau attendu (clip de 8 s) :\n${EXEMPLES.video}\n` : ''}`;
  }
  /* 'tour' (prompts envoyés à OMNIS), 'veo' (clips en cours chez Gemini) ou null (on passe au montage) */
  async function etapeImages(p, at) {
    const g = await geminiPret(), v = await veoPret();
    if (!g.ok && !v.ok) { at.etape = 'montage'; at.images = { saute: `${g.raison} ; ${v.raison}` }; return null; }
    const max = { image: g.ok ? Math.max(0, Math.min(IA.max, g.parVideo || IA.max)) : 0, video: v.ok ? Math.max(0, Math.min(VC.max, v.parVideo || 1)) : 0 }, dmax = v.dureeMax || 10;
    const tous = visuelsOf(p), deja = [...tous.filter(x => typeOf(x) === 'image').slice(0, max.image), ...tous.filter(x => typeOf(x) === 'video').slice(0, max.video)];
    const cap = { image: max.image - deja.filter(x => typeOf(x) === 'image').length, video: max.video - deja.filter(x => typeOf(x) === 'video').length, dmax };
    const h = at.tours.filter(t => t.etape === 'images'), last = h[h.length - 1];
    const fini = at.visuelsFini || (last && last.omnis && (last.omnis.avis || []).every(a => a.accord) && !last.omnis.objections);
    if (!h.length && !at.visuelsFini && (cap.image > 0 || cap.video > 0)) {
      const r = feu(p, 'visuels', { lignes: p.lignes.map((l, k) => `${k}. ${l.voix}`), possible: [cap.image ? `${cap.image} image${cap.image > 1 ? 's' : ''} (Nano Banana)` : '', cap.video ? `${cap.video} clip${cap.video > 1 ? 's' : ''} (Veo, ${v.mode === 'api' ? 'API' : 'ton abonnement dans Chrome'})` : ''].filter(Boolean).join(' et ') });
      if (!r) return 'validation';
      if (r === 'non') return toiNon(p, at, 'visuels');
      if (r === 'sans') { at.etape = 'montage'; at.images = { saute: 'sans visuels (ton choix)' }; return null; }
    }
    if (!fini && h.length < IA.toursMax && (cap.image > 0 || cap.video > 0)) {
      msg(`Claude prépare les visuels de « ${p.titre} »${v.ok ? ' (images et clips)' : ' (Nano Banana)'}…`);
      const r = await NAT.claude({ schema: IMG_SCHEMA, prompt: imagesPrompt(p, at, cap, deja) });
      if (r.error) throw new Error(r.error);
      const prises = new Set(deja.map(x => x.ligne)), reste = { ...cap };
      let props = (r.plan.images || []).filter(x => Number.isInteger(x.ligne) && x.ligne >= 0 && x.ligne < p.lignes.length && !prises.has(x.ligne) && String(x.prompt || '').trim().length >= 10)
        .filter((x, k, a) => a.findIndex(y => y.ligne === x.ligne) === k)
        .filter(x => { const t = x.type === 'video' ? 'video' : 'image'; if (reste[t] <= 0) return false; reste[t]--; return true; });
      /* contrôle automatique : un prompt flou ne va ni chez OMNIS ni chez Google ; Claude le réécrit une fois, sinon il tombe */
      const controle = [];
      const melange = stylesMelanges([...deja, ...props].map(x => x.prompt));
      const mauvais = props.map(x => ({ x, type: typeOf(x), problemes: [...verifierPrompt(x.prompt, typeOf(x), { dureeMax: dmax }), ...(melange ? [`style différent des autres visuels de la vidéo (${melange.join(', ')}) : un seul style par vidéo${styleDe(deja) ? `, « ${styleDe(deja)} »` : ''}`] : [])] })).filter(m => m.problemes.length);
      if (mauvais.length) {
        msg(`${mauvais.length} prompt${mauvais.length > 1 ? 's' : ''} de « ${p.titre} » trop flou${mauvais.length > 1 ? 's' : ''} : Claude ${mauvais.length > 1 ? 'les' : 'le'} réécrit.`);
        const r2 = await NAT.claude({ schema: IMG_SCHEMA, prompt: corrigerPrompt(mauvais.map(m => ({ type: m.type, ligne: m.x.ligne, prompt: m.x.prompt, problemes: m.problemes, duree: m.type === 'video' ? Math.min(dmax, dureeLigne(p, m.x.ligne)) : 0 })), { dureeMax: dmax }) });
        const neufs = (!r2.error && r2.plan && r2.plan.images) || [];
        for (const m of mauvais) {
          const n = neufs.find(y => y.ligne === m.x.ligne && typeOf(y) === m.type), pb = n ? verifierPrompt(n.prompt, m.type, { dureeMax: dmax }) : ['pas réécrit'];
          if (n && !pb.length) { controle.push({ ligne: m.x.ligne, avant: m.x.prompt, corrige: m.problemes }); m.x.prompt = n.prompt; if (n.quoi) m.x.quoi = n.quoi; }
          else { controle.push({ ligne: m.x.ligne, avant: m.x.prompt, abandonne: pb }); m.x.abandon = true; msg(`Ligne ${m.x.ligne} : prompt abandonné (${pb[0]}).`); }
        }
      }
      props = props.filter(x => !x.abandon);
      if (props.length) {
        const points = props.map(x => ({ cible: x.type === 'video' ? 'video' : 'image', cle: '', ligne: x.ligne, quoi: x.quoi, avant: '', apres: String(x.prompt).trim().slice(0, 1500), pourquoi: x.pourquoi, gravite: 2 }));
        at.tours.push({ tour: at.tours.length + 1, version: p.version || 1, etape: 'images', le: Math.floor(Date.now() / 1000), claude: { notes: {}, avis: r.plan.avis, points, compris: '', lecon: '', titre_youtube: '', verdict: 'a-revoir' }, ...(controle.length ? { controle } : {}) });
        at.etat = 'omnis'; await saveAt(p.id, at);
        const nV = points.filter(x => x.cible === 'video').length, nI = points.length - nV;
        msg(`Visuels de « ${p.titre} » : ${[nI ? `${nI} image${nI > 1 ? 's' : ''}` : '', nV ? `${nV} clip${nV > 1 ? 's' : ''}` : ''].filter(Boolean).join(' et ')} proposé${points.length > 1 ? 's' : ''} à OMNIS.`);
        return 'tour';
      }
    }
    /* d'accord (ou plus rien à proposer) : seuls les prompts acceptés par OMNIS partent chez Gemini ; Claude n'est plus rappelé */
    at.visuelsFini = true;
    const aFaire = deja.filter(x => { const f = (typeOf(x) === 'video' ? at.clipsFaits : at.imagesFaites) || {}, d = f[x.ligne]; return !(d && d.prompt === x.prompt && (d.fichier || d.erreur || d.demande)); });
    if (aFaire.length) {
      const payant = aFaire.filter(x => !(dejaGenere(typeOf(x), x.prompt) || {}).fichier), nI = payant.filter(x => typeOf(x) === 'image').length, nV = payant.length - nI, prixV = v.mode === 'api' ? .8 : 0;
      const r = feu(p, 'generation', { prompts: aFaire.map(x => `${typeOf(x) === 'video' ? 'Clip' : 'Image'} ligne ${x.ligne}${x.quoi ? ` (${x.quoi})` : ''}${payant.includes(x) ? '' : ' — déjà généré, repris gratuitement'} : ${x.prompt}`), unique: 'chaque visuel est demandé une seule fois : pas de nouvel essai automatique', cout: `environ ${(nI * .034 + nV * prixV).toFixed(2).replace('.', ',')} $${nV && v.mode !== 'api' ? ` (+ ${nV} clip${nV > 1 ? 's' : ''} sur ton abonnement)` : ''}` });
      if (!r) return 'validation';
      if (r === 'non') return toiNon(p, at, 'generation');
      if (r === 'sans') { at.etape = 'montage'; at.images = { saute: 'génération refusée par toi' }; return null; }
    }
    if (g.ok) await genererImages(p, at, deja.filter(x => typeOf(x) === 'image'));
    if (v.ok || (at.clipsFaits && Object.values(at.clipsFaits).some(x => x.demande))) { const r = await genererClips(p, at, deja.filter(x => typeOf(x) === 'video'), v); if (r) return r; }
    at.etape = 'montage';
    return null;
  }
  /* déjà généré (même prompt, n'importe quelle vidéo) : on reprend le fichier, Google n'est pas rappelé */
  const DEJA = 'omnis.visuelsGeneres';
  const dejaGenere = (type, prompt) => { try { return JSON.parse(localStorage.getItem(DEJA) || '{}')[cleVisuel(type, prompt)] || null; } catch { return null; } };
  const noterGenere = (type, prompt, o) => { try { const m = JSON.parse(localStorage.getItem(DEJA) || '{}'); m[cleVisuel(type, prompt)] = { fichier: o.fichier, modele: o.modele || '', le: Math.floor(Date.now() / 1000) };
    const k = Object.keys(m); if (k.length > 400) k.sort((a, b) => m[a].le - m[b].le).slice(0, k.length - 400).forEach(x => delete m[x]); localStorage.setItem(DEJA, JSON.stringify(m)); } catch { /* pas de mémoire : on génère, simplement */ } };
  async function genererImages(p, at, visuels) {
    const faites = at.imagesFaites = at.imagesFaites || {};
    for (const v of visuels) {
      const deja = faites[v.ligne];
      if (deja && deja.prompt === v.prompt && (deja.fichier || deja.erreur)) continue;  /* une erreur n'est pas retentée à chaque passage (l'atelier peut attendre un clip) */
      const re = dejaGenere('image', v.prompt);
      if (re && re.fichier) { faites[v.ligne] = { prompt: v.prompt, fichier: re.fichier, modele: re.modele, usd: 0, reutilise: true, le: Math.floor(Date.now() / 1000) }; msg(`Image de la ligne ${v.ligne} : déjà générée, reprise sans rien payer.`); continue; }
      msg(`Nano Banana dessine la ligne ${v.ligne} de « ${p.titre} »…`);
      const r = await NAT.gemini({ id: p.id, nom: `l${v.ligne}-v${p.version || 1}`, prompt: v.prompt });
      if (r.error) {
        faites[v.ligne] = { prompt: v.prompt, erreur: r.error, le: Math.floor(Date.now() / 1000) };
        msg(`Image de la ligne ${v.ligne} : ${r.error}`);
        if (['budget', 'no_key', 'quota'].includes(r.code)) break;  /* inutile d'insister pour les suivantes */
        continue;
      }
      faites[v.ligne] = { prompt: v.prompt, fichier: r.ok.fichier, modele: r.ok.modele, usd: Math.round(r.ok.usd * 1000) / 1000, le: Math.floor(Date.now() / 1000) };
      noterGenere('image', v.prompt, r.ok);
    }
  }
  /* clips Veo : la demande part (programme Chrome ou API), puis on attend le résultat sans bloquer la vidéo plus de attenteH heures */
  async function genererClips(p, at, visuels, v) {
    const faits = at.clipsFaits = at.clipsFaits || {}, attenteH = v.attenteH || 6;
    let attente = 0;
    for (const c of visuels) {
      const f = faits[c.ligne], nom = `l${c.ligne}`;
      if (f && f.prompt === c.prompt && (f.fichier || f.erreur)) continue;
      const re = (!f || !f.demande) && dejaGenere('video', c.prompt);
      if (re && re.fichier) { faits[c.ligne] = { prompt: c.prompt, fichier: re.fichier, modele: re.modele, usd: 0, par: 'reprise', reutilise: true, le: Math.floor(Date.now() / 1000) }; msg(`Clip de la ligne ${c.ligne} : déjà généré, repris sans nouvelle demande.`); continue; }
      const r = await NAT.veoResultat({ id: p.id, nom, prompt: c.prompt });
      if (r.ok) { const rq = f && f.demande ? { demande: f.demande } : {}, rp = r.ok.reponse ? { reponse: String(r.ok.reponse).slice(0, 600) } : {}, le = +r.ok.le || Math.floor(Date.now() / 1000);
        faits[c.ligne] = r.ok.fichier ? { prompt: c.prompt, fichier: r.ok.fichier, modele: r.ok.modele || '', usd: r.ok.usd || 0, par: r.ok.par || 'chrome', le, ...rq, ...rp } : { prompt: c.prompt, erreur: r.ok.erreur || 'échec', code: r.ok.code || '', par: r.ok.par || '', le, ...rq, ...rp };
        if (r.ok.fichier) noterGenere('video', c.prompt, r.ok);
        msg(r.ok.fichier ? `Clip Veo de la ligne ${c.ligne} de « ${p.titre} » reçu.` : `Clip Veo de la ligne ${c.ligne} : ${r.ok.erreur}`); continue; }
      if (!f || f.prompt !== c.prompt || !f.demande) {
        if (!v.ok) { faits[c.ligne] = { prompt: c.prompt, erreur: v.raison }; continue; }
        const d = await NAT.veoDemande({ id: p.id, nom, prompt: c.prompt, duree: dureePrompt(c.prompt) || 8 });
        if (d.error) { faits[c.ligne] = { prompt: c.prompt, erreur: d.error }; msg(`Clip Veo de la ligne ${c.ligne} : ${d.error}`); continue; }
        faits[c.ligne] = { prompt: c.prompt, demande: Date.now(), mode: d.ok.mode };
        msg(`Clip Veo de la ligne ${c.ligne} de « ${p.titre} » demandé (${d.ok.mode === 'api' ? 'API' : 'Gemini dans Chrome'}).`);
      }
      /* trop long : la phrase garde la capture ou le fond, la vidéo n'attend plus */
      if (Date.now() - faits[c.ligne].demande > attenteH * 3600e3) { faits[c.ligne] = { prompt: c.prompt, erreur: `pas de clip en ${attenteH} h` }; continue; }
      attente++;
    }
    if (!attente) return null;
    await saveAt(p.id, at);
    return 'veo';
  }
  /* ---------- mode autonome : les visuels écrits par OMNIS lui-même (src/modules/VisuelsOmnis.hpp) ----------
     Ni Claude ni Gemini : chaque visuel est fait par OMNIS sur le PC (tools/generation, ComfyUI : gratuit, rien ne sort)
     ou trouvé sur Internet (Openverse : images CC0 / domaine public ; Pexels si une clé est réglée : photos et vidéos),
     selon ce qu'il a choisi (« source »), l'autre prenant le relais. Ton feu vert « visuels » montre tout ça.
     Sans rien : montage sans visuels. */
  const localPret = async () => { if (!NAT || !NAT.localEtat) return { ok: false, raison: 'Omnis Diffusion trop ancien' }; return NAT.localEtat().catch(() => ({ ok: false, raison: 'générateur illisible' })); };
  const internetPret = async () => { if (!NAT || !NAT.internetEtat) return { ok: false, raison: 'Omnis Diffusion trop ancien' }; return NAT.internetEtat().catch(() => ({ ok: false, raison: 'recherche Internet indisponible' })); };
  /* les mots à chercher : ceux qu'OMNIS a écrits, sinon le sujet de la 1re phrase du prompt (anglais), sans les mots vides */
  const VIDES_EN = new Set('a an the of in on with and or at to for from by is its into over under very small large tiny big two one vertical shot close up medium wide lens mm angle level light lit glowing soft cold warm'.split(' '));
  function rechercheDe(x) {
    const r = String(x.recherche || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();
    if (r.split(/\s+/).filter(Boolean).length >= 1) return r.split(/\s+/).slice(0, 6).join(' ');
    const phrase = String(x.prompt || '').split(/[.\n]/)[0].toLowerCase();
    return phrase.split(/[^a-z0-9]+/).filter(w => w.length > 2 && !VIDES_EN.has(w)).slice(0, 4).join(' ');
  }
  /* d'où vient chaque visuel : « genere » (OMNIS le fait lui-même sur le PC) ou « internet » ; l'autre source prend le relais */
  const sourceDe = x => x.source === 'internet' ? 'internet' : 'genere';
  async function visuelsOmnis(p, at) {
    const vis = visuelsOf(p).filter(v => v.par === 'omnis');
    if (!vis.length) { at.etape = 'montage'; at.images = { saute: 'OMNIS n\'a pas prévu de visuels' }; return null; }
    /* mode autonome : ni Claude ni Gemini. Ses visuels viennent de lui (générateur du PC) ou d'Internet (images libres) */
    const loc = await localPret(), net = await internetPret();
    if (!loc.ok && !net.ok) { at.etape = 'montage'; at.images = { saute: `${loc.raison} ; ${net.raison}` }; return null; }
    if (!at.visuelsFini) {
      const ou = [loc.ok ? `faits par OMNIS sur ton PC (ComfyUI${loc.gpu ? `, ${loc.gpu}` : ''}, gratuit, rien n'est envoyé)` : '',
        net.ok ? `trouvés sur Internet (images libres de droits : ${(net.sources || ['openverse']).join(', ')}${net.videos ? ', vidéos Pexels' : ''})` : ''].filter(Boolean).join(' ou ');
      const r = feu(p, 'visuels', { lignes: p.lignes.map((l, k) => `${k}. ${l.voix}`), possible: `${vis.length} visuel${vis.length > 1 ? 's' : ''} choisi${vis.length > 1 ? 's' : ''} par OMNIS, ${ou}`,
        prompts: vis.map(x => `${typeOf(x) === 'video' ? 'Clip' : 'Image'} ligne ${x.ligne}${x.quoi ? ` (${x.quoi})` : ''} — ${sourceDe(x) === 'internet' && net.ok || !loc.ok ? `cherché sur Internet : « ${rechercheDe(x)} »` : `fait par OMNIS : ${x.prompt}`}`) });
      if (!r) return 'validation';
      if (r === 'non') return toiNon(p, at, 'visuels');
      if (r === 'sans') { at.etape = 'montage'; at.images = { saute: 'sans visuels (ton choix)' }; return null; }
      at.visuelsFini = true;
    }
    /* 1) ce qu'il génère lui-même (si le générateur tourne) ; ce qui y échoue, ou ce qu'il voulait d'Internet, va à 2) */
    if (loc.ok) {
      const aGenerer = vis.filter(x => sourceDe(x) === 'genere' || !net.ok);
      const r = await genererLocal(p, at, aGenerer, loc); if (r) return r;
    }
    if (net.ok) await chercherInternet(p, at, vis.filter(x => !visuelFait(at, x)), net);
    at.etape = 'montage'; return null;
  }
  const visuelFait = (at, x) => { const f = (typeOf(x) === 'video' ? at.clipsFaits : at.imagesFaites) || {}, g = (at.imagesFaites || {})[x.ligne]; return !!((f[x.ligne] && f[x.ligne].fichier) || (g && g.fichier)); };
  /* une recherche par visuel, le meilleur candidat téléchargé (2 autres essayés s'il est cassé) ; un clip sans vidéo trouvée devient une image */
  async function chercherInternet(p, at, vis, net) {
    const nf = at.internetFaits = at.internetFaits || {};
    for (const x of vis) {
      const q = rechercheDe(x), nom = `l${x.ligne}-v${p.version || 1}`;
      if (nf[x.ligne] && nf[x.ligne].essaye && nf[x.ligne].q === q) continue;  /* déjà cherché (trouvé ou pas) : on ne refait pas la recherche à chaque passage */
      nf[x.ligne] = { q, essaye: Date.now() };
      if (!q) { nf[x.ligne].erreur = 'rien à chercher'; continue; }
      let cands = [];
      for (const type of typeOf(x) === 'video' && net.videos ? ['video', 'image'] : ['image']) {
        const r = await NAT.internetChercher({ q, type, duree: x.duree || dureeLigne(p, x.ligne) });
        if (r.error) { nf[x.ligne].erreur = r.error; if (r.code === 'quota') break; continue; }
        cands = (r.ok || []).slice(0, 3); if (cands.length) break;
      }
      for (const c of cands) {
        const d = await NAT.internetTelecharger({ id: p.id, nom, choix: c });
        if (d.error) { nf[x.ligne].erreur = d.error; continue; }
        const o = { prompt: x.prompt, fichier: d.ok.fichier, modele: c.source, usd: 0, par: 'internet', le: Math.floor(Date.now() / 1000), credit: { source: d.ok.source, titre: d.ok.titre, auteur: d.ok.auteur, lien: d.ok.lien, licence: d.ok.licence } };
        (d.ok.type === 'video' ? (at.clipsFaits = at.clipsFaits || {}) : (at.imagesFaites = at.imagesFaites || {}))[x.ligne] = o;
        nf[x.ligne] = { q, essaye: nf[x.ligne].essaye, fichier: d.ok.fichier, type: d.ok.type, source: c.source };
        msg(`${d.ok.type === 'video' ? 'Vidéo' : 'Image'} de la ligne ${x.ligne} de « ${p.titre} » trouvée sur Internet (${c.source}, ${d.ok.licence || 'libre'}) : « ${q} ».`);
        break;
      }
      if (!nf[x.ligne].fichier) msg(`Ligne ${x.ligne} : rien trouvé sur Internet pour « ${q} »${nf[x.ligne].erreur ? ` (${nf[x.ligne].erreur})` : ''} ; le montage s'en passe.`);
    }
  }
  /* les crédits des visuels d'Internet, pour la description */
  const creditsDe = at => { const l = [...Object.values(at.imagesFaites || {}), ...Object.values(at.clipsFaits || {})].filter(o => o && o.par === 'internet' && o.credit).map(o => o.credit);
    if (!l.length) return ''; return 'Visuels : ' + l.map(c => c.source === 'pexels' ? `${c.auteur ? c.auteur + ' ' : ''}sur Pexels${c.lien ? ' ' + c.lien : ''}` : `${c.auteur ? c.auteur + ', ' : ''}${c.licence || 'CC0'}${c.lien ? ' ' + c.lien : ''}`).join(' ; ') + (l.some(c => c.source === 'pexels') ? ' — photos et vidéos fournies par Pexels.' : ''); };
  /* une demande par visuel au générateur du PC ; la vidéo attend ses images (3 h au plus), sans bloquer les autres */
  async function genererLocal(p, at, vis, loc) {
    const lf = at.localFaits = at.localFaits || {}, attenteH = loc.attenteH || 3; let attente = 0;
    /* le pont range le prompt rogné (trim, 6000 caractères) : on compare sous la même forme, sinon un visuel fini n'était jamais repris */
    const pn = t => String(t || '').trim().slice(0, 6000);
    for (const x of vis) {
      const type = typeOf(x) === 'video' && loc.video ? 'video' : 'image', nom = `l${x.ligne}-v${p.version || 1}`, f = lf[x.ligne], px = pn(x.prompt);
      if (f && pn(f.prompt) === px && (f.fichier || f.erreur)) continue;
      const r = await NAT.localResultat({ id: p.id, nom });
      const res = r && r.ok;
      if (res && pn(res.prompt) === px && (res.fichier || res.erreur)) {
        const le = +res.le || Math.floor(Date.now() / 1000);
        if (res.fichier) {
          const o = { prompt: x.prompt, fichier: res.fichier, modele: res.modele || 'local', usd: 0, par: 'local', le };
          (res.type === 'video' ? (at.clipsFaits = at.clipsFaits || {}) : (at.imagesFaites = at.imagesFaites || {}))[x.ligne] = o;
          lf[x.ligne] = { ...o, type: res.type };
          msg(`${res.type === 'video' ? 'Clip' : 'Image'} de la ligne ${x.ligne} de « ${p.titre} » générée sur ton PC${res.note ? ` (${res.note})` : ''}.`);
        } else { lf[x.ligne] = { prompt: x.prompt, erreur: res.erreur || 'échec', code: res.code || '', le }; msg(`Visuel de la ligne ${x.ligne} : ${res.erreur}`); }
        continue;
      }
      if (!f || pn(f.prompt) !== px || !f.demande) {
        const d = await NAT.localDemande({ id: p.id, nom, type, prompt: x.prompt, duree: x.duree || dureeLigne(p, x.ligne) });
        if (d.error) { lf[x.ligne] = { prompt: x.prompt, erreur: d.error }; continue; }
        lf[x.ligne] = { prompt: x.prompt, demande: Date.now(), type };
        msg(`${type === 'video' ? 'Clip' : 'Image'} de la ligne ${x.ligne} de « ${p.titre} » demandé${type === 'video' ? '' : 'e'} au générateur du PC.`);
      }
      if (Date.now() - lf[x.ligne].demande > attenteH * 3600e3) { lf[x.ligne] = { prompt: x.prompt, erreur: `pas de visuel en ${attenteH} h` }; continue; }
      attente++;
    }
    if (!attente) return null;
    await saveAt(p.id, at);
    return 'local';
  }
  /* les images et clips générés, importés comme médias, par ligne du script */
  async function imagesIA(at) {
    const o = {}; if (!at || !NAT) return o;
    const prendre = async (faits, type) => {
      for (const [ligne, x] of Object.entries(faits || {})) {
        if (!x || !x.fichier) continue;
        let m = S.media.find(q => q.path === x.fichier && q.type === type);
        /* fichier effacé du pont, ou illisible : la phrase garde la capture ou le fond */
        if (!m) try { m = await doImport(new File([await NAT.readFile(x.fichier)], x.fichier.split(/[\\/]/).pop(), { type: type === 'video' ? 'video/mp4' : /\.jpe?g$/i.test(x.fichier) ? 'image/jpeg' : /\.webp$/i.test(x.fichier) ? 'image/webp' : 'image/png' }), x.fichier); } catch { m = null; }
        if (m) o[ligne] = m;
      }
    };
    await prendre(at.imagesFaites, 'image');
    await prendre(at.clipsFaits, 'video');  /* un clip passe avant une image sur la même ligne */
    return o;
  }

  /* rend le montage (et ses images clés) sans le publier */
  async function render(p, at, voice, snaps) {
    const rush = await pickVisual(p), model = await omnisModel(), style = styleOf(p), sfx = await sfxMedia().catch(() => null), ia = await imagesIA(at);
    const T = build(p, vOf(p, at), voice, rush, model, style, sfx, ia); renderAll();
    const times = snaps ? [0.3, ...Array.from({ length: Math.max(1, AT.images - 2) }, (_, k) => (k + 1) * T / (AT.images - 1)), Math.max(0.3, T - 0.6)] : [];
    /* atelier : 6 images suffisent à Claude, pas besoin d'encoder la vidéo entière (elle l'est à la publication) */
    const out = await runExport(snaps ? { snaps: times, imagesSeules: true } : { snaps: times }); if (!out) throw new Error('export impossible sur ce poste');
    return { out, T, d: { T, style, rush: rush && rush.name, tournage: !!(rush && rush.tournage), bruit: brArm(p), bruitJoue, model: !!model, ia: Object.keys(ia).filter(k => ia[k].type !== 'video').map(Number).sort((a, b) => a - b), clips: Object.keys(ia).filter(k => ia[k].type === 'video').map(Number).sort((a, b) => a - b), ouv: (p.diffusion && p.diffusion.ouverture && p.diffusion.ouverture.bras) || 'promesse', snaps: out.snaps || [], planche: out.planche || null } };
  }
  async function voixDe(item) {
    if (!item.audio) return null;
    let voice = S.media.find(m => m.path === item.audio && m.type === 'audio') || null;
    if (!voice) { const b = await NAT.pontAudio(item.prop.audio); if (b) voice = await doImport(new File([b], item.prop.audio, { type: 'audio/wav' }), item.audio); }
    return voice;
  }
  /* la vidéo telle qu'elle sortira, pour que tu la regardes avant de dire « publier » (rien n'est enregistré ni publié) */
  async function apercu(id) {
    if (busy) throw new Error('OMNIS travaille sur une vidéo, réessaie dans un instant');
    const it = (await list()).find(x => x.prop.id === id); if (!it || !it.atelier) throw new Error('vidéo introuvable');
    busy = true; const bak = { clips: JSON.parse(JSON.stringify(S.clips)), name: S.name, ratio: S.ratio, sel: S.selId };
    try { const { out } = await render(it.prop, it.atelier, await voixDe(it), false); return out.blob; }
    finally { busy = false; Object.assign(S, { clips: bak.clips, name: bak.name, ratio: bak.ratio, selId: bak.sel }); setRatio(); renderAll(); save(); }
  }
  /* un pas d'atelier pour une proposition : 'attente' (au tour d'OMNIS), 'tour' (Claude a jugé), 'publie', 'abandon', 'creneau' (pas de créneau libre) */
  async function process(item) {
    const p = item.prop; p.version = p.version || 1;
    let at = item.atelier;
    if (at && ['abandon', 'publie'].includes(at.etat)) return 'fait';
    if (at && at.etat === 'omnis') return 'attente';
    if (at && at.version !== p.version) return 'attente';  /* sa nouvelle version n'est pas encore écrite */
    at = at || { etat: 'claude', etape: 'script', version: p.version, tours: [] };
    const etape0 = at.etape, avant = JSON.stringify(at);
    /* en attente de ta réponse : l'atelier n'est réécrit que s'il a changé (le réécrire relancerait un passage) */
    const attendre = async () => { if (JSON.stringify(at) !== avant) await saveAt(p.id, at); return 'validation'; };
    if (at.etat === 'valide') {
      const r = feu(p, 'publication', { titre: p.titre, legende: p.legende || '', hashtags: (p.hashtags || []).join(' ') });
      if (!r) return attendre();
      if (r === 'non') return toiNon(p, at, 'publication');
    }
    if (at.etape === 'script' && !at.tours.length && !at.scriptOk) {
      const r = feu(p, 'script', { format: p.format, sujet: p.sujet, accroche: p.accroche, lignes: p.lignes.map(l => l.voix), ...exempleDe(p) });
      if (!r) return attendre();
      if (r === 'non' || r === 'sans') return toiNon(p, at, 'script');
    }
    /* mode autonome : la vidéo a déjà été jugée par le juge d'OMNIS (src/core/Juge.hpp) ; Claude n'est plus appelé.
       OMNIS écrit lui-même les prompts de ses visuels (p.visuels, par « omnis ») : générés sur le PC (tools/generation) ou chez
       Google après ton feu vert ; pas de plan de tournage (c'est Claude qui l'écrit). OMNIS juge le montage lui-même et le retouche. */
    const auto = !!(p.autonome && p.juge && p.juge.par === 'omnis');
    let voice = null;
    /* la voix déjà importée est reprise : la réimporter à chaque passage (toutes les heures) faisait grossir la mémoire sans fin */
    voice = await voixDe(item);
    if (at.etat === 'valide') return publishValidated(p, at, voice);
    /* les tours sur les prompts d'images ne comptent pas : ils ont leur propre limite (et ne bloquent jamais la vidéo) */
    const toursJuges = at.tours.filter(t => t.etape !== 'images').length;
    if (toursJuges >= AT.toursMax) { await abandon(p, at, `pas d'accord entre Claude et OMNIS après ${toursJuges} tours`); return 'abandon'; }
    const bak = { clips: JSON.parse(JSON.stringify(S.clips)), name: S.name, ratio: S.ratio, sel: S.selId };
    try {
      if (at.etape === 'script' && auto) {
        at.etape = 'images'; at.scriptOk = { version: p.version, notes: { juge: p.juge.note }, par: 'omnis' };
        msg(`Script d'OMNIS jugé par OMNIS lui-même : ${p.juge.note}/10 (${p.juge.verdict}).`);
      }
      if (at.etape === 'script') {
        msg(`Claude juge le script d'OMNIS : « ${p.titre} » (tour ${at.tours.length + 1})…`);
        const j = await juge(p, 'script', at, !!voice);
        if (j.verdict === 'refuse') { await abandon(p, at, j.raison || j.avis, j); return 'abandon'; }
        if (!j.parfait) { await tour(p, at, 'script', j); msg(`Script d'OMNIS : ${Object.entries(j.notes).map(([k, v]) => `${k} ${v}/10`).join(', ')} — ${j.points.length} point${j.points.length > 1 ? 's' : ''} renvoyé${j.points.length > 1 ? 's' : ''} à OMNIS.`); return 'tour'; }
        at.etape = 'images'; at.scriptOk = { version: p.version, notes: j.notes, titre_youtube: j.titre_youtube };
      }
      if (at.etape === 'images' && auto) { const r = await visuelsOmnis(p, at); if (r === 'validation') return attendre(); if (r) return r; await saveAt(p.id, at); }
      if (at.etape === 'images') { const r = await etapeImages(p, at); if (r === 'validation') return attendre(); if (r) return r; await saveAt(p.id, at); }
      /* en attente du tournage : le script validé est gardé, pour ne pas le refaire juger (et payer) à chaque passage */
      /* sauvé une seule fois (quand le script vient d'être validé) : réécrire l'atelier à chaque passage relançait un passage (le pont le voit) */
      if (!auto && await tournageAttend(p)) { if (at.etape === 'montage' && etape0 === 'script') await saveAt(p.id, at); return 'tournage'; }
      if (!at.tours.some(t => t.etape === 'montage' || t.etape === 'final')) {
        const nV = Object.values(at.imagesFaites || {}).filter(x => x.fichier).length + Object.values(at.clipsFaits || {}).filter(x => x.fichier).length;
        const r = feu(p, 'montage', { visuels: nV, tournage: (tgDe(p.id) || {}).etat === 'fait' });
        if (!r) return attendre();
        if (r === 'non' || r === 'sans') return toiNon(p, at, 'montage');
      }
      msg(auto ? `OMNIS juge son montage : « ${p.titre} » (tour ${at.tours.length + 1})…` : `Claude juge le montage d'OMNIS : « ${p.titre} » (tour ${at.tours.length + 1})…`);
      const { d } = await render(p, at, voice, true);
      if (d.planche && NAT.pontPlanche) await NAT.pontPlanche({ id: p.id, data: d.planche });  /* pour qu'OMNIS voie son montage */
      if (auto) {
        /* le montage part chez OMNIS avec ses mesures ; son juge valide, ou retouche les réglages (p.montage) et on remonte */
        await tour(p, at, 'final', { notes: { juge: p.juge.note }, avis: 'Montage soumis au juge d\'OMNIS.', points: [], verdict: 'parfait', compris: '', lecon: '', titre_youtube: p.titre },
          { montage: { duree: Math.round(d.T * 10) / 10, images: d.snaps.map(x => x.t), plan_moyen: d.style.coupe, mots: d.style.mots, visuels: { images: d.ia, clips: d.clips } }, juge: 'omnis' });
        msg(`Montage de « ${p.titre} » envoyé au juge d'OMNIS.`);
        return 'tour';
      }
      const j = await juge(p, 'montage', at, !!voice, d);
      if (j.verdict === 'refuse') { await abandon(p, at, j.raison || j.avis, j); return 'abandon'; }
      /* Claude n'a plus rien à redire : c'est OMNIS qui regarde le montage final et décide */
      await tour(p, at, j.parfait ? 'final' : 'montage', j, { montage: { duree: Math.round(d.T * 10) / 10, images: d.snaps.map(x => x.t) } });
      msg(j.parfait ? `Montage d'OMNIS jugé parfait par Claude : OMNIS doit le valider.` : `Montage d'OMNIS : ${Object.entries(j.notes).map(([k, v]) => `${k} ${v}/10`).join(', ')} — ${j.points.length} point${j.points.length > 1 ? 's' : ''} renvoyé${j.points.length > 1 ? 's' : ''} à OMNIS.`);
      return 'tour';
    } finally { Object.assign(S, { clips: bak.clips, name: bak.name, ratio: bak.ratio, selId: bak.sel }); setRatio(); renderAll(); save(); }
  }
  /* ---------- tournage sur le PC ---------- */
  /* Avant le premier montage : si la vidéo gagnerait à montrer le vrai logiciel, Claude prépare un plan de tournage et
     OMNIS attend que son créateur lance le tournage (un clic, il peut refuser). Sans réponse en 8 h : montage sans. */
  const tgDe = id => (mem()[id] || {}).tournage || null;
  const voudraitFilmer = p => !!(TT.tournage && (String(p.besoin || '').trim() || /capture|écran|ecran|logiciel|fl studio|piano|daw|mix/i.test(p.visuel || '')));
  async function aDejaTournage(p) { if (!NAT || !NAT.listTournages) return false; const lt = await NAT.listTournages().catch(() => []); return Array.isArray(lt) && lt.some(x => x && x.name && x.name.startsWith(p.id + ' ')); }
  async function tournageAttend(p) {
    if (!NAT || !NAT.tournageFenetres || !voudraitFilmer(p) || await aDejaTournage(p)) return false;
    let tg = tgDe(p.id);
    if (!tg) {
      msg(`OMNIS prépare le tournage de « ${p.titre} »…`);
      const r = await NAT.claude({ prompt: planPrompt(p, await autorisesNow()), schema: PLAN_SCHEMA });
      if (r.error) return false; /* pas de plan : on monte sans, on réessaiera au prochain montage */
      const plan = verifierPlan(r.plan, p);
      tg = plan.faisable && plan.plans.length ? { etat: 'attente', plan, depuis: Date.now() } : { etat: 'sans', pourquoi: plan.pourquoi || 'pas filmable sur le PC' };
      setMem(p.id, { tournage: tg });
      if (tg.etat === 'attente') NAT.notify({ title: 'OMNIS veut filmer ton PC', body: `Pour « ${p.titre} » : ${plan.logiciel}. ${plan.avant} Ouvre Omnis Diffusion, onglet Bilan, « Tourner ».` });
    }
    if (tg.etat !== 'attente') return false;
    /* sans tournage en 8 h (atelier.attente_tournage_h), montage sans : 24 h bloquaient la vidéo un jour entier */
    if (Date.now() - tg.depuis > AT.tournageH * 3600e3) { setMem(p.id, { tournage: { ...tg, etat: 'sans', pourquoi: `pas de tournage en ${AT.tournageH} h` } }); return false; }
    return true;
  }
  async function autorisesNow() { const s = NAT && NAT.getSettings ? await NAT.getSettings().catch(() => ({})) : {}; return (s.tournage && s.tournage.apps && s.tournage.apps.length) ? s.tournage.apps : AUTORISES; }
  /* lancé par le créateur (bouton « Tourner ») */
  async function tournerMaintenant(id, onEtape) {
    const tg = tgDe(id); if (!tg || !tg.plan) throw new Error('pas de plan de tournage pour cette vidéo');
    const it = (await list()).find(x => x.prop.id === id); if (!it) throw new Error('vidéo introuvable');
    const s = NAT.getSettings ? await NAT.getSettings().catch(() => ({})) : {};
    const r = await tourner({ NAT, p: it.prop, plan: tg.plan, autorises: await autorisesNow(), midiNom: (s.tournage && s.tournage.midi) || '', onEtape });
    if (r.arrete) return r;
    setMem(id, { tournage: { ...tg, etat: 'fait', fichier: r.fichier, problemes: r.log.problemes } });
    return r;
  }
  const sansTournage = id => setMem(id, { tournage: { ...(tgDe(id) || {}), etat: 'sans', pourquoi: 'refusé par le créateur' } });

  /* validée par les deux : montage final, export, créneau, publication */
  async function publishValidated(p, at, voice) {
    const slot = slotFor(p);
    if (!slot) { msg(`La vidéo d'OMNIS « ${p.titre} » est validée, mais aucun créneau OMNIS libre : elle attend.`); return 'creneau'; }
    const acc = [], first = at.tours.find(t => t.claude) || {}, last = [...at.tours].reverse().find(t => t.claude) || {};
    for (const t of at.tours) (t.claude.points || []).forEach((x, k) => { const a = ((t.omnis || {}).avis || [])[k]; if (a && a.accord) acc.push({ quoi: x.cible === 'style' ? `montage (${x.cle})` : x.cible, avant: x.avant, apres: x.apres, pourquoi: x.pourquoi }); });
    const notes = { ...((at.scriptOk || {}).notes || {}), ...(last.claude ? last.claude.notes : {}) };
    const base = { format: p.format, sujet: p.sujet, titre: p.titre, verdict: acc.length ? 'corrige' : 'ok', raison: '', compris: (first.claude || {}).compris || '', corrections: acc, lecon: (last.claude || {}).lecon || '', publication: { publie: false },
      atelier: { tours: at.tours.length, jugements: at.tours.length + (at.scriptOk ? 1 : 0), version: p.version, notes }, ...(p.experience ? { experience: p.experience } : {}) };
    const bak = { clips: JSON.parse(JSON.stringify(S.clips)), name: S.name, ratio: S.ratio, sel: S.selId };
    try {
      OD().setSlot(slot.id, { st: 'prep', err: null, prop: p.id, t: p.titre, at: slot.at });
      const { out, T, d } = await render(p, at, voice, false), v = vOf(p, at);
      /* le labo apprend de ce qui a été joué, pas de ce qui était demandé */
      if (base.experience && base.experience.bruitages && d.bruitJoue !== base.experience.bruitages) base.experience = { ...base.experience, bruitages: d.bruitJoue };
      const file = await NAT.saveExport({ name: `OMNIS ${slot.at.slice(0, 10)} ${slot.pf === 'yt' ? 'YouTube' : 'TikTok'} - ${p.titre.replace(/[\\/:*?"<>|]+/g, '').slice(0, 60)}.mp4`, data: await out.blob.arrayBuffer() });
      REC.use(S.clips, () => 'OMNIS').catch(() => { });
      await NAT.pontRetour({ id: p.id, data: { ...base, montage: { duree: Math.round(T * 10) / 10, fichier: file, creneau: slot.at, plateforme: slot.pf, bruitages: d.bruitJoue } } });
      const pub = await publish(p, v, out.blob, slot, at);
      OD().setSlot(slot.id, { st: pub.st || 'cut', cut: p.titre, file, url: pub.url || null, prop: p.id, legende: caption(v, p), err: pub.err || null });
      setMem(p.id, { slot: slot.id, file, duree: Math.round(T), style: styleOf(p), labo: !!p.cible, fermes: !!(p.commentaires && p.commentaires.fermes) });
      at.etat = 'publie'; await saveAt(p.id, at);
      NAT.notify({ title: 'Vidéo d\'OMNIS prête', body: `« ${p.titre} » validée par ${p.autonome && p.juge && p.juge.par === 'omnis' ? 'le juge d\'OMNIS' : 'OMNIS et Claude'} en ${at.tours.length} tour${at.tours.length > 1 ? 's' : ''} (${Object.entries(notes).map(([k, x]) => `${k} ${x}`).join(', ')}), ${new Date(slot.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}.` });
      return 'publie';
    } catch (e) {
      OD().setSlot(slot.id, { st: 'todo', err: 'OMNIS : ' + (e.message || e), prop: null, t: 'Une vidéo d\'OMNIS' }); throw e;
    } finally { Object.assign(S, { clips: bak.clips, name: bak.name, ratio: bak.ratio, selId: bak.sel }); setRatio(); renderAll(); save(); }
  }
  /* un signal du pont (OMNIS a répondu) pendant un passage : on refait un passage juste après, au lieu d'attendre l'heure suivante */
  let encore = false;
  async function run() {
    if (!NAT || !NAT.pontList || S.exporting) return 0;
    if (busy) { encore = true; return 0; }
    busy = true; let n = 0;
    try {
      const st = NAT.getSettings ? await NAT.getSettings().catch(() => ({})) : {}; feuxOn = st.validation !== false;
      let k = 0; do { encore = false; n += await passe(); } while (encore && ++k < 3);
      await stats().catch(e => console.warn('stats OMNIS', e));
    } finally { busy = false; }
    return n;
  }
  /* tes réponses données depuis le launcher d'OMNIS (pont/reponses) : appliquées si ce feu attend toujours, puis effacées */
  async function reponsesLauncher() {
    if (!NAT.pontReponses) return;
    const r = await NAT.pontReponses().catch(() => null); if (!r || !r.ok) return;
    for (const x of r.ok) {
      if (!x.invalide) { const f = feuxDe(x.id)[x.etape];
        if (f && !f.rep) { repondre(x.id, x.etape, x.rep); msg(`Réponse du launcher : ${ETAPES[x.etape].toLowerCase()} → ${x.rep === 'ok' ? 'oui' : x.rep === 'sans' ? 'sans' : 'non'}.`); } }
      await NAT.pontReponseLue(x.fichier).catch(() => { });
    }
  }
  /* la conversation de chaque vidéo en cours, pour le launcher (réécrite seulement si elle a changé) */
  const convVue = new Map();
  const conversation = (prop, at) => conversationHtml({ prop, at, feux: feuxDe(prop.id), etapes: ETAPES });
  async function conversations(items) {
    if (!NAT.pontConversation) return;
    for (const x of items) { const html = conversation(x.prop, x.atelier); if (convVue.get(x.prop.id) === html) continue;
      const r = await NAT.pontConversation({ id: x.prop.id, html }).catch(() => null); if (r && r.ok) convVue.set(x.prop.id, html); }
  }
  /* Régularité (la force d'un planificateur comme Cockpit : « jamais deux jours manqués de suite ») : si OMNIS n'a rien
     publié depuis plus de 30 h et que rien n'est programmé dans les 12 h, un rappel par jour au plus ; il dit ce qui
     bloque (tes feux verts, ou un PC jamais au repos pour qu'il prépare). */
  /* la vidéo sort de la partie test d'OMNIS (un exemple TikTok qui a percé, sa recette testée en plusieurs versions) */
  const exempleDe = p => {
    const e = p.exemple; if (!e || typeof e !== 'object') return {};
    const tests = Array.isArray(e.tests) ? e.tests : [], best = tests.reduce((m, t) => Math.max(m, +t.score || 0), 0);
    return { exemple: { url: /^https:\/\/(www\.)?tiktok\.com\//.test(String(e.url || '')) ? String(e.url) : '', auteur: String(e.auteur || '').slice(0, 60), versions: tests.length, meilleur: Math.round(best * 100) / 100,
      pourquoi: (Array.isArray(e.pourquoi) ? e.pourquoi : []).filter(x => typeof x === 'string').slice(0, 4).map(x => x.slice(0, 200)) } };
  };
  async function rappelRegularite(att) {
    if (!NAT || !NAT.notify) return null;
    const r = regularite(Object.values(mem()), OD().slots().filter(x => x.acc === 'omnis'), att.length, OD().store.get('od-rappelreg', 0), Date.now());
    if (!r) return null;
    OD().store.set('od-rappelreg', Date.now()); NAT.notify({ title: 'OMNIS : pas de vidéo depuis plus d\'un jour', body: r }); return r;
  }
  async function passe() {
    let n = 0;
    {
      await reponsesLauncher();
      const r = await NAT.pontList(); if (r.error) { msg('Pont OMNIS : ' + r.error); return 0; }
      for (const item of r.ok.filter(x => !x.retour || (x.atelier && x.atelier.etat === 'valide')).reverse()) { /* les plus anciennes d'abord */
        try { const st = await process(item); if (st === 'tour' || st === 'publie' || st === 'abandon') n++; }
        catch (e) { console.error(e); msg(`Vidéo d'OMNIS : ${e.message || e}`); if (e.code === 'no_key') break; }
      }
      /* ce qui attend ta réponse, pour le launcher d'OMNIS (il affiche le nombre) */
      const r2 = await NAT.pontList(), actifs = (r2.ok || []).filter(x => !x.retour || (x.atelier && x.atelier.etat === 'valide'));
      await conversations(actifs.slice(0, 30)).catch(e => console.warn('conversations', e));
      { const att = actifs.map(x => feuEnAttente(x.prop.id)).filter(Boolean); await rappelRegularite(att).catch(e => console.warn('régularité', e)); }
      if (NAT.pontValidations) { const att = actifs.map(x => ({ id: x.prop.id, titre: x.prop.titre, f: feuEnAttente(x.prop.id) })).filter(x => x.f).map(x => ({ id: x.id, titre: x.titre, etape: x.f.etape, depuis: Math.floor(x.f.depuis / 1000), details: { question: x.f.titre, ...(x.f.details || {}) } })); await NAT.pontValidations(att).catch(() => { }); }
      await ttDrafts();
    }
    return n;
  }
  /* ---------- depuis l'appli téléphone ----------
     Tu as posté la vidéo à la main sur TikTok : elle compte comme publiée maintenant. Avec le lien (…/video/<numéro>),
     OMNIS retrouve ses chiffres par l'API TikTok comme pour une publication automatique. */
  async function telephonePoste(id, url) {
    if (!mem()[id] && !(await list()).some(x => x.prop.id === id)) return false;
    const v = /\/video\/(\d{8,25})/.exec(url || ''), x = mem()[id] || {};
    setMem(id, { pubAt: x.pubAt || new Date().toISOString(), ...(v ? { ttPost: v[1] } : {}) });
    await NAT.pontRetour({ id, data: { publication: { publie: true, plateforme: 'tiktok', manuel: true, ...(v ? { id: v[1] } : {}), ...(url ? { url } : {}), le: Math.floor(Date.now() / 1000), ...ttCompte() } } });
    return true;
  }
  /* les chiffres que tu as recopiés : part regardée = durée moyenne regardée / durée de la vidéo */
  async function telephoneChiffres(id, c) {
    const x = mem()[id]; if (!x) return false;
    const pct = c.regardeS != null && x.duree ? Math.min(100, Math.round(c.regardeS / x.duree * 1000) / 10) : null;
    setMem(id, { manuel: { ...(x.manuel || {}), ...(c.vues != null ? { vues: c.vues } : {}), ...(pct != null ? { pctVu: pct } : {}), ...(c.pctEntier != null ? { pctEntier: c.pctEntier } : {}), le: Date.now() } });
    await stats().catch(e => console.warn('stats OMNIS', e));
    return true;
  }
  /* la proposition d'OMNIS derrière une vidéo YouTube publiée (pour répondre aux commentaires avec le bon contexte) */
  async function videoOf(ytId) { const m = mem(), id = Object.keys(m).find(k => m[k].yt === ytId); if (!id) return null; const it = (await list()).find(x => x.prop.id === id); return it ? it.prop : null; }
  async function list() { if (!NAT || !NAT.pontList) return []; const r = await NAT.pontList(); return r.ok || []; }
  return { rappelRegularite, run, list, juge, build, videoOf, ttDrafts, styleNow, adState, chaine: TT.chaine, busy: () => busy, tournage: tgDe, tournerMaintenant, sansTournage, feuEnAttente, repondre, apercu, ETAPES, conversation, telephonePoste, telephoneChiffres };
}

