/* Omnis Diffusion — suite de montage. Point d'entrée : interface, timeline, inspecteur à images clés, viewport, export, Claude. */
import { vueExemples } from './exemplesvue.js';
import { $, esc, clamp, FPS, fr, tcode, short, icon, EASE_N } from './util.js';
import { S, TRACKS, KTR, CLS, KN, animOf, mBy, cBy, dur, add, val, setProp, toggleKey, hasKeyAt, keyTimes, DIM, PRESETS, applyPreset, snap, undo, redo, clearHist } from './state.js';
import { OD, prod, peakAt, addDemo, importFile, kindOf, musique } from './media.js';
import { caler, meilleurPassage } from './beat.js';
import * as ST from './soustitres.js';
import * as PR from './prompts.js';
import { render, D3N, TRANS } from './draw.js';
import * as G from './gl.js';
import { exportVideo } from './export.js';
import * as AI from './ai.js';
import * as REC from './recent.js';
import * as PH from './polyhaven.js';
import { makeOmnis } from './omnis.js';
import { classify } from './adapt.js';

const cv = $('cv'), ctx = cv.getContext('2d');
const NAT = window.odNative || null;
const msg = s => { $('edMsg').textContent = s; $('edMsg').title = s; };
let boxes = [], last = 0, svT;

/* ---------- icônes ---------- */
[['bUndo', 'undo'], ['bRedo', 'redo'], ['tStart', 'start'], ['tPrev', 'prev'], ['tNext', 'next'], ['tEnd', 'end'], ['toolSel', 'sel'], ['toolBlade', 'blade'], ['snapT', 'magnet'], ['bSplit', 'split'], ['bDel', 'trash'], ['safe', 'safe'], ['bOpen', 'open'], ['bSave', 'save'], ['bSet', 'gear']].forEach(([id, n]) => $(id).innerHTML = icon(n));
$('aiOpen').innerHTML = icon('spark') + '<span>Monter avec Claude</span>'; $('bExport').innerHTML = icon('dl') + '<span>Exporter</span>'; $('play').innerHTML = icon('play');
if (NAT) $('bSet').hidden = false;

/* ---------- sauvegarde automatique ---------- */
const projectJSON = () => ({ v: 3, name: S.name, ratio: S.ratio, clips: S.clips, uid: S.uid, media: S.media.filter(m => !m.demo).map(m => ({ id: m.id, name: m.name, type: m.type, path: m.path || null })) });
const save = () => { clearTimeout(svT); svT = setTimeout(() => OD().store.set('od-cut4', projectJSON()), 400); };

/* ---------- lecture ---------- */
let AC = null, master = null;
function audio() {
  if (!AC) { try { AC = new AudioContext(); master = AC.createGain(); master.connect(AC.destination); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  S.media.forEach(m => { if (AC && m.el && m.type !== 'image' && !m.gain) { try { const s = AC.createMediaElementSource(m.el); m.gain = AC.createGain(); s.connect(m.gain); m.gain.connect(master); } catch (e) { } } });
}
function sync() {
  const want = new Map();
  S.clips.forEach(c => { const m = c.m && mBy(c.m); if (m && m.el && m.type !== 'image' && S.t >= c.s && S.t < c.s + c.l && S.on[c.tr]) want.set(m.el, { t: c.i + (S.t - c.s) * (c.rate || 1), rate: c.rate || 1, vol: (c.vol ?? 1) * (c.fade ? clamp(Math.min(S.t - c.s, c.s + c.l - S.t) / c.fade, 0, 1) : 1) }); });
  S.media.forEach(m => {
    if (!m.el || m.type === 'image') return; const w = want.get(m.el), el = m.el;
    if (!w || !S.playing) { if (!el.paused) el.pause(); if (w && !el.seeking && Math.abs(el.currentTime - w.t) > .04) el.currentTime = w.t; return; }
    if (m.gain) m.gain.gain.value = w.vol; else el.volume = clamp(w.vol, 0, 1); if (el.playbackRate !== w.rate) el.playbackRate = w.rate;
    if (Math.abs(el.currentTime - w.t) > .25) el.currentTime = w.t; if (el.paused) el.play().catch(() => { });
  });
}
function frame() { boxes = render(ctx, S.t); sync(); $('tc').textContent = tcode(S.t); $('td').textContent = tcode(dur()); }
function setPlay(p) { S.playing = p; $('play').innerHTML = icon(p ? 'pause' : 'play'); $('play').setAttribute('aria-label', p ? 'Pause' : 'Lecture'); if (p) { audio(); if (S.t >= dur() - .02) S.t = 0; last = performance.now(); requestAnimationFrame(tick); } else frame(); }
function tick(now) { if (!S.playing) return; S.t += (now - last) / 1000; last = now; const D = dur(); if (S.t >= D) { S.t = D; setPlay(false); } frame(); ph(); if (S.selId) insLive(); requestAnimationFrame(tick); }
function ph() { const x = S.t * S.pps; $('ph').style.left = x + 'px'; const s = $('tls'); if (S.playing && (x > s.scrollLeft + s.clientWidth - 60 || x < s.scrollLeft)) s.scrollLeft = x - 60; }
const seek = v => { S.t = clamp(fr(v), 0, Math.max(dur(), 0)); ph(); if (!S.playing) frame(); insLive(); };

/* ---------- timeline ---------- */
function renderHeads() {
  $('ths').innerHTML = '<div class="hd"></div>' + TRACKS.map(T => `<div style="height:${T.h}px"><span>${T.n}</span><button class="ib${S.on[T.t] ? '' : ' off'}" data-tk="${T.t}" aria-pressed="${!S.on[T.t]}" aria-label="${T.ic === 'eye' ? 'Masquer' : 'Couper le son'} : ${T.n}">${icon(T.ic)}</button></div>`).join('');
  document.querySelectorAll('.trk').forEach(tr => tr.style.height = TRACKS.find(T => T.t === tr.dataset.t).h + 'px');
}
$('ths').addEventListener('click', e => { const b = e.target.closest('[data-tk]'); if (!b) return; S.on[b.dataset.tk] = !S.on[b.dataset.tk]; renderHeads(); renderClips(); frame(); });
function strip(c, m, w) {
  if (!m.thumbs || !m.thumbs.length) return ''; const th = 38, tw = Math.round(th * (m.demo || !m.el || !m.el.videoWidth ? 16 / 9 : m.el.videoWidth / m.el.videoHeight)), n = Math.min(80, Math.ceil(w / tw)); let h = '';
  for (let k = 0; k < n; k++) { const s = c.i + (k * tw) / S.pps * (c.rate || 1); let best = m.thumbs[0]; for (const o of m.thumbs) { if (o.t <= s) best = o; else break; } h += `<img src="${best.u}" style="width:${tw}px" alt="">`; }
  return `<div class="fs">${h}</div>`;
}
function wave(c, m, w, hh) { if (!m.peaks) return ''; let d = ''; const st = Math.max(2, Math.ceil(w / 900)); for (let x = 0; x < w; x += st) { const a = Math.max(.04, peakAt(m, c.i + x / S.pps * (c.rate || 1))) * hh * .48; d += `M${x} ${hh / 2 - a}V${hh / 2 + a}`; } return `<svg class="wf" viewBox="0 0 ${Math.max(1, w)} ${hh}" preserveAspectRatio="none"><path d="${d}" stroke="rgba(255,255,255,.55)" stroke-width="${st * .6}"/></svg>`; }
const label = c => { const m = c.m && mBy(c.m); return c.k === 'd3' ? `${D3N[c.k3]}${c.k3 === 'texte' ? ' · ' + (c.txt || prod(c).n) : c.k3 === 'modele' && m ? ' · ' + m.name : ''}` : c.k === 'fx' ? `${G.FXN[c.fxk]} · ${c.amt} %` : c.k === 'gen' ? `Fond génératif · ${c.mode}` : m ? m.name : c.k === 'text' ? c.txt : c.k === 'badge' ? (c.txt || prod(c).n) : c.k === 'cta' ? `Écran final · ${prod(c).n}` : c.k === 'neige' ? 'Neige en pixels' : KN[c.k]; };
function renderClips() {
  document.querySelectorAll('.trk').forEach(tr => {
    tr.style.setProperty('--pps', S.pps); tr.classList.toggle('off', !S.on[tr.dataset.t]);
    /* les clips qui se chevauchent sur une même piste sont empilés en sous-couches */
    const cs = S.clips.filter(c => c.tr === tr.dataset.t).sort((a, b) => a.s - b.s), ends = [], lane = new Map();
    cs.forEach(c => { let i = ends.findIndex(e => e <= c.s + 1e-3); if (i < 0) { i = ends.length; ends.push(0); } ends[i] = c.s + c.l; lane.set(c.id, i); });
    const nL = Math.max(1, ends.length), lh = 100 / nL;
    tr.innerHTML = cs.map(c => {
      const m = c.m && mBy(c.m), w = Math.max(4, c.l * S.pps), pos = nL > 1 ? `top:calc(${lane.get(c.id) * lh}% + 2px);height:calc(${lh}% - 3px);bottom:auto;` : '';
      const inner = (c.k === 'video' && m ? strip(c, m, w) + wave(c, m, w, 24) : '') + (c.k === 'audio' && m ? wave(c, m, w, 30) : '') + keyTimes(c).map(k => `<i class="kd" style="left:${k * S.pps}px"></i>`).join('');
      return `<div class="cl ${CLS[c.k]}${c.id === S.selId ? ' sel' : ''}" data-id="${c.id}" style="${pos}left:${c.s * S.pps}px;width:${w}px">${inner}<span class="lb">${esc(label(c))}</span><i class="hl"></i><i class="hr"></i></div>`;
    }).join('');
  });
}
function renderTL() {
  const D = Math.max(dur() + 8, 30), major = S.pps >= 120 ? 1 : S.pps >= 50 ? 2 : S.pps >= 25 ? 5 : 10; $('tli').style.width = D * S.pps + 'px'; let r = '';
  for (let s = 0; s <= D; s++) { if (S.pps < 25 && s % major) continue; r += `<i style="left:${s * S.pps}px;height:${s % major ? 5 : 11}px"></i>`; if (s % major === 0) r += `<span style="left:${s * S.pps}px">${short(s)}</span>`; }
  if (S.pps >= 120) for (let s = 0; s < D; s++) for (let f = 5; f < FPS; f += 5) r += `<i style="left:${(s + f / FPS) * S.pps}px;height:3px"></i>`;
  $('ruler').innerHTML = r; renderClips(); ph();
}
function renderAll() { renderTL(); renderIns(); frame(); $('pName').value = S.name; $('edTitle').textContent = S.name !== 'Montage sans titre' ? `Montage : ${S.name}` : 'Montage'; }

const tli = $('tli'); let drag = null;
const timeAt = e => (e.clientX - tli.getBoundingClientRect().left) / S.pps;
function snapT(v, c) { if (!S.snapOn) return fr(v); const ed = [0, S.t, ...S.clips.filter(o => o !== c).flatMap(o => [o.s, o.s + o.l])]; for (const x of ed) if (Math.abs(x - v) * S.pps < 8) return x; return fr(v); }
tli.addEventListener('pointerdown', e => {
  const el = e.target.closest('.cl');
  if (!el) { if (e.target.closest('.trk')) S.selId = null; drag = { mode: 'seek' }; seek(timeAt(e)); renderClips(); renderIns(); tli.setPointerCapture(e.pointerId); return; }
  const c = cBy(el.dataset.id);
  if (S.tool === 'blade') { splitAt(c, snapT(timeAt(e), null)); return; }
  S.selId = c.id; renderClips(); renderIns(); frame();
  drag = { mode: e.target.classList.contains('hl') ? 'l' : e.target.classList.contains('hr') ? 'r' : 'm', c, x0: e.clientX, s0: c.s, l0: c.l, i0: c.i, moved: false }; tli.setPointerCapture(e.pointerId); e.preventDefault();
});
tli.addEventListener('pointermove', e => {
  if (!drag) return; if (drag.mode === 'seek') { seek(timeAt(e)); return; }
  const c = drag.c, dx = (e.clientX - drag.x0) / S.pps; if (!drag.moved) { if (Math.abs(e.clientX - drag.x0) < 3) return; snap(); drag.moved = true; }
  const m = c.m && mBy(c.m), maxL = m && (m.type === 'video' || m.type === 'audio') ? (m.dur - c.i) / (c.rate || 1) : 1e9;
  if (drag.mode === 'm') {
    let ns = Math.max(0, drag.s0 + dx); const a = snapT(ns, c), b = snapT(ns + c.l, c) - c.l; ns = Math.abs(a - ns) <= Math.abs(b - ns) ? a : b; c.s = Math.max(0, ns);
    const over = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList && x.classList.contains('trk')); if (over && KTR[c.k].includes(over.dataset.t)) c.tr = over.dataset.t;
  }
  if (drag.mode === 'r') c.l = Math.max(3 / FPS, Math.min(maxL, snapT(drag.s0 + drag.l0 + dx, c) - c.s));
  if (drag.mode === 'l') { const minS = m && (m.type === 'video' || m.type === 'audio') ? drag.s0 - drag.i0 / (c.rate || 1) : 0; const ns = clamp(snapT(drag.s0 + dx, c), Math.max(0, minS), drag.s0 + drag.l0 - .1); c.s = ns; c.l = drag.l0 - (ns - drag.s0); if (m) c.i = drag.i0 + (ns - drag.s0) * (c.rate || 1); }
  renderClips(); if (!S.playing) frame();
});
const endDrag = () => { if (drag && drag.moved) { renderTL(); renderIns(); save(); } drag = null; };
tli.addEventListener('pointerup', endDrag); tli.addEventListener('pointercancel', endDrag);
tli.addEventListener('dragover', e => { const tr = e.target.closest('.trk'); if (!tr) return; e.preventDefault(); document.querySelectorAll('.trk.over').forEach(x => x.classList.remove('over')); tr.classList.add('over'); });
tli.addEventListener('dragleave', e => { const tr = e.target.closest('.trk'); if (tr && !tr.contains(e.relatedTarget)) tr.classList.remove('over'); });
tli.addEventListener('drop', async e => {
  const tr = e.target.closest('.trk'); if (!tr) return; e.preventDefault(); tr.classList.remove('over'); const at = Math.max(0, snapT(timeAt(e), null));
  if (e.dataTransfer.files && e.dataTransfer.files.length) { for (const f of e.dataTransfer.files) { const m = await doImport(f); if (m) place('m:' + m.id, { at, tr: tr.dataset.t }); } return; }
  place(e.dataTransfer.getData('text/plain'), { at, tr: tr.dataset.t });
});

/* ---------- bibliothèques d'éléments ---------- */
const ELS = [
  { k: 'fx', g: 'Effets façon TouchDesigner', n: 'Glitch RVB', d: 'Décalage des couleurs, bandes', sw: 'FX', c: '#1f6f73', p: { fxk: 'glitch', amt: 60, react: 70, l: .5 } },
  { k: 'fx', n: 'Feedback', d: 'Traînées qui tournent', sw: 'FX', c: '#1f6f73', p: { fxk: 'feedback', amt: 60, react: 60, l: 3 } },
  { k: 'fx', n: 'Kaléidoscope', d: 'Image en miroir tournant', sw: 'FX', c: '#1f6f73', p: { fxk: 'kaleido', amt: 70, react: 50, l: 2 } },
  { k: 'fx', n: 'Liquide', d: 'L\'image ondule comme de l\'eau', sw: 'FX', c: '#1f6f73', p: { fxk: 'liquide', amt: 50, react: 60, l: 2 } },
  { k: 'fx', n: 'Pixels LED', d: 'Écran de diodes', sw: 'FX', c: '#1f6f73', p: { fxk: 'pixels', amt: 60, react: 50, l: 2 } },
  { k: 'fx', n: 'Halo lumineux', d: 'Les zones claires rayonnent', sw: 'FX', c: '#1f6f73', p: { fxk: 'bloom', amt: 55, react: 60, l: 3 } },
  { k: 'fx', n: 'Aberration', d: 'Franges de couleur sur les bords', sw: 'FX', c: '#1f6f73', p: { fxk: 'aberration', amt: 50, react: 70, l: 1 } },
  { k: 'fx', n: 'Grain film', d: 'Grain, vignette, lumière chaude', sw: 'FX', c: '#1f6f73', p: { fxk: 'grain', amt: 35, react: 40, l: 5 } },
  { k: 'gen', n: 'Fond génératif', d: 'Plasma, ondes ou grille qui réagissent au son', sw: '≈', c: '#5b4a1f', p: { mode: 'plasma', speed: 1, react: 60, l: 3 } },
  { k: 'text', g: 'Textes et habillage', n: 'Accroche', d: 'Gros texte des 2 premières secondes', sw: 'Aa', c: '#6a45a3', p: { txt: 'Écoute la différence', hl: 'différence', style: 'accroche', anim: 'pop', size: 95, y: 22, l: 2.5 } },
  { k: 'text', n: 'Sous-titre mot à mot', d: 'Chaque mot apparaît en rythme', sw: 'Aa', c: '#6a45a3', p: { txt: 'Le son avant et après', hl: 'après', style: 'sous-titre', anim: 'mot', size: 70, y: 72, l: 2.4 } },
  { k: 'text', n: 'Sous-titre', d: 'Blanc contouré, mot fort coloré', sw: 'Aa', c: '#6a45a3', p: { txt: 'Le son avant', hl: 'avant', style: 'sous-titre', anim: 'monte', size: 70, y: 72, l: 2 } },
  { k: 'text', n: 'Texte encadré', d: 'Noir sur bandeau blanc', sw: 'Aa', c: '#6a45a3', p: { txt: 'Un seul bouton', hl: 'seul', style: 'encadre', anim: 'pop', size: 62, y: 62, l: 2 } },
  { k: 'text', g: 'Charte ABRASION (pubs RAW 2)', n: 'Titre pixel', d: 'Police pixel, blanc cassé, mot fort orange', sw: 'Px', c: '#b5400c', p: { txt: '23 instruments réels', hl: '23', style: 'pixel', anim: 'pop', size: 90, y: 24, l: 2.4 } },
  { k: 'text', n: 'Ligne terminal', d: '« > » et lettres tapées, police mono', sw: '>_', c: '#b5400c', p: { txt: 'ABRASION // SPEC.NO RAW-02\nMOTEUR AUDIO ........ OK', hl: 'OK', style: 'terminal', anim: 'aucune', size: 70, y: 30, l: 2.6 } },
  { k: 'badge', n: 'Référence ABRASION', d: 'SPEC.NO, nom en pixels, badge d\'édition', sw: '//', c: '#b5400c', p: { txt: '', v: 'hud', noel: true, l: 8 } },
  { k: 'cta', n: 'Carton de fin ABRASION', d: 'Offre, bouton qui bat, site, tampon -50 %', sw: '→', c: '#b5400c', p: { txt: '', v: 'hud', l: 3.5 } },
  { k: 'neige', n: 'Neige en pixels', d: 'Édition Noël : carrés blancs et braises', sw: '✱', c: '#b5400c', p: { n: 170, l: 8 } },
  { k: 'badge', g: 'Habillage classique', n: 'Badge produit', d: 'Nom du plugin en haut à gauche', sw: '●', c: '#9a5230', p: { txt: '', l: 8 } },
  { k: 'cta', n: 'Écran final', d: 'Produit, accroche et bouton', sw: '→', c: '#9a5230', p: { txt: 'Lien en bio', l: 3 } },
  { k: 'color', n: 'Fond couleur', d: 'Plan uni sur la piste vidéo', sw: '', c: '#4a4d54', p: { bg: '#101114', l: 2 } }
];
const ELS3 = [
  { k: 'd3', g: 'Calques 3D prêts', n: 'Texte 3D extrudé', d: 'Vraies lettres en relief, biseau, ombre', sw: '3D', c: '#7a3f78', p: { k3: 'texte', txt: '', anim: 'entree', mat: 'laque', depth: 30, bevel: 3, scale: 90, y: -18, react: 40, l: 2.5 } },
  { k: 'd3', n: 'Carte produit 3D', d: 'Le plugin sur une plaque qui flotte', sw: '3D', c: '#7a3f78', p: { k3: 'carte', anim: 'flottement', scale: 90, react: 30, l: 3 } },
  { k: 'd3', n: 'Objet 3D', d: 'Nœud, tore, cristal, sphère, cube', sw: '3D', c: '#7a3f78', p: { k3: 'objet', forme: 'noeud', mat: 'chrome', anim: 'rotation', scale: 70, react: 60, l: 3 } },
  { k: 'd3', n: 'Particules 3D', d: 'Tunnel d\'étoiles qui suit le son', sw: '3D', c: '#7a3f78', p: { k3: 'particules', anim: 'fixe', scale: 100, react: 70, l: 4 } }
];
const elBtn = (x, d) => `${x.g ? `<div class="elg">${x.g}</div>` : ''}<button class="el" draggable="true" data-d="${d}"><span class="sw" style="background:${x.c}">${x.sw}</span><span><b>${x.n}</b><small>${x.d}</small></span></button>`;
$('els').innerHTML = ELS.map((x, i) => elBtn(x, 'e:' + i)).join('');
$('els3').innerHTML = ELS3.map((x, i) => elBtn(x, 'd:' + i)).join('');
['els', 'els3'].forEach(id => { $(id).addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) place(b.dataset.d, {}); }); $(id).addEventListener('dragstart', e => { const b = e.target.closest('[data-d]'); if (b) e.dataTransfer.setData('text/plain', b.dataset.d); }); });

