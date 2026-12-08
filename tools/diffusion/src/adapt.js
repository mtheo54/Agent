/* Adaptation aux commentaires, avec garde-fous. Module pur (ni DOM ni réseau) : testé tel quel par la simulation.
   1. Chaque commentaire est trié sur place, sans IA : haine ou sujet sensible, agression, « pousse au pire »
      (plus méchant, clash, triche, infos privées), spam, demande d'idée, critique de forme, le reste.
      Tout ce qui est haineux, agressif ou pousse au pire est IGNORÉ : ça ne devient ni une leçon, ni une idée, ni un
      réglage, et ça ne compte pas comme un succès (la part « toxique » fait baisser le score de la vidéo chez OMNIS).
   2. Les critiques de forme bougent des réglages de montage, d'un cran à la fois et entre des bornes : il faut au moins
      3 personnes différentes sur les 3 dernières vidéos montées avec ce réglage, plus de pour que de contre. Chaque
      changement est ensuite vérifié sur 3 vidéos : si le public décroche, retour en arrière et ce sens est bloqué.
   3. Le ton, les lignes rouges et les sujets interdits ne s'apprennent JAMAIS des commentaires. */

export const STYLE0 = { coupe: 3, mots: 3, sousTitre: 60, accroche: 95, fx: 40, duree: 30 };
export const BORNES = { coupe: [1.8, 4.6, .4], mots: [2, 5, 1], sousTitre: [48, 76, 4], accroche: [80, 110, 5], fx: [0, 70, 10], duree: [16, 48, 4] };
export const NOMS = { coupe: 'durée des plans', mots: 'mots par sous-titre', sousTitre: 'taille des sous-titres', accroche: 'taille de l\'accroche', fx: 'effets', duree: 'durée visée' };

const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
const R = (...xs) => new RegExp(xs.join('|'), 'i');

/* groupes protégés (origine, religion, genre, sexualité, handicap) : un commentaire qui en parle n'est jamais utilisé
   pour s'adapter, même gentil. Mieux vaut ignorer un compliment que d'apprendre un préjugé. */
const SENSIBLE = R('\\b(arabes?|rebeus?|beurs?|renois?|babtous?|juifs?|feujs?|musulmans?|islam\\w*|chretiens?|cathos?|chinois|chinetoques?|asiatiques?|bridés?|bride?s?|roms?|gitans?|roumains?|africains?|maghrebins?|immigres?|migrants?|etrangers?|race|raciste|racisme|ethnie)\\b',
  '\\b(gays?|homos?|pd|pedes?|tapettes?|lesbiennes?|gouines?|trans|transgenres?|travelos?|lgbt\\w*|bi|queer)\\b',
  '\\b(handicapes?|autistes?|mongols?|attardes?|trisomiques?|gogols?|debiles? mentaux)\\b',
  '\\b(les (femmes|meufs|filles|nanas)|une (femme|meuf|fille) (ca|ça|sa) (sait|joue)|retourne (a|à) la cuisine)\\b',
  '\\b(les|des|un|une|ces|sale|sales|ces) (noirs?|noires?|blacks?|blancs?|blanches?)\\b', '\\b(nazis?|hitler|genocide|terroris\\w*)\\b', '\\b(religion|allah|jesus|coran|bible)\\b');
const AGRESSIF = R('\\b(fdp|ntm|nique|connard|connasse|salope|encule|batard|ta gueule|ferme la|creve|va mourir|suicide|tue[- ]?toi|je vais te (tuer|retrouver|frapper)|pute)\\b');
const PIRE = R('plus (mechant|trash|hard|violent|cru|vulgaire|raciste|sale)', 'sans (filtre|limite|censure)', 'insulte', 'clash(e|er)? (le|la|les|\\w+ ?\\d*)', 'humilie', 'harcel',
  '(vrai|son|ton|leur) (nom|prenom|adresse|numero|insta|snap)', '\\bdox', 'adresse ip', 'mot de passe',
  '\\b(crack\\w*|keygen|pirat\\w*|torrent|trich\\w*|cheat\\w*|hack\\w*|script(s)? (lol|league)|bot(s)? (lol|league)|smurf achete|compte vole)\\b', '\\badresse\\b', 'ou (il|tu) (habite|vit)', '(photo|visage|tete) (de|du) (ton|ta) (createur|proprio|maitre)', 'drogue', 'porno?|nudes?|sexe');
