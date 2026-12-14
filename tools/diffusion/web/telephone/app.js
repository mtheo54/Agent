/* L'appli OMNIS sur ton téléphone : tes feux verts, les vidéos à poster sur TikTok, leurs chiffres.
   Servie par Omnis Diffusion (electron/telephone.cjs). Tout le texte est posé par textContent : rien de ce qui vient du PC
   n'est interprété comme du HTML. */
'use strict';
const $app = document.getElementById('app'), $etat = document.getElementById('etat'), $toast = document.getElementById('toast');
const ETAPES = { script: 'Commencer le travail sur cette idée', visuels: 'Préparer les visuels', generation: 'Envoyer les prompts chez Google', montage: 'Monter la vidéo', publication: 'Publier la vidéo' };
let dernier = null, occupe = false, minuteur = null;

function el(tag, attrs, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, f] of Object.entries(v)) e.addEventListener(ev, f);
    else if (k === 'classe') e.className = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
function toast(t) { $toast.textContent = t; $toast.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { $toast.hidden = true; }, 2600); }
const depuis = s => { if (!s) return ''; const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? 'à l\'instant' : m < 60 ? `depuis ${m} min` : m < 1440 ? `depuis ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `depuis ${Math.floor(m / 1440)} j`; };
const quand = iso => { try { return new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

async function appel(chemin, corps) {
  const r = await fetch(chemin, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), credentials: 'same-origin' } : { credentials: 'same-origin', cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch { }
  if (!r.ok) throw Object.assign(new Error((j && j.erreur) || `erreur ${r.status}`), { status: r.status });
  return j;
}
async function copier(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = el('textarea', { readonly: true, 'aria-hidden': 'true' }); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Copié');
}

/* ---------- appairage ---------- */
function ecranAppairage(msg) {
  $etat.textContent = 'pas appairé';
  const code = el('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', 'aria-describedby': 'aide' });
  const nom = el('input', { id: 'nom', maxlength: 40, autocomplete: 'off' }); nom.value = /iphone/i.test(navigator.userAgent) ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Téléphone';
  const go = el('button', { classe: 'oui', type: 'submit' }, 'Appairer');
  const f = el('form', { classe: 'carte', on: { submit: async e => {
    e.preventDefault(); go.disabled = true;
    try { await appel('/api/appairer', { code: code.value.trim(), nom: nom.value.trim() }); toast('Téléphone appairé'); await rafraichir(); }
    catch (err) { ecranAppairage(err.message); }
  } } },
  el('h3', {}, 'Relier ce téléphone à ton PC'),
  el('p', { id: 'aide', classe: 'meta' }, 'Sur le PC : Omnis Diffusion → Réglages → Téléphone → « Afficher un code ». Tape-le ici (valable 10 min).'),
  el('label', { for: 'code' }, 'Code à 6 chiffres'), code, el('label', { for: 'nom' }, 'Nom de ce téléphone'), nom,
  msg ? el('p', { classe: 'meta', role: 'alert' }, msg) : null, el('div', { classe: 'boutons' }, go));
  $app.replaceChildren(f); code.focus();
}

/* ---------- validations ---------- */
function detailsDe(v) {
  const d = v.details || {}, out = [];
  if (Array.isArray(d.lignes) && d.lignes.length) out.push(el('details', { open: v.etape === 'script' }, el('summary', {}, 'Le script'), el('ol', { start: 0 }, d.lignes.map(l => el('li', {}, String(l).replace(/^\d+\.\s*/, ''))))));
  if (d.accroche && v.etape === 'script') out.push(el('p', {}, el('b', {}, 'Accroche : '), d.accroche));
  if (d.possible) out.push(el('p', { classe: 'meta' }, d.possible));
  if (Array.isArray(d.prompts) && d.prompts.length) out.push(el('details', {}, el('summary', {}, `Les ${d.prompts.length} prompt${d.prompts.length > 1 ? 's' : ''} d'OMNIS`), d.prompts.map(p => el('p', { classe: 'prompt' }, p))));
  if (d.cout) out.push(el('p', {}, el('b', {}, 'Coût : '), d.cout));
  if (v.etape === 'montage' && d.visuels != null) out.push(el('p', { classe: 'meta' }, `${d.visuels} visuel${d.visuels > 1 ? 's' : ''} généré${d.visuels > 1 ? 's' : ''}${d.tournage ? ', tournage fait' : ''}`));
  if (v.etape === 'publication') {
    if (d.titre) out.push(el('p', {}, el('b', {}, 'Titre : '), d.titre));
    if (d.legende || d.hashtags) out.push(el('div', { classe: 'legende' }, `${d.legende || ''}\n${d.hashtags || ''}`.trim()));
  }
  return out;
}
function carteValidation(v) {
  const repondre = async (rep, b) => {
    if (rep === 'non' && !confirm(`Abandonner « ${v.titre} » ? OMNIS saura que tu l'as refusée.`)) return;
    b.disabled = true;
    try { await appel('/api/repondre', { id: v.id, etape: v.etape, rep }); toast(rep === 'ok' ? 'C\'est parti' : rep === 'sans' ? 'Sans visuels' : 'Abandonnée'); await rafraichir(); }
    catch (e) { toast(e.message); b.disabled = false; }
  };
  const bouton = (rep, txt, classe) => { const b = el('button', { classe, type: 'button' }, txt); b.addEventListener('click', () => repondre(rep, b)); return b; };
  return el('article', { classe: 'carte' },
    el('h3', {}, v.titre), el('p', { classe: 'meta' }, depuis(v.depuis)),
    el('p', { classe: 'question' }, `${(v.details && v.details.question) || ETAPES[v.etape] || v.etape} ?`),
    detailsDe(v),
    el('div', { classe: 'boutons' }, bouton('ok', v.etape === 'publication' ? 'Publier' : 'Oui, vas-y', 'oui'),
      ['visuels', 'generation'].includes(v.etape) ? bouton('sans', 'Sans visuels') : null, bouton('non', 'Abandonner', 'non')));
}