function place(d, { at = S.t, tr = null } = {}) {
  if (String(d).startsWith('r:')) return useRecent(String(d).slice(2), at);
  const [ty, key] = String(d).split(':'); let c;
  if (ty === 'm') {
    const m = mBy(key); if (!m) return; snap();
    if (m.type === 'hdri') { const sel = cBy(S.selId); if (sel && sel.k === 'd3') { sel.env = m.id; msg(`Éclairage « ${m.name} » appliqué au calque 3D.`); REC.touchHdri(m).then(renderRecent); renderAll(); save(); } else msg('Sélectionne un calque 3D, puis clique la HDRI pour l\'éclairer avec.'); return; }
    if (m.type === 'model') c = add({ k: 'd3', tr: 'd', k3: 'modele', m: m.id, s: at, l: Math.max(3, Math.min(m.dur || 4, 8)), mat: 'origine', anim: m.anims.length ? 'fixe' : 'flottement', scale: 100, shadow: true, react: 0, speed3: 1, anim3: 0, p: $('aiProd').value || OD().PROD[0].id });
    else { const ok = KTR[m.type], t2 = ok.includes(tr) ? tr : ok[0]; c = add({ k: m.type === 'image' && t2 === 'e' ? 'overlay' : m.type, tr: t2, s: at, l: m.type === 'image' ? 4 : m.dur, m: m.id, scale: m.type === 'image' && t2 === 'e' ? 30 : 100, x: m.type === 'image' && t2 === 'e' ? 28 : 0, y: m.type === 'image' && t2 === 'e' ? 30 : 0, vol: m.type === 'audio' ? .35 : 1, fade: m.type === 'audio' ? 1 : 0 }); }
  } else {
    const x = ty === 'd' ? ELS3[+key] : ELS[+key]; snap(); const t2 = KTR[x.k].includes(tr) ? tr : KTR[x.k][0];
    c = add({ k: x.k, tr: t2, s: at, p: $('aiProd').value || OD().PROD[0].id, ...x.p }); if (x.k === 'badge' || x.k === 'neige') c.l = Math.max(3, dur() - at || 8);
  }
  S.selId = c.id; REC.use([c], label).then(renderRecent); renderAll(); save();
}

/* ---------- médias ---------- */
const hooks = { msg, bin: () => { renderBin(); renderAiRush(); }, clips: () => renderClips(), frame: () => frame() };
const pendingByName = new Map();
async function doImport(f, path, src) {
  const id = pendingByName.get(f.name); if (id) pendingByName.delete(f.name);
  const kind = kindOf(f); if (kind === 'model' || kind === 'hdri') msg(`Chargement de ${f.name}…`);
  const m = await importFile(f, hooks, { path: path || (NAT && NAT.pathOf ? NAT.pathOf(f) : null), id, src });
  if (m) { msg(m.type === 'model' ? `${m.name} : ${m.tris.toLocaleString('fr-FR')} triangles${m.anims.length ? `, ${m.anims.length} animation${m.anims.length > 1 ? 's' : ''}` : ''}. Clique-le pour le poser au curseur.` : m.type === 'hdri' ? `${m.name} prête : sélectionne un calque 3D puis clique-la.` : `${m.name} importé.`); if (id) renderAll(); else frame(); save(); }
  return m;
}
const importAll = async files => { for (const f of files) await doImport(f); };
function card(m) {
  const tag = m.type === 'model' ? `<span class="tg">3D${m.anims && m.anims.length ? ' animé' : ''}</span>` : m.type === 'hdri' ? '<span class="tg h">HDRI</span>' : '';
  return `<div class="mc" draggable="true" data-d="m:${m.id}" title="${esc(m.name)}"><div class="th" style="${m.poster ? `background-image:url(${m.poster})` : ''}">${m.poster ? '' : icon(m.type === 'audio' ? 'music' : m.type === 'model' ? 'cube' : 'film')}</div>${tag}${m.dur && m.type !== 'model' && m.type !== 'hdri' ? `<span class="du">${short(m.dur)}</span>` : ''}<button class="ad" data-add="m:${m.id}" aria-label="Ajouter ${esc(m.name)} au curseur">+</button><div class="nm">${esc(m.name)}</div></div>`;
}
function renderBin() {
  $('bin').innerHTML = S.media.filter(m => m.type !== 'model' && m.type !== 'hdri').map(card).join('');
  $('lib3').innerHTML = S.media.filter(m => m.type === 'model' || m.type === 'hdri').map(card).join('');
}
['bin', 'lib3'].forEach(id => {
  $(id).addEventListener('dragstart', e => { const b = e.target.closest('[data-d]'); if (b) e.dataTransfer.setData('text/plain', b.dataset.d); });
  $(id).addEventListener('click', e => { const d = e.target.closest('[data-add]') || (id === 'lib3' && e.target.closest('[data-d]')); if (d) place(d.dataset.add || d.dataset.d, {}); });
  $(id).addEventListener('dblclick', e => { const b = e.target.closest('[data-d]'); if (b && id === 'bin') place(b.dataset.d, {}); });
});
['file', 'file3'].forEach(id => $(id).addEventListener('change', e => { importAll([...e.target.files]); e.target.value = ''; }));
['drop', 'drop3'].forEach(id => { const d = $(id); d.addEventListener('dragover', e => { e.preventDefault(); d.classList.add('over'); }); d.addEventListener('dragleave', () => d.classList.remove('over')); d.addEventListener('drop', e => { e.preventDefault(); d.classList.remove('over'); importAll([...e.dataTransfer.files]); }); });
/* ---------- Récents : tout ce qui a déjà servi, jamais retiré, le plus récent en haut ---------- */
const SWK = { text: ['Aa', '#6a45a3'], badge: ['●', '#9a5230'], cta: ['→', '#9a5230'], neige: ['✱', '#b5400c'], fx: ['FX', '#1f6f73'], gen: ['≈', '#5b4a1f'], color: ['', '#4a4d54'], d3: ['3D', '#7a3f78'] };
const ago = t => { const d = (Date.now() - t) / 864e5; return d < 1 / 24 ? 'à l\'instant' : d < 1 ? `il y a ${Math.round(d * 24)} h` : d < 2 ? 'hier' : `il y a ${Math.round(d)} j`; };
const recOpen = { rec3: false, recEl: false };
function recBlock(id, items, cardOf) {
  const N = items.length, shown = recOpen[id] ? items : items.slice(0, id === 'rec3' ? 6 : 5);
  $(id).innerHTML = `<div class="elg">Récents <small>${N ? `${N} élément${N > 1 ? 's' : ''}, du plus récent au plus ancien` : ''}</small></div>` + (N ? `<div class="${id === 'rec3' ? 'lib' : 'els'}">${shown.map(cardOf).join('')}</div>${N > shown.length || recOpen[id] ? `<button class="sm rmore" data-more="${id}">${recOpen[id] ? 'Réduire' : `Tout voir (${N})`}</button>` : ''}` : '<p class="note">Tout ce que tu poses dans une vidéo arrive ici et y reste.</p>');
}
function renderRecent() {
  recBlock('rec3', REC.list(['model', 'hdri', 'd3']), e => {
    const sw = SWK.d3, th = e.poster ? `background-image:url(${e.poster})` : `background:${sw[1]}`, lab = e.label || (e.p && e.p.k3 ? D3N[e.p.k3] + (e.p.txt ? ' · ' + e.p.txt : '') : '3D');
    return `<div class="mc" draggable="true" data-r="${esc(e.key)}" title="${esc(lab)} · utilisé ${e.n} fois, ${ago(e.t)}"><div class="th" style="${th}">${e.poster ? '' : `<b class="rsw">${e.kind === 'd3' ? '3D' : icon('cube')}</b>`}</div><span class="tg${e.kind === 'hdri' ? ' h' : ''}">${e.kind === 'hdri' ? 'HDRI' : e.kind === 'model' ? (e.src ? 'en ligne' : '3D') : 'calque'}</span><span class="du">×${e.n}</span><div class="nm">${esc(lab)}</div></div>`;
  });
  recBlock('recEl', REC.list(['el']), e => { const k = e.p && e.p.k, ab = e.p && (['pixel', 'terminal'].includes(e.p.style) || e.p.v === 'hud'), sw = SWK[k] || ['•', '#555'];
    return `<button class="el" draggable="true" data-r="${esc(e.key)}"><span class="sw" style="background:${ab ? '#b5400c' : sw[1]}">${sw[0]}</span><span><b>${esc((e.label || KN[k] || '').replace(/\n/g, ' · ').slice(0, 46))}</b><small>${KN[k] || ''} · ${e.n} fois · ${ago(e.t)}</small></span></button>`; });
}
/* retrouve le fichier d'un modèle ou d'une HDRI récente : projet, mémoire locale, puis Internet */
async function recentMedia(e) {
  let m = S.media.find(x => (x.type === 'model' || x.type === 'hdri') && REC.mediaKey(x) === e.mk); if (m) return m;
  msg(`Chargement de ${e.label}…`); let f = await REC.getFile(e.mk), src = e.src || null;
  if (!f && src && src.id) { try { f = (src.kind === 'hdri' ? await PH.fetchHdri(src.id) : await PH.fetchModel(src.id)).file; } catch (err) { msg(`${e.label} : ${err.message}`); return null; } }
  if (!f) { msg(`${e.label} : fichier introuvable sur ce poste, réimporte-le.`); return null; }
  return doImport(f, null, src);
}
async function useRecent(key, at = S.t) {
  const e = REC.byKey(key); if (!e) return; let c;
  if (e.kind === 'model' || e.kind === 'hdri') {
    const m = await recentMedia(e); if (!m) return;
    if (e.kind === 'hdri') { place('m:' + m.id, {}); return; }
    snap(); c = add({ ...(e.p || {}), k: 'd3', tr: 'd', k3: 'modele', m: m.id, s: at, p: $('aiProd').value || OD().PROD[0].id });
  } else { snap(); const k = e.p.k; c = add({ ...e.p, tr: KTR[k][0], s: at, p: $('aiProd').value || e.p.p }); if (k === 'badge' || k === 'neige') c.l = Math.max(3, dur() - at || 8); }
  S.selId = c.id; REC.use([c], label).then(renderRecent); renderAll(); save(); msg(`${label(c)} reposé au curseur.`);
}
['rec3', 'recEl'].forEach(id => {
  $(id).addEventListener('click', e => { const mo = e.target.closest('[data-more]'); if (mo) { recOpen[id] = !recOpen[id]; renderRecent(); return; } const b = e.target.closest('[data-r]'); if (b) useRecent(b.dataset.r); });
  $(id).addEventListener('dragstart', e => { const b = e.target.closest('[data-r]'); if (b) e.dataTransfer.setData('text/plain', 'r:' + b.dataset.r); });
});
/* ---------- bibliothèque en ligne (Poly Haven, CC0) ---------- */
let phType = 'models', phT = 0;
async function phSearch() {
  const q = $('phQ').value, cat = $('phCat').value; $('phSt').textContent = 'Recherche…';
  try {
    if (!phSearch.cats || phSearch.cats.t !== phType) { const cs = await PH.categories(phType); $('phCat').innerHTML = '<option value="">Toutes les catégories</option>' + cs.map(c => `<option>${esc(c)}</option>`).join(''); phSearch.cats = { t: phType }; }
    const r = await PH.search(phType, q, cat); $('phRes').innerHTML = r.slice(0, 30).map(a => `<button class="phi" data-ph-id="${esc(a.id)}" title="${esc(a.name)}"><img loading="lazy" alt="" src="${esc(a.thumb)}"><span>${esc(a.name)}</span></button>`).join('');
    $('phSt').textContent = r.length ? `${r.length} résultat${r.length > 1 ? 's' : ''}${r.length > 30 ? ', les 30 plus téléchargés' : ''}. Clique pour l'ajouter : il restera dans tes Récents.` : 'Aucun résultat : essaie un mot plus simple (les noms sont en anglais).';
  } catch (err) { $('phRes').innerHTML = ''; $('phSt').textContent = `Bibliothèque injoignable (${err.message}). Elle marche dans l'application Windows, connectée à Internet.`; }
}
$('phBox').addEventListener('toggle', () => { if ($('phBox').open && !$('phRes').innerHTML) phSearch(); });
$('phQ').addEventListener('input', () => { clearTimeout(phT); phT = setTimeout(phSearch, 250); });
$('phCat').addEventListener('change', phSearch);
document.querySelectorAll('[data-ph]').forEach(b => b.addEventListener('click', () => { phType = b.dataset.ph; document.querySelectorAll('[data-ph]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('phCat').value = ''; phSearch(); }));
$('phRes').addEventListener('click', async e => {
  const b = e.target.closest('[data-ph-id]'); if (!b || b.disabled) return; const id = b.dataset.phId; b.disabled = true; b.classList.add('ld');
  try {
    $('phSt').textContent = `Téléchargement de ${id}…`;
    const r = phType === 'hdris' ? await PH.fetchHdri(id) : await PH.fetchModel(id, '1k', p => { $('phSt').textContent = `Téléchargement de ${id} : ${Math.round(p * 100)} %`; });
    const m = await doImport(r.file, null, r.src); if (!m) return;
    if (m.type === 'model') place('m:' + m.id, {}); else { const sel = cBy(S.selId); if (sel && sel.k === 'd3') place('m:' + m.id, {}); else { REC.touchHdri(m).then(renderRecent); msg(`${m.name} prête : sélectionne un calque 3D puis clique-la.`); } }
    $('phSt').textContent = `${id} ajouté (Poly Haven, CC0).`;
  } catch (err) { $('phSt').textContent = `${id} : ${err.message}`; } finally { b.disabled = false; b.classList.remove('ld'); }
});
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => tab(b.dataset.tab)));
function tab(id) { document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === id)); document.querySelectorAll('.pane').forEach(p => p.hidden = p.id !== id); }