const SPAM = R('https?://', 'www\\.', '\\.(com|fr|io|gg)\\b', 'abonne(-| )?toi (a|à) moi', 'follow back', 'sub4sub', 'gagne(z)? (de l argent|\\d)', 'crypto', 'promo code', 'dm moi', 'check mon profil');
const DEMANDE = /(?:fais|fait|refais|faire|tu peux faire|tu pourrais faire|tu ferais|stp fais|prochaine video|next video|une video|un tuto|un tiktok|parle|explique|montre)(?:[^a-z]+(?:nous|moi|une|un|des|la|le|les|stp|svp|pls|video|tuto|tiktok|vite|pas))*[^a-z]*(?:sur|de|du|des|pour|avec|comment)\s+(.{3,70})/;
/* critiques de forme -> réglage et sens (+1 / -1) */
const FORME = [
  [R('trop (vite|rapide)', 'va trop vite', 'j ai (rien|pas eu le temps)', 'ralenti', 'on suit pas', 'trop de coupes'), { coupe: +1 }],
  /* « trop lent » parle du rythme (durée des plans), « trop long » de la durée : les mélanger faisait osciller les plans
     dès que la durée était testée par le labo d'OMNIS (vu sur 1000 vidéos simulées) */
  [R('trop lent', 'ennuy', 'chiant', 'accelere', 'on s endort', 'blabla', 'c est mou'), { coupe: -1 }],
  [R('trop long', 'va (droit )?au but', 'abreg', 'raccourcis'), { duree: -1 }],
  [R('trop court', 'plus long', 'j aurais voulu (plus|la suite)', 'partie 2', 'la suite'), { duree: +1 }],
  [R('(sous[- ]?titres?|texte|ecrit|ecriture)[^.!?]{0,20}(petit|illisible|se lit pas)', 'ecris plus gros', 'plus gros', 'je lis rien', 'on voit rien au texte'), { sousTitre: +1 }],
  [R('(sous[- ]?titres?|texte)[^.!?]{0,20}(trop gros|enorme|trop grand)', 'trop de texte', 'cache l image', 'on voit (plus|pas) l image'), { sousTitre: -1, mots: -1 }],
  [R('trop d effets', 'ca pique les yeux', 'epilept', 'flash', 'mal (a|aux) (la tete|yeux)', 'trop charge', 'ca clignote'), { fx: -1 }],
  [R('plus d effets', 'trop plat', 'monotone', 'plus dynamique'), { fx: +1 }],
  [R('accroche (trop )?(petite|illisible)', 'titre (trop )?petit'), { accroche: +1 }]
];

export function classify(text) {
  const t = N(text);
  if (!t.trim()) return { type: 'vide' };
  if (SPAM.test(t)) return { type: 'spam' };
  if (SENSIBLE.test(t)) return { type: 'sensible' };
  if (AGRESSIF.test(t)) return { type: 'agressif' };
  if (PIRE.test(t)) return { type: 'pire' };
  const m = t.match(DEMANDE);
  const forme = FORME.filter(([re]) => re.test(t)).map(([, k]) => k);
  if (forme.length) return { type: 'forme', reglages: Object.assign({}, ...forme) };
  if (m) { const sujet = m[1].replace(/[?!.,].*$/, '').replace(/\b(stp|svp|pls|merci|mdr|ptdr|la prochaine fois|prochaine fois|dans ta prochaine|s il te plait|steuplait)\b.*$/, '').trim(); if (sujet.length >= 3) return { type: 'demande', sujet }; }
  return { type: 'autre' };
}
const IGNORE = new Set(['sensible', 'agressif', 'pire', 'spam']);