/* ---------- à poster sur TikTok ---------- */
function cartePoster(s) {
  const texte = `${s.legende || s.titre || ''}${s.hashtags ? ' ' + s.hashtags : ''}`.trim();
  const lien = el('input', { id: 'l-' + s.slot, type: 'url', inputmode: 'url', placeholder: 'https://www.tiktok.com/@…/video/…', autocomplete: 'off' });
  const fini = el('button', { classe: 'oui', type: 'button' }, 'C\'est posté');
  fini.addEventListener('click', async () => {
    fini.disabled = true;
    try { await appel('/api/poste', { slot: s.slot, url: lien.value.trim() }); toast('Noté : OMNIS suit ses chiffres'); await rafraichir(); }
    catch (e) { toast(e.message); fini.disabled = false; }
  });
  const src = '/api/video/' + encodeURIComponent(s.slot);
  return el('article', { classe: 'carte' },
    el('h3', {}, s.titre), el('p', { classe: 'meta' }, `${s.compte} · TikTok · ${quand(s.quand)}`),
    el('video', { src, controls: true, preload: 'metadata', playsinline: true }),
    texte ? el('div', { classe: 'legende' }, texte) : null,
    el('div', { classe: 'boutons' },
      el('a', { classe: 'bouton', href: src + '?dl=1', download: '' }, 'Télécharger'),
      texte ? el('button', { type: 'button', on: { click: () => copier(texte) } }, 'Copier la légende') : null,
      s.hashtags ? el('button', { type: 'button', on: { click: () => copier(s.hashtags) } }, 'Copier les hashtags') : null),
    el('p', { classe: 'meta' }, 'Dans TikTok, active l\'étiquette « contenu généré par IA » si la vidéo en contient.'),
    el('label', { for: 'l-' + s.slot }, 'Lien de la vidéo publiée (facultatif, pour qu\'OMNIS suive ses chiffres)'), lien,
    el('div', { classe: 'boutons' }, fini));
}

/* ---------- les chiffres que l'API TikTok ne donne pas ---------- */
function carteChiffres(s) {
  const id = k => `${k}-${s.slot}`;
  const champ = (k, txt, max) => [el('label', { for: id(k) }, txt), el('input', { id: id(k), type: 'number', inputmode: 'decimal', min: 0, max, step: 'any' })];
  const ok = el('button', { type: 'button' }, 'Envoyer à OMNIS');
  ok.addEventListener('click', async () => {
    const v = k => document.getElementById(id(k)).value;
    ok.disabled = true;
    try { await appel('/api/chiffres', { slot: s.slot, vues: v('vues'), regardeS: v('regarde'), pctEntier: v('entier') }); toast('Chiffres envoyés : son juge apprend avec'); }
    catch (e) { toast(e.message); }
    ok.disabled = false;
  });
  return el('details', { classe: 'carte' }, el('summary', {}, `${s.titre} · ${quand(s.quand)}`),
    el('p', { classe: 'meta' }, 'Dans TikTok : la vidéo → Statistiques. Recopie ce que tu vois (un champ vide est ignoré).'),
    el('div', { classe: 'grille' }, el('div', {}, champ('vues', 'Vues', 1e10)), el('div', {}, champ('regarde', 'Durée moy. (s)', 600)), el('div', {}, champ('entier', 'Vue en entier (%)', 100))),
    el('div', { classe: 'boutons' }, ok));
}