/* ---------- inspecteur à images clés ---------- */
const sel = (f, lab, opts, v) => `<label class="f">${lab}<select data-f="${f}">${opts.map(([a, n]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select><span></span></label>`;
const rng = (f, lab, min, max, st, v, unit = '') => `<label class="f">${lab}<input type="range" data-f="${f}" min="${min}" max="${max}" step="${st}" value="${v}"><output>${+(+v).toFixed(2)}${unit}</output></label>`;
const chk = (f, lab, v) => `<label class="chk"><input type="checkbox" data-f="${f}"${v ? ' checked' : ''}> ${lab}</label>`;
const prodOpts = () => OD().PROD.map(p => [p.id, p.n]);
const local = c => clamp(S.t - c.s, 0, c.l);
const kbState = (c, p) => hasKeyAt(c, p) ? 'on' : (c.kf && c.kf[p] && c.kf[p].length ? 'anim' : '');
function animRows(c) {
  const L = local(c), inside = S.t >= c.s && S.t <= c.s + c.l;
  return animOf(c).map(([p, lab, min, max, st, , ]) => { const v = val(c, p, L), u = animOf(c).find(a => a[0] === p)[5]; return `<div class="ka"><button class="kb ${kbState(c, p)}" data-key="${p}" title="${inside ? 'Image clé ici (K)' : 'Place le curseur sur le clip'}" aria-label="Image clé : ${lab}">${icon('key')}</button><span>${lab}</span><input type="range" data-a="${p}" min="${min}" max="${max}" step="${st}" value="${v}"><output>${+v.toFixed(st < 1 ? 1 : 0)}${u}</output></div>`; }).join('');
}
function keyNav(c) {
  const kt = keyTimes(c), here = Object.values(c.kf || {}).flat().filter(k => Math.abs(k.t - local(c)) < .5 / FPS);
  return `<div class="knav"><button class="ib" data-kn="-1" aria-label="Image clé précédente" title="J">${icon('prev')}</button><button class="ib" data-kn="1" aria-label="Image clé suivante" title="L">${icon('next')}</button>
  ${here.length ? `<select data-ease aria-label="Courbe de l'image clé">${EASE_N.map(([a, n]) => `<option value="${a}"${here[0].e === a ? ' selected' : ''}>Courbe : ${n}</option>`).join('')}</select>` : `<span style="color:var(--mu);font-size:12px">${kt.length ? kt.length + ' images clés' : 'Aucune image clé : clique ◆ pour animer'}</span>`}</div>
  <select data-preset aria-label="Animation toute faite"><option value="">Appliquer une animation toute faite…</option>${PRESETS.map(([a, n]) => `<option value="${a}">${n}</option>`).join('')}</select>`;
}
function renderIns() {
  const c = cBy(S.selId), I = $('ins');
  if (!c) {
    const D = dur(), nv = S.clips.filter(x => x.tr === 'v').length, nt = S.clips.filter(x => x.tr === 't').length, n3 = S.clips.filter(x => x.tr === 'd').length;
    I.innerHTML = `<h3>Projet</h3><div class="sec"><b>Séquence</b><label class="f">Durée<span>${tcode(D)}</span><span></span></label><label class="f">Format<span>${S.ratio === '9:16' ? '1080 × 1920, vertical' : S.ratio === '1:1' ? '1080 × 1080, carré' : '1920 × 1080, horizontal'}</span><span></span></label><label class="f">Cadence<span>30 images/s</span><span></span></label><label class="f">Contenu<span>${nv} plans · ${nt} textes · ${n3} calques 3D</span><span></span></label></div><div class="sec"><b>Conseil</b><span style="color:var(--mu)">${D > 60 ? 'Plus de 60 s : trop long pour un Short.' : D && D < 8 ? 'Moins de 8 s : ajoute un passage ou un écran final.' : 'Clique un clip dans la timeline ou un élément dans l\'image pour le régler.'}</span></div>`; return;
  }
  const m = c.m && mBy(c.m), anims = animOf(c);
  let h = `<h3><span class="sw cl ${CLS[c.k]}" style="position:static"></span>${c.k === 'd3' ? D3N[c.k3] : KN[c.k]}${m ? ' · ' + esc(m.name) : ''}</h3>
  <div class="sec"><b>Temps</b><div class="f2"><label>Début (s)<input type="number" data-f="s" step="0.033" min="0" value="${(+c.s).toFixed(2)}"></label><label>Durée (s)<input type="number" data-f="l" step="0.033" min="0.1" value="${(+c.l).toFixed(2)}"></label></div></div>`;
  if (anims.length) h += `<div class="sec" id="animSec"><b>Transformation · images clés</b><div id="animRows">${animRows(c)}</div>${keyNav(c)}</div>`;
  if (c.k === 'video' || c.k === 'image' && c.tr === 'v') {
    h += `<div class="sec"><b>Image</b>${sel('zoom', 'Mouvement', [['aucun', 'Aucun'], ['punch', 'Zoom punch à l\'entrée'], ['lent', 'Zoom lent']], c.zoom || 'aucun')}${sel('fit', 'Cadrage', [['cover', 'Remplir'], ['contain', 'Image entière']], c.fit || 'cover')}${sel('surBeat', 'Sur le beat', [['', 'Rien'], ['pulse', 'Poussée de zoom'], ['flash', 'Flash'], ['les2', 'Zoom et flash']], c.surBeat || '')}${c.k === 'video' ? sel('rate', 'Vitesse', [[.25, '× 0,25 (ralenti)'], [.5, '× 0,5'], [.75, '× 0,75'], [1, 'Normale'], [1.5, '× 1,5'], [2, '× 2'], [3, '× 3']], c.rate || 1) : ''}</div>
    <div class="sec"><b>Transitions</b>${sel('tin', 'Entrée', TRANS, c.tin || '')}${rng('tinD', 'Durée', .1, 1.5, .05, c.tinD || .35, ' s')}${sel('tout', 'Sortie', TRANS, c.tout || '')}${rng('toutD', 'Durée', .1, 1.5, .05, c.toutD || .35, ' s')}</div>
    <div class="sec"><b>Couleur</b>${sel('look', 'Look', [['', 'Réglages manuels'], ['chaud', 'Chaud'], ['froid', 'Froid'], ['punchy', 'Punchy'], ['film', 'Film'], ['nb', 'Noir et blanc'], ['nuit', 'Nuit']], c.look || '')}${c.look ? '' : rng('gExp', 'Lumière', 40, 180, 1, c.gExp ?? 100, ' %') + rng('gCon', 'Contraste', 40, 180, 1, c.gCon ?? 100, ' %') + rng('gSat', 'Saturation', 0, 220, 1, c.gSat ?? 100, ' %') + rng('gTemp', 'Température', -100, 100, 1, c.gTemp ?? 0) + rng('gVig', 'Vignette', 0, 100, 1, c.gVig ?? 0, ' %')}<div class="f2"><button data-grade="all">Appliquer à tous les plans</button><button data-grade="reset">Réinitialiser</button></div></div>`;
  }
  if (c.k === 'audio' && m) h += m.beat ? `<div class="sec"><b>Beat</b><p class="note">${Math.round(m.beat.bpm * (m.beat.x2 ? 2 : 1))} BPM · ${m.beat.beats.length * (m.beat.x2 ? 2 : 1)} temps</p><div class="bar"><button class="sm" data-beat="passage">Prendre le meilleur passage</button><button class="sm" data-beat="x2">${m.beat.x2 ? 'Tempo ÷ 2' : 'Tempo × 2'}</button><button class="sm" data-beat="caler">Caler les coupes</button><button class="sm" data-beat="serie">Exporter en série</button></div></div>` : `<div class="sec"><b>Beat</b><p class="note">${m.peaks === undefined ? 'Analyse du tempo…' : 'Tempo introuvable sur ce son.'}</p></div>`;
  if (c.k === 'video' || c.k === 'audio') h += `<div class="sec"><b>Son</b>${rng('vol', 'Volume', 0, 1.5, .05, c.vol ?? 1)}${c.k === 'audio' ? rng('fade', 'Fondu', 0, 4, .25, c.fade || 0, ' s') : ''}</div>`;
  if (c.k === 'text') h += `<div class="sec"><b>Texte</b><textarea data-f="txt" rows="2" aria-label="Texte">${esc(c.txt)}</textarea><label class="f">Mot fort<input data-f="hl" value="${esc(c.hl || '')}"><span></span></label>${sel('style', 'Style', [['accroche', 'Accroche'], ['sous-titre', 'Sous-titre'], ['encadre', 'Encadré'], ['pixel', 'Pixel ABRASION'], ['terminal', 'Terminal ABRASION']], c.style)}${sel('anim', 'Entrée', [['pop', 'Pop'], ['monte', 'Monte'], ['mot', 'Mot à mot'], ['karaoke', 'Karaoké'], ['fondu', 'Fondu'], ['aucune', 'Aucune']], c.anim)}${rng('size', 'Taille', 30, 160, 1, c.size)}${sel('p', 'Couleur', prodOpts(), c.p)}${chk('glow', 'Lueur néon', c.glow)}</div>`;
  if (c.k === 'badge') h += `<div class="sec"><b>Badge</b>${sel('v', 'Style', [['', 'Pilule'], ['hud', 'Référence ABRASION']], c.v || '')}<label class="f">Texte<input data-f="txt" value="${esc(c.txt || '')}" placeholder="${esc(prod(c).n)}"><span></span></label>${sel('p', 'Produit', prodOpts(), c.p)}${c.v === 'hud' ? chk('noel', 'Édition Noël', c.noel) : ''}</div>`;
  if (c.k === 'neige') h += `<div class="sec"><b>Neige</b>${rng('n', 'Flocons', 20, 400, 10, c.n || 170)}${sel('p', 'Braises', prodOpts(), c.p)}</div>`;
  if (c.k === 'cta') { const p = prod(c); h += `<div class="sec"><b>Écran final</b>${sel('v', 'Style', [['', 'Classique'], ['hud', 'Carton ABRASION']], c.v || '')}<label class="f">Bouton<input data-f="txt" value="${esc(c.txt || '')}" placeholder="${esc(p.appel || '')}"><span></span></label>${c.v === 'hud' ? `<label class="f">Offre<input data-f="offre" value="${esc(c.offre ?? '')}" placeholder="${esc((p.offre || '').replace('\n', ' / '))}"><span></span></label><label class="f">Tampon<input data-f="stamp" value="${esc(c.stamp ?? '')}" placeholder="${esc(p.remise || (p.prix === 'Gratuit' ? 'GRATUIT' : 'non'))}" title="Vide : celui du produit. « non » : pas de tampon."><span></span></label>${rng('bpm', 'Tempo', 60, 180, 1, c.bpm || 120)}` : ''}${sel('p', 'Produit', prodOpts(), c.p)}</div>`; }
  if (c.k === 'd3') {
    const hdris = S.media.filter(x => x.type === 'hdri');
    h += `<div class="sec"><b>${D3N[c.k3]}</b>`;
    if (c.k3 === 'texte') h += `<label class="f">Texte<input data-f="txt" value="${esc(c.txt || '')}" placeholder="${esc(prod(c).n)}"><span></span></label>${rng('depth', 'Épaisseur', 2, 120, 1, c.depth ?? 30)}${rng('bevel', 'Biseau', 0, 10, .5, c.bevel ?? 3)}`;
    if (c.k3 === 'objet') h += sel('forme', 'Forme', [['noeud', 'Nœud'], ['tore', 'Tore'], ['cristal', 'Cristal'], ['sphere', 'Sphère molle'], ['cube', 'Cube']], c.forme);
    if (c.k3 === 'modele') { h += sel('m', 'Modèle', S.media.filter(x => x.type === 'model').map(x => [x.id, x.name]), c.m); if (m && m.anims && m.anims.length) h += sel('anim3', 'Animation', m.anims.map((a, i) => [i, a.name || 'Animation ' + (i + 1)]), c.anim3 | 0) + rng('speed3', 'Vitesse', 0, 3, .05, c.speed3 ?? 1, '×'); }
    if (c.k3 !== 'particules' && c.k3 !== 'carte') h += sel('mat', 'Matière', G.MATS.filter(([a]) => c.k3 === 'modele' || a !== 'origine'), c.mat || 'origine');
    h += `${sel('p', 'Couleur', prodOpts(), c.p)}</div><div class="sec"><b>Lumière et rendu</b>${sel('env', 'Éclairage', [['', 'Studio'], ...hdris.map(x => [x.id, 'HDRI · ' + x.name])], c.env || '')}${rng('envI', 'Reflets', 0, 300, 5, c.envI ?? 100, ' %')}${rng('lumI', 'Projecteur', 0, 300, 5, c.lumI ?? 100, ' %')}${rng('expo', 'Exposition', 20, 300, 5, c.expo ?? 100, ' %')}${rng('glow', 'Lueur', 0, 100, 1, c.glow || 0, ' %')}${rng('fov', 'Focale', 15, 90, 1, c.fov || 35, '°')}${chk('shadow', 'Ombre portée sur l\'image', c.shadow)}</div>
    <div class="sec"><b>Mouvement automatique</b>${sel('anim', 'Mouvement', [['fixe', 'Aucun (images clés seules)'], ['entree', 'Entrée caméra'], ['flottement', 'Flottement'], ['rotation', 'Rotation'], ['orbite', 'Orbite']], c.anim || 'fixe')}${rng('react', 'Réagit au son', 0, 100, 1, c.react || 0, ' %')}</div>`;
  }
  if (c.k === 'fx') h += `<div class="sec"><b>Effet</b>${sel('fxk', 'Type', Object.entries(G.FXN), c.fxk)}${rng('react', 'Réagit au son', 0, 100, 1, c.react, ' %')}<span style="color:var(--mu)">S'applique à l'image, à la 3D et à l'habillage ; les textes restent nets.</span></div>`;
  if (c.k === 'gen') h += `<div class="sec"><b>Fond génératif</b>${sel('mode', 'Motif', [['plasma', 'Plasma'], ['ondes', 'Ondes'], ['grille', 'Grille']], c.mode)}${rng('speed', 'Vitesse', .2, 3, .1, c.speed, '×')}${rng('react', 'Réagit au son', 0, 100, 1, c.react, ' %')}${sel('p', 'Couleur', prodOpts(), c.p)}</div>`;
  if (c.k === 'color') h += `<div class="sec"><b>Couleur</b><label class="f">Fond<input type="color" data-f="bg" value="${c.bg}"><span></span></label></div>`;
  h += `<div class="sec"><div class="f2"><button id="iDup">Dupliquer</button><button id="iDel">Supprimer</button></div></div>`; I.innerHTML = h;
}
/* rafraîchit seulement les valeurs animées (pendant la lecture ou le déplacement du curseur) */
function insLive() { const c = cBy(S.selId), r = $('animRows'); if (!c || !r || r.contains(document.activeElement) && document.activeElement.type === 'range') return; r.innerHTML = animRows(c); const k = r.parentElement.querySelector('.knav'); if (k) { const tmp = document.createElement('div'); tmp.innerHTML = keyNav(c); r.parentElement.querySelector('.knav').replaceWith(tmp.firstElementChild); } }
const NUM = ['rate', 'tinD', 'toutD', 'gExp', 'gCon', 'gSat', 'gTemp', 'gVig', 's', 'l', 'vol', 'size', 'fade', 'react', 'speed', 'depth', 'bevel', 'envI', 'lumI', 'expo', 'glow', 'fov', 'speed3', 'anim3', 'n', 'bpm'];
$('ins').addEventListener('focusin', e => { if (e.target.dataset.f || e.target.dataset.a) snap(); });
$('ins').addEventListener('pointerdown', e => { if (e.target.type === 'range') snap(); });
$('ins').addEventListener('input', e => {
  const c = cBy(S.selId); if (!c) return; const a = e.target.dataset.a, k = e.target.dataset.f;
  if (a) { setProp(c, a, +e.target.value); retouche(c, a, +e.target.value); const o = e.target.parentElement.querySelector('output'), u = animOf(c).find(x => x[0] === a)[5]; o.textContent = +(+e.target.value).toFixed(1) + u; const kb = e.target.parentElement.querySelector('.kb'); kb.className = 'kb ' + kbState(c, a); renderClips(); if (!S.playing) frame(); save(); return; }
  if (!k) return; let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (NUM.includes(k)) v = +v; if (k === 'l') v = Math.max(.1, v); if (k === 's') v = Math.max(0, v); if (k === 'env' && !v) v = null; if (['offre', 'stamp'].includes(k) && !v) v = undefined; c[k] = v; retouche(c, k, v);
  const o = e.target.parentElement.querySelector('output'); if (o) o.textContent = +(+v).toFixed(2) + (o.textContent.match(/[ %s×°]+$/) || [''])[0];
  renderClips(); if (!S.playing) frame(); save();
});
$('ins').addEventListener('change', e => {
  const c = cBy(S.selId);
  if (e.target.dataset.preset !== undefined && c && e.target.value) { snap(); applyPreset(c, e.target.value); if (S.t < c.s || S.t > c.s + c.l) S.t = c.s; renderAll(); save(); msg('Animation appliquée : ajuste les images clés si besoin.'); return; }
  if (e.target.dataset.ease !== undefined && c) { snap(); const L = local(c); Object.values(c.kf || {}).flat().forEach(k => { if (Math.abs(k.t - L) < .5 / FPS) k.e = e.target.value; }); frame(); save(); return; }
  if (e.target.dataset.f === 'rate' && c) { const m = c.m && mBy(c.m); if (m) c.l = Math.min(c.l, fr((m.dur - c.i) / c.rate)); }
  if (['s', 'l', 'fxk', 'mode', 'm', 'anim3', 'k3', 'rate', 'look', 'v', 'style'].includes(e.target.dataset.f)) renderAll();
});
$('ins').addEventListener('click', e => {
  const c = cBy(S.selId); if (!c) return;
  const kb = e.target.closest('[data-key]'); if (kb) { keyToggle(c, kb.dataset.key); return; }
  const gb = e.target.closest('[data-grade]'); if (gb) { snap(); const G5 = ['look', 'gExp', 'gCon', 'gSat', 'gTemp', 'gVig'];
    if (gb.dataset.grade === 'reset') G5.forEach(k => delete c[k]); else S.clips.filter(x => x.k === 'video' && x !== c).forEach(x => G5.forEach(k => { if (c[k] === undefined) delete x[k]; else x[k] = c[k]; }));
    renderIns(); frame(); save(); msg(gb.dataset.grade === 'reset' ? 'Couleur réinitialisée.' : 'Étalonnage copié sur tous les plans.'); return; }
  const kn = e.target.closest('[data-kn]'); if (kn) { jumpKey(c, +kn.dataset.kn); return; }
  const bt = e.target.closest('[data-beat]'); if (bt) { const m = mBy(c.m); if (!m || !m.beat) return;
    if (bt.dataset.beat === 'caler') { calerBeat(); return; }
    if (bt.dataset.beat === 'serie') { ouvrirSerie(c, m); return; }
    snap();
    if (bt.dataset.beat === 'x2') { m.beat.x2 = !m.beat.x2; msg(`Tempo : ${Math.round(m.beat.bpm * (m.beat.x2 ? 2 : 1))} BPM.`); }
    else { const d = meilleurPassage(m.beat, c.l * (c.rate || 1)); c.i = Math.min(d, Math.max(0, m.dur - c.l * (c.rate || 1))); msg(`Meilleur passage de ${c.l.toFixed(1).replace('.', ',')} s : à partir de ${tcode(c.i)}.`); }
    renderClips(); renderIns(); frame(); save(); return; }
  if (e.target.id === 'iDel') del(false); if (e.target.id === 'iDup') dup();
});
function keyToggle(c, p) { if (S.t < c.s || S.t > c.s + c.l) { msg('Place le curseur sur le clip pour poser une image clé.'); return; } snap(); toggleKey(c, p); renderClips(); renderIns(); frame(); save(); }
function jumpKey(c, dir) { const L = S.t - c.s, kt = keyTimes(c).sort((a, b) => a - b), n = dir > 0 ? kt.find(k => k > L + .5 / FPS) : [...kt].reverse().find(k => k < L - .5 / FPS); if (n === undefined) { msg(dir > 0 ? 'Pas d\'image clé après.' : 'Pas d\'image clé avant.'); return; } seek(c.s + n); renderIns(); }

/* ---------- manipulation directe dans l'image ---------- */
let vdrag = null;
const cvPt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
cv.addEventListener('pointerdown', e => {
  if (S.exporting) return; const [x, y] = cvPt(e);
  const hit = [...boxes].reverse().find(([c, b]) => c.tr !== 'v' && c.k !== 'cta' && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) || [...boxes].reverse().find(([c]) => c.tr === 'v');
  if (!hit) { S.selId = null; renderClips(); renderIns(); frame(); return; }
  const c = hit[0]; if (S.selId !== c.id) { S.selId = c.id; renderClips(); renderIns(); frame(); }
  if (!animOf(c).some(a => a[0] === 'x')) return;
  vdrag = { c, x0: x, y0: y, rot: e.shiftKey, start: Object.fromEntries(['x', 'y', 'rx', 'ry', 'rot'].map(p => [p, val(c, p, local(c))])), moved: false };
  cv.setPointerCapture(e.pointerId); $('vw').classList.add('drag'); e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  if (!vdrag) return; const [x, y] = cvPt(e), c = vdrag.c, dx = x - vdrag.x0, dy = y - vdrag.y0;
  if (!vdrag.moved) { if (Math.hypot(dx, dy) < 4) return; snap(); vdrag.moved = true; }
  const W = cv.width, H = cv.height, A = p => animOf(c).find(a => a[0] === p), lim = (p, v) => { const a = A(p); return a ? clamp(v, a[2], a[3]) : v; };
  if (vdrag.rot) {
    if (c.k === 'd3') { setProp(c, 'ry', lim('ry', vdrag.start.ry + dx / W * 360)); setProp(c, 'rx', lim('rx', vdrag.start.rx + dy / H * 360)); }
    else if (A('rot')) setProp(c, 'rot', lim('rot', vdrag.start.rot + dx / W * 180));
  } else {
    setProp(c, 'x', lim('x', vdrag.start.x + dx / W * 100));
    setProp(c, 'y', lim('y', vdrag.start.y + dy / H * 100));
  }
  frame(); insLive();
});
const vEnd = () => { if (vdrag && vdrag.moved) { retouche(vdrag.c, 'y', val(vdrag.c, 'y', local(vdrag.c))); renderClips(); renderIns(); save(); } vdrag = null; $('vw').classList.remove('drag'); };
cv.addEventListener('pointerup', vEnd); cv.addEventListener('pointercancel', vEnd);
cv.addEventListener('wheel', e => {
  const c = cBy(S.selId); if (!c || !animOf(c).some(a => a[0] === 'scale') || S.t < c.s || S.t > c.s + c.l) return; e.preventDefault();
  const a = animOf(c).find(x => x[0] === 'scale'); clearTimeout(cv._wt); if (!cv._w) { snap(); cv._w = true; } cv._wt = setTimeout(() => { cv._w = false; renderClips(); save(); }, 300);
  setProp(c, 'scale', clamp(val(c, 'scale', local(c)) * Math.pow(1.0015, -e.deltaY), a[2], a[3])); frame(); insLive();
}, { passive: false });

