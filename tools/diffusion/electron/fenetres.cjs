/* Quelles fenêtres OMNIS a le droit de filmer. Partagé par la page (src/tournage.js) et le processus principal, qui
   revérifie avant de donner la moindre image : une seule fenêtre de logiciel autorisé, jamais le bureau (donc jamais le
   fond d'écran), jamais une messagerie ni l'explorateur de fichiers. */
/* logiciels que le créateur autorise par défaut (il en ajoute ou en retire dans les réglages) */
const AUTORISES = ['FL Studio', 'FL64', 'Ableton', 'Reaper', 'Audacity', 'After Effects', 'Premiere', 'DaVinci Resolve', 'Blender', 'CapCut', 'OBS', 'League of Legends', 'Visual Studio Code'];
/* fenêtres qui montrent le bureau, des fichiers ou des conversations : jamais filmées, même si le créateur les autorise */
const INTERDITES = /^(program manager|bureau|desktop|explorateur|file explorer|windows explorer|explorer|barre des t[aâ]ches|taskbar|discord|messenger|whatsapp|telegram|signal|outlook|gmail|mail|courrier|messages)\b|- (discord|whatsapp|messenger|gmail|outlook)\b/i;

function fenetreOk(titre, autorises = AUTORISES) {
  const t = String(titre || '').trim();
  if (!t || INTERDITES.test(t)) return false;
  const l = t.toLowerCase();
  return autorises.some(a => a && l.includes(String(a).toLowerCase()));
}
/* la fenêtre qui correspond au logiciel demandé, parmi celles autorisées */
function choisirFenetre(fenetres, logiciel, autorises = AUTORISES) {
  const ok = fenetres.filter(f => fenetreOk(f.name, autorises));
  const mots = String(logiciel || '').toLowerCase().split(/[^a-z0-9éèàù]+/).filter(w => w.length > 1);
  const score = f => mots.filter(w => f.name.toLowerCase().includes(w)).length;
  return ok.map(f => ({ f, s: score(f) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.f)[0] || null;
}
module.exports = { AUTORISES, INTERDITES, fenetreOk, choisirFenetre };
