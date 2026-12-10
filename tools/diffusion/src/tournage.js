/* Tournage sur le PC du créateur : logique pure (testée par test/tournage.test.cjs).
   OMNIS filme UNE fenêtre de logiciel autorisé, jamais l'écran entier (donc jamais le fond d'écran ni le bureau).
   - plan de tournage : ce que Claude prépare à partir du script (logiciel, une action par ligne) ;
   - notes MIDI : « A3 B3 C4+E4+G4 » → événements, joués un peu comme un humain (ni métronome, ni vélocité fixe) ;
   - raccourcis : « ctrl+shift+b » → syntaxe SendKeys de Windows, envoyés SEULEMENT si la fenêtre filmée a le focus ;
   - zooms : les clics enregistrés deviennent des images clés (zoom avant juste avant le clic, tenu, dézoom). */

/* les règles des fenêtres sont aussi appliquées par le processus principal (electron/fenetres.cjs) : une seule source */
import FEN from '../electron/fenetres.cjs';
export const { AUTORISES, fenetreOk, choisirFenetre } = FEN;

/* ---------- MIDI ---------- */
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/* « C4 », « Eb3 », « F#5 », « Do4 », « Sol#3 » → numéro MIDI (C4 = 60) ; null si illisible */
const LAT = { do: 'c', re: 'd', 'ré': 'd', mi: 'e', fa: 'f', sol: 'g', la: 'a', si: 'b' };
export function noteMidi(s) {
  const m = String(s).trim().toLowerCase().match(/^(do|ré|re|mi|fa|sol|la|si|[a-g])(#|♯|b|♭)?(-?\d)$/);
  if (!m) return null;
  const base = NOTE[LAT[m[1]] || m[1]], alt = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const n = (+m[3] + 1) * 12 + base + alt;
  return n >= 21 && n <= 108 ? n : null; /* étendue d'un piano */
}
/* « A3 B3 C4+E4+G4 - D4 » : espaces = temps successifs, + = accord, - = silence */
export function lireNotes(txt) {
  const temps = [], erreurs = [];
  for (const tok of String(txt || '').split(/[\s,;]+/).filter(Boolean)) {
    if (tok === '-' || tok === '_') { temps.push([]); continue; }
    const ns = tok.split('+').map(noteMidi);
    if (ns.some(n => n === null)) { erreurs.push(tok); continue; }
    temps.push(ns);
  }
  return { temps, erreurs };
}
/* hasard reproductible (même tournage = même jeu) */
export function hasard(graine = 1) { let x = (graine >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
/* événements MIDI joués « humainement » : temps légèrement décalés (±12 ms), vélocités qui respirent, accords égrenés */
export function sequence(temps, { tempo = 90, duree = 1, legato = .9, graine = 7, humain = true } = {}) {
  const r = hasard(graine), beat = 60 / Math.max(30, Math.min(240, tempo)), ev = [];
  temps.forEach((ns, i) => {
    const t0 = i * beat * duree, vMoy = 84 + 12 * Math.sin(i / Math.max(1, temps.length - 1) * Math.PI); /* crescendo puis decrescendo */
    ns.forEach((n, k) => {
      const dt = humain ? (r() - .5) * .024 + k * .012 : 0, vel = Math.round(Math.max(40, Math.min(120, vMoy + (humain ? (r() - .5) * 16 : 0))));
      const on = Math.max(0, t0 + dt), off = on + beat * duree * legato;
      ev.push({ t: on, type: 'on', note: n, vel }, { t: off, type: 'off', note: n, vel: 0 });
    });
  });
  return ev.sort((a, b) => a.t - b.t || (a.type === 'off' ? -1 : 1));
}

/* ---------- raccourcis ---------- */
const SK = { ctrl: '^', control: '^', ctl: '^', shift: '+', maj: '+', alt: '%' };
const SPE = { enter: '{ENTER}', entree: '{ENTER}', 'entrée': '{ENTER}', tab: '{TAB}', esc: '{ESC}', echap: '{ESC}', 'échap': '{ESC}', space: ' ', espace: ' ', up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}', haut: '{UP}', bas: '{DOWN}', gauche: '{LEFT}', droite: '{RIGHT}', del: '{DEL}', suppr: '{DEL}', home: '{HOME}', end: '{END}', pgup: '{PGUP}', pgdn: '{PGDN}', backspace: '{BS}' };
/* « ctrl+shift+b » → « ^+b » ; null si non sûr (Windows/Alt+F4/Ctrl+Alt+Suppr et touches inconnues refusés) */
export function raccourci(txt) {
  const p = String(txt || '').toLowerCase().replace(/\s+/g, '').split('+').filter(Boolean);
  if (!p.length || p.length > 4) return null;
  const mods = p.slice(0, -1), k = p[p.length - 1];
  if (mods.some(m => !SK[m]) || p.includes('win') || p.includes('windows') || p.includes('meta')) return null;
  if ((mods.includes('alt') && k === 'f4') || (mods.includes('ctrl') && mods.includes('alt') && (k === 'del' || k === 'suppr'))) return null;
  if (mods.includes('ctrl') && ['w', 'q'].includes(k) && !mods.includes('shift')) return null; /* fermer la fenêtre filmée : non */
  let key;
  if (/^[a-z0-9]$/.test(k)) key = k;
  else if (/^f([1-9]|1[0-2])$/.test(k)) key = `{${k.toUpperCase()}}`;
  else if (SPE[k] !== undefined) key = SPE[k];
  else return null;
  return [...new Set(mods.map(m => SK[m]))].join('') + key;
}

/* ---------- plan de tournage (Claude) ---------- */
export const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['faisable', 'logiciel', 'avant', 'plans', 'son', 'pourquoi'],
  properties: {
    faisable: { type: 'boolean' }, logiciel: { type: 'string' }, avant: { type: 'string' }, son: { type: 'boolean' }, pourquoi: { type: 'string' },
    plans: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ligne', 'action', 'quoi', 'notes', 'tempo', 'touches', 'duree'], properties: {
      ligne: { type: 'integer' }, action: { type: 'string', enum: ['filmer', 'midi', 'raccourci', 'toi'] }, quoi: { type: 'string' }, notes: { type: 'string' }, tempo: { type: 'integer' }, touches: { type: 'string' }, duree: { type: 'number' } } } }
  }
};
export function planPrompt(p, autorises = AUTORISES) {
  const lignes = (p.lignes || []).map((l, i) => `${i}. voix : « ${l.voix} »${l.ecran ? ` | écran : « ${l.ecran} »` : ''}`).join('\n');
  return `Tu prépares le TOURNAGE d'une vidéo TikTok d'OMNIS (une IA qui vit dans le PC de son créateur) : au lieu d'un fond animé, on filme le vrai logiciel sur le PC, ce qui fait vrai et prouve ce qui est dit.
Ce qu'on peut faire, et rien d'autre :
- filmer UNE fenêtre d'un logiciel autorisé (${autorises.join(', ')}), agrandie, jamais le bureau ;
- « midi » : jouer des notes dans le logiciel de musique par un port MIDI virtuel (notes « A3 B3 C4 », accord « C4+E4+G4 », silence « - », tempo en BPM) ;
- « raccourci » : envoyer un raccourci clavier à cette fenêtre (« ctrl+b », « f5 » ; jamais de touche Windows, Alt+F4 ni fermeture) ;
- « filmer » : juste filmer ce qui est à l'écran ;
- « toi » : une étape que le créateur fait lui-même pendant qu'on filme (ouvrir un menu, cliquer un bouton), décrite en une phrase claire.
Règles : un plan par ligne du script qui a besoin d'une image (ligne = numéro de la ligne), 3 à 8 s chacun (duree), dans l'ordre ; les notes et accords doivent être JUSTES (théorie musicale vérifiée : une gamme de la mineur naturelle = A B C D E F G A) ; un avant/après audible quand on parle de son ; rien de personnel à l'écran.
« avant » : ce que le créateur prépare avant de lancer (ex. « ouvre FL Studio, un projet vide, piano roll ouvert, notifications coupées »), une ou deux phrases. « son » : true si le son du PC doit être enregistré (notes jouées). « faisable » : false si le sujet ne se filme pas sur un PC (dis pourquoi dans « pourquoi »).
Vidéo : « ${p.titre} » (${p.format}, sujet ${p.sujet || '-'})
Ce qu'OMNIS voulait filmer : ${p.besoin || p.visuel || '-'}
${lignes}
Réponds en JSON.`;
}
/* nettoie le plan de Claude : lignes qui existent, durées bornées, notes et raccourcis lisibles, sinon l'étape devient « filmer » */
export function verifierPlan(plan, p) {
  const n = (p.lignes || []).length, out = { ...plan, plans: [], problemes: [] };
  if (!plan || !Array.isArray(plan.plans)) return { ...out, faisable: false, problemes: ['plan illisible'] };
  for (const x of plan.plans) {
    const q = { ...x, ligne: Math.max(0, Math.min(n - 1, +x.ligne || 0)), duree: Math.max(2, Math.min(10, +x.duree || 4)), tempo: Math.max(40, Math.min(200, +x.tempo || 90)) };
    if (q.action === 'midi') { const l = lireNotes(q.notes); if (!l.temps.length || l.erreurs.length) { out.problemes.push(`notes illisibles (${l.erreurs.join(' ') || 'vide'}) : plan filmé sans notes`); q.action = 'filmer'; } }
    if (q.action === 'raccourci' && !raccourci(q.touches)) { out.problemes.push(`raccourci refusé « ${q.touches} »`); q.action = 'filmer'; }
    out.plans.push(q);
  }
  out.plans.sort((a, b) => a.ligne - b.ligne);
  return out;
}