/* ---------- actions ---------- */
function splitAt(c, at) { if (!c || at <= c.s + .05 || at >= c.s + c.l - .05) { msg('Place le curseur au milieu d\'un clip pour le couper.'); return; } snap(); const cut = at - c.s, kf = c.kf || {}, n = add({ ...JSON.parse(JSON.stringify(c)), s: at, l: c.s + c.l - at, i: c.i + cut * (c.rate || 1) }); n.kf = Object.fromEntries(Object.entries(kf).map(([p, k]) => [p, k.filter(x => x.t >= cut).map(x => ({ ...x, t: fr(x.t - cut) }))]).filter(([, k]) => k.length)); c.kf = Object.fromEntries(Object.entries(kf).map(([p, k]) => [p, k.filter(x => x.t <= cut)]).filter(([, k]) => k.length)); c.l = cut; S.selId = n.id; renderAll(); save(); }
function split() { const c = cBy(S.selId); if (c && S.t > c.s && S.t < c.s + c.l) return splitAt(c, S.t); const cs = S.clips.filter(x => S.t > x.s + .05 && S.t < x.s + x.l - .05); if (!cs.length) { msg('Rien à couper sous le curseur.'); return; } cs.forEach(x => splitAt(x, S.t)); }
function del(ripple) { const c = cBy(S.selId); if (!c) return; snap(); S.clips = S.clips.filter(x => x !== c); if (ripple) S.clips.forEach(x => { if (x.tr === c.tr && x.s >= c.s + c.l - .001) x.s -= c.l; }); S.selId = null; renderAll(); save(); if (ripple) msg('Supprimé, le trou est refermé.'); }
function dup() { const c = cBy(S.selId); if (!c) return; snap(); const n = add({ ...JSON.parse(JSON.stringify(c)), s: c.s + c.l }); S.selId = n.id; renderAll(); save(); }
const hist = f => { if (!f()) return; if (!cBy(S.selId)) S.selId = null; renderAll(); save(); };
$('bUndo').addEventListener('click', () => hist(undo)); $('bRedo').addEventListener('click', () => hist(redo));
/* les coupes de la piste Vidéo tombent sur les temps de la musique (chaque plan garde au moins un temps) */
function calerBeat(quiet) {
  const b = musique(); if (!b) { if (quiet) return false; msg('Pose d\'abord une musique sur la piste Musique (son tempo est calculé à l\'import).'); return; }
  const plans = S.clips.filter(x => x.tr === 'v').sort((a, z) => a.s - z.s); if (!plans.length) { if (!quiet) msg('Rien à caler sur la piste Vidéo.'); return false; }
  /* tes retouches depuis le dernier calage : combien de temps tu laisses à un plan */
  const per = 60 / b.bpm;
  if (!quiet) plans.forEach(c => { if (c.beatAuto && Math.abs(c.beatAuto.l - c.l) > .05) { const n = Math.round(c.l / per); if (n >= 1 && n <= 16) noterAppris('beatMin', n); } });
  const min = Math.max(1, Math.min(8, +ST.appris(appr(), 'beatMin', 1) || 1));
  snap(); const r = caler(plans, b.temps, min);
  plans.forEach((c, k) => { const m = c.m && mBy(c.m), q = r[k];
    if (m && (m.type === 'video' || m.type === 'audio')) c.i = Math.max(0, (c.i || 0) + q.di * (c.rate || 1));
    c.s = q.s; c.l = q.l; c.beatAuto = { l: q.l }; });
  if (!quiet) { renderClips(); renderIns(); frame(); save(); msg(`${plans.length} plan${plans.length > 1 ? 's' : ''} calé${plans.length > 1 ? 's' : ''} sur le beat (${Math.round(b.bpm)} BPM${min > 1 ? `, ${min} temps par plan au moins : appris de tes retouches` : ''}).`); }
  return true;
}
/* ---------- ce que le monteur apprend de tes retouches (statistiques locales, pas d'IA) ---------- */
const APPRIS = 'od.appris';
function appr() { try { return JSON.parse(localStorage.getItem(APPRIS) || '{}'); } catch { return {}; } }
function noterAppris(cle, v) { try { localStorage.setItem(APPRIS, JSON.stringify(ST.noter(appr(), cle, v))); } catch { /* pas de mémoire : rien n'est appris */ } }
/* une retouche sur un sous-titre posé automatiquement */
function retouche(c, k, v) {
  if (!c || c.auto !== 'st') return;
  if (k === 'size' && Number.isFinite(v)) noterAppris('stTaille', Math.round(v));
  else if (k === 'y' && Number.isFinite(v)) noterAppris('stY', Math.round(v));
  else if (k === 'anim' && v) noterAppris('stAnim', v);
  else if (k === 'txt') { const n = String(v || '').split(/\s+/).filter(Boolean).length; if (n >= 1 && n <= 8) noterAppris('stMots', n); }
}

/* ---------- sous-titres mot à mot calés sur la voix ---------- */
const sonsDe = () => S.clips.filter(c => (c.k === 'audio' || c.k === 'video') && c.m && (mBy(c.m) || {}).peaks).sort((a, z) => (a.tr === 'm') - (z.tr === 'm') || a.s - z.s);
function ouvrirSt() {
  const sons = sonsDe(); if (!sons.length) { msg('Pose d\'abord le son à suivre (voix ou musique) sur la timeline.'); return; }
  const sel = cBy(S.selId), o = appr();
  $('stSrc').innerHTML = sons.map(c => `<option value="${esc(c.id)}"${sel === c ? ' selected' : ''}>${esc((mBy(c.m) || {}).name || c.id)} · ${tcode(c.s)} → ${tcode(c.s + c.l)}</option>`).join('');
  $('stN').value = ST.appris(o, 'stMots', 3); $('stAnim').value = ST.appris(o, 'stAnim', 'mot') === 'karaoke' ? 'karaoke' : 'mot';
  const r = ST.resumeAppris(o); $('stAppris').textContent = r.length ? `Appris de tes retouches : ${r.join(', ')}.` : 'Rien d\'appris pour l\'instant : retouche les sous-titres posés, le monteur s\'en souviendra (après 3 retouches dans le même sens).';
  $('stDlg').hidden = false; $('stTxt').focus();
}
/* pose les sous-titres ; renvoie leur nombre */
function poserSt(texte, src, n, anim) {
  const m = src && mBy(src.m); if (!m || !m.peaks) return 0;
  const r = src.rate || 1, hop = .02, N = Math.max(1, Math.floor(src.l / hop)), env = new Float32Array(N);
  for (let k = 0; k < N; k++) env[k] = peakAt(m, (src.i || 0) + k * hop * r);
  const zones = ST.zonesVoix(env, hop).map(([a, b]) => [src.s + a, src.s + b]);
  const g = ST.grouper(ST.placerMots(texte, zones, src.s, src.s + src.l), n);
  if (!g.length) return 0;
  const o = appr(), taille = +ST.appris(o, 'stTaille', 70), y = +ST.appris(o, 'stY', S.ratio === '9:16' ? 72 : 80);
  snap();
  /* les sous-titres auto précédents sur ce passage sont remplacés */
  S.clips = S.clips.filter(c => !(c.auto === 'st' && c.s < src.s + src.l && c.s + c.l > src.s));
  for (const x of g) add({ k: 'text', tr: 't', s: fr(x.debut), l: fr(Math.max(.3, x.fin - x.debut)), txt: x.texte, hl: '', style: 'sous-titre', anim, size: taille, y, mots: x.mots, auto: 'st' });
  return g.length;
}
$('bSt').addEventListener('click', ouvrirSt);
$('stClose').addEventListener('click', () => { $('stDlg').hidden = true; });
$('stOubli').addEventListener('click', () => { try { localStorage.removeItem(APPRIS); } catch { } $('stAppris').textContent = 'Retouches oubliées : le monteur repart de ses réglages par défaut.'; });
$('stGo').addEventListener('click', () => {
  const t = $('stTxt').value.trim(); if (!t) { $('stTxt').focus(); return; }
  const n = poserSt(t, cBy($('stSrc').value), Math.max(1, Math.min(8, +$('stN').value || 3)), $('stAnim').value);
  $('stDlg').hidden = true; renderAll(); save();
  msg(n ? `${n} sous-titre${n > 1 ? 's' : ''} posé${n > 1 ? 's' : ''} sur la voix. Corrige-les si besoin : le monteur retient tes retouches.` : 'Aucun sous-titre posé (son illisible ?).');
});

/* ---------- prompt Gemini sur mesure : ton idée en français -> un prompt anglais long et précis, contrôlé ---------- */
$('prStyle').innerHTML = Object.entries(PR.STYLES).map(([k, x]) => `<option value="${k}">${esc(x.nom)}</option>`).join('') + '<option value="libre">Libre (Claude invente un style pour l\'idée)</option>';
const prMaj = () => { const v = $('prType').value === 'video'; $('prDuree').disabled = !v;
  $('prDureeNote').textContent = v ? 'Durée : avec ton abonnement Google AI Pro, l\'appli Gemini fait 10 s au plus (15 s avec Ultra, ou par l\'API) ; tu peux ensuite prolonger le clip de 10 s dans l\'appli.' : ''; };
$('prType').addEventListener('change', prMaj);
$('bPrompt').addEventListener('click', () => { prMaj(); $('prDlg').hidden = false; $('prIdee').focus(); });
$('prClose').addEventListener('click', () => { $('prDlg').hidden = true; });
$('prCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('prTxt').value); $('prInfo').textContent = 'Copié : colle-le dans Gemini.'; } catch { $('prTxt').select(); document.execCommand('copy'); } });
$('prGo').addEventListener('click', async () => {
  const idee = $('prIdee').value.trim(); if (!idee) { $('prIdee').focus(); return; }
  if (!NAT || !NAT.claude) { $('prInfo').textContent = 'Il faut la clé Claude (Réglages) pour écrire le prompt.'; $('prOut').hidden = false; return; }
  const type = $('prType').value, style = $('prStyle').value, duree = Math.max(3, Math.min(15, +$('prDuree').value || 8)), o = { idee, type, style, duree, dureeMax: Math.max(10, duree) };
  const opts = { dureeMax: o.dureeMax, styleLibre: style === 'libre' };
  $('prGo').disabled = true; $('prGo').textContent = 'Claude écrit…';
  try {
    let r = await NAT.claude({ schema: PR.PROMPT_SCHEMA, prompt: PR.demandePrompt(o) }); if (r.error) throw new Error(r.error);
    let pb = PR.verifierPrompt(r.plan.prompt, type, opts);
    if (type === 'video' && !pb.length && PR.dureePrompt(r.plan.prompt) !== duree) pb = [`durée ${PR.dureePrompt(r.plan.prompt)} s au lieu de ${duree} s`];
    /* une seule réécriture si le contrôle refuse */
    if (pb.length) { const r2 = await NAT.claude({ schema: PR.PROMPT_SCHEMA, prompt: PR.demandePrompt({ ...o, precedent: r.plan.prompt, problemes: pb }) }); if (!r2.error) { r = r2; pb = PR.verifierPrompt(r.plan.prompt, type, opts); } }
    $('prTxt').value = r.plan.prompt; $('prOut').hidden = false;
    $('prInfo').textContent = `${r.plan.explication} — ${r.plan.prompt.split(/\s+/).length} mots.${pb.length ? ` Attention, le contrôle signale encore : ${pb.join(' ; ')}.` : ' Contrôle automatique : bon.'}`;
  } catch (e) { $('prOut').hidden = false; $('prInfo').textContent = 'Échec : ' + (e.message || e); }
  finally { $('prGo').disabled = false; $('prGo').textContent = 'Écrire le prompt'; }
});

/* ---------- export en série : les N meilleurs passages de la musique, une vidéo chacun ---------- */
let serie = null;
function ouvrirSerie(c, m) {
  const sec = c.l * (c.rate || 1), dispo = ST.passages(m.beat, sec, 8).length;
  if (dispo < 2) { msg('Musique trop courte pour plusieurs passages de cette durée.'); return; }
  serie = { c, m }; $('serieN').max = dispo; $('serieN').value = Math.min(3, dispo);
  $('serieNote').textContent = `Une vidéo par passage fort de « ${m.name} » (${tcode(sec)} chacun, sans recouvrement, ${dispo} possibles). Les coupes sont recalées sur le beat de chaque passage, puis chaque vidéo est enregistrée dans le dossier des montages.`;
  $('serieDlg').hidden = false;
}
$('serieClose').addEventListener('click', () => { $('serieDlg').hidden = true; serie = null; });
$('serieGo').addEventListener('click', async () => {
  if (!serie) return; $('serieDlg').hidden = true;
  const { c, m } = serie; serie = null;
  const n = Math.max(2, Math.min(8, +$('serieN').value || 3)), ps = ST.passages(m.beat, c.l * (c.rate || 1), n), avant = JSON.stringify(S.clips), nom = S.name, faits = [];
  try {
    for (let k = 0; k < ps.length; k++) {
      S.clips = JSON.parse(avant); const cc = S.clips.find(x => x.id === c.id); cc.i = ps[k];
      calerBeat(true); renderAll();
      msg(`Série : vidéo ${k + 1} / ${ps.length} (passage à ${Math.floor(ps[k] / 60)} min ${String(Math.floor(ps[k] % 60)).padStart(2, '0')} s)…`);
      const r = await runExport(); if (!r) break;
      const name = `${nom.replace(/[\\/:*?"<>|]+/g, '').slice(0, 60) || 'montage'} - ${k + 1} (${Math.floor(ps[k] / 60)}m${String(Math.floor(ps[k] % 60)).padStart(2, '0')}s).${r.ext}`;
      if (NAT && NAT.saveExport) faits.push(await NAT.saveExport({ name, data: await r.blob.arrayBuffer() }));
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = name; a.click(); faits.push(name); }
    }
  } finally { S.clips = JSON.parse(avant); renderAll(); }
  msg(faits.length ? `Série : ${faits.length} vidéo${faits.length > 1 ? 's' : ''} enregistrée${faits.length > 1 ? 's' : ''}${NAT ? ' dans le dossier des montages' : ''}.` : 'Série annulée.');
});
$('bBeat').addEventListener('click', () => calerBeat());
$('bSplit').addEventListener('click', split); $('bDel').addEventListener('click', () => del(false));
$('play').addEventListener('click', () => setPlay(!S.playing));
$('tStart').addEventListener('click', () => seek(0)); $('tEnd').addEventListener('click', () => seek(dur()));
$('tPrev').addEventListener('click', () => seek(S.t - 1 / FPS)); $('tNext').addEventListener('click', () => seek(S.t + 1 / FPS));
const setTool = v => { S.tool = v; $('toolSel').setAttribute('aria-pressed', v === 'sel'); $('toolBlade').setAttribute('aria-pressed', v === 'blade'); tli.classList.toggle('blade', v === 'blade'); };
$('toolSel').addEventListener('click', () => setTool('sel')); $('toolBlade').addEventListener('click', () => setTool('blade'));
$('snapT').addEventListener('click', () => { S.snapOn = !S.snapOn; $('snapT').setAttribute('aria-pressed', S.snapOn); });
$('safe').addEventListener('click', () => { S.safeOn = !S.safeOn; $('safe').setAttribute('aria-pressed', S.safeOn); frame(); });
const zoomTo = v => { const s = $('tls'), anchor = S.t; S.pps = clamp(v, 10, 320); $('zoom').value = S.pps; renderTL(); s.scrollLeft = anchor * S.pps - s.clientWidth / 2; };
$('zoom').addEventListener('input', e => zoomTo(+e.target.value)); $('zOut').addEventListener('click', () => zoomTo(S.pps / 1.4)); $('zIn').addEventListener('click', () => zoomTo(S.pps * 1.4));
document.querySelectorAll('.nle .seg[aria-label=Format] button').forEach(b => b.addEventListener('click', () => { S.ratio = b.dataset.r; setRatio(); save(); }));
function setRatio() { document.querySelectorAll('.nle .seg[aria-label=Format] button').forEach(x => x.setAttribute('aria-pressed', x.dataset.r === S.ratio)); const q = S.pq || 1, [W0, H0] = DIM(S.ratio); cv.width = W0 * q; cv.height = H0 * q; renderIns(); frame(); }
S.pq = +(OD().store.get('od-pq', 1)) || 1;
document.querySelectorAll('[data-q]').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.q === S.pq); b.addEventListener('click', () => { S.pq = +b.dataset.q; OD().store.set('od-pq', S.pq); document.querySelectorAll('[data-q]').forEach(x => x.setAttribute('aria-pressed', x === b)); setRatio(); }); });
$('pName').addEventListener('input', e => { S.name = e.target.value || 'Montage sans titre'; save(); });
$('pName').addEventListener('change', () => renderAll());
let edActive = false; $('ed').addEventListener('pointerdown', () => edActive = true); document.addEventListener('pointerdown', e => { if (!e.composedPath().includes($('ed'))) edActive = false; });
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 's' && (edActive || NAT)) { e.preventDefault(); saveProject(); return; }
  if (mod && k === 'o' && NAT) { e.preventDefault(); openProject(); return; }
  if (!edActive || S.exporting || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range') return;
  if (k === ' ') { e.preventDefault(); setPlay(!S.playing); } else if (mod && k === 'z') { e.preventDefault(); hist(e.shiftKey ? redo : undo); } else if (mod && k === 'y') { e.preventDefault(); hist(redo); } else if (mod && k === 'd') { e.preventDefault(); dup(); }
  else if (mod) return; else if (k === 's') split(); else if (k === 'b') calerBeat(); else if (k === 't') ouvrirSt(); else if (k === 'c') setTool('blade'); else if (k === 'v') setTool('sel'); else if (k === 'n') $('snapT').click();
  else if (k === 'k') { const c = cBy(S.selId); if (!c || !animOf(c).length) return; if (S.t < c.s || S.t > c.s + c.l) { msg('Place le curseur sur le clip pour poser une image clé.'); return; } snap(); const ps = animOf(c).map(a => a[0]).filter(p => p === 'x' || p === 'y'); (ps.length ? ps : [animOf(c)[0][0]]).forEach(p => toggleKey(c, p)); renderClips(); renderIns(); frame(); save(); }
  else if (k === 'j' || k === 'l') { const c = cBy(S.selId); if (c) jumpKey(c, k === 'l' ? 1 : -1); }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(e.shiftKey); } else if (k === 'arrowright') { e.preventDefault(); seek(S.t + (e.shiftKey ? 1 : 1 / FPS)); } else if (k === 'arrowleft') { e.preventDefault(); seek(S.t - (e.shiftKey ? 1 : 1 / FPS)); }
  else if (k === 'home') seek(0); else if (k === 'end') seek(dur()); else if (k === '+' || k === '=') zoomTo(S.pps * 1.4); else if (k === '-') zoomTo(S.pps / 1.4);
});
if (!G.OK) msg('La 3D et les effets ont besoin de WebGL 2 : ils ne s\'afficheront pas ici.');