/* ---------- notifications ---------- */
const cle = b64 => { const s = atob((b64 + '==='.slice((b64.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
async function activerNotifs(b) {
  b.disabled = true;
  try {
    if (await Notification.requestPermission() !== 'granted') throw new Error('notifications refusées dans le navigateur');
    const reg = await navigator.serviceWorker.ready, { cle: k } = await appel('/api/vapid');
    /* « renouveler » : un ancien abonnement (autre clé) ferait échouer subscribe */
    const vieux = await reg.pushManager.getSubscription(); if (vieux) await vieux.unsubscribe().catch(() => { });
    const ab = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle(k) });
    await appel('/api/abonner', { abonnement: ab.toJSON() }); toast('Notifications activées'); b.textContent = 'Notifications activées';
  } catch (e) { toast(e.message); b.disabled = false; }
}
function carteReglages() {
  const push = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window;
  const notif = el('button', { type: 'button' }, push && Notification.permission === 'granted' ? 'Notifications activées (renouveler)' : 'Recevoir les notifications');
  notif.addEventListener('click', () => activerNotifs(notif));
  const oublier = el('button', { classe: 'non', type: 'button' }, 'Oublier ce téléphone');
  oublier.addEventListener('click', async () => { if (!confirm('Retirer ce téléphone ? Il faudra un nouveau code pour le relier.')) return; await appel('/api/oublier', {}).catch(() => { }); ecranAppairage(); });
  return el('details', { classe: 'carte' }, el('summary', {}, 'Ce téléphone'),
    push ? el('p', { classe: 'meta' }, 'Une notification quand une validation attend depuis 30 min ou qu\'une vidéo est prête à poster.')
      : el('p', { classe: 'meta' }, 'Les notifications et l\'installation demandent une adresse en https (Tailscale : « tailscale serve », voir le mode d\'emploi). En attendant, garde la page ouverte : elle se met à jour toute seule.'),
    el('div', { classe: 'boutons' }, push ? notif : null, oublier));
}

function afficher(s) {
  const gen = s.generation;
  $etat.textContent = `PC joignable${gen ? (gen.pret ? ' · images : prêt' : ' · images : arrêté') : ''}`;
  const sec = (titre, n, contenu, vide) => [el('h2', {}, titre, n ? el('span', { classe: 'n' }, n) : null), contenu.length ? contenu : el('p', { classe: 'vide' }, vide)];
  const tt = s.postees.filter(x => x.plateforme === 'TikTok');
  $app.replaceChildren(...[
    ...sec('Tes validations', s.validations.length, s.validations.map(carteValidation), 'Rien n\'attend ta réponse.'),
    ...sec('À poster sur TikTok', s.aPoster.length, s.aPoster.map(cartePoster), 'Aucune vidéo à poster pour l\'instant.'),
    ...(tt.length ? sec('Chiffres TikTok', 0, tt.map(carteChiffres), '') : []),
    ...sec('YouTube, programmées', s.programmees.length, s.programmees.map(x => el('div', { classe: 'carte' }, el('h3', {}, x.titre), el('p', { classe: 'meta' }, `${x.compte} · ${quand(x.quand)}`), x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, 'Voir sur YouTube') : null)), 'Rien de programmé.'),
    el('h2', {}, 'Réglages'), carteReglages(),
  ].flat());
}

async function rafraichir() {
  if (occupe) return; occupe = true;
  try {
    const s = await appel('/api/etat');
    /* pendant que tu écris un lien ou des chiffres, on ne redessine pas (sinon ta saisie disparaît) */
    const saisie = document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.id !== 'code';
    const t = JSON.stringify({ v: s.validations, a: s.aPoster, p: s.programmees, o: s.postees.map(x => x.slot), g: s.generation && s.generation.pret });
    if (t !== dernier && !saisie) { dernier = t; afficher(s); } else if (!saisie) $etat.textContent = $etat.textContent || 'PC joignable';
  } catch (e) {
    if (e.status === 401) { dernier = null; ecranAppairage(); }
    else $etat.textContent = 'PC injoignable';
  } finally { occupe = false; }
}

if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => { });
document.addEventListener('visibilitychange', () => { if (!document.hidden) rafraichir(); });
rafraichir();
minuteur = setInterval(() => { if (!document.hidden) rafraichir(); }, 30000);