/* ---------- zooms qui suivent les clics ---------- */
/* log : { w, h, souris: [{t,x,y}], clics: [{t,x,y}] } (x, y de 0 à 1 dans la fenêtre filmée), temps de l'enregistrement.
   Renvoie les images clés (temps LOCAUX au clip qui montre [i0, i0 + len/rate]) pour scale, x, y d'un clip vidéo :
   zoom ×z centré sur le clic, qui commence 0,35 s avant, tenu, et ressort quand il n'y a plus de clic proche. */
/* où un clic arrive à l'écran une fois zoomé (en % du cadre, 0 à 100) : au centre, sauf près d'un bord de la capture */
export function ecranClic(c, { z = 1.8, cadre = [1080, 1920], source = [1920, 1080] } = {}) {
  const [W, H] = cadre, [sw, sh] = source, fit = Math.max(W / sw, H / sh);
  const mx = Math.max(0, (sw * fit * z - W) / 2) / W * 100, my = Math.max(0, (sh * fit * z - H) / 2) / H * 100, borne = (v, m) => Math.max(-m, Math.min(m, v));
  const rx = (c.x - .5) * sw * fit / W * 100 * z, ry = (c.y - .5) * sh * fit / H * 100 * z;
  return { x: 50 + rx - borne(rx, mx), y: 50 + ry - borne(ry, my) };
}