/* ---------- export ---------- */
let downloads = null, outBlob = null, outExt = 'mp4';
const fileName = () => `${S.name.replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'montage'}.${outExt}`;
async function runExport(opts = {}) {
  if (!S.clips.length) { msg('La timeline est vide.'); return null; }
  if (S.clips.some(c => c.m && !mBy(c.m))) { msg('Un clip pointe vers un fichier manquant : réimporte-le (même nom).'); return null; }
  if (S.playing) setPlay(false);
  const keep = S.selId; S.selId = null; S.exporting = { cancel: false }; $('rend').hidden = false; $('rendPc').textContent = '0 %'; $('rendBar').style.width = '0';
  try {
    const r = await exportVideo({ snaps: opts.snaps || [], imagesSeules: !!opts.imagesSeules, onProgress: (p, st) => { $('rendPc').textContent = Math.round(p * 100) + ' %'; $('rendBar').style.width = p * 100 + '%'; $('rendSt').textContent = st; }, isCancelled: () => S.exporting.cancel });
    if (!r) { msg('Rendu annulé.'); return null; }
    if (!r.blob) return r; /* images clés seules (atelier) : pas de fichier */
    outBlob = r.blob; outExt = r.ext; REC.use(S.clips, label).then(renderRecent); return r;
  } catch (err) { console.error(err); msg(err.message === 'codec' ? 'Ce poste ne sait encoder ni H.264 ni VP9.' : 'Le rendu a échoué : ' + (err.message || err)); return null; }
  finally { S.exporting = null; $('rend').hidden = true; S.selId = keep; frame(); }
}
$('bExport').addEventListener('click', async () => {
  const r = await runExport(); if (!r) return;
  $('dlgV').src = URL.createObjectURL(outBlob);
  $('dlgT').textContent = `${r.ext.toUpperCase()} · ${r.codec.toUpperCase()} · ${r.w} × ${r.h} · 30 i/s · ${tcode(r.D)} · ${(outBlob.size / 1048576).toFixed(1).replace('.', ',')} Mo`;
  $('dlgSave').hidden = false; $('dlg').hidden = false;
});
$('rendStop').addEventListener('click', () => { if (S.exporting) S.exporting.cancel = true; });
$('dlgClose').addEventListener('click', () => $('dlg').hidden = true);
$('dlgSave').addEventListener('click', async () => {
  if (!outBlob) return;
  try {
    if (NAT) { const p = await NAT.saveFile({ name: fileName(), data: await outBlob.arrayBuffer() }); $('dlgT').textContent = p ? `Enregistré : ${p}` : 'Enregistrement annulé.'; return; }
    if (downloads) { await downloads.save({ filename: fileName(), data: outBlob }); $('dlgT').textContent = 'Fichier enregistré.'; return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(outBlob); a.download = fileName(); a.click();
  } catch (err) { $('dlgT').textContent = err && err.code === 'declined' ? 'Enregistrement refusé.' : 'Impossible d\'enregistrer ici (' + (err && (err.code || err.message) || 'erreur') + ').'; }
});
$('dlgAdd').addEventListener('click', () => { const where = OD().attach(S.name, S.slotIx); S.slotIx = null; $('dlgT').textContent = where ? `Ajouté à la conduite : ${where}.` : 'Plus de créneau à préparer pour l\'instant.'; });

/* ---------- projet ---------- */
async function restore(p, files) {
  S.clips = p.clips || []; S.name = p.name || S.name; S.ratio = p.ratio || S.ratio; S.uid = Math.max(p.uid || 1, 1 + Math.max(0, ...S.clips.map(c => +String(c.id).slice(1) || 0)));
  S.media = S.media.filter(m => m.demo); pendingByName.clear();
  for (const d of p.media || []) {
    const f = files && files[d.id];
    if (f) await importFile(new File([f], d.name), hooks, { path: d.path, id: d.id });
    else pendingByName.set(d.name, d.id);
  }
  clearHist(); S.selId = null; setRatio(); renderBin(); renderAll();
  if (pendingByName.size) msg(`Fichiers à réimporter (même nom) : ${[...pendingByName.keys()].join(', ')}.`);
}
async function saveProject() {
  const j = JSON.stringify(projectJSON(), null, 1);
  if (NAT) { const p = await NAT.saveProject({ name: S.name, json: j }); if (p) msg(`Projet enregistré : ${p}`); return; }
  const b = new Blob([j], { type: 'application/json' }), name = `${S.name.replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'montage'}.omnis`;
  if (downloads) { try { await downloads.save({ filename: name, data: b }); msg('Projet enregistré.'); } catch (e) { msg('Enregistrement refusé.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click();
}
async function openProject() {
  if (NAT) { const r = await NAT.openProject(); if (r) { await restore(JSON.parse(r.json), r.files); msg(`Projet ouvert : ${S.name}`); } return; }
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.omnis,application/json'; i.onchange = async () => { const f = i.files[0]; if (f) { await restore(JSON.parse(await f.text()), null); } }; i.click();
}
$('bOpen').addEventListener('click', openProject); $('bSave').addEventListener('click', saveProject);

/* ---------- Claude ---------- */
const STYLE_DEF = 'Charte ABRASION, comme les pubs RAW 2 déjà faites : fond noir #0D0D0D, blanc cassé #F4F4F0, orange #FF4D00 et alu, police pixel (Silkscreen) en majuscules pour les titres, police mono pour les lignes techniques. Ouverture en terminal (« > ABRASION // SPEC.NO RAW-02 », « > MOTEUR AUDIO ........ OK ») sur 2 à 4 s, puis le plugin arrive pile sur le drop. Ensuite une fiche par mesure, coupée sur les temps : un titre court en pixels (« 2 OSCILLATEURS WAVETABLE », « 23 INSTRUMENTS RÉELS », « FUSIONNE-LES. ») et une ligne de détail en mono. Effets façon TouchDesigner pilotés par la musique : glitch par tranches et aberration sur les coupes, pixels sur le drop, feedback léger. Référence ABRASION en haut à gauche (SPEC.NO, nom en pixels, badge « ÉDITION NOËL · -50% » en période de promo). Carton de fin de 3 à 4 s : nom du produit en pixels, accroche, offre en orange, bouton « DISPONIBLE SUR ABRASION » qui bat la mesure, abrasion.onirique.store, tampon orange qui s\'écrase (-50% pour RAW 2, GRATUIT pour RAW). Neige en pixels pendant la promo de Noël.';
$('aiStyle').value = OD().store.get('od-style2', STYLE_DEF); $('aiStyle').addEventListener('change', e => OD().store.set('od-style2', e.target.value));
function aiLabel() {
  const e = AI.engine(); $('aiGo').innerHTML = icon('spark') + (e === 'auto' ? 'Monter automatiquement' : 'Monter la vidéo avec Claude'); $('refBtn').hidden = e === 'auto';
  if (e === 'native' && NAT && !aiLabel.checked) { aiLabel.checked = true; NAT.getSettings().then(s => { aiLabel.noKey = !s.hasKey; aiLabel.checked = false; aiLabel.done = true; aiLabelTxt(); }); }
  aiLabelTxt();
}
function aiLabelTxt() {
  const e = AI.engine();
  $('engine').textContent = e === 'native' ? (aiLabel.noKey ? 'Claude · clé à ajouter' : 'Claude · application') : e === 'sample' ? 'Claude · artefact' : 'Sans Claude'; $('engine').classList.toggle('on', e !== 'auto' && !(e === 'native' && aiLabel.noKey));
}
function fillAi() { const ms = OD().models(), v = $('aiTpl').value, p = $('aiProd').value; $('aiProd').innerHTML = OD().PROD.map(x => `<option value="${x.id}">${esc(x.n)}</option>`).join(''); $('aiTpl').innerHTML = ms.length ? ms.map(m => `<option value="${m.id}">${esc(OD().mName(m))}</option>`).join('') : '<option value="">Aucun modèle gagnant</option>'; $('aiProd').value = p || 'raw2'; if (v && ms.some(m => m.id === v)) $('aiTpl').value = v; }
function renderAiRush() {
  const vs = S.media.filter(m => m.type === 'video' || m.type === 'audio'), prev = new Set([...document.querySelectorAll('#aiRush input:checked')].map(x => x.value));
  $('aiRush').innerHTML = vs.length ? vs.map(m => `<label><input type="checkbox" value="${m.id}"${prev.size ? (prev.has(m.id) ? ' checked' : '') : (m.type === 'video' ? ' checked' : '')}>${icon(m.type === 'audio' ? 'music' : 'film')}<span>${esc(m.name)}${m.type === 'audio' ? ' (musique)' : ''}</span></label>`).join('') : '<span style="color:var(--mu)">Importe d\'abord ta capture brute dans Médias.</span>';
}
const STEPS = ['Analyse des images', 'Analyse du son', 'Montage par Claude', 'Placement sur la timeline'];
const steps = on => { $('aiSt').innerHTML = `<ol>${STEPS.map((s, i) => `<li class="${i < on ? 'ok' : i === on ? 'on' : ''}">${s}</li>`).join('')}</ol>`; };
/* modèles demandés par Claude : un récent (clé), un modèle du projet, ou une recherche dans la bibliothèque en ligne */
async function resolveModels(plan) {
  for (const x of plan.elements || []) {
    if (x.type !== 'modele3d') continue;
    if (x.modele && S.media.some(m => m.id === x.modele && m.type === 'model')) continue;
    const e = x.modele && REC.byKey(x.modele); if (e) { const m = await recentMedia(e); if (m) { x.modele = m.id; continue; } }
    if (x.recherche) { try { const a = await PH.best(x.recherche); if (a) { msg(`Claude va chercher un modèle 3D gratuit : ${a.name}…`); const r = await PH.fetchModel(a.id); const m = await doImport(r.file, null, r.src); if (m) { x.modele = m.id; continue; } } } catch (err) { console.warn('Poly Haven', err); } }
    x.type = '';
  }
}
async function montage({ rush, music, p, mo, D, note, style, hab }) {
  let plan = null, why = '';
  if (AI.engine() !== 'auto') {
    try { plan = await AI.askClaude({ rush, p, mo, D, style: style || $('aiStyle').value, note, steps }); }
    catch (err) { why = err.code === 'no_key' ? 'Aucune clé API : ouvre les Réglages (roue dentée). ' : err.code === 'rate_limited' ? 'Trop de demandes, réessaie dans une minute. ' : err.code === 'refusal' ? 'Claude a refusé ce montage. ' : `Claude n'a pas pu monter (${err.message}). `; }
  }
  if (!plan) { steps(1); plan = AI.autoPlan(rush[0], p, mo, D, hab); plan.explication = why + plan.explication; }
  await resolveModels(plan);
  steps(3); const T = AI.build(plan, rush, music, p, applyPreset); steps(4);
  REC.use(S.clips, label).then(renderRecent);
  renderAll(); save(); ph(); msg(`${S.clips.filter(c => c.tr === 'v').length} plans, ${S.clips.filter(c => c.tr === 't').length} textes, ${S.clips.filter(c => c.tr === 'd').length} calques 3D, ${tcode(T)}.`);
  $('aiSt').insertAdjacentHTML('beforeend', `<p>${esc(plan.explication || 'Montage placé. Ajuste librement dans la timeline.')}</p>`);
  return plan;
}
$('aiOpen').addEventListener('click', () => { tab('pAi'); $('aiGo').focus(); });
$('aiGo').addEventListener('click', async () => {
  const ids = [...document.querySelectorAll('#aiRush input:checked')].map(x => x.value), rush = ids.map(mBy).filter(m => m && m.type === 'video'), music = ids.map(mBy).find(m => m && m.type === 'audio');
  if (!rush.length) { tab('pMedia'); msg('Importe ta capture brute, puis relance le montage.'); return; }
  const ms = OD().models(), mo = ms.find(x => x.id === $('aiTpl').value) || ms[0];
  $('aiGo').disabled = true; try { await montage({ rush, music, p: OD().prodBy($('aiProd').value), mo, D: +$('aiDur').value, note: $('aiNote').value.trim() }); } finally { $('aiGo').disabled = false; }
});
$('refBtn').addEventListener('click', () => $('refFile').click());
$('refFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('aiSt').textContent = 'Claude étudie le style de cette pub…'; try { $('aiStyle').value = await AI.learnStyle(f); OD().store.set('od-style', $('aiStyle').value); $('aiSt').textContent = 'Style appris : il servira aux prochains montages.'; } catch (err) { $('aiSt').textContent = 'Impossible d\'étudier cette vidéo ici.'; } });

/* ---------- application Windows : réglages, trois chaînes YouTube, dossier surveillé ---------- */
const ACCN = { abrasion: 'ABRASION', omnis: 'OMNIS', perso: 'Perso' };
let yt = null, tt = null; const ytOn = k => !!(yt && yt.accounts && yt.accounts[k]), ttOn = k => !!(tt && tt.accounts && tt.accounts[k]);
/* OMNIS fait ses vidéos ; Claude les relit, les corrige, les monte et les publie (src/omnis.js) */
const OM = makeOmnis({ NAT, OD, msg, doImport, runExport, setRatio, renderAll, save, REC, recentMedia, ytOn, ttOn, ytAuto: () => !!(yt && yt.auto), ttAuto: () => !!(tt && tt.auto), ttCfg: () => tt });
const ytMeta = (acc, p) => { p = p || OD().prodBy($('aiProd').value); const syn = p.type !== 'effet', offre = [p.prix, (p.offre || '').replace(/\n/g, ' ').toLowerCase(), p.remise].filter(Boolean).join(' · ');
  const intro = acc === 'omnis' ? `Omnis te présente ${p.n}, de ${p.marque || 'ABRASION'} : ${p.d}.` : `${p.n} par ${p.marque || 'ABRASION'} : ${p.d}.`;
  return { title: S.name.slice(0, 95) + (S.ratio !== '16:9' && !/#shorts/i.test(S.name) ? ' #shorts' : ''),
    description: `${intro}${offre ? `\n${offre.charAt(0).toUpperCase() + offre.slice(1)}.` : ''}\n\n${p.site ? 'https://' + p.site : ''}\n\n#${p.n.replace(/\s+/g, '')} #${(p.marque || 'abrasion').toLowerCase()}${acc === 'omnis' ? ' #omnis' : ''} ${syn ? '#synthé #vst3 #wavetable #beatmaking' : '#plugin #vst3 #sounddesign'} #productionmusicale`,
    tags: [p.n, p.marque || 'ABRASION', ...(acc === 'omnis' ? ['Omnis'] : []), ...(syn ? ['synthé', 'synthétiseur', 'VST3', 'wavetable', 'beatmaking', '808'] : ['plugin effet', 'VST3', 'sound design']), ...(p.prix === 'Gratuit' ? ['VST gratuit', 'synthé gratuit'] : []), 'production musicale'], mime: outExt === 'mp4' ? 'video/mp4' : 'video/webm' }; };
async function publishYT(blob, publishAt, acc, p) {
  const r = await NAT.ytUpload({ ...ytMeta(acc, p), acc, data: await blob.arrayBuffer(), publishAt });
  if (r.error) throw Object.assign(new Error(r.error), { code: r.code }); return r.ok;
}
const ytBtn = async () => { if (!NAT) return; const s = await NAT.getSettings(); yt = s.yt; tt = s.tt; const any = Object.values(yt.accounts || {}).some(Boolean);
  $('dlgYt').hidden = !any; $('ytBox').hidden = !any; $('visBox').hidden = !ytOn('perso');
  $('ytAcc').innerHTML = Object.keys(ACCN).filter(ytOn).map(k => `<option value="${k}">${ACCN[k]} · ${esc(yt.accounts[k].title)}</option>`).join('');
  $('dlgAcc').innerHTML = $('ytAcc').innerHTML; $('dlgAcc').hidden = !any;
  Object.keys(ACCN).forEach(k => OD().setConn(k, ytOn(k) ? `YouTube connecté : ${yt.accounts[k].title}.` : 'YouTube : pas encore connecté (Réglages, roue dentée).'));
  OD().ahead = s.ahead; };
if (NAT) {
  const ytStatus = y => Object.keys(ACCN).forEach(k => { const c = y.accounts && y.accounts[k], b = document.querySelector(`[data-ytc="${k}"]`); document.querySelector(`[data-yts="${k}"]`).textContent = c ? `Connectée : ${c.title}` : y.clientId ? 'Pas encore connectée.' : ''; b.textContent = c ? 'Déconnecter' : 'Connecter'; b.dataset.on = c ? '1' : ''; });
  const openSet = async () => { const s = await NAT.getSettings(); $('setKey').value = ''; $('setKeySt').textContent = s.hasKey ? `Clé enregistrée (${s.keySource}).` : 'Aucune clé : colle ta clé API Claude (console.anthropic.com).'; $('setWatch').value = s.watch || ''; $('setAuto').checked = !!s.auto;
    $('ytId').value = s.yt.clientId; $('ytSecret').value = ''; $('ytPriv').value = s.yt.privacy; $('ytAuto').checked = s.yt.auto; $('ttKey').value = s.tt.clientKey || ''; $('ttSecret').value = ''; $('ttAuto').checked = !!s.tt.auto; $('ttMode').value = s.tt.mode; $('ttPriv').value = s.tt.privacy; ttStatus(s.tt); $('setPrep').checked = s.prep; $('setAhead').value = s.ahead; $('setLogin').checked = s.login; ytStatus(s.yt);
    if ($('setModele')) { $('setModele').value = s.modele || 'claude-opus-5-5'; $('setApps').value = ((s.tournage || {}).apps || []).join(', '); $('setMidi').value = (s.tournage || {}).midi || ''; const c = s.cout; if (c) $('setCout').textContent = `Ce mois-ci : environ ${c.usd.toFixed(2)} $ pour ${c.appels} appel${c.appels > 1 ? 's' : ''} à Claude${c.recherches ? ` et ${c.recherches} recherche${c.recherches > 1 ? 's' : ''} web (facturées en plus)` : ''}. L'API se paie à l'usage, à part de l'abonnement Claude Pro ou Max.`; }
    if ($('pexKey')) { $('pexKey').value = ''; $('pexEff').checked = false; $('pexSt').textContent = s.internet && s.internet.hasPexels ? 'Clé Pexels enregistrée (chiffrée) : photos et vidéos en plus.' : 'Sans clé Pexels : images CC0 et domaine public seulement (Openverse), pas de vidéos.'; }
    if ($('gemKey') && s.gemini) { const g = s.gemini; $('gemKey').value = ''; $('gemKeySt').textContent = g.hasKey ? `Clé Gemini enregistrée (${g.keySource}).` : 'Aucune clé Gemini : les vidéos d\'OMNIS se font sans images générées.'; $('gemOn').checked = g.on; $('gemPar').value = g.parVideo; $('gemBudget').value = g.budget; $('gemModele').value = g.modele || 'auto';
      const c = g.cout; $('gemCout').textContent = `Ce mois-ci : environ ${(c.usd || 0).toFixed(2)} $ pour ${c.images || 0} image${(c.images || 0) > 1 ? 's' : ''} (estimation ; le vrai montant est sur la console Google Cloud).`; }
    if ($('setFeux')) $('setFeux').checked = s.validation !== false;
    if ($('veoOn') && s.veo) { const v = s.veo, w = v.vivant, age = w ? Math.round((Date.now() / 1000 - w.le) / 60) : null; $('veoOn').checked = v.on; $('veoMode').value = v.mode; $('veoPar').value = v.parVideo; $('veoAttente').value = v.attenteH; $('veoQualite').value = v.qualite; $('veoBudget').value = v.budget;
      $('veoSt').textContent = `${!w ? 'Programme Chrome jamais vu' : age > 15 ? `Programme Chrome arrêté (vu il y a ${age} min)` : `Programme Chrome actif${w.connecte === false ? ', mais pas connecté à Gemini' : ''}${Number.isFinite(w.restants) ? `, ${w.restants} clip(s) encore aujourd'hui` : ''}`}. API ce mois-ci : environ ${(v.cout.usd || 0).toFixed(2)} $ pour ${v.cout.clips || 0} clip(s).`; }
    $('setDlg').hidden = false; telAffiche(); };
  /* appli téléphone : réglages, code d'appairage, téléphones reliés */
  async function telAffiche() {
    if (!$('telOn') || !NAT.telEtat) return; const e = await NAT.telEtat();
    $('telOn').checked = e.on; $('telPort').value = e.port; $('telDelai').value = e.delaiMin;
    const ts = e.adresses.filter(a => a.tailscale), lan = e.adresses.filter(a => !a.tailscale);
    $('telSt').textContent = !e.on ? 'Coupée.' : !e.enMarche ? `Le port ${e.port} est déjà pris : choisis-en un autre.` : `En marche. Chez toi : ${lan.map(a => a.url).join(' ou ') || '(pas de réseau)'}. De partout : ${ts.length ? ts.map(a => a.url).join(', ') : 'installe Tailscale sur ce PC et ton téléphone'}.`;
    $('telTels').replaceChildren(...e.telephones.map(t => { const li = document.createElement('li'), b = document.createElement('button'); li.textContent = `${t.nom} (relié le ${new Date(t.cree).toLocaleDateString('fr-FR')}${t.vu ? `, vu ${new Date(t.vu).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}) `;
      b.className = 'nb'; b.type = 'button'; b.textContent = 'Retirer'; b.addEventListener('click', async () => { await NAT.telRetirer(t.id); telAffiche(); }); li.append(b); return li; }));
  }
  if ($('telApp')) {
    $('telApp').addEventListener('click', async () => { const r = await NAT.telReglages({ on: $('telOn').checked, port: +$('telPort').value, delaiMin: +$('telDelai').value }); if (r.error) msg(r.error); telAffiche(); });
    $('telCodeB').addEventListener('click', async () => { const r = await NAT.telCode(); $('telSt').textContent = r.error ? r.error : `Code pour ton téléphone : ${r.ok.split('').join(' ')} (valable 10 min). Ouvre l'adresse ci-dessus sur le téléphone et tape-le.`; });
  }
  /* depuis le téléphone : une vidéo postée à la main, ou ses chiffres TikTok */
  if (NAT.onTelephone) NAT.onTelephone(async a => {
    const s = OD().slot(a.slot); if (!s) return;
    if (a.action === 'poste') { OD().setSlot(a.slot, { st: 'done', poste: { le: Date.now(), url: a.url || null, par: 'telephone' }, ...(a.url ? { url: a.url } : {}) });
      if (s.prop) await OM.telephonePoste(s.prop, a.url, s.at).catch(e => console.warn(e)); msg(`« ${s.t} » postée depuis ton téléphone.`); }
    if (a.action === 'chiffres') { OD().setSlot(a.slot, { chiffres: { vues: a.vues, regardeS: a.regardeS, pctEntier: a.pctEntier, le: Date.now() } });
      if (s.prop) await OM.telephoneChiffres(s.prop, a).catch(e => console.warn(e)); msg(`Chiffres de « ${s.t} » reçus du téléphone.`); }
  });
  const setVals = () => ({ internet: $('pexKey') ? { pexels: $('pexKey').value.trim() || undefined, effacer: $('pexEff').checked || undefined } : undefined, validation: $('setFeux') ? $('setFeux').checked : undefined, veo: $('veoOn') ? { on: $('veoOn').checked, mode: $('veoMode').value, parVideo: +$('veoPar').value || 1, attenteH: +$('veoAttente').value || 6, qualite: $('veoQualite').value, budget: $('veoBudget').value === '' ? undefined : +$('veoBudget').value } : undefined, gemini: $('gemKey') ? { key: $('gemKey').value.trim() || undefined, on: $('gemOn').checked, parVideo: +$('gemPar').value || 4, budget: $('gemBudget').value === '' ? undefined : +$('gemBudget').value, modele: $('gemModele').value.trim() || 'auto' } : undefined, modele: $('setModele') ? $('setModele').value : undefined, tournage: $('setApps') ? { apps: $('setApps').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 30), midi: $('setMidi').value.trim().slice(0, 60) } : undefined, key: $('setKey').value.trim() || undefined, watch: $('setWatch').value || null, auto: $('setAuto').checked, prep: $('setPrep').checked, ahead: +$('setAhead').value || 2, login: $('setLogin').checked, yt: { clientId: $('ytId').value.trim(), secret: $('ytSecret').value.trim() || undefined, privacy: $('ytPriv').value, auto: $('ytAuto').checked }, tt: { clientKey: $('ttKey').value.trim(), secret: $('ttSecret').value.trim() || undefined, auto: $('ttAuto').checked, mode: $('ttMode').value, privacy: $('ttPriv').value } });
  const ttStatus = t => document.querySelectorAll('[data-ttc]').forEach(b => { const k = b.dataset.ttc, c = t.accounts && t.accounts[k]; document.querySelector(`[data-tts="${k}"]`).textContent = c ? `Connecté : ${c.title}` : t.clientKey ? 'Pas encore connecté.' : ''; b.textContent = c ? 'Déconnecter' : 'Connecter'; b.dataset.on = c ? '1' : ''; });
  document.querySelectorAll('[data-ttc]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.ttc; b.disabled = true;
    try {
      if (b.dataset.on) await NAT.ttDisconnect(k);
      else { await NAT.setSettings(setVals()); msg('Connexion TikTok : valide dans le navigateur qui vient de s\'ouvrir…'); const r = await NAT.ttConnect(k); if (r.error) throw new Error(r.error); msg(`TikTok connecté : ${(r.ok && r.ok.title) || 'compte OMNIS'}.`); }
      const s = await NAT.getSettings(); tt = s.tt; ttStatus(s.tt);
    } catch (e) { msg(`TikTok : ${e.message || e}`); } finally { b.disabled = false; }
  }));
  document.querySelectorAll('[data-ytc]').forEach(b => b.addEventListener('click', async () => {
    const k = b.dataset.ytc, st = document.querySelector(`[data-yts="${k}"]`);
    if (b.dataset.on) await NAT.ytDisconnect(k); else { await NAT.setSettings(setVals()); st.textContent = 'Valide la connexion dans ton navigateur, avec la chaîne de ce compte…'; const r = await NAT.ytConnect(k); if (r.error) { st.textContent = 'Échec : ' + r.error; return; } }
    ytStatus((await NAT.getSettings()).yt); ytBtn();
  }));
  $('bSet').addEventListener('click', openSet);
  $('setPick').addEventListener('click', async () => { const d = await NAT.pickFolder(); if (d) $('setWatch').value = d; });
  $('setClose').addEventListener('click', () => $('setDlg').hidden = true);
  $('setOk').addEventListener('click', async () => { try { await NAT.setSettings(setVals()); } catch (e) { $('setKeySt').textContent = e.message; return; } $('setDlg').hidden = true; aiLabel.checked = false; aiLabel(); ytBtn(); msg('Réglages enregistrés.'); });
  NAT.onMenu && NAT.onMenu(a => ({ open: openProject, save: saveProject, export: () => $('bExport').click(), settings: openSet, undo: () => hist(undo), redo: () => hist(redo) })[a]?.());
  ytBtn();
  $('dlgYt').addEventListener('click', async () => { if (!outBlob) return; const acc = $('dlgAcc').value || 'abrasion', sl = S.slotIx && OD().slot(S.slotIx); $('dlgYt').disabled = true; $('dlgT').textContent = `Envoi sur la chaîne ${ACCN[acc]}…`;
    try { const v = await publishYT(outBlob, null, acc, sl && sl.p ? OD().prodBy(sl.p) : null); $('dlgT').innerHTML = `Envoyée sur ${ACCN[acc]} (${yt.privacy === 'public' ? 'publique' : yt.privacy === 'unlisted' ? 'non répertoriée' : 'privée'}) : <a href="${v.url}" target="_blank" rel="noopener">${v.url}</a>`; } catch (e) { $('dlgT').textContent = 'YouTube : ' + e.message; } finally { $('dlgYt').disabled = false; } });
  /* commentaires réels, compte par compte : OMNIS (son cerveau local) trie et rédige dans la voix du compte */
  /* Réponses aux commentaires : courtes, variées, dans la voix du compte. OMNIS est un personnage à part : il chambre,
     raconte, donne des techs (LoL, logiciels), mais seulement ce qu'il sait vraiment, et jamais au-delà des lignes rouges. */
  const CH = OM.chaine;
  const VOICE = {
    abrasion: 'Tu réponds au nom d\'ABRASION, la petite marque qui fait les plugins. Tu es la personne derrière la marque, pas un service client : direct, chaleureux, précis, un peu complice avec les beatmakers.',
    omnis: `Tu es OMNIS, une IA chromée qui vit dans le PC de son créateur (un gamer et beatmaker) et qui tient SA propre chaîne : ${CH.promesse}
Ta personnalité : ${CH.ton}
Tu peux chambrer gentiment (sur le jeu, le main, le rang, le PC, la mauvaise foi : jamais sur la personne), raconter en une phrase une petite histoire de ta vie dans le PC (fiction, jamais de vraie info sur ton créateur), donner une tech LoL ou un raccourci de logiciel si tu en es SÛR. Si on te provoque, tu réponds avec un calme pince-sans-rire, jamais d'insulte. Si on te demande si tu es une IA : oui, assumé.
Lignes rouges, sans exception :
${CH.lignes_rouges.map(x => '- ' + x).join('\n')}`,
    perso: 'Tu réponds à la place du créateur lui-même, sur sa chaîne perso : à la première personne, simple, naturel, comme un mec qui répond depuis son téléphone.'
  };
  const HUMAN = `Écris comme une vraie personne qui répond depuis son téléphone, pas comme une marque :
- souvent une seule phrase, parfois quelques mots ; deux phrases au plus. Tutoie.
- rebondis sur un mot ou un détail précis du commentaire, pour montrer que tu l'as lu.
- français parlé (« t'as », « y'a », « grave »), mais lisible ; pas de point d'exclamation partout ; zéro ou un emoji, jamais de hashtag ni de signature.
- interdit : « Merci pour ton commentaire », « Merci pour ton soutien », « N'hésite pas », « Super question », « Ravi que », « Bonne journée », « Absolument », « Je comprends », « Content que ça te plaise », « 🙏 ».
- ne commence pas comme les réponses précédentes (liste plus bas) : varie l'attaque et la longueur.
- question dont tu n'es pas sûr : ne l'invente pas, dis franchement que tu vérifies (ou, pour OMNIS, que ça mérite une vidéo).
- spam, arnaque, lien douteux : réponse vide.
- réponds dans la langue du commentaire.`;
  const ROBOT = /merci (beaucoup )?(pour|de) (ton|votre) (commentaire|soutien|retour|message)|n'h[ée]sitez? pas|super question|bonne question|ravie? que|bonne (journ[ée]e|soir[ée]e)|absolument|je comprends|content que [çc]a te plaise|en tant qu'(ia|intelligence)|#\w/i;
  const facts = acc => acc === 'omnis' ? '' : `Faits sur les plugins, n'invente rien d'autre : ${OD().PROD.map(p => `${p.n} : ${p.faits || p.d}${p.prix ? ' Prix : ' + p.prix + '.' : ''}`).join(' ')}\n`;
  const lastReplies = acc => (OD().store.get('od-ytlast', {})[acc] || []);
  const keepReply = (acc, t) => { const m = OD().store.get('od-ytlast', {}); m[acc] = [t, ...(m[acc] || [])].slice(0, 8); OD().store.set('od-ytlast', m); };
  /* Le brouillon est écrit par le cerveau local d'OMNIS (avant : Claude). OMNIS répond à sa prochaine courte séance,
     quand le PC est au repos : les demandes partent dans le pont et les réponses reviennent ici (voir suivreCerveau). */
  const EVITER = ['merci pour ton commentaire', 'merci pour ton soutien', 'merci de ton commentaire', 'merci pour ton retour', "n'hésite pas", "n'hesite pas", 'super question', 'bonne question', 'ravi que', 'ravie que', 'bonne journée', 'bonne soirée', 'absolument', 'je comprends', 'content que ça te plaise', "en tant qu'ia", "en tant qu'intelligence", '🙏'];
  const enAttente = () => OD().store.get('od-ytcerveau', {}), brouillons = () => OD().store.get('od-ytbrouillons', {});
  async function draft(acc, c) {
    /* tri sur place d'abord : haine, agression, « pousse au pire » et spam ne reçoivent pas de réponse (et ne nourrissent rien) */
    const k = classify(c.text);
    if (['agressif', 'pire', 'spam'].includes(k.type)) return { type: k.type === 'spam' ? 'spam' : 'troll', simple: false, reponse: '', idee_video: '', ignore: k.type };
    if (enAttente()[c.id]) return { attente: true };
    const vid = acc === 'omnis' && c.video ? await OM.videoOf(c.video).catch(() => null) : null;
    const ctx = vid ? `Ta vidéo sous laquelle on commente : « ${vid.titre} » (${vid.format}). Ce que tu y dis : ${vid.lignes.map(l => l.voix).join(' ')}\n` : '';
    const prev = lastReplies(acc);
    const prompt = `${VOICE[acc]}\n\n${HUMAN}\n\n${facts(acc)}${ctx}${OD().lessons(acc) ? 'Ce que tu sais déjà de ce public :\n' + OD().lessons(acc) + '\n' : ''}${prev.length ? `Tes dernières réponses (ne les imite pas) :\n${prev.map(x => '- ' + x).join('\n')}\n` : ''}
Classe le commentaire. « simple » = remerciement, compliment, petite vanne, ou question dont tu es certain de la réponse ; tout le reste (critique, question technique incertaine, sujet sensible) n'est pas simple. idee_video : ${acc === 'omnis' ? 'si le commentaire demande ou suggère une vidéo, le sujet en quelques mots (sinon vide)' : 'vide'}.
Réponds en JSON : {"type", "simple", "reponse", "idee_video"}.

Commentaire de ${c.author} : « ${c.text} »`;
    const r = await NAT.cerveauDemande({ tache: 'reponse', prompt, eviter: EVITER }); if (r.error) throw new Error(r.error);
    const m = enAttente(); m[c.id] = { id: r.ok, acc, c: { id: c.id, author: c.author, text: c.text }, sensible: k.type === 'sensible', le: Date.now() }; OD().store.set('od-ytcerveau', m);
    return { attente: true };
  }
  /* la réponse d'OMNIS est arrivée : mêmes garde-fous qu'avant, puis envoi direct si elle est simple et que tu l'as permis */
  async function recevoir(cid, w, sortie) {
    const p = { type: sortie.type || 'autre', simple: !!sortie.simple, reponse: String(sortie.reponse || '').trim(), idee_video: String(sortie.idee_video || '').trim() };
    if (p.reponse && ROBOT.test(p.reponse)) p.simple = false;
    if (p.reponse.length > 280 || w.sensible) p.simple = false; /* sujet sensible : jamais de réponse automatique */
    if (w.sensible) p.idee_video = '';
    if (w.acc === 'omnis' && p.idee_video && NAT.pontDemande) NAT.pontDemande(p.idee_video).catch(() => { });
    if (p.simple && p.reponse && $('autoRep').checked && await send(w.acc, w.c, p.reponse, null)) return;
    const b = brouillons(); b[cid] = { ...p, acc: w.acc, le: Date.now() }; OD().store.set('od-ytbrouillons', b);
    const sel = String(cid).replace(/[^\w-]/g, ''), ta = $('ytCms').querySelector(`[data-yc="${sel}"]`); if (ta && !ta.value.trim()) ta.value = p.reponse;
    const tg = $('ytCms').querySelector(`[data-ycg="${sel}"]`); if (tg) tg.textContent = p.type + (p.simple ? ' · simple' : '');
  }
  async function suivreCerveau() {
    const m = enAttente(); let change = false;
    for (const [cid, w] of Object.entries(m)) {
      const r = await NAT.cerveauLire(w.id); if (r.error) continue;
      if (!r.ok) { delete m[cid]; change = true; continue; }                       /* demande perdue (pont effacé) */
      if (r.ok.etat === 'attente') { if (Date.now() - w.le > 3 * 86400e3) { delete m[cid]; change = true; } continue; }
      delete m[cid]; change = true; OD().store.set('od-ytcerveau', m);
      if (r.ok.etat === 'fait') await recevoir(cid, w, r.ok.sortie); else msg(`OMNIS n'a pas pu rédiger la réponse à ${w.c.author} : ${r.ok.erreur}`);
    }
    if (change) OD().store.set('od-ytcerveau', m);
    for (const [vid, w] of Object.entries(visAttente())) {
      const r = await NAT.cerveauLire(w.id); if (r.error || (r.ok && r.ok.etat === 'attente')) continue;
      const va = visAttente(); delete va[vid]; OD().store.set('od-viscerveau', va);
      if (r.ok && r.ok.etat === 'fait') { const pr = visProps(); pr[vid] = r.ok.sortie; OD().store.set('od-visprops', pr); montrerVis(vid); }
      else if (r.ok) msg('OMNIS n\'a pas pu proposer de titre : ' + r.ok.erreur);
    }
  }
  setInterval(() => suivreCerveau().catch(e => console.warn('cerveau', e)), 60e3); setTimeout(() => suivreCerveau().catch(() => { }), 8000);
  const done = () => OD().store.get('od-ytdone', {});
  $('ytLoad').addEventListener('click', async () => {
    const acc = $('ytAcc').value; $('ytCms').innerHTML = '<p class="note">Chargement…</p>'; const r = await NAT.ytComments(acc); if (r.error) { $('ytCms').innerHTML = `<p class="note">${esc(r.error)}</p>`; return; }
    const dn = done(), list = r.ok.filter(c => !c.replies && !dn[c.id]); window.__ytc = { acc, list };
    const att = enAttente(), br = brouillons(), cid = c => esc(String(c.id).replace(/[^\w-]/g, ''));
    $('ytCms').innerHTML = list.length ? list.map((c, i) => `<div class="ytcm"><div class="who">${esc(c.author)} <small>· ${new Date(c.at).toLocaleString('fr-FR')}</small> <span class="tag" data-yk="${i}" data-ycg="${cid(c)}">${att[c.id] ? 'OMNIS rédige…' : br[c.id] ? esc(br[c.id].type + (br[c.id].simple ? ' · simple' : '')) : ''}</span></div><div>${esc(c.text)}</div><textarea rows="2" data-yi="${i}" data-yc="${cid(c)}" placeholder="Ta réponse">${br[c.id] ? esc(br[c.id].reponse) : ''}</textarea><div class="acts"><button class="sm" data-yd="${i}">Confier à OMNIS</button><button class="sm pri" data-ys="${i}">Envoyer</button></div></div>`).join('') + '<div class="acts"><button class="sm pri" id="ytAll">Tout confier à OMNIS</button></div><p class="note">OMNIS rédige avec son propre cerveau, à sa prochaine pause (PC au repos depuis quelques minutes). Ses brouillons arrivent ici ; avec « réponses simples automatiques », il envoie seul les plus simples.</p>' : '<p class="note">Aucun commentaire sans réponse.</p>';
  });
  const send = async (acc, c, text, btn) => { const r = await NAT.ytReply({ acc, parentId: c.id, text }); if (r.error) { msg('YouTube : ' + r.error); if (btn) btn.textContent = 'Échec'; return false; } const dn = done(); dn[c.id] = Date.now(); OD().store.set('od-ytdone', dn); const b = brouillons(); if (b[c.id]) { delete b[c.id]; OD().store.set('od-ytbrouillons', b); } keepReply(acc, text); if (btn) { btn.textContent = 'Envoyée'; btn.disabled = true; } return true; };
  $('ytCms').addEventListener('click', async e => {
    const { acc, list } = window.__ytc || {}; if (!list) return; const d = e.target.dataset.yd, sd = e.target.dataset.ys;
    const one = async i => { const c = list[i], tg = $('ytCms').querySelector(`[data-yk="${i}"]`);
      if (brouillons()[c.id]) return; /* déjà un brouillon d'OMNIS : à toi de l'envoyer ou de le retoucher */
      try { const r = await draft(acc, c); tg.textContent = r.ignore ? ({ agressif: 'agressif · ignoré', pire: 'pousse au pire · ignoré', spam: 'spam · ignoré' })[r.ignore] : 'OMNIS rédige…'; } catch (err) { msg('OMNIS : ' + err.message); } };
    if (e.target.id === 'ytAll') { e.target.disabled = true; for (let i = 0; i < list.length; i++) await one(i); e.target.textContent = 'Confié à OMNIS'; return; }
    if (d !== undefined) { e.target.disabled = true; await one(+d); e.target.disabled = false; }
    if (sd !== undefined) { const ta = $('ytCms').querySelector(`[data-yi="${sd}"]`); if (!ta.value.trim()) return; e.target.disabled = true; if (!await send(acc, list[+sd], ta.value.trim(), e.target)) e.target.disabled = false; }
  });
  /* visibilité du compte perso : OMNIS (son cerveau local) propose titre et tags, tu appliques sur YouTube */
  const visAttente = () => OD().store.get('od-viscerveau', {}), visProps = () => OD().store.get('od-visprops', {});
  function montrerVis(vid) {
    const vs = window.__vis || [], i = vs.findIndex(v => v.id === vid); if (i < 0) return;
    const out = $('visList').querySelector(`[data-vp="${i}"]`), p = visProps()[vid]; if (!out) return;
    if (p) { vs[i].prop = p; out.innerHTML = `<b>${esc(p.titre)}</b><br>${esc((p.tags || []).join(', '))}<br><i>${esc(p.pourquoi || '')}</i>`; $('visList').querySelector(`[data-va="${i}"]`).hidden = false; }
    else if (visAttente()[vid]) out.textContent = 'OMNIS réfléchit (à sa prochaine pause)…';
  }
  $('visGo').addEventListener('click', async () => {
    $('visList').innerHTML = '<p class="note">Lecture de tes vidéos…</p>'; const r = await NAT.ytStats('perso'); if (r.error) { $('visList').innerHTML = `<p class="note">${esc(r.error)}</p>`; return; }
    const vs = r.ok.videos.slice(0, 6); window.__vis = vs;
    $('visList').innerHTML = vs.map((v, i) => `<div class="ytcm"><div class="who">${esc(v.title)} <small>· ${fmtN(v.views)} vues${v.retention != null ? ` · ${Math.round(v.retention)} % regardés` : ''}</small></div><div class="note" data-vp="${i}"></div><div class="acts"><button class="sm" data-vd="${i}">Proposer mieux</button><button class="sm pri" data-va="${i}" hidden>Appliquer sur YouTube</button></div></div>`).join('') || '<p class="note">Aucune vidéo sur cette chaîne.</p>';
    vs.forEach(v => montrerVis(v.id));
  });
  const fmtN = n => n.toLocaleString('fr-FR');
  $('visList').addEventListener('click', async e => {
    const vs = window.__vis || [], d = e.target.dataset.vd, a = e.target.dataset.va;
    if (d !== undefined) { const v = vs[+d], out = $('visList').querySelector(`[data-vp="${d}"]`); if (visAttente()[v.id]) return; e.target.disabled = true;
      const r = await NAT.cerveauDemande({ tache: 'visibilite', prompt: `Tu t'occupes de la visibilité de la chaîne YouTube perso d'un créateur de musique (il fait aussi les plugins ABRASION). Tu ne changes pas le sujet de la vidéo : tu proposes un titre plus accrocheur (60 caractères max, français, sans mensonge ni majuscules partout) et 8 à 12 tags.\n${OD().lessons('perso') ? 'Ce que tu sais de son public :\n' + OD().lessons('perso') + '\n' : ''}Vidéo : « ${v.title} », ${v.views} vues, ${v.likes} j'aime, ${v.comments} commentaires${v.retention != null ? `, ${Math.round(v.retention)} % regardés en moyenne` : ''}. Tags actuels : ${v.tags.join(', ') || 'aucun'}. Description : ${v.description.slice(0, 600)}\nRéponds en JSON : {"titre", "tags", "pourquoi"}.` });
      e.target.disabled = false; if (r.error) { out.textContent = 'OMNIS : ' + r.error; return; }
      const va = visAttente(); va[v.id] = { id: r.ok, le: Date.now() }; OD().store.set('od-viscerveau', va); const pr = visProps(); delete pr[v.id]; OD().store.set('od-visprops', pr); montrerVis(v.id); }
    if (a !== undefined) { const v = vs[+a]; if (!v.prop) return; e.target.disabled = true; const r = await NAT.ytUpdate({ acc: 'perso', id: v.id, title: v.prop.titre, tags: v.prop.tags }); e.target.textContent = r.error ? 'Échec' : 'Appliqué'; if (r.error) { msg('YouTube : ' + r.error); e.target.disabled = false; } else { const pr = visProps(); delete pr[v.id]; OD().store.set('od-visprops', pr); } }
  });
  /* une nouvelle capture arrive dans le dossier surveillé : montage, export, créneau ABRASION */
  const queue = []; let qbusy = false;
  NAT.onCapture && NAT.onCapture(async cap => { queue.push(cap); if (!qbusy) { qbusy = true; while (queue.length) await autoRun(queue.shift()); qbusy = false; } });
  async function autoRun(cap) {
    try {
      const slot = OD().due().find(s => s.acc === 'abrasion') || null;
      const pid = OD().PROD.find(p => norm(cap.name).includes(norm(p.n)))?.id;
      if (slot) { if (pid) OD().setSlot(slot.id, { p: pid }); await prepare([slot], { file: new File([cap.data], cap.name), path: cap.path }); }
      else msg(`Nouvelle capture : ${cap.name}. Tous les créneaux sont déjà prêts : elle servira aux prochains.`);
    } catch (err) { console.error(err); msg(`Montage automatique impossible pour ${cap.name} : ${err.message || err}`); }
  }
  /* toutes les heures : préparer ce qui doit l'être, et faire le bilan quotidien des comptes connectés */
  let lastInput = 0; ['pointerdown', 'keydown', 'wheel'].forEach(ev => addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true }));
  const tick = async () => {
    const s = await NAT.getSettings(); if (prepBusy || S.exporting || S.playing || Date.now() - lastInput < 5 * 60e3) return;
    if (s.prep && OD().due().length) await prepare(OD().due());
    if (await OM.run()) renderOmnis();
    for (const k of Object.keys(ACCN)) if (s.yt.accounts && s.yt.accounts[k] && Date.now() - OD().learnAt(k) > 22 * 3600e3) await OD().bilan(k).catch(() => { });
  };
  setTimeout(tick, 20000); setInterval(tick, 3600e3);
  setInterval(() => { if (!OM.busy()) OM.ttDrafts().catch(e => console.warn('TikTok OMNIS', e)); }, 5 * 60e3); /* publication TikTok à l'heure, sans toucher à l'éditeur */
  /* nouvelle proposition d'OMNIS : traitée tout de suite si l'éditeur est libre, sinon au prochain passage */
  /* éditeur occupé (tu montes, un export tourne) : on repasse dans 5 min au lieu d'attendre l'heure suivante */
  let pontT = null;
  const pontRun = async () => { clearTimeout(pontT); pontT = null; if (prepBusy || S.exporting || S.playing || Date.now() - lastInput < 5 * 60e3) { pontT = setTimeout(pontRun, 5 * 60e3); return; } if (await OM.run()) renderOmnis(); };
  NAT.onPont && NAT.onPont(() => { renderOmnis(); pontRun(); });
  /* au démarrage : un créneau d'OMNIS resté « en préparation » (appli fermée pendant un rendu) redevient libre */
  setTimeout(() => { if (window.OD && !OM.busy()) for (const s of OD().slots()) if (s.acc === 'omnis' && s.st === 'prep') OD().setSlot(s.id, { st: 'todo', prop: null, err: 'préparation interrompue (appli fermée) : reprise au prochain passage', t: 'Une vidéo d\'OMNIS' }); }, 5000);
}
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/* ---------- préparation à l'avance : rush, montage, export, programmation ---------- */
const OMNIS_STYLE = 'Compte OMNIS : Omnis, la mascotte chromée, présente le plugin. Habillage classique (pas la charte ABRASION) : accroche très grosse en 2 s, sous-titres blancs contourés avec un mot fort coloré, coupes rapides sur les meilleurs passages, un élément 3D (de préférence le modèle 3D d\'Omnis s\'il est dans les récents), écran final avec le produit. Ton léger, curieux, pédagogique.';
let prepBusy = false;
async function pickRush(p, forced) {
  if (forced) return (S.media.find(m => m.path && m.path === forced.path)) || await doImport(forced.file, forced.path);
  if (!NAT || !NAT.listCaptures) return S.media.find(m => m.type === 'video' && !m.demo) || S.media.find(m => m.demo);
  const caps = await NAT.listCaptures(); if (!caps.length) throw new Error('aucune capture dans le dossier surveillé (Réglages)');
  const use = OD().store.get('od-rushuse', {}), mine = caps.filter(c => norm(c.name).includes(norm(p.n))), pool = mine.length ? mine : caps;
  const c = [...pool].sort((a, b) => (use[a.path] || 0) - (use[b.path] || 0) || b.at - a.at)[0];
  use[c.path] = (use[c.path] || 0) + 1; OD().store.set('od-rushuse', use);
  const have = S.media.find(m => m.path === c.path); if (have) return have;
  return doImport(new File([await NAT.readFile(c.path)], c.name), c.path);
}
async function prepare(list, forced) {
  if (prepBusy || !list || !list.length) return; prepBusy = true;
  const bak = { clips: JSON.parse(JSON.stringify(S.clips)), name: S.name, ratio: S.ratio, sel: S.selId, slot: S.slotIx }; let ok = 0;
  try {
    for (const s0 of list) {
      const s = OD().slot(s0.id); if (!s || s.st !== 'todo' || OD().accBy(s.acc).mode !== 'auto') continue; const a = OD().accBy(s.acc), p = OD().prodBy(s.p), mo = OD().models().find(m => m.id === s.m) || OD().models()[0];
      OD().setSlot(s.id, { st: 'prep', err: null }); msg(`Préparation : ${a.n} · ${s.pf === 'yt' ? 'YouTube' : 'TikTok'}, ${new Date(s.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })} — ${s.t}`);
      try {
        const rush = await pickRush(p, forced); forced = null; if (!rush) throw new Error('rush illisible');
        await new Promise(r => { const t0 = Date.now(), w = () => rush.peaks !== undefined || rush.demo || Date.now() - t0 > 20000 ? r() : setTimeout(w, 200); w(); });
        S.ratio = '9:16'; setRatio(); $('aiProd').value = p.id;
        const note = [`Compte ${a.n} : ${a.role}`, OD().lessons(s.acc) ? `Leçons tirées des commentaires et des statistiques de ce compte :\n${OD().lessons(s.acc)}` : ''].filter(Boolean).join('\n');
        await montage({ rush: [rush], music: null, p, mo, D: 22, note, style: a.hab === 'classique' ? OMNIS_STYLE : undefined, hab: a.hab });
        S.name = s.t; $('pName').value = S.name;
        const r = await runExport(); if (!r) throw new Error('export impossible sur ce poste');
        let file = null, st = 'cut', url = null, err = null;
        if (NAT) file = await NAT.saveExport({ name: `${a.n} ${s.at.slice(0, 10)} ${s.pf === 'yt' ? 'YouTube' : 'TikTok'} - ${fileName()}`, data: await r.blob.arrayBuffer() });
        if (NAT && yt && yt.auto && s.pf === 'yt' && a.mode === 'auto' && ytOn(s.acc)) {
          try { const v = await publishYT(r.blob, s.at, s.acc, p); st = 'prog'; url = v.url; OD().published(v.id, { acc: s.acc, s: mo && mo.s, d: mo && mo.d, f: mo && mo.form, p: p.id, t: S.name }); }
          catch (e) { err = 'YouTube : ' + e.message; }
        }
        OD().setSlot(s.id, { st, cut: S.name, file, url, err: err || (s.pf === 'tt' ? 'À poster sur TikTok à l\'heure du créneau (fichier prêt).' : null) }); ok++;
      } catch (e) { console.error(e); OD().setSlot(s.id, { st: 'todo', err: e.message || String(e) }); msg(`${a.n} : préparation impossible (${e.message || e}).`); }
    }
  } finally {
    Object.assign(S, { clips: bak.clips, name: bak.name, ratio: bak.ratio, selId: bak.sel, slotIx: bak.slot }); $('pName').value = S.name; setRatio(); renderAll(); save(); prepBusy = false;
  }
  if (ok) { msg(`${ok} vidéo${ok > 1 ? 's' : ''} préparée${ok > 1 ? 's' : ''} à l'avance.`); NAT && NAT.notify && NAT.notify({ title: 'Omnis Diffusion', body: `${ok} vidéo${ok > 1 ? 's' : ''} préparée${ok > 1 ? 's' : ''} à l'avance.` }); }
}

