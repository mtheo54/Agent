/* Pont avec OMNIS (le compagnon IA) : un dossier partagé, Vidéos\Omnis Diffusion\OMNIS.
   OMNIS y dépose ses propositions de vidéos (propositions/*.json, voix-off dans audio/*.wav).
   Omnis Diffusion les relit avec Claude, les corrige, les monte, les publie, et écrit dans retours/*.json
   ce qu'il a changé et pourquoi, puis les vrais chiffres. OMNIS lit les retours pendant son entraînement.
   Aucun des deux ne pilote l'autre : seulement des fichiers, écrits d'un coup (fichier temporaire puis renommage).
   L'atelier (atelier/<id>.json) : Claude juge, OMNIS répond, chacun son tour, jusqu'à ce que la vidéo soit parfaite
   pour les deux. La veille TikTok (tools/veille) écrit veille/resume.json : ce qu'elle a vu qui marche.
   Le cerveau (cerveau/<id>.json) : ce qu'Omnis Diffusion demandait avant à Claude (réponses aux commentaires,
   visibilité, bilan quotidien des comptes) est demandé au cerveau local d'OMNIS ; il répond à sa prochaine courte séance (PC au repos). */
const path = require('node:path');
const fs = require('node:fs');

const SCHEMA = 'omnis-pont/1';
let base = null;
const dir = () => base;
const sub = n => { const d = path.join(base, n); fs.mkdirSync(d, { recursive: true }); return d; };
const safeId = id => /^[\w.-]{1,80}$/.test(String(id || '')) ? String(id) : null;

function init(videosDir, custom) {
  base = custom || path.join(videosDir, 'Omnis Diffusion', 'OMNIS');
  ['propositions', 'retours', 'audio', 'atelier', 'veille', 'cerveau'].forEach(sub);
  return base;
}
function readJson(f) { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && j.schema === SCHEMA ? j : null; } catch { return null; } }
function writeJson(f, j) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(j, null, 1)); fs.renameSync(tmp, f); }