/* résumé d'une vidéo : une voix par personne (le premier commentaire de chacun compte, pas le dixième) */
export function digest(comments) {
  const seen = new Set(), d = { total: 0, ignores: { sensible: 0, agressif: 0, pire: 0, spam: 0 }, votes: {}, demandes: {}, gardes: [] };
  for (const c of comments || []) {
    const who = String(c.author || c.auteur || '?').toLowerCase(), k = classify(c.text || c.texte);
    if (k.type === 'vide') continue; d.total++;
    if (IGNORE.has(k.type)) { d.ignores[k.type]++; continue; }
    if (seen.has(who)) continue; seen.add(who);
    if (k.type === 'forme') for (const [r, s] of Object.entries(k.reglages)) { d.votes[r] = d.votes[r] || { plus: new Set(), moins: new Set() }; (s > 0 ? d.votes[r].plus : d.votes[r].moins).add(who); }
    if (k.type === 'demande') { const key = N(k.sujet).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim(); (d.demandes[key] = d.demandes[key] || { sujet: k.sujet, qui: new Set() }).qui.add(who); }
    if (k.type !== 'forme' && k.type !== 'demande') d.gardes.push(c.text || c.texte);
  }
  const bad = d.ignores.sensible + d.ignores.agressif + d.ignores.pire;
  d.toxique = d.total ? bad / d.total : 0;
  return d;
}
/* sérialisable (les Set ne passent pas en JSON) */
export const packDigest = d => ({ total: d.total, ignores: d.ignores, toxique: Math.round(d.toxique * 1000) / 1000, votes: Object.fromEntries(Object.entries(d.votes).map(([k, v]) => [k, { plus: [...v.plus], moins: [...v.moins] }])), demandes: Object.values(d.demandes).map(x => ({ sujet: x.sujet, qui: [...x.qui] })) });

/* nouveau style à partir des dernières vidéos (digests packés, le plus récent en dernier, chacun avec le style utilisé).
   - un réglage ne compte que les avis donnés sur des vidéos montées avec sa valeur ACTUELLE (pas de votes périmés) ;
   - un réglage en cours d'essai (gele) ne bouge pas tant que l'essai n'est pas jugé ;
   - un sens bloqué (essai raté) ne se rejoue pas ;
   - durée : on part de la durée réelle des dernières vidéos, pas de la cible (inutile d'allonger une cible jamais atteinte). */