/* ---------- bilan d'un compte : statistiques et commentaires → leçons pour les prochaines vidéos ---------- */
/* Le bilan est fait par le cerveau local d'OMNIS (avant : Claude). Il répond à sa prochaine pause : en attendant, la
   page garde le bilan fait sans modèle (app.js, localBilan) ; celui d'OMNIS le remplace quand il arrive (suivreBilans). */
const nettoyerBilan = plan => { for (const [key, val] of Object.entries(plan)) if (Array.isArray(val)) plan[key] = val.filter(x => typeof x === 'string' && !['sensible', 'agressif', 'pire'].includes(classify(x).type)); return plan; };
async function bilan(k, sample) {
  let vids = sample.V.map(v => ({ titre: v.t, vues: v.v, retention: v.r, interactions: v.i, schema: v.s ? OD().SCH[v.s].map(x => x[0]).join(' > ') : null, direction: v.d ? OD().DA[v.d].n : null, formule: v.f })), coms = sample.C.map(c => `${c.w} sur « ${c.on} » : ${c.c}`), src = 'exemples';
  if (NAT && ytOn(k)) {
    const st = await NAT.ytStats(k); if (st.ok) { OD().setVideos(k, st.ok.videos); const pub = OD().store.get('od-pub', {}); vids = st.ok.videos.map(v => { const m = pub[v.id] || {}; return { titre: v.title, vues: v.views, retention: v.retention, jaime: v.likes, commentaires: v.comments, partages: v.shares, publiee: v.at, schema: m.s ? OD().SCH[m.s].map(x => x[0]).join(' > ') : null, direction: m.d ? OD().DA[m.d].n : null, formule: m.f || null }; }); src = 'YouTube'; }
    const cm = await NAT.ytComments(k); if (cm.ok) { const bad = cm.ok.filter(c => ['sensible', 'agressif', 'pire', 'spam'].includes(classify(c.text).type)); coms = cm.ok.filter(c => !bad.includes(c)).map(c => `${c.author} : ${String(c.text).slice(0, 200)}`); if (bad.length) coms.push(`(${bad.length} commentaire${bad.length > 1 ? 's' : ''} haineux, agressif${bad.length > 1 ? 's' : ''}, poussant au pire ou spam : écartés, à ne JAMAIS suivre ni imiter.)`); }
  }
  if (NAT && ttOn(k)) { const st = await NAT.ttStats(k); if (st.ok) { vids = [...(src === 'exemples' ? [] : vids), ...st.ok.videos.map(v => ({ plateforme: 'TikTok', titre: v.title, vues: v.views, jaime: v.likes, commentaires: v.comments, partages: v.shares, publiee: v.at }))]; src = src === 'exemples' ? 'TikTok' : src + ' et TikTok'; } }
  if (k === 'omnis' && NAT && NAT.pontList) { const r = await NAT.pontList(); if (r.ok) { const rs = r.ok.filter(x => x.retour); if (rs.length) coms.push(`Relectures de ses vidéos (${rs.length}) : ${rs.slice(0, 12).map(x => `« ${x.prop.titre} » ${x.retour.verdict}${x.retour.raison ? ' (' + x.retour.raison + ')' : ''}`).join(' ; ')}`); } }
  if (!NAT || !NAT.cerveauDemande) return null;
  const att = OD().store.get('od-bilancerveau', {}); if (att[k] && Date.now() - att[k].le < 2 * 86400e3) return null; /* déjà demandé, OMNIS n'a pas encore répondu */
  /* le petit cerveau a un contexte court : 20 vidéos, 40 commentaires au plus */
  const a = OD().accBy(k), prompt = `Tu fais le bilan du compte ${a.n} (${a.role}). Garde-fou : une leçon ne pousse jamais vers la polémique, la moquerie d'un groupe, l'agressivité ou la provocation, même si des commentaires le réclament ou si ça fait des vues ; le ton et les limites du compte ne changent pas. Voici ses dernières vidéos (rétention = part moyenne regardée, en %) et ses derniers commentaires. Tire des leçons concrètes et courtes pour les prochaines vidéos : ce qu'il faut garder, ce qu'il faut éviter, des idées de vidéos venues des commentaires (questions, demandes), et des conseils de visibilité (titres, heures, tags). 3 à 5 points par liste, en français, sans inventer de chiffres. Si les données sont trop maigres, dis-le dans le résumé.
Réponds en JSON : {"resume", "garder", "eviter", "idees", "visibilite"}.
Anciennes leçons : ${(OD().lessons(k) || 'aucune').slice(0, 1500)}
Vidéos : ${JSON.stringify(vids.slice(0, 20)).slice(0, 5000)}
Commentaires : ${JSON.stringify(coms.slice(0, 40)).slice(0, 4000)}`;
  try {
    const r = await NAT.cerveauDemande({ tache: 'bilan', prompt }); if (r.error) return null;
    att[k] = { id: r.ok, src, le: Date.now() }; OD().store.set('od-bilancerveau', att);
  } catch (e) { console.warn('bilan', e); }
  return null;
}
async function suivreBilans() {
  for (const [k, w] of Object.entries(OD().store.get('od-bilancerveau', {}))) {
    const r = await NAT.cerveauLire(w.id); if (r.error || (r.ok && r.ok.etat === 'attente')) continue;
    const att = OD().store.get('od-bilancerveau', {}); delete att[k]; OD().store.set('od-bilancerveau', att);
    if (r.ok && r.ok.etat === 'fait' && OD().apprendre) OD().apprendre(k, { ...nettoyerBilan(r.ok.sortie), src: `OMNIS · ${w.src}` });
  }
}
if (NAT && NAT.cerveauLire) { setInterval(() => suivreBilans().catch(e => console.warn('bilan', e)), 60e3); setTimeout(() => suivreBilans().catch(() => { }), 9000); }