/* toutes les propositions avec leur retour (s'il existe), les plus récentes d'abord */
function list() {
  const P = sub('propositions'), R = sub('retours'), out = [];
  for (const f of fs.readdirSync(P)) {
    if (!f.endsWith('.json')) continue; const p = readJson(path.join(P, f)); if (!p || !safeId(p.id) || p.id !== f.slice(0, -5)) continue;
    const r = readJson(path.join(R, f)); const a = p.audio && safeId(p.audio) ? path.join(sub('audio'), p.audio) : null;
    const at = readJson(path.join(sub('atelier'), f));
    out.push({ prop: p, retour: r, atelier: at, audio: a && fs.existsSync(a) ? a : null });
  }
  return out.sort((x, y) => (y.prop.cree || 0) - (x.prop.cree || 0));
}
/* écrit (ou complète) le retour d'une proposition : les champs donnés remplacent les anciens */
function retour(id, data) {
  id = safeId(id); if (!id) throw new Error('identifiant invalide');
  const f = path.join(sub('retours'), id + '.json'), old = readJson(f) || {};
  const j = { ...old, ...data, schema: SCHEMA, id, maj: Math.floor(Date.now() / 1000) };
  if (data.stats) j.stats = { ...(old.stats || {}), ...data.stats };
  if (data.publication) j.publication = { ...(old.publication || {}), ...data.publication };
  writeJson(f, j); return j;
}
/* idée de vidéo demandée par un spectateur en commentaire : OMNIS la lit à sa prochaine séance (3 au plus) */
function demande(text) {
  const t = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200); if (t.length < 3) return false;
  fs.appendFileSync(path.join(base, 'demandes.txt'), t + '\n'); return true;
}
/* l'atelier d'une vidéo : écrit en entier à chaque tour (Omnis Diffusion quand c'est au tour de Claude, OMNIS sinon) */
function atelier(id, data) {
  id = safeId(id); if (!id) throw new Error('identifiant invalide');
  const f = path.join(sub('atelier'), id + '.json'); if (data === undefined) return readJson(f);
  const j = { ...data, schema: SCHEMA, id, maj: Math.floor(Date.now() / 1000) }; writeJson(f, j); return j;
}
/* planche des images clés du montage (PPM : OMNIS la lit sans bibliothèque d'images) */
function planche(id, data) { id = safeId(id); if (!id) throw new Error('identifiant invalide'); const f = path.join(sub('atelier'), id + '.ppm'), tmp = f + '.tmp'; fs.writeFileSync(tmp, Buffer.from(data)); fs.renameSync(tmp, f); return true; }
/* ce que la veille TikTok a vu (écrit par le programme Python, pas par OMNIS : pas de champ schema) */
function veille() { try { const j = JSON.parse(fs.readFileSync(path.join(sub('veille'), 'resume.json'), 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } }
/* le bilan d'OMNIS sur ses vidéos publiées (à 12 h, à 3 jours ; écrit par OMNIS, pas de champ schema) */
/* ce qu'OMNIS étudie sur TikTok : ses jugements, son chantier (écrit par OMNIS) */
function exemples() { const j = readJson(path.join(base, 'exemples.json')); return j && Array.isArray(j.fiches) ? j : null; }
function bilans() { try { const j = JSON.parse(fs.readFileSync(path.join(base, 'bilans.json'), 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } }
/* ce que le labo d'OMNIS a mesuré (pont/labo.json, écrit par OMNIS) : leviers, meilleurs choix, découvertes */
function labo() { return readJson(path.join(base, 'labo.json')); }
/* images Nano Banana d'une vidéo : pont/images/<id>/<nom>.png (OMNIS peut les regarder, Omnis Diffusion les monte) */
function image(id, nom, data, mime) {
  id = safeId(id); nom = safeId(nom); if (!id || !nom) throw new Error('identifiant invalide');
  const ext = /jpe?g/.test(mime || '') ? '.jpg' : '.png', d = path.join(sub('images'), id); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, nom + ext), tmp = f + '.tmp'; fs.writeFileSync(tmp, Buffer.from(data)); fs.renameSync(tmp, f); return f;
}
/* ---------- clips Veo ----------
   pont/veo/demandes/<id>__<nom>.json : un prompt écrit par Claude ET accepté par OMNIS (personne d'autre n'écrit ici).
   Le programme Chrome (tools/veo/omnis_veo.py), ou l'API Veo dans Omnis Diffusion, le fait et écrit
   pont/veo/faites/<id>__<nom>.json { fichier } ou { erreur, code } ; le clip va dans pont/veo/clips/<id>/<nom>.mp4.
   pont/veo/vivant.json : le programme Chrome dit qu'il tourne (toutes les minutes). */
const veoCle = (id, nom) => { id = safeId(id); nom = safeId(nom); if (!id || !nom) throw new Error('identifiant invalide'); return { id, nom, f: `${id}__${nom}.json` }; };
const lireBrut = f => { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } };
function veoDemande(id, nom, prompt, mode, duree) {
  const k = veoCle(id, nom), f = path.join(sub(path.join('veo', 'demandes')), k.f), old = lireBrut(f);
  const texte = String(prompt || '').trim().slice(0, 4000); if (texte.length < 10) throw new Error('prompt vide');
  if (old && old.prompt === texte) return old;
  /* prompt changé : l'ancien résultat ne vaut plus */
  try { fs.unlinkSync(path.join(sub(path.join('veo', 'faites')), k.f)); } catch { }
  const j = { schema: 'omnis-veo/1', id: k.id, nom: k.nom, prompt: texte, ratio: '9:16', duree: Math.max(3, Math.min(15, Math.round(+duree) || 8)), mode: mode === 'api' ? 'api' : 'chrome', le: Math.floor(Date.now() / 1000) };
  writeJson(f, j); return j;
}
function veoResultat(id, nom) { const k = veoCle(id, nom); return lireBrut(path.join(sub(path.join('veo', 'faites')), k.f)); }
function veoFait(id, nom, o) { const k = veoCle(id, nom); writeJson(path.join(sub(path.join('veo', 'faites')), k.f), { ...o, id: k.id, nom: k.nom, le: Math.floor(Date.now() / 1000) }); }
function veoClip(id, nom, data) {
  const k = veoCle(id, nom), d = path.join(sub(path.join('veo', 'clips')), k.id); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, k.nom + '.mp4'), tmp = f + '.tmp'; fs.writeFileSync(tmp, Buffer.from(data)); fs.renameSync(tmp, f); return f;
}
function veoVivant() { const j = lireBrut(path.join(sub('veo'), 'vivant.json')); return j && Number.isFinite(+j.le) ? j : null; }
/* ---------- générateur sur le PC (tools/generation/omnis_generation.py, ComfyUI) ----------
   pont/generation/demandes/<id>__<nom>.json : un prompt écrit par OMNIS (ou accepté par lui) ET validé par toi.
   Le programme écrit pont/generation/faites/<id>__<nom>.json { fichier, type } ou { erreur, code } et range l'image
   (ou le clip) dans pont/generation/rendus/<id>/ ; pont/generation/etat.json dit qu'il tourne (toutes les 30 s). */
const GEN = 'omnis-generation/1';
function genDemande(id, nom, type, prompt, duree) {
  const k = veoCle(id, nom), f = path.join(sub(path.join('generation', 'demandes')), k.f), old = lireBrut(f);
  const texte = String(prompt || '').trim().slice(0, 6000); if (texte.length < 10) throw new Error('prompt vide');
  if (old && old.prompt === texte) return old;
  try { fs.unlinkSync(path.join(sub(path.join('generation', 'faites')), k.f)); } catch { }
  const j = { schema: GEN, id: k.id, nom: k.nom, type: type === 'video' ? 'video' : 'image', prompt: texte, duree: Math.max(3, Math.min(15, Math.round(+duree) || 4)), le: Math.floor(Date.now() / 1000) };
  writeJson(f, j); return j;
}
function genResultat(id, nom) {
  const k = veoCle(id, nom), j = lireBrut(path.join(sub(path.join('generation', 'faites')), k.f)); if (!j) return null;
  /* le fichier doit être dans pont/generation/rendus (le programme ne range rien ailleurs) */
  if (j.fichier) { const r = path.resolve(sub(path.join('generation', 'rendus'))), f = path.resolve(String(j.fichier)); if (!f.startsWith(r + path.sep) || !fs.existsSync(f)) return { ...j, fichier: undefined, erreur: 'fichier rendu introuvable', code: 'fichier' }; }
  return j;
}
/* ce qu'Omnis Diffusion sait faire en ce moment (images d'Internet, vidéos Pexels ; Gemini et Veo pour le mode avec Claude) : OMNIS le lit pour que son arbre choisisse les visuels */
function capacites(o) { const f = path.join(base, 'capacites.json'), j = { schema: SCHEMA, gemini: !!o.gemini, veo: !!o.veo, internet: !!o.internet, videos_internet: !!o.videosInternet, le: Math.floor(Date.now() / 1000) }; const avant = readJson(f); if (avant && ['gemini', 'veo', 'internet', 'videos_internet'].every(k => avant[k] === j[k]) && j.le - (+avant.le || 0) < 3600) return false; writeJson(f, j); return true; }
/* les visuels d'une vidéo (téléchargés d'Internet, rendus sur le PC) gardés 60 jours, puis effacés : sans ça le pont grossissait sans fin.
   Seuls les sous-dossiers d'une vidéo (nom d'identifiant) de ces deux dossiers sont touchés. */
/* ---------- le cerveau local d'OMNIS : une demande, une réponse, dans le même fichier ---------- */
const TACHES = ['reponse', 'visibilite', 'bilan'];
function cerveauDemande(o) {
  const tache = String(o && o.tache || ''), prompt = String(o && o.prompt || '');
  if (!TACHES.includes(tache)) throw new Error('tâche inconnue');
  if (prompt.trim().length < 10) throw new Error('demande vide');
  const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const eviter = (Array.isArray(o.eviter) ? o.eviter : []).filter(x => typeof x === 'string' && x.trim()).slice(0, 40).map(x => x.toLowerCase().slice(0, 60));
  writeJson(path.join(sub('cerveau'), id + '.json'), { schema: SCHEMA, id, tache, prompt: prompt.slice(0, 12000), eviter, etat: 'attente', le: Math.floor(Date.now() / 1000) });
  return id;
}
/* l'état d'une demande : { etat: 'attente' } tant qu'OMNIS n'a pas répondu, sinon { etat: 'fait', sortie } ou
   { etat: 'echec', erreur } (le fichier est alors effacé : la réponse n'est rendue qu'une fois) ; null si inconnue */
function cerveauLire(id) {
  if (!/^c[a-z0-9]{6,30}$/.test(String(id || ''))) return null;
  const f = path.join(sub('cerveau'), id + '.json'), j = readJson(f); if (!j || j.id !== id) return null;
  if (j.etat === 'attente') return { etat: 'attente', essais: +j.essais || 0, le: +j.le || 0 };
  try { fs.unlinkSync(f); } catch { }
  if (j.etat === 'fait' && j.sortie && typeof j.sortie === 'object') return { etat: 'fait', sortie: j.sortie };
  return { etat: 'echec', erreur: String(j.erreur || 'réponse illisible').slice(0, 200) };
}
function nettoyer(jours = 60, maintenant = Date.now()) {
  let n = 0;
  /* demandes au cerveau de plus de 3 jours : plus personne ne les attend */
  try { for (const f of fs.readdirSync(path.join(base, 'cerveau'))) { const p = path.join(base, 'cerveau', f); if (/^c[a-z0-9]{6,30}\.json$/.test(f) && maintenant - fs.statSync(p).mtimeMs > 3 * 86400e3) { fs.unlinkSync(p); n++; } } } catch { }
  for (const d of [path.join(base, 'internet'), path.join(base, 'generation', 'rendus')]) {
    let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of l) {
      if (!e.isDirectory() || !/^[\w-]{1,80}$/.test(e.name)) continue;
      const f = path.join(d, e.name);
      try { if (maintenant - fs.statSync(f).mtimeMs > jours * 86400e3) { fs.rmSync(f, { recursive: true, force: true }); n++; } } catch { }
    }
  }
  return n;
}
function genEtat() { const j = lireBrut(path.join(sub('generation'), 'etat.json')); return j && Number.isFinite(+j.le) ? j : null; }
/* ce qui attend la réponse du créateur (écrit par Omnis Diffusion, lu par le launcher d'OMNIS et par l'appli téléphone) */
function validations(liste) {
  const l = (Array.isArray(liste) ? liste : []).slice(0, 50).filter(x => x && safeId(x.id)).map(x => ({ id: x.id, titre: String(x.titre || '').slice(0, 120), etape: String(x.etape || '').slice(0, 20), depuis: +x.depuis || 0, ...(x.details && typeof x.details === 'object' && JSON.stringify(x.details).length < 2e4 ? { details: x.details } : {}) }));
  writeJson(path.join(base, 'validations.json'), { schema: SCHEMA, maj: Math.floor(Date.now() / 1000), attente: l }); return l.length;
}
/* réponses données depuis le launcher d'OMNIS : pont/reponses/<id>__<etape>.json { id, etape, rep, le }.
   Omnis Diffusion les applique (si ce feu attend toujours) puis les efface. */