export function zoomsClics(log, i0, len, { rate = 1, z = 1.8, avant = .35, tenue = 1.4, cadre = [1080, 1920], source = null } = {}) {
  const clics = ((log && log.clics) || []).filter(c => c.t >= i0 && c.t <= i0 + len * rate).sort((a, b) => a.t - b.t);
  if (!clics.length) return null;
  /* groupes de clics proches dans le temps : un seul zoom qui glisse de l'un à l'autre */
  const groupes = [];
  for (const c of clics) { const g = groupes[groupes.length - 1]; if (g && c.t - g[g.length - 1].t < tenue + avant) g.push(c); else groupes.push([c]); }
  const [W, H] = cadre, sw = source ? source[0] : (log.w || W), sh = source ? source[1] : (log.h || H);
  /* la capture est posée en « cover » dans le cadre : décalage d'un point (0..1) par rapport au centre, en % du cadre */
  const fit = Math.max(W / sw, H / sh);
  /* décalage borné : l'image zoomée doit toujours couvrir le cadre (sinon une bande noire apparaît près des bords) ;
     près d'un bord, le clic reste visible mais n'est plus pile au centre */
  const mx = Math.max(0, (sw * fit * z - W) / 2) / W * 100, my = Math.max(0, (sh * fit * z - H) / 2) / H * 100, borne = (v, m) => Math.max(-m, Math.min(m, v));
  const dx = c => borne((c.x - .5) * sw * fit / W * 100 * z, mx) / z, dy = c => borne((c.y - .5) * sh * fit / H * 100 * z, my) / z;
  const S = [], X = [], Y = [], L = t => Math.max(0, Math.min(len, (t - i0) / rate)), push = (k, t, v, e) => { const tt = +L(t).toFixed(3); if (!k.length || tt > k[k.length - 1].t + .01) k.push({ t: tt, v: +v.toFixed(2), e }); };
  push(S, i0, 100, 'ease'); push(X, i0, 0, 'ease'); push(Y, i0, 0, 'ease');
  for (const g of groupes) {
    const a = g[0].t - avant, b = g[g.length - 1].t + tenue;
    /* pour que le point cliqué reste au centre : décaler l'image de -z × écart */
    push(S, a, 100, 'ease'); push(X, a, 0, 'ease'); push(Y, a, 0, 'ease');
    for (const c of g) { push(S, c.t, z * 100, 'ease'); push(X, c.t, -dx(c) * z, 'ease'); push(Y, c.t, -dy(c) * z, 'ease'); }
    push(S, b, z * 100, 'ease'); push(X, b, -dx(g[g.length - 1]) * z, 'ease'); push(Y, b, -dy(g[g.length - 1]) * z, 'ease');
    push(S, b + .45, 100, 'ease'); push(X, b + .45, 0, 'ease'); push(Y, b + .45, 0, 'ease');
  }
  return { scale: S, x: X, y: Y };
}

/* le passage de la capture qui montre une ligne du script ; plus long que la voix : on accélère (×1 à ×4) */
export function passage(marques, ligne, dureeVoix) {
  const m = (marques || []).find(x => x.ligne === ligne); if (!m) return null;
  const len = Math.max(.1, m.t1 - m.t0), rate = Math.max(1, Math.min(4, len / Math.max(.4, dureeVoix)));
  return { i: m.t0, rate: [1, 1.5, 2, 3, 4].reduce((b, r) => Math.abs(r - rate) < Math.abs(b - rate) ? r : b, 1), action: m.action };
}