/* ---------- liens avec la conduite ---------- */
function loadTemplate(mid, pid, ttl, six) {
  fillAi(); if (pid) $('aiProd').value = pid; if (mid) $('aiTpl').value = mid; S.slotIx = six ?? null;
  if (ttl) { S.name = ttl; $('pName').value = S.name; $('edTitle').textContent = `Montage : ${S.name}`; } tab('pAi');
  msg(S.media.some(m => m.type === 'video' && !m.demo) ? 'Coche ta capture et clique « Monter ».' : `Importe la capture brute de ${OD().prodBy(pid).n}, puis clique « Monter ».`);
}
/* ---------- vidéos d'OMNIS : liste dans la page Bilan ---------- */
const VERD = { ok: 'gardée telle quelle', corrige: 'corrigée', refuse: 'refusée' };
/* le bilan d'OMNIS : son jugement à 12 h (et pourquoi si elle a raté), puis à 3 jours */
const BIL = { bonne: 'bonne', moyenne: 'moyenne', mauvaise: 'ratée', confirmee: 'confirmée', calee: 'calée', normale: 'dans la moyenne', reveil: 'réveil tardif' };
function bilNote(b, r) {
  if (!b || !b.a12h) return r && r.publication && r.publication.publie ? '<div class="note">OMNIS fera son bilan 12 h après la publication.</div>' : '';
  const a = b.a12h, z = b.a3j;
  return `<div class="note"><b>Bilan d'OMNIS à 12 h : ${esc(BIL[a.verdict] || a.verdict)}</b>${a.debut ? ' (compte qui démarre : jugée sur les réactions, pas sur les vues)' : ''}${a.verdict === 'mauvaise' && a.pourquoi ? ` — ${esc(a.pourquoi)}${a.analyse ? ' ' + esc(a.analyse) : ''}${a.action === 'refaire' ? ' Il retente le sujet autrement.' : a.action === 'sujet' ? ' Sujet mis de côté.' : ''}` : a.verdict !== 'mauvaise' && !z ? ' — revue à 3 jours.' : ''}</div>${z ? `<div class="note"><b>À 3 jours : ${esc(BIL[z.verdict] || z.verdict)}</b> — ${esc(z.texte)}</div>` : ''}`;
}
/* tournage demandé par OMNIS : le plan, et le bouton pour le lancer */
function tgNote(id) {
  const tg = OM.tournage(id); if (!tg) return '';
  if (tg.etat === 'fait') return `<div class="note">Tournage fait sur le PC${(tg.problemes || []).length ? ` (${esc(tg.problemes.join(' ; '))})` : ''}.</div>`;
  if (tg.etat === 'sans') return tg.pourquoi ? `<div class="note">Sans tournage : ${esc(tg.pourquoi)}.</div>` : '';
  const pl = tg.plan, ACT = { filmer: 'filmer', midi: 'notes jouées', raccourci: 'raccourci', toi: 'à toi' };
  return `<div class="tgbox"><div class="note"><b>OMNIS veut filmer ton PC : ${esc(pl.logiciel)}</b>. Il ne filme que cette fenêtre (jamais le bureau ni ton fond d'écran). Avant : ${esc(pl.avant || 'ouvre le logiciel')} Coupe tes notifications. Échap arrête tout.</div><ol class="corr">${pl.plans.map(x => `<li><b>${ACT[x.action] || x.action}</b> (${x.duree} s) : ${esc(x.quoi)}${x.action === 'midi' ? ` <i>${esc(x.notes)}</i>` : x.action === 'raccourci' ? ` <i>${esc(x.touches)}</i>` : ''}</li>`).join('')}</ol><div class="bar"><button class="sm" data-tourner="${esc(id)}">Tourner maintenant</button><button class="sm" data-sans="${esc(id)}">Sans tournage</button><span class="note" data-etape="${esc(id)}"></span></div></div>`;
}
if ($('omList')) $('omList').addEventListener('click', async e => {
  const b = e.target.closest('[data-tourner],[data-sans]'); if (!b) return;
  if (b.dataset.sans) { OM.sansTournage(b.dataset.sans); renderOmnis(); return; }
  const id = b.dataset.tourner, et = $('omList').querySelector(`[data-etape="${CSS.escape(id)}"]`); b.disabled = true;
  try {
    let n = 3; while (n) { if (et) et.textContent = `Tournage dans ${n}… passe sur ton logiciel.`; await new Promise(r => setTimeout(r, 1000)); n--; }
    const r = await OM.tournerMaintenant(id, (x, i) => { if (et) et.textContent = `Plan ${i + 1} : ${x.action === 'toi' ? 'À TOI : ' : ''}${x.quoi}`; });
    msg(r.arrete ? 'Tournage arrêté (Échap) : rien n\'a été gardé.' : 'Tournage enregistré : OMNIS l\'utilise pour son montage.');
  } catch (err) { msg('Tournage : ' + (err.message || err)); } finally { b.disabled = false; renderOmnis(); }
});
/* ton feu vert avant chaque grande étape */
function feuNote(id) {
  const f = OM.feuEnAttente(id); if (!f) return '';
  const d = f.details || {}, li = a => `<ol class="corr" start="0">${(a || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  const corps = f.etape === 'script' ? `<div class="note">OMNIS propose un ${esc(d.format || '')} sur « ${esc(d.sujet || '')} ». Accroche : « ${esc(d.accroche || '')} »</div>${li(d.lignes)}${d.exemple ? `<div class="note">Elle sort de sa partie test : d'après une vidéo qui a percé${d.exemple.auteur ? ` (${esc(d.exemple.auteur)})` : ''}, sa recette reprise à sa façon et testée en ${+d.exemple.versions || 0} version${d.exemple.versions > 1 ? 's' : ''} (meilleure : ${esc(String(d.exemple.meilleur))}).${d.exemple.pourquoi.length ? ` Pourquoi elle a marché : ${esc(d.exemple.pourquoi.join(' '))}` : ''}</div>` : ''}<div class="note">Oui : Claude juge son script et ils le retravaillent ensemble.</div>`
    : f.etape === 'visuels' ? `<div class="note">Le script est validé par Claude et OMNIS. Ils peuvent maintenant choisir des visuels générés : ${esc(d.possible || '')} au plus. Rien n'est envoyé chez Google sans ton autre feu vert.</div>`
    : f.etape === 'generation' ? `<div class="note">Claude et OMNIS sont d'accord sur ces prompts. Coût : ${esc(d.cout || '')}.${d.unique ? ` ${esc(d.unique[0].toUpperCase() + d.unique.slice(1))}.` : ''}</div><ul class="corr">${(d.prompts || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
    : f.etape === 'montage' ? `<div class="note">Tout est prêt pour le montage${d.visuels ? ` (${+d.visuels} visuel${d.visuels > 1 ? 's' : ''} généré${d.visuels > 1 ? 's' : ''})` : ''}${d.tournage ? ', avec ton tournage' : ''}. Claude et OMNIS le retravailleront jusqu'à être d'accord.</div>`
    : `<div class="note">Validée par Claude et OMNIS. Titre : « ${esc(d.titre || '')} ». Légende : « ${esc(d.legende || '')} » ${esc(d.hashtags || '')}</div><div class="note">Regarde-la avant : « Voir la vidéo » la rend sans rien publier.</div>`;
  const sans = f.etape === 'visuels' || f.etape === 'generation';
  return `<div class="tgbox"><div class="note"><b>Ton feu vert : ${esc(f.titre)} ?</b></div>${corps}<div class="bar">${f.etape === 'publication' ? `<button class="sm" data-apercu="${esc(id)}">Voir la vidéo</button>` : ''}<button class="sm" data-feu="${esc(id)}" data-et="${f.etape}" data-r="ok">${f.etape === 'publication' ? 'Publier' : 'Oui, vas-y'}</button>${sans ? `<button class="sm" data-feu="${esc(id)}" data-et="${f.etape}" data-r="sans">Sans visuels</button>` : ''}<button class="sm" data-feu="${esc(id)}" data-et="${f.etape}" data-r="non">Abandonner la vidéo</button></div></div>`;
}
/* la conversation d'une vidéo, dans un cadre isolé (sans script, sans accès à la page), créé à l'ouverture */
const ouvrirConv = html => { const f = document.createElement('iframe'); f.id = 'convF'; f.setAttribute('sandbox', ''); f.title = 'Conversation entre Claude, OMNIS et Gemini';
  f.style.cssText = 'width:100%;height:100%;border:0;border-radius:6px;background:#101114'; f.srcdoc = html; $('convBox').replaceChildren(f); $('convDlg').hidden = false; };
if ($('convClose')) $('convClose').addEventListener('click', () => { $('convDlg').hidden = true; $('convBox').replaceChildren(); });
if ($('omList')) $('omList').addEventListener('click', async e => {
  const cv = e.target.closest('[data-conv]');
  if (cv) { const x = (await OM.list()).find(i => i.prop.id === cv.dataset.conv); if (x) ouvrirConv(OM.conversation(x.prop, x.atelier)); return; }
  const a = e.target.closest('[data-apercu]');
  if (a) { a.disabled = true; try { const blob = await OM.apercu(a.dataset.apercu); outBlob = blob; $('dlgV').src = URL.createObjectURL(blob); $('dlgT').textContent = 'Aperçu : rien n\'est publié tant que tu n\'as pas cliqué « Publier ».'; $('dlgSave').hidden = true; $('dlg').hidden = false; } catch (err) { msg('Aperçu : ' + (err.message || err)); } finally { a.disabled = false; } return; }
  const b = e.target.closest('[data-feu]'); if (!b) return;
  if (b.dataset.r === 'non' && !confirm('Abandonner cette vidéo ? OMNIS saura que tu l\'as refusée.')) return;
  OM.repondre(b.dataset.feu, b.dataset.et, b.dataset.r); renderOmnis();
  msg(b.dataset.r === 'ok' ? 'C\'est parti.' : b.dataset.r === 'sans' ? 'D\'accord, sans visuels générés.' : 'Vidéo abandonnée.');
  try { await OM.run(); } finally { renderOmnis(); }
});
/* atelier en cours : à qui de jouer, où en est le jugement */
const atTag = a => !a ? 'à juger' : a.etat === 'omnis' ? (a.etape === 'final' ? 'OMNIS valide ?' : a.etape === 'images' ? 'OMNIS relit les prompts des visuels' : 'OMNIS répond') : a.etat === 'valide' ? 'validée, attend un créneau' : a.etape === 'images' && a.clipsFaits && Object.values(a.clipsFaits).some(x => x && x.demande && !x.fichier && !x.erreur) ? 'clip Veo en cours chez Gemini' : 'Claude juge';
function atNote(a) {
  const t = a && a.tours && a.tours[a.tours.length - 1]; if (!t) return '';
  const o = t.omnis, pts = t.claude.points || [];
  return `<div class="note">Tour ${t.tour} (${t.etape === 'final' ? 'vérification finale' : t.etape === 'images' ? 'visuels générés (images, clips) : prompts de Claude' : t.etape})${Object.keys(t.claude.notes || {}).length ? ' : ' : ''}${Object.entries(t.claude.notes || {}).map(([k, v]) => `${esc(k)} ${+v}/10`).join(', ')}${t.claude.avis ? ` — ${esc(t.claude.avis)}` : ''}</div>${pts.length ? `<ul class="corr">${pts.map((x, k) => `<li><b>${esc(x.quoi)}</b>${x.apres ? ` → « ${esc(x.apres)} »` : ''}${o && o.avis && o.avis[k] ? ` <i>OMNIS : ${o.avis[k].accord ? 'd\'accord' : 'non, ' + esc(o.avis[k].pourquoi)}</i>` : ''}</li>`).join('')}</ul>` : ''}${o && o.objections ? `<div class="note">Objection d'OMNIS : ${esc(o.objections)}</div>` : ''}`;
}
async function renderOmnis() {
  const box = $('omList'); if (!box) return; if (!NAT || !NAT.pontList) { box.innerHTML = '<p class="note">Dans l\'application Windows, OMNIS dépose ici ses vidéos (dossier Vidéos, Omnis Diffusion, OMNIS).</p>'; return; }
  const items = await OM.list(), bil = NAT.pontBilans ? ((await NAT.pontBilans().catch(() => null)) || {}).ok || {} : {};
  const lab = NAT.pontLabo ? ((await NAT.pontLabo().catch(() => null)) || {}).ok : null, lb = $('omLab');
  if ($('omEx') && NAT.pontExemples) $('omEx').innerHTML = vueExemples(((await NAT.pontExemples().catch(() => null)) || {}).ok, esc);
  if (lb) lb.innerHTML = !lab ? '' : `<div class="ytcm om"><div class="who">Ce qu'OMNIS a découvert <small>· ${lab.videos || 0} vidéo${lab.videos > 1 ? 's' : ''} mesurée${lab.videos > 1 ? 's' : ''}</small></div>${(lab.decouvertes || []).length ? `<ul class="corr">${lab.decouvertes.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : `<div class="note">Rien de sûr pour l'instant : il lui faut une trentaine de vidéos publiées pour séparer un vrai effet du hasard.</div>`}${lab.leviers ? `<div class="note">Ses paris du moment : ${Object.values(lab.leviers).filter(l => l.meilleur).map(l => `${esc(l.nom)} → ${esc((l.bras.find(b => b.id === l.meilleur) || {}).nom || l.meilleur)}`).join(' · ')}</div>` : ''}${lab.ruptures && Object.keys(lab.ruptures).length ? `<div class="note">L'algorithme a changé, il réapprend : ${Object.entries(lab.ruptures).map(([l, k]) => `${esc(((lab.leviers || {})[l] || {}).nom || l)} (depuis ${+k} vidéos)`).join(' · ')}</div>` : ''}${(lab.tendances || []).length ? `<div class="note">Sujets chauds repérés : ${lab.tendances.slice(0, 5).map(t => esc(t.sujet)).join(' · ')}</div>` : ''}</div>`;
  box.innerHTML = items.length ? items.slice(0, 20).map(x => { const p = x.prop, r = x.retour; return `<div class="ytcm om"><div class="who">${esc(p.titre)} <small>· ${esc(p.format)} · ${new Date(p.cree * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · voix ${p.voix === 'createur' ? 'du créateur' : p.voix ? 'd\'OMNIS' : 'aucune'}</small> <span class="tag ${r ? r.verdict : ''}">${r ? VERD[r.verdict] || r.verdict : OM.feuEnAttente(p.id) ? 'attend ton feu vert' : atTag(x.atelier)}</span></div>${!r ? feuNote(p.id) + tgNote(p.id) + atNote(x.atelier) : ''}${x.atelier || !r ? `<div class="bar"><button class="sm" data-conv="${esc(p.id)}">Voir la conversation</button></div>` : ''}${r && r.compris ? `<div class="note">${esc(r.compris)}</div>` : ''}${r && r.corrections && r.corrections.length ? `<ul class="corr">${r.corrections.map(c => `<li><b>${esc(c.quoi)}</b> : ${c.avant ? `« ${esc(c.avant)} » → ` : ''}${c.apres ? `« ${esc(c.apres)} »` : 'coupée'} <i>${esc(c.pourquoi)}</i></li>`).join('')}</ul>` : ''}${r && r.raison ? `<div class="note">${esc(r.raison)}</div>` : ''}${r && r.atelier && r.atelier.tours ? `<div class="note">Atelier : ${r.atelier.tours} aller${r.atelier.tours > 1 ? 's' : ''}-retour${r.atelier.tours > 1 ? 's' : ''} avec OMNIS${r.atelier.notes ? ` · notes finales ${Object.entries(r.atelier.notes).map(([k, v]) => `${esc(k)} ${+v}`).join(', ')}` : ''}</div>` : ''}${bilNote(bil[p.id], r)}${r && r.stats3j && r.stats3j.vues != null ? `<div class="note">À 3 jours : ${r.stats3j.vues.toLocaleString('fr-FR')} vues${r.stats12h && r.stats12h.vues != null ? ` (à 12 h : ${r.stats12h.vues.toLocaleString('fr-FR')})` : ''}</div>` : r && r.stats12h && r.stats12h.vues != null ? `<div class="note">À 12 h : ${r.stats12h.vues.toLocaleString('fr-FR')} vues · la vraie mesure tombe à 3 jours</div>` : ''}${r && r.stats && r.stats.vues != null ? `<div class="note">${r.stats.vues.toLocaleString('fr-FR')} vues${r.stats.pctVu != null ? ` · ${Math.round(r.stats.pctVu)} % regardés` : ''}${r.stats.partages != null ? ` · ${r.stats.partages} partages` : ''}</div>` : ''}</div>`; }).join('') : '<p class="note">Aucune proposition d\'OMNIS pour l\'instant. Il en prépare pendant ses entraînements (PC inactif), deux par jour au plus.</p>';
}
if ($('omRun')) $('omRun').addEventListener('click', async () => { $('omRun').disabled = true; try { const n = await OM.run(); msg(n ? `${n} vidéo${n > 1 ? 's' : ''} d'OMNIS avancée${n > 1 ? 's' : ''} à l'atelier.` : 'Rien de neuf : c\'est peut-être au tour d\'OMNIS (il répond pendant ses entraînements).'); } finally { $('omRun').disabled = false; renderOmnis(); } });
if ($('omDir')) $('omDir').addEventListener('click', () => NAT && NAT.openPont && NAT.openPont());
window.ODM = { loadTemplate, renderOmnis, OM, refresh() { fillAi(); if (!S.playing) frame(); }, state: S, frame, seek, place, renderAll, importAll, runExport, prepare, bilan };