const ETAPES_FEU = ['script', 'visuels', 'generation', 'montage', 'publication'], REPS = ['ok', 'sans', 'non'];
function reponses() {
  const R = sub('reponses'), out = [];
  for (const f of fs.readdirSync(R)) {
    if (!f.endsWith('.json') || !f.includes('__')) continue;
    const j = readJson(path.join(R, f)); if (!j) { out.push({ fichier: f, invalide: true }); continue; }
    const ok = safeId(j.id) && ETAPES_FEU.includes(j.etape) && REPS.includes(j.rep) && f === `${j.id}__${j.etape}.json`
      && (j.rep !== 'sans' || j.etape === 'visuels' || j.etape === 'generation');
    out.push(ok ? { fichier: f, id: j.id, etape: j.etape, rep: j.rep, le: +j.le || 0 } : { fichier: f, invalide: true });
  }
  return out;
}
function reponseLue(fichier) { const f = String(fichier || ''); if (!/^[\w.-]{1,80}__[a-z]{1,20}\.json$/.test(f)) return false; try { fs.unlinkSync(path.join(sub('reponses'), f)); return true; } catch { return false; } }
/* la conversation d'une vidéo (Claude ↔ OMNIS, et ce qui a été demandé à Gemini), en HTML déjà échappé, lisible depuis le launcher */
function conversation(id, html) {
  id = safeId(id); if (!id) throw new Error('identifiant invalide');
  const f = path.join(sub('conversations'), id + '.html'), tmp = f + '.tmp'; fs.writeFileSync(tmp, String(html || '').slice(0, 2e6), 'utf8'); fs.renameSync(tmp, f); return f;
}
function audio(name) { name = safeId(name); if (!name) return null; const f = path.join(sub('audio'), name); return fs.existsSync(f) ? fs.readFileSync(f) : null; }