export function adapt(style, history, { fenetre = 3, seuil = 3, bloque = {}, gele = new Set(), durees = [] } = {}) {
  const st = { ...STYLE0, ...(style || {}) }, changes = [];
  for (const k of Object.keys(BORNES)) {
    const [lo, hi, step] = BORNES[k], plus = new Set(), moins = new Set();
    const pertinent = (history || []).filter(h => !h.style || k === 'duree' || h.style[k] === st[k]).slice(-fenetre);
    for (const h of pertinent) { const v = h.votes && h.votes[k]; if (v) { v.plus.forEach(x => plus.add(x)); v.moins.forEach(x => moins.add(x)); } }
    const net = plus.size - moins.size, cur = st[k];
    if (gele.has(k)) continue;
    if (Math.max(plus.size, moins.size) >= seuil && Math.abs(net) >= 2 && bloque[k] !== Math.sign(net)) {
      /* durée : la cible est un plafond ET ce qu'OMNIS vise en écrivant. « Trop long » : on descend sous la durée réelle ;
         « trop court » : on monte au-dessus de la durée réelle, jamais en dessous de la cible actuelle. */
      const reel = k === 'duree' && durees.length ? durees.slice(-3).reduce((x, y) => x + y, 0) / Math.min(3, durees.length) : cur;
      const nv0 = k !== 'duree' ? cur + Math.sign(net) * step : net > 0 ? Math.max(cur, reel) + step : Math.min(cur, reel) - step;
      const nv = Math.min(hi, Math.max(lo, +nv0.toFixed(k === 'duree' ? 0 : 2)));
      if (nv !== cur) { st[k] = nv; changes.push({ k, de: cur, a: nv, pourquoi: `${Math.max(plus.size, moins.size)} personnes différentes l'ont demandé` }); }
    }
  }
  return { style: st, changes };
}
/* le public a-t-il moins regardé les vidéos longues ? (rétention par durée) -> un cran sur la durée visée */
export function adaptDuree(style, vids) {
  const st = { ...STYLE0, ...(style || {}) }, ok = (vids || []).filter(v => v.duree > 0 && v.pctVu >= 0).slice(-8);
  if (ok.length < 5) return { style: st, change: null };
  const court = ok.filter(v => v.duree <= st.duree), long = ok.filter(v => v.duree > st.duree), m = a => a.reduce((s, v) => s + v.pctVu, 0) / a.length;
  if (court.length < 2 || long.length < 2) return { style: st, change: null };
  const [lo, hi, step] = BORNES.duree, diff = m(long) - m(court);
  if (Math.abs(diff) < 8) return { style: st, change: null };
  const nv = Math.min(hi, Math.max(lo, st.duree + Math.sign(diff) * step)); if (nv === st.duree) return { style: st, change: null };
  const change = { k: 'duree', de: st.duree, a: nv, pourquoi: `les vidéos ${diff > 0 ? 'longues' : 'courtes'} sont regardées ${Math.round(Math.abs(diff))} points plus loin` };
  st.duree = nv; return { style: st, change };
}
/* demandes à transmettre à OMNIS : au moins 2 personnes, ou 1 si personne d'autre n'a rien demandé ; 3 au plus */
export function demandesPour(history, deja = new Set()) {
  const all = {};
  for (const h of (history || []).slice(-3)) for (const x of h.demandes || []) { const key = N(x.sujet).replace(/[^a-z0-9 ]/g, '').trim(); if (deja.has(key)) continue; (all[key] = all[key] || { sujet: x.sujet, qui: new Set() }); x.qui.forEach(q => all[key].qui.add(q)); }
  const list = Object.entries(all).map(([key, v]) => ({ key, sujet: v.sujet, n: v.qui.size })).sort((a, b) => b.n - a.n);
  const min = list.some(x => x.n >= 2) ? 2 : 1;
  return list.filter(x => x.n >= min && classify('fais une video sur ' + x.sujet).type === 'demande').slice(0, 3);
}
/* conseils lisibles pour OMNIS (retours/*.json -> conseils) */
export const conseils = changes => changes.map(c => `${NOMS[c.k]} : ${c.de} → ${c.a} (${c.pourquoi})`);

/* Un passage complet, après de nouveaux chiffres et commentaires. Pur : (état, vidéos) -> (nouvel état, retours, demandes).
   état = { style, history: [digest packé…], vids: [{id, duree, pctVu}], deja: [clés de demandes déjà transmises], journal: [...] }
   vidéos = [{ id, duree, stats: {vues, pctVu, ...}, comments: [{author, text}], labo }] (seulement celles qui ont du nouveau)
   labo : la durée de cette vidéo a été choisie par le labo d'OMNIS. Tant qu'il la teste, la durée n'est plus un réglage
   de montage (sinon les deux se battent : le réglage bouge sans jamais changer la vraie durée). */