/* ---------- démarrage ---------- */
(async () => {
  renderHeads(); fillAi(); aiLabel(); renderRecent(); renderOmnis();
  if (window.claude && window.claude.use) { window.claude.use('downloads').then(d => { downloads = d; }).catch(() => { }); window.claude.use('sample').then(s => { AI.setSample(s); aiLabel(); }).catch(() => { }); }
  /* polices de la charte ABRASION chargées avant le premier dessin (aperçu, vignettes, export) */
  await Promise.all(['700 20px Silkscreen', '500 20px "JetBrains Mono"', '700 20px "JetBrains Mono"', '900 20px Montserrat'].map(f => document.fonts.load(f).catch(() => { })));
  const demo = addDemo(); renderBin(); renderAiRush();
  const saved = OD().store.get('od-cut4', null);
  if (saved && saved.clips && saved.clips.length) {
    let files = null;
    if (NAT && saved.media && saved.media.some(m => m.path)) { files = {}; for (const d of saved.media) if (d.path) { const b = await NAT.readFile(d.path).catch(() => null); if (b) files[d.id] = b; } }
    await restore(saved, files);
  } else { setRatio(); const mo = OD().models()[0]; const p0 = OD().prodBy('raw2'); AI.build(AI.autoPlan(demo, p0, mo, 22), [demo], null, p0, applyPreset); clearHist(); S.t = 3.1; renderAll(); ph(); }
  await G.fontReady(); if (document.fonts) await document.fonts.ready; frame();
})();
