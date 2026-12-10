/* Pont avec OMNIS (le compagnon IA) : un dossier partagé, Vidéos\Omnis Diffusion\OMNIS.
   OMNIS y dépose ses propositions de vidéos (propositions/*.json, voix-off dans audio/*.wav).
   Omnis Diffusion les relit avec Claude, les corrige, les monte, les publie, et écrit dans retours/*.json
   ce qu'il a changé et pourquoi, puis les vrais chiffres. OMNIS lit les retours pendant son entraînement.
   Aucun des deux ne pilote l'autre : seulement des fichiers, écrits d'un coup (fichier temporaire puis renommage).
   L'atelier (atelier/<id>.json) : Claude juge, OMNIS répond, chacun son tour, jusqu'à ce que la vidéo soit parfaite
   pour les deux. La veille TikTok (tools/veille) écrit veille/resume.json : ce qu'elle a vu qui marche. */
const path = require('node:path');
const fs = require('node:fs');

const SCHEMA = 'omnis-pont/1';
let base = null;
const dir = () => base;
const sub = n => { const d = path.join(base, n); fs.mkdirSync(d, { recursive: true }); return d; };
const safeId = id => /^[\w.-]{1,80}$/.test(String(id || '')) ? String(id) : null;

function init(videosDir, custom) {
  base = custom || path.join(videosDir, 'Omnis Diffusion', 'OMNIS');
  ['propositions', 'retours', 'audio', 'atelier', 'veille'].forEach(sub);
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
function bilans() { try { const j = JSON.parse(fs.readFileSync(path.join(base, 'bilans.json'), 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } }
/* ce que le labo d'OMNIS a mesuré (pont/labo.json, écrit par OMNIS) : leviers, meilleurs choix, découvertes */
function labo() { return readJson(path.join(base, 'labo.json')); }
/* images Nano Banana d'une vidéo : pont/images/<id>/<nom>.png (OMNIS peut les regarder, Omnis Diffusion les monte) */
function image(id, nom, data, mime) {
  id = safeId(id); nom = safeId(nom); if (!id || !nom) throw new Error('identifiant invalide');
  const ext = /jpe?g/.test(mime || '') ? '.jpg' : '.png', d = path.join(sub('images'), id); fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, nom + ext), tmp = f + '.tmp'; fs.writeFileSync(tmp, Buffer.from(data)); fs.renameSync(tmp, f); return f;
}
function audio(name) { name = safeId(name); if (!name) return null; const f = path.join(sub('audio'), name); return fs.existsSync(f) ? fs.readFileSync(f) : null; }

/* nouvelles propositions : prévient la fenêtre (le fichier est complet, il a été renommé d'un coup) */
let watcher = null, watcher2 = null;
function watch(onNew) {
  if (watcher) watcher.close(); if (watcher2) watcher2.close();
  const P = sub('propositions'), A = sub('atelier'), seen = new Set(fs.readdirSync(P)), wait = new Map();
  watcher = fs.watch(P, (_ev, f) => { if (!f || !f.endsWith('.json') || seen.has(f)) return; setTimeout(() => { if (!fs.existsSync(path.join(P, f))) return; seen.add(f); onNew(f.slice(0, -5)); }, 800); });
  /* OMNIS a répondu dans l'atelier : c'est au tour de Claude (ou la vidéo est validée) */
  watcher2 = fs.watch(A, (_ev, f) => {
    if (!f || !f.endsWith('.json')) return; clearTimeout(wait.get(f));
    wait.set(f, setTimeout(() => { const j = readJson(path.join(A, f)); if (j && (j.etat === 'claude' || j.etat === 'valide')) onNew(f.slice(0, -5)); }, 1500));
  });
}

module.exports = { SCHEMA, init, dir, list, retour, demande, labo, audio, image, atelier, planche, veille, bilans, watch };
