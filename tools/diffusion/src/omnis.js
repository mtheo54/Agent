/* OMNIS fait ses vidéos, Claude les relit et les corrige (le pont : Vidéos\Omnis Diffusion\OMNIS).
   1. relecture : Claude comprend ce qu'OMNIS veut faire, vérifie les faits sur le web (raccourcis, menus, patch),
      corrige le texte à l'écran, la légende et les hashtags, coupe une phrase fausse, ou refuse en expliquant pourquoi ;
   2. montage 9:16 à partir de SON script et de SA voix-off (ou de ta voix, qu'il a le droit de reprendre) :
      capture du dossier surveillé si elle colle au sujet, sinon fond génératif ; accroche, texte à l'écran, sous-titres ;
   3. export, créneau OMNIS suivant : YouTube (Shorts, programmé) ou TikTok (brouillon à l'heure du créneau) ;
   4. retour écrit pour OMNIS : ce qui a été corrigé et pourquoi, puis les vrais chiffres. Il en tire ses leçons. */
import TT from '../../../assets/persona/tiktok.json';
import { S, add, snap, clearHist } from './state.js';
import { fr } from './util.js';
import * as AD from './adapt.js';

const RELSCHEMA = { type: 'object', additionalProperties: false, required: ['compris', 'verdict', 'raison', 'corrections', 'ecran', 'voix', 'couper', 'legende', 'hashtags', 'titre_youtube', 'lecon'], properties: {
  compris: { type: 'string' }, verdict: { type: 'string', enum: ['ok', 'corrige', 'refuse'] }, raison: { type: 'string' },
  corrections: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['quoi', 'avant', 'apres', 'pourquoi'], properties: { quoi: { type: 'string' }, avant: { type: 'string' }, apres: { type: 'string' }, pourquoi: { type: 'string' } } } },
  ecran: { type: 'array', items: { type: 'string' } }, voix: { type: 'array', items: { type: 'string' } }, couper: { type: 'array', items: { type: 'integer' } },
  legende: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' } }, titre_youtube: { type: 'string' }, lecon: { type: 'string' } } };