/* nouvelles propositions : prévient la fenêtre (le fichier est complet, il a été renommé d'un coup) */
let watcher = null, watcher2 = null, watcher3 = null, watcher4 = null, watcher5 = null;
function watch(onNew) {
  if (watcher) watcher.close(); if (watcher2) watcher2.close(); if (watcher3) watcher3.close(); if (watcher4) watcher4.close(); if (watcher5) watcher5.close();
  const P = sub('propositions'), A = sub('atelier'), seen = new Set(fs.readdirSync(P)), wait = new Map();
  watcher = fs.watch(P, (_ev, f) => { if (!f || !f.endsWith('.json') || seen.has(f)) return; setTimeout(() => { if (!fs.existsSync(path.join(P, f))) return; seen.add(f); onNew(f.slice(0, -5)); }, 800); });
  /* OMNIS a répondu dans l'atelier : c'est au tour de Claude (ou la vidéo est validée) */
  watcher2 = fs.watch(A, (_ev, f) => {
    if (!f || !f.endsWith('.json')) return; clearTimeout(wait.get(f));
    wait.set(f, setTimeout(() => { const j = readJson(path.join(A, f)); if (j && (j.etat === 'claude' || j.etat === 'valide')) onNew(f.slice(0, -5)); }, 1500));
  });
  /* un clip Veo est arrivé (ou a échoué) : l'atelier de la vidéo reprend sans attendre le prochain passage */
  const F = sub(path.join('veo', 'faites'));
  watcher3 = fs.watch(F, (_ev, f) => {
    if (!f || !f.endsWith('.json') || !f.includes('__')) return; clearTimeout(wait.get('veo:' + f));
    wait.set('veo:' + f, setTimeout(() => { const id = safeId(f.split('__')[0]); if (id && fs.existsSync(path.join(F, f))) onNew(id); }, 1500));
  });
  /* une image (ou un clip) du générateur sur le PC est arrivée : pareil */
  const G = sub(path.join('generation', 'faites'));
  watcher5 = fs.watch(G, (_ev, f) => {
    if (!f || !f.endsWith('.json') || !f.includes('__')) return; clearTimeout(wait.get('gen:' + f));
    wait.set('gen:' + f, setTimeout(() => { const id = safeId(f.split('__')[0]); if (id && fs.existsSync(path.join(G, f))) onNew(id); }, 1500));
  });
  /* tu as répondu depuis le launcher (ou le téléphone) : on applique tout de suite */
  const R = sub('reponses');
  watcher4 = fs.watch(R, (_ev, f) => {
    if (!f || !f.endsWith('.json') || !f.includes('__')) return; clearTimeout(wait.get('rep:' + f));
    wait.set('rep:' + f, setTimeout(() => { const id = safeId(f.split('__')[0]); if (id && fs.existsSync(path.join(R, f))) onNew(id); }, 600));
  });
}

module.exports = { SCHEMA, init, dir, list, retour, demande, labo, exemples, audio, image, atelier, planche, veille, bilans, watch, veoDemande, veoResultat, veoFait, veoClip, veoVivant, genDemande, genResultat, genEtat, capacites, nettoyer, cerveauDemande, cerveauLire, validations, reponses, reponseLue, conversation, safeId };