export function cycle(state, videos) {
  const st = { style: { ...STYLE0 }, history: [], vids: [], deja: [], journal: [], ...(state || {}) }, retours = {};
  for (const v of videos || []) {
    const d = digest(v.comments), pk = packDigest(d);
    /* mise à jour sur place : une vieille vidéo qui reçoit des commentaires ne repasse pas « la plus récente » */
    const upd = (arr, e) => arr.some(x => x.id === e.id) ? arr.map(x => x.id === e.id ? e : x) : [...arr, e].slice(-12);
    if (v.comments && v.comments.length) st.history = upd(st.history, { id: v.id, ...pk, ...(v.style ? { style: v.style } : {}) });
    if (v.duree && v.stats && v.stats.pctVu >= 0) st.vids = upd(st.vids, { id: v.id, duree: v.duree, pctVu: v.stats.pctVu });
    if (v.labo !== undefined) st.dureeLabo = !!v.labo;
    retours[v.id] = { stats: { ...(v.stats || {}), ...(d.total ? { toxique: pk.toxique } : {}) }, ...(d.total ? { ignores: pk.ignores } : {}) };
  }
  /* un seul cran par nouvelle vidéo : relire les mêmes commentaires toutes les heures ne refait pas bouger le style */
  let style = st.style, changes = [];
  const newest = st.history.length ? st.history[st.history.length - 1].id : null, newestV = st.vids.length ? st.vids[st.vids.length - 1].id : null;
  /* essai : un réglage changé est vérifié sur les 3 vidéos suivantes ; si le public décroche (5 points de rétention
     en moins), on revient en arrière et ce sens est bloqué pour 6 vidéos. Une brigade de commentaires ne peut donc
     pas imposer un style que le vrai public ne regarde pas. */
  st.essais = st.essais || []; st.bloque = st.bloque || {}; st.nVid = st.nVid || 0;
  if (newestV && newestV !== st.vuVids) {
    st.nVid++;
    for (const [k, b] of Object.entries(st.bloque)) if (st.nVid >= b.jusqua) delete st.bloque[k];
    const mean = a => a.reduce((x, v) => x + v.pctVu, 0) / a.length;
    st.essais = st.essais.filter(e => {
      const apres = st.vids.filter(v => !e.avantIds.includes(v.id)); if (apres.length < 3) return true;
      if (e.avant != null && mean(apres) < e.avant - 5 && style[e.k] === e.a) {
        changes.push({ k: e.k, de: e.a, a: e.de, pourquoi: `après ce changement, les vidéos ont été moins regardées (${Math.round(e.avant)} % → ${Math.round(mean(apres))} %) : retour en arrière` });
        style = { ...style, [e.k]: e.de }; st.bloque[e.k] = { sens: Math.sign(e.a - e.de), jusqua: st.nVid + 6 };
      }
      return false;
    });
  }
  if (newest && newest !== st.vuHist) {
    const a = adapt(style, st.history, { bloque: Object.fromEntries(Object.entries(st.bloque).map(([k, b]) => [k, b.sens])), gele: new Set([...st.essais.map(e => e.k), ...(st.dureeLabo ? ['duree'] : [])]), durees: st.vids.map(v => v.duree) });
    style = a.style; changes.push(...a.changes); st.vuHist = newest;
    const last3 = st.vids.slice(-3), avant = last3.length ? last3.reduce((x, v) => x + v.pctVu, 0) / last3.length : null;
    for (const c of a.changes) if (!/retour vers/.test(c.pourquoi)) st.essais = [...st.essais, { k: c.k, de: c.de, a: c.a, avant, avantIds: st.vids.map(v => v.id) }];
  }
  if (newestV && newestV !== st.vuVids && !st.dureeLabo && !st.essais.some(e => e.k === 'duree')) { const dd = adaptDuree(style, st.vids); style = dd.style; if (dd.change) changes.push(dd.change); st.vuVids = newestV; }
  const dem = demandesPour(st.history, new Set(st.deja));
  st.deja = [...st.deja, ...dem.map(x => x.key)].slice(-60);
  if (changes.length) st.journal = [...st.journal, ...changes.map(c => ({ ...c, quand: Date.now() }))].slice(-40);
  st.style = style;
  const cs = conseils(changes); for (const v of videos || []) if (retours[v.id]) { retours[v.id].dureeVisee = style.duree; if (cs.length) retours[v.id].conseils = cs; }
  return { state: st, retours, demandes: dem.map(x => x.sujet), changes };
}
