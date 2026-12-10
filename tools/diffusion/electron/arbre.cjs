/* Arborescence vidéo d'OMNIS : Claude comble les trous.
   OMNIS parcourt son arbre (assets/arbre/video.json) sans appeler personne. Quand un nœud n'a aucune règle pour la
   situation du moment, il dépose un TROU dans le pont (arbre/trous/<id>.json : le nœud, son but, les faits qu'il a lus,
   les règles qui existent déjà). Ici, Claude propose UNE règle (condition + décision), vérifiée par les mêmes règles
   qu'OMNIS applique (condition lisible, texte court, pas de lien, pas de boucle) ; elle part dans arbre/greffes/<id>.json.
   OMNIS la revérifie à sa séance suivante et la garde (arbre_appris.json) ou la refuse en disant pourquoi.
   Pas plus de MAX trous par passage : un arbre qui a beaucoup de trous doit d'abord être relu, pas rempli à l'aveugle. */
const path = require('node:path');
const fs = require('node:fs');

const SCHEMA = 'omnis-arbre/1';
const MAX = 5;
const NOEUDS = ['cockpit', 'sujet', 'format', 'accroche', 'script', 'son', 'visuels', 'style', 'montage', 'publier', 'bilan', 'fin'];
const safeId = id => /^[\w.-]{1,80}$/.test(String(id || '')) ? String(id) : null;

const cleOk = k => /^[a-z0-9_]{1,40}$/.test(k);
function clauses(si) { return (' ' + String(si || '') + ' ').split(' et ').map(s => s.trim()).filter(Boolean); }
function lireClause(c) {
  for (const op of ['<=', '>=', '!=', '=', '<', '>']) {
    const p = c.indexOf(op); if (p < 0) continue;
    const cle = c.slice(0, p).trim(), val = c.slice(p + op.length).trim();
    return cleOk(cle) && val ? { cle, op, val } : null;
  }
  if (c.startsWith('pas ')) { const cle = c.slice(4).trim(); return cleOk(cle) ? { cle, op: '!' } : null; }
  return cleOk(c) ? { cle: c, op: '' } : null;
}
function conditionValide(si) { return String(si).length <= 200 && clauses(si).every(c => !!lireClause(c)); }

/* même contrôle qu'OMNIS (src/core/Arbre.hpp, VerifierGreffe) : '' = bonne, sinon la raison */
function verifier(trou, r) {
  if (!r || typeof r !== 'object') return 'pas de règle';
  const si = String(r.si || '').trim(), alors = String(r.alors || ''), aller = String(r.aller || '');
  if (!si) return 'une greffe doit avoir une condition (sinon elle masque tout le nœud)';
  if (!conditionValide(si)) return 'condition illisible : « cle op valeur » reliés par « et », clés en minuscules sans accent';
  if (Buffer.byteLength(alors) < 10 || Buffer.byteLength(alors) > 400) return 'décision trop courte ou trop longue (10 à 400 octets)';
  if (/http/i.test(alors)) return 'pas de lien dans une décision';
  if (aller && !NOEUDS.includes(aller)) return 'saut vers un nœud inconnu';
  if (aller === trou.noeud) return 'saut vers le même nœud (boucle)';
  const pose = r.pose && typeof r.pose === 'object' ? r.pose : {};
  if (Object.keys(pose).length > 4) return 'trop de faits posés';
  for (const [k, v] of Object.entries(pose)) if (!cleOk(k) || !String(v) || String(v).length > 40) return 'fait posé illisible';
  if ((trou.regles || []).some(x => String(x.si || '') === si)) return 'le nœud a déjà une règle avec cette condition';
  /* la règle doit couvrir la situation du trou : sinon le même trou reviendrait */
  if (!vraie(si, trou.faits || {})) return 'la condition est fausse pour la situation du trou (elle ne le comblerait pas)';
  return '';
}
function vraie(si, f) {
  const oui = v => v != null && v !== '' && v !== 'non' && v !== '0' && v !== 'false' && v !== '(inconnu)';
  return clauses(si).every(c => {
    const x = lireClause(c); if (!x) return false;
    const v = f[x.cle];
    if (x.op === '') return oui(v);
    if (x.op === '!') return !oui(v);
    if (v == null || v === '(inconnu)') return false;
    const a = Number(v), b = Number(x.val), num = v !== '' && x.val !== '' && Number.isFinite(a) && Number.isFinite(b);
    if (x.op === '=') return num ? a === b : v === x.val;
    if (x.op === '!=') return num ? a !== b : v !== x.val;
    if (!num) return false;
    return x.op === '<' ? a < b : x.op === '<=' ? a <= b : x.op === '>' ? a > b : a >= b;
  });
}

const REGLE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['si', 'alors', 'aller', 'pose', 'pourquoi'],
  properties: {
    si: { type: 'string' }, alors: { type: 'string' }, aller: { type: 'string' }, pourquoi: { type: 'string' },
    pose: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['cle', 'valeur'], properties: { cle: { type: 'string' }, valeur: { type: 'string' } } } }
  }
};