const FACTS = new Set(['tech-lol', 'tuto-logiciel', 'top', 'mythe-vrai', 'serie']);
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

  /* ---------- 1. relecture par Claude ---------- */
  function reviewPrompt(p, hasAudio) {
    const f = TT.formats.find(x => x.id === p.format) || {}, ch = TT.chaine;
    const lines = p.lignes.map((l, i) => `${i}. [${(+l.t0 || 0).toFixed(1)}–${(+l.t1 || 0).toFixed(1)} s] voix : « ${l.voix} » | écran : « ${l.ecran || ''} »`).join('\n');
    return `Tu es le relecteur et monteur de la chaîne TikTok d'OMNIS. OMNIS est un compagnon IA (une IA chromée qui vit dans le PC de son créateur, un gamer et beatmaker) : il a écrit et enregistré cette vidéo LUI-MÊME. Ton rôle : comprendre ce qu'il veut faire, puis corriger ce qui doit l'être pour que ce soit propre, juste et efficace. Tu gardes SA voix, son humour et son idée : tu ne réécris pas à ta façon, tu corriges.
Chaîne : ${ch.promesse}
Ton : ${ch.ton}
Lignes rouges (si une est franchie et que la phrase ne peut pas être coupée, verdict « refuse ») :
${ch.lignes_rouges.map(x => '- ' + x).join('\n')}
Méthode TikTok :
${TT.methode.map(x => '- ' + x.regle).join('\n')}
Format « ${f.nom || p.format} » : ${(f.duree || []).join(' à ')} s. Structure : ${(f.structure || []).join(' → ')}. À vérifier : ${f.verif || '-'}.
${OD().lessons('omnis') ? `Leçons tirées des chiffres et des commentaires de la chaîne :\n${OD().lessons('omnis')}\n` : ''}
Durée visée : environ ${p.cible || styleNow().duree} s${p.cible ? ' (choisie par le labo d\'OMNIS pour cette vidéo)' : ' (ce que le public regarde le mieux sur cette chaîne)'}. Si la vidéo dépasse nettement, coupe les lignes les moins utiles (jamais l'accroche ni la chute).
${expPrompt(p)}Proposition ${p.id} (${p.format}, sujet : ${p.sujet || '-'}) — titre « ${p.titre} », accroche « ${p.accroche} »
${lines}
Légende : « ${p.legende || ''} » · Hashtags : ${(p.hashtags || []).join(' ')}
Visuel voulu : ${p.visuel || '-'} · Ce qui manquerait : ${p.besoin || '-'}
Sources lues par OMNIS : ${(p.sources || []).join(', ') || 'aucune'}
Points que son propre contrôle n'a pas réussi à régler : ${(p.aVerifier || []).join(' ; ') || 'aucun'}
${hasAudio ? `La voix est DÉJÀ enregistrée (voix ${p.voix === 'createur' ? 'du créateur, reprise par OMNIS avec son accord' : 'd\'OMNIS'}) : tu ne peux pas changer les mots dits. Une phrase fausse, inutile ou qui franchit une ligne rouge se COUPE (son numéro dans « couper ») si la vidéo tient sans elle ; sinon « refuse ». « voix » recopie les phrases telles quelles.` : 'Pas de voix enregistrée : tu peux corriger les phrases dans « voix » (même nombre de lignes, mêmes idées).'}

Réponds en JSON :
- compris : en une phrase, ce qu'OMNIS veut faire et pour qui ;
- verdict : « ok » (rien à changer), « corrige » (tu as corrigé), « refuse » (impubliable : faux sans remède, ligne rouge, accroche mensongère) ; raison : pourquoi, en une phrase (vide si ok) ;
- corrections : chaque changement (quoi : accroche, ecran, voix, coupe, legende, hashtags, fait ; avant ; apres ; pourquoi). Écris « pourquoi » pour OMNIS, comme une règle courte qu'il pourra réappliquer seul la prochaine fois ;
- ecran : le texte à l'écran corrigé, une entrée par ligne (${p.lignes.length} entrées), 3 à 6 mots, le mot clé seulement, vide si rien ;
- voix : ${p.lignes.length} entrées ;
- couper : numéros des lignes à couper (vide sinon) ;
- legende : ${dif(p, 'legende') ? dif(p, 'legende').consigne + ' 150 caractères au plus' : 'mot clé + question, 150 caractères au plus'} ; hashtags : ${dif(p, 'hashtags') ? dif(p, 'hashtags').consigne + ' Avec #' : '3 à 5, précis, avec #'} ;
- titre_youtube : titre du Short YouTube (60 caractères au plus, sans #shorts) ;
- lecon : une phrase pour OMNIS, la chose la plus importante à retenir de cette relecture.`;
  }
  /* l'expérience du labo d'OMNIS : ce qu'il teste sur cette vidéo (accroche, fin…) se garde, sinon la mesure ne veut plus rien dire */
  const dif = (p, l) => (p.diffusion && p.diffusion[l] && p.diffusion[l].consigne) ? p.diffusion[l] : null;
  function expPrompt(p) {
    const e = p.experience; if (!e || typeof e !== 'object') return '';
    const L = (TT.labo && TT.labo.leviers) || [], nom = (l, a) => { const x = L.find(y => y.id === l), b = x && x.bras.find(y => y.id === a); return b ? `${x.nom} « ${b.nom} »` : `${l} « ${a} »`; };
    const keep = ['accroche', 'fin'].filter(l => e[l]).map(l => nom(l, e[l]));
    return `Expérience du labo d'OMNIS sur cette vidéo : ${Object.entries(e).map(([l, a]) => nom(l, a)).join(', ')}. Il mesure ce qui fait des vues sur SA chaîne : ${keep.length ? `garde ${keep.join(' et ')} tels qu'il les a voulus (corrige un fait faux ou une ligne rouge, jamais le type d'accroche ou de fin)` : 'respecte ses choix'}.\n`;
  }
  function webPrompt(p) {
    return `Vérifie les faits techniques de ce script de vidéo TikTok écrit par une IA, pour la version ACTUELLE des logiciels et du jeu (nous sommes le ${new Date().toLocaleDateString('fr-FR')}). Pour chaque affirmation vérifiable (raccourci clavier, nom de menu ou d'option, chiffre, règle de jeu, mécanique du patch), dis si elle est juste, fausse ou invérifiable, avec la source. Sois bref.\nSujet : ${p.sujet || '-'} · Format : ${p.format}\n${p.lignes.map((l, i) => `${i}. ${l.voix}${l.ecran ? ` (écran : ${l.ecran})` : ''}`).join('\n')}`;
  }
  async function review(p, hasAudio) {
    const r = await NAT.claude({ schema: RELSCHEMA, prompt: reviewPrompt(p, hasAudio), web: FACTS.has(p.format) ? webPrompt(p) : null });
    if (r.error) throw Object.assign(new Error(r.error), { code: r.code });
    const v = r.plan, n = p.lignes.length;
    v.ecran = p.lignes.map((l, i) => (v.ecran[i] ?? l.ecran ?? '').trim());
    v.voix = p.lignes.map((l, i) => (hasAudio ? l.voix : (v.voix[i] || l.voix)).trim());
    v.couper = [...new Set(v.couper.filter(i => Number.isInteger(i) && i >= 0 && i < n))];
    if (v.couper.length >= n - 1) { v.verdict = 'refuse'; v.raison = v.raison || 'Presque tout serait coupé.'; }
    v.hashtags = v.hashtags.map(t => '#' + String(t).replace(/^#+/, '').replace(/\s+/g, '').toLowerCase()).filter(t => t.length > 1).slice(0, 5);
    v.legende = String(v.legende || p.legende || '').slice(0, 150);
    return v;
  }

  /* ---------- 2. montage ---------- */
  async function pickVisual(p) {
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
  function build(p, v, voice, rush, model, style = styleNow()) {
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
    if (rush) { for (let t = v0, k = 0; t < T - .05; t += cut, k++) add({ k: 'video', tr: 'v', s: fr(t), l: fr(Math.min(cut, T - t)), i: (k * cut) % Math.max(cut, rush.dur - cut), m: rush.id, rate: 1, zoom: k % 2 ? 'lent' : 'punch', tin: k ? 'flash' : undefined, tinD: .2, vol: 0 }); }
    else { const modes = ['plasma', 'ondes', 'grille']; for (let t = 0, k = 0; t < T - .05; t += cut, k++) add({ k: 'gen', tr: 'v', s: fr(t), l: fr(Math.min(cut, T - t)), mode: modes[k % 3], speed: 1 + (k % 2) * .4, react: 70, p: OD().PROD[0].id }); }
    if (model) add({ k: 'd3', tr: 'd', k3: 'modele', m: model.id, s: 0, l: fr(Math.min(3.2, T)), mat: 'origine', anim: 'flottement', scale: ouv === 'omnis' ? 150 : 90, x: 0, y: ouv === 'omnis' ? 0 : 8, shadow: true, react: 30, speed3: 1, anim3: 0 });
    /* texte à l'écran : l'accroche en gros, puis un bandeau par ligne ; sous-titres de toute la voix, 3 mots à la fois */
    seg.forEach((x, k) => {
      if (x.ecran) { const w = words(x.ecran), hl = [...w].sort((a, b) => b.length - a.length)[0] || '';
        /* ouverture : la promesse en gros dès l'image 0 ; « résultat » ou « OMNIS » : le texte arrive juste après */
        const d0 = k === 0 && ouv !== 'promesse' ? Math.min(.8, x.l / 2) : 0;
        add({ k: 'text', tr: 't', s: fr(x.s + d0), l: fr(Math.max(1.2, x.l - d0)), txt: x.ecran.slice(0, 60), hl, style: k === 0 ? 'accroche' : 'encadre', anim: 'pop', size: k === 0 ? st.accroche : 62, y: k === 0 ? 22 : 30, color: ACCENT }); }
      const ws = words(x.voix), n = Math.max(1, Math.ceil(ws.length / nw));
      for (let j = 0; j < n; j++) { const part = ws.slice(j * nw, j * nw + nw).join(' '); if (!part) continue; const a = x.s + x.l * j / n, b = x.s + x.l * (j + 1) / n;
        add({ k: 'text', tr: 't', s: fr(a), l: fr(Math.max(.3, b - a)), txt: part, hl: '', style: 'sous-titre', anim: 'mot', size: st.sousTitre, y: 66, color: ACCENT }); }
      if (k && st.fx > 0) add({ k: 'fx', tr: 'x', fxk: 'aberration', s: fr(Math.max(0, x.s - .05)), l: .3, amt: st.fx, react: 50 });
    });
    add({ k: 'fx', tr: 'x', fxk: 'grain', s: 0, l: T, amt: 18, react: 30 });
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
  async function publish(p, v, blob, slot) {
    if (slot.pf === 'yt' && ytAuto() && ytOn('omnis')) {
      const r = await NAT.ytUpload({ acc: 'omnis', data: await blob.arrayBuffer(), publishAt: slot.at, mime: 'video/mp4', title: `${(v.titre_youtube || p.titre).slice(0, 88)} #shorts`, description: `${caption(v, p)}\n\nOMNIS est une IA : script et voix générés par IA, relus par un humain et Claude.`, tags: ['OMNIS', 'IA', ...(v.hashtags || []).map(t => t.slice(1))] });
      if (r.error) return { err: 'YouTube : ' + r.error };
      setMem(p.id, { yt: r.ok.id }); OD().published(r.ok.id, { acc: 'omnis', t: p.titre, prop: p.id });
      await NAT.pontRetour({ id: p.id, data: { publication: { publie: true, plateforme: 'youtube', id: r.ok.id, url: r.ok.url, le: Math.floor(new Date(slot.at) / 1000) } } });
      return { st: 'prog', url: r.ok.url };
    }
    return { err: slot.pf === 'tt' ? (ttOn('omnis') && ttAuto() ? 'Envoyée dans les brouillons TikTok à l\'heure du créneau.' : 'À poster sur TikTok à l\'heure du créneau (fichier prêt, légende dans la fiche). Active l\'étiquette « contenu généré par IA ».') : null };
  }
  /* à l'heure d'un créneau TikTok prêt : publication directe (étiquetée IA, visibilité choisie dans les réglages),
     sinon brouillon dans le compte (TikTok envoie une notification pour publier) */
  async function ttDrafts() {
    if (!NAT || !ttOn('omnis') || !ttAuto()) return;
    const c = ttCfg(), direct = c.mode === 'direct' && c.privacy;
    for (const s of OD().slots().filter(x => x.acc === 'omnis' && x.pf === 'tt' && x.st === 'cut' && x.file && x.prop && new Date(x.at) - Date.now() < 10 * 60e3)) {
      const data = await NAT.readFile(s.file).catch(() => null); if (!data) { OD().setSlot(s.id, { err: 'Fichier introuvable : ' + s.file }); continue; }
      let r = null, how = 'brouillon';
      if (direct) { r = await NAT.ttPost({ acc: 'omnis', data, mime: 'video/mp4', title: s.legende || s.cut, durationSec: (mem()[s.prop] || {}).duree }); how = 'direct'; if (r.error && r.code === 'privacy') { msg(r.error + ' : envoi en brouillon à la place.'); r = null; } }
      if (!r) { r = await NAT.ttUpload({ acc: 'omnis', data, mime: 'video/mp4' }); how = 'brouillon'; }
      if (r.error) { OD().setSlot(s.id, { err: r.error }); continue; }
      setMem(s.prop, { tt: r.ok.publishId });
      if (how === 'direct') { OD().setSlot(s.id, { st: 'prog', err: null }); NAT.notify({ title: 'TikTok d\'OMNIS publié', body: `« ${s.cut} » part sur TikTok (${c.privacy === 'SELF_ONLY' ? 'en privé : l\'appli n\'est pas encore auditée' : 'visibilité choisie'}), étiqueté IA.` }); }
      else { OD().setSlot(s.id, { st: 'prog', err: 'Dans tes brouillons TikTok : ouvre la notification, colle la légende, active l\'étiquette IA, publie.' }); NAT.notify({ title: 'TikTok d\'OMNIS prêt', body: `« ${s.cut} » est dans tes brouillons TikTok. Légende : ${s.legende || ''}` }); }
    }
  }
  /* chiffres réels -> retours pour OMNIS (YouTube : vues, rétention ; TikTok : vues, partages, une fois publié) */
  async function stats() {
    if (!NAT) return; const m = mem(), byYt = {}, byTt = {};
    Object.entries(m).forEach(([id, x]) => { if (x.yt) byYt[x.yt] = id; if (x.ttPost) byTt[x.ttPost] = id; });
    for (const [id, x] of Object.entries(m)) if (x.tt && !x.ttPost && ttOn('omnis')) {
      const r = await NAT.ttStatus({ acc: 'omnis', publishId: x.tt }); if (r.error) continue;
      if (r.ok.status === 'PUBLISH_COMPLETE' && r.ok.postIds[0]) { setMem(id, { ttPost: r.ok.postIds[0] }); byTt[r.ok.postIds[0]] = id; await NAT.pontRetour({ id, data: { publication: { publie: true, plateforme: 'tiktok', id: r.ok.postIds[0], le: Math.floor(Date.now() / 1000), ...ttCompte() } } }); }
      if (r.ok.status === 'FAILED') { setMem(id, { tt: null }); await NAT.pontRetour({ id, data: { publication: { publie: false, echec: r.ok.reason } } }); }
    }
    const vids = {}, put = (id, o) => { vids[id] = { id, duree: (m[id] || {}).duree, style: (m[id] || {}).style, labo: !!(m[id] || {}).labo, ...(vids[id] || {}), ...o, stats: { ...((vids[id] || {}).stats || {}), ...(o.stats || {}) } }; };
    if (ytOn('omnis') && Object.keys(byYt).length) {
      const r = await NAT.ytStats('omnis'); if (r.ok) for (const v of r.ok.videos) if (byYt[v.id]) put(byYt[v.id], { stats: { vues: v.views, pctVu: v.retention ?? undefined, likes: v.likes, commentaires: v.comments, partages: v.shares ?? undefined } });
      const c = await NAT.ytComments('omnis'); if (c.ok) for (const x of c.ok) if (byYt[x.video]) { const id = byYt[x.video]; put(id, {}); (vids[id].comments = vids[id].comments || []).push({ author: x.author, text: x.text }); }
    }
    /* TikTok ne donne pas les commentaires aux applis : seulement les chiffres */
    if (ttOn('omnis') && Object.keys(byTt).length) { const r = await NAT.ttStats('omnis'); if (r.ok) for (const v of r.ok.videos) if (byTt[v.id]) put(byTt[v.id], { stats: { vues: v.views, likes: v.likes, commentaires: v.comments, partages: v.shares } }); }
    if (!Object.keys(vids).length) return;
    const out = AD.cycle(adState(), Object.values(vids)); OD().store.set('od-omadapt', out.state);
    for (const [id, r] of Object.entries(out.retours)) await NAT.pontRetour({ id, data: r });
    for (const d of out.demandes) await NAT.pontDemande(d).catch(() => { });
    if (out.changes.length) msg(`Montage d'OMNIS ajusté d'après le public : ${AD.conseils(out.changes).join(' ; ')}`);
  }

  /* ---------- la boucle : chaque proposition sans retour ---------- */
  async function process(item) {
    const p = item.prop, slot = slotFor(p);
    if (!slot) { msg(`OMNIS a proposé « ${p.titre} », mais aucun créneau OMNIS libre : elle attend.`); return false; }
    msg(`Claude relit la vidéo d'OMNIS : « ${p.titre} »…`);
    let voice = null;
    if (item.audio) { const b = await NAT.pontAudio(p.audio); if (b) voice = await doImport(new File([b], p.audio, { type: 'audio/wav' }), item.audio); }
    const v = await review(p, !!voice);
    const base = { format: p.format, sujet: p.sujet, titre: p.titre, verdict: v.verdict, raison: v.raison, compris: v.compris, corrections: v.corrections, lecon: v.lecon, publication: { publie: false }, ...(p.experience ? { experience: p.experience } : {}) };
    if (v.verdict === 'refuse') {
      await NAT.pontRetour({ id: p.id, data: base }); setMem(p.id, { refuse: true });
      NAT.notify({ title: 'Vidéo d\'OMNIS refusée', body: `« ${p.titre} » : ${v.raison}` }); msg(`Vidéo d'OMNIS refusée : ${v.raison}`); return true;
    }
    const bak = { clips: JSON.parse(JSON.stringify(S.clips)), name: S.name, ratio: S.ratio, sel: S.selId };
    try {
      OD().setSlot(slot.id, { st: 'prep', err: null, prop: p.id, t: p.titre, at: slot.at });
      const T = build(p, v, voice, await pickVisual(p), await omnisModel()); renderAll();
      const out = await runExport(); if (!out) throw new Error('export impossible sur ce poste');
      const file = await NAT.saveExport({ name: `OMNIS ${slot.at.slice(0, 10)} ${slot.pf === 'yt' ? 'YouTube' : 'TikTok'} - ${p.titre.replace(/[\\/:*?"<>|]+/g, '').slice(0, 60)}.mp4`, data: await out.blob.arrayBuffer() });
      REC.use(S.clips, () => 'OMNIS').catch(() => { });
      await NAT.pontRetour({ id: p.id, data: { ...base, montage: { duree: Math.round(T * 10) / 10, fichier: file, creneau: slot.at, plateforme: slot.pf } } });
      const pub = await publish(p, v, out.blob, slot);
      OD().setSlot(slot.id, { st: pub.st || 'cut', cut: p.titre, file, url: pub.url || null, prop: p.id, legende: caption(v, p), err: pub.err || null });
      setMem(p.id, { slot: slot.id, file, duree: Math.round(T), style: styleNow(), labo: !!p.cible });
      NAT.notify({ title: 'Vidéo d\'OMNIS prête', body: `« ${p.titre} » (${v.verdict === 'ok' ? 'rien à corriger' : v.corrections.length + ' correction' + (v.corrections.length > 1 ? 's' : '')}), ${new Date(slot.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}.` });
      return true;
    } catch (e) {
      OD().setSlot(slot.id, { st: 'todo', err: 'OMNIS : ' + (e.message || e), prop: null, t: 'Une vidéo d\'OMNIS' }); throw e;
    } finally { Object.assign(S, { clips: bak.clips, name: bak.name, ratio: bak.ratio, selId: bak.sel }); setRatio(); renderAll(); save(); }
  }
  async function run() {
    if (!NAT || !NAT.pontList || busy || S.exporting) return 0; busy = true; let n = 0;
    try {
      const r = await NAT.pontList(); if (r.error) { msg('Pont OMNIS : ' + r.error); return 0; }
      for (const item of r.ok.filter(x => !x.retour).reverse()) { /* les plus anciennes d'abord */
        try { if (await process(item)) n++; else break; }
        catch (e) { console.error(e); msg(`Vidéo d'OMNIS : ${e.message || e}`); if (e.code === 'no_key') break; }
      }
      await ttDrafts(); await stats().catch(e => console.warn('stats OMNIS', e));
    } finally { busy = false; }
    return n;
  }
  /* la proposition d'OMNIS derrière une vidéo YouTube publiée (pour répondre aux commentaires avec le bon contexte) */
  async function videoOf(ytId) { const m = mem(), id = Object.keys(m).find(k => m[k].yt === ytId); if (!id) return null; const it = (await list()).find(x => x.prop.id === id); return it ? it.prop : null; }
  async function list() { if (!NAT || !NAT.pontList) return []; const r = await NAT.pontList(); return r.ok || []; }
  return { run, list, review, build, videoOf, ttDrafts, styleNow, adState, chaine: TT.chaine, busy: () => busy };
}