function demande(trou, precedent) {
  const faits = Object.entries(trou.faits || {}).map(([k, v]) => `${k} = ${v}`).join(', ') || '(aucun)';
  const regles = (trou.regles || []).map(r => `- si « ${r.si || '(toujours)'} » : ${r.alors}${r.doute ? ' [MISE EN DOUTE par OMNIS : elle a surtout donné des vidéos ratées ; propose autre chose]' : ''}`).join('\n') || '(aucune)';
  return `Tu entraînes OMNIS, une IA locale qui fait des vidéos TikTok sans appeler de grand modèle. Il suit une arborescence : chaque nœud pose une question, ses règles sont lues dans l'ordre et la première dont la condition est vraie décide. Le nœud « ${trou.noeud} » (but : ${trou.but}) n'a AUCUNE règle pour cette situation : ${faits}.

Règles qui existent déjà dans ce nœud :
${regles}

Écris UNE règle qui comble ce trou, comme un monteur TikTok expérimenté :
- « si » : condition VRAIE pour cette situation, mais pas plus large que nécessaire (elle passera avant les règles existantes). Syntaxe : « cle op valeur » reliés par « et » (op : = != < <= > >=), « cle » seule = le fait existe, « pas cle » = il n'existe pas. Clés en minuscules sans accent, celles de la situation.
- « alors » : la décision, concrète et applicable sans réfléchir (chiffres, durées, ce qu'on montre), 1 à 2 phrases en français, sans lien.
- « aller » : vide (le nœud suivant normal), ou « fin » seulement s'il faut arrêter la vidéo.
- « pose » : 0 à 3 faits que les nœuds suivants liront (ex. duree_cible, besoin = tournage, coupes = beat), sinon vide.
- « pourquoi » : une phrase pour le créateur.${precedent ? `\n\nTa proposition précédente a été refusée : ${precedent}. Corrige ce point.` : ''}`;
}

function regleDe(plan) {
  const pose = {};
  for (const p of Array.isArray(plan.pose) ? plan.pose : []) if (p && p.cle) pose[String(p.cle)] = String(p.valeur || '');
  const r = { si: String(plan.si || '').trim(), alors: String(plan.alors || '').trim() };
  if (plan.aller) r.aller = String(plan.aller).trim();
  if (Object.keys(pose).length) r.pose = pose;
  return r;
}

const dossier = (base, n) => { const d = path.join(base, 'arbre', n); fs.mkdirSync(d, { recursive: true }); return d; };
function lire(f) { try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return j && j.schema === SCHEMA ? j : null; } catch { return null; } }
function ecrire(f, j) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(j, null, 1)); fs.renameSync(tmp, f); }

/* les trous sans greffe en cours */
function trous(base) {
  const T = dossier(base, 'trous'), G = dossier(base, 'greffes'), out = [];
  for (const f of fs.readdirSync(T)) {
    if (!f.endsWith('.json')) continue;
    const t = lire(path.join(T, f)); if (!t || !safeId(t.id) || t.id !== f.slice(0, -5)) continue;
    const g = lire(path.join(G, f)), age = g ? Date.now() / 1000 - (g.le || 0) : Infinity;
    if (g && (g.etat === 'proposee' || (g.etat === 'echec' && age < 86400))) continue; /* un échec se retente le lendemain */
    out.push(t);
  }
  return out.sort((a, b) => (a.cree || 0) - (b.cree || 0));
}
function greffes(base) {
  const G = dossier(base, 'greffes'), out = [];
  for (const f of fs.readdirSync(G)) if (f.endsWith('.json')) { const g = lire(path.join(G, f)); if (g) out.push(g); }
  return out.sort((a, b) => (b.le || 0) - (a.le || 0));
}

/* un passage : chaque trou reçoit une règle de Claude (2 essais), vérifiée avant d'être déposée */
async function combler(base, ask, max = MAX) {
  const fait = [];
  for (const t of trous(base).slice(0, max)) {
    let precedent = '', regle = null, pourquoi = '';
    for (let essai = 0; essai < 2 && !regle; essai++) {
      const r = await ask({ prompt: demande(t, precedent), schema: REGLE_SCHEMA });
      if (r.error) return { fait, erreur: r.error, code: r.code };
      const x = regleDe(r.plan || {}), pb = verifier(t, x);
      if (pb) precedent = pb; else { regle = x; pourquoi = String((r.plan || {}).pourquoi || ''); }
    }
    const g = { schema: SCHEMA, id: t.id, noeud: t.noeud, faits: t.faits || {}, le: Math.floor(Date.now() / 1000), par: 'claude' };
    if (regle) Object.assign(g, { etat: 'proposee', regle, pourquoi });
    else Object.assign(g, { etat: 'echec', raison: precedent });
    ecrire(path.join(dossier(base, 'greffes'), t.id + '.json'), g);
    fait.push(g);
  }
  return { fait };
}

module.exports = { SCHEMA, NOEUDS, conditionValide, verifier, vraie, demande, regleDe, REGLE_SCHEMA, trous, greffes, combler };
