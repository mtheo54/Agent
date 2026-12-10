/* Compositeur : dessine l'image du montage à l'instant t (aperçu et export utilisent exactement le même code). */
import { S, mBy, val } from './state.js';
import { clamp, EASE } from './util.js';
import { demoDraw, prod, level, coupBeat } from './media.js';
import * as G from './gl.js';

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
/* charte ABRASION, relevée sur les pubs RAW 2 (scene.html) */
export const AB = { or: '#FF4D00', papier: '#F4F4F0', alu: '#DCDCD6', gris: '#7A7A75', noir: '#0D0D0D' };
const accOf = p => p.a || p.c;
const PIX = 'Silkscreen, monospace', MONO = '"JetBrains Mono", monospace';
export const D3N = { texte: 'Texte 3D', carte: 'Carte produit 3D', objet: 'Objet 3D', particules: 'Particules 3D', modele: 'Modèle 3D' };

/* source d'image d'un clip : élément vidéo en aperçu, image décodée exacte à l'export */
function source(m, srcT, fetch) { if (fetch) return fetch(m, srcT); return m.el; }
export const LOOKS = { aucun: [100, 100, 100, 0, 0], chaud: [104, 108, 112, 45, 25], froid: [100, 110, 95, -45, 20], punchy: [104, 128, 130, 8, 30], film: [98, 92, 82, 20, 45], nb: [102, 125, 0, 0, 35], nuit: [86, 118, 90, -60, 55] };
export const TRANS = [['', 'Aucune'], ['fondu', 'Fondu au noir'], ['flash', 'Flash blanc'], ['zoom', 'Zoom'], ['glisse', 'Glisse rapide'], ['tourne', 'Rotation'], ['flou', 'Mise au point']];
/* transitions d'entrée et de sortie, calculées sur un seul plan (fonctionne en aperçu comme à l'export) */
function trans(c, local) {
  const o = { a: 1, sc: 1, dx: 0, rot: 0, blur: 0, flash: 0 };
  const one = (type, k, dir) => { /* k : 0 = au milieu de la transition, 1 = hors transition */
    const q = 1 - EASE.out(k);
    if (type === 'fondu') o.a *= k; else if (type === 'flash') o.flash = Math.max(o.flash, q);
    else if (type === 'zoom') { o.sc *= 1 + .35 * q; o.blur += 14 * q; } else if (type === 'glisse') { o.dx += dir * q; o.blur += 26 * q; }
    else if (type === 'tourne') { o.rot += dir * 10 * q; o.sc *= 1 + .25 * q; o.blur += 8 * q; } else if (type === 'flou') o.blur += 30 * q;
  };
  const di = c.tinD || .35, dd = c.toutD || .35;
  if (c.tin && local < di) one(c.tin, clamp(local / di, 0, 1), 1);
  if (c.tout && c.l - local < dd) one(c.tout, clamp((c.l - local) / dd, 0, 1), -1);
  return o;
}
function cover(ctx, c, m, local, w, h, fetch) {
  const V = p => val(c, p, local), u = Math.min(w, h), tr = trans(c, local);
  /* sur le beat de la musique : petite poussée de zoom et/ou flash sur chaque temps */
  if (c.surBeat) { const b = coupBeat(c.s + local); if (c.surBeat !== 'flash') tr.sc *= 1 + .06 * b; if (c.surBeat !== 'pulse') tr.flash = Math.max(tr.flash, .28 * b); }
  let sc = V('scale') / 100 * tr.sc; if (c.zoom === 'punch') sc *= 1 + .12 * (1 - EASE.out(clamp(local / .35, 0, 1))); if (c.zoom === 'lent') sc *= 1 + .08 * local / c.l;
  const g = c.look && LOOKS[c.look] ? LOOKS[c.look] : [c.gExp ?? 100, c.gCon ?? 100, c.gSat ?? 100, c.gTemp ?? 0, c.gVig ?? 0];
  const f = [];
  if (g[0] !== 100) f.push(`brightness(${g[0] / 100})`); if (g[1] !== 100) f.push(`contrast(${g[1] / 100})`); if (g[2] !== 100) f.push(`saturate(${g[2] / 100})`);
  if (tr.blur > .5) f.push(`blur(${(tr.blur * u / 1080).toFixed(1)}px)`);
  ctx.save(); ctx.globalAlpha *= V('opacity') / 100 * tr.a; ctx.translate(w / 2 + V('x') / 100 * w + tr.dx * w, h / 2 + V('y') / 100 * h); ctx.rotate((V('rot') + tr.rot) * Math.PI / 180); ctx.scale(sc, sc);
  if (f.length) ctx.filter = f.join(' ');
  const srcT = c.i + local * (c.rate || 1);
  let dw = w, dh = h;
  if (m.demo) { ctx.save(); ctx.translate(-w / 2, -h / 2); demoDraw(ctx, srcT, w, h); ctx.restore(); }
  else {
    const src = source(m, srcT, fetch), iw = src && (src.videoWidth || src.naturalWidth || src.width), ih = src && (src.videoHeight || src.naturalHeight || src.height);
    if (!iw) { ctx.filter = 'none'; ctx.fillStyle = '#111'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore(); return; }
    const fit = c.fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih); dw = iw * fit; dh = ih * fit;
    ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
    /* anneau qui s'ouvre sur chaque clic filmé (taille constante à l'écran, quel que soit le zoom) */
    if (c.cibles) for (const q of c.cibles) { const d = local - q.t; if (d < 0 || d > .55) continue; const k = d / .55, R = (u * .025 + u * .06 * EASE.out(k)) / sc;
      ctx.save(); ctx.filter = 'none'; ctx.globalAlpha *= (1 - k) * .9; ctx.lineWidth = u * .008 / sc; ctx.strokeStyle = c.cibleCol || '#fff'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = u * .01;
      ctx.beginPath(); ctx.arc(-dw / 2 + q.x * dw, -dh / 2 + q.y * dh, R, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  }
  ctx.filter = 'none';
  if (g[3]) { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = Math.abs(g[3]) / 100 * .55 * tr.a; ctx.fillStyle = g[3] > 0 ? '#ff8a2a' : '#2a7dff'; ctx.fillRect(-dw / 2, -dh / 2, dw, dh); }
  ctx.restore();
  if (g[4]) { const r = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.hypot(w, h) * .55); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, `rgba(0,0,0,${g[4] / 100 * .85})`); ctx.save(); ctx.fillStyle = r; ctx.fillRect(0, 0, w, h); ctx.restore(); }
  if (tr.flash > .01) { ctx.save(); ctx.globalAlpha = tr.flash; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.restore(); }
}
function rich(ctx, c, local, w, h) {
  if (c.style === 'terminal') return term(ctx, c, local, w, h);
  const u = Math.min(w, h), V = p => val(c, p, local), pix = c.style === 'pixel', px = c.size / 100 * u * (pix ? .075 : .1), acc = c.color || accOf(prod(c));
  const hl = new Set(String(c.hl || '').split(/\s+/).map(norm).filter(Boolean));
  ctx.font = pix ? `700 ${px}px ${PIX}` : `900 ${px}px Montserrat, Inter, sans-serif`;
  const words = String(pix ? String(c.txt || '').toUpperCase() : c.txt || '').split(/\s+/).filter(Boolean), maxW = w * .84, sp = ctx.measureText(' ').width, L = [[]]; let lw = 0;
  words.forEach((wd, i) => { const ww = ctx.measureText(wd).width; if (lw + ww > maxW && L[L.length - 1].length) { L.push([]); lw = 0; } L[L.length - 1].push({ wd, ww, i }); lw += ww + sp; });
  const lh = px * 1.15; let a = 1, sc = 1, dy = 0; const k = clamp(local / (c.anim === 'pop' ? .22 : .3), 0, 1);
  if (c.anim === 'pop') { sc = .7 + .3 * EASE.rebond(k); a = clamp(local / .08, 0, 1); } else if (c.anim === 'monte') { dy = (1 - EASE.out(k)) * px * .8; a = EASE.out(k); } else if (c.anim === 'fondu') a = k;
  a *= clamp((c.l - local) / .12, 0, 1) * V('opacity') / 100;
  const per = c.anim === 'mot' ? Math.max(.08, Math.min(.35, (c.l * .7) / Math.max(1, words.length))) : 0;
  /* instants des mots (sous-titres calés sur la voix) : le mot apparaît quand il est dit ; karaoké : le mot dit s'allume */
  const tm = Array.isArray(c.mots) && c.mots.length === words.length ? c.mots.map(x => +x.t || 0) : null;
  const kara = c.anim === 'karaoke', dit = kara ? (tm ? tm.reduce((n, t, i) => local >= t ? i : n, -1) : Math.min(words.length - 1, Math.floor(local / Math.max(.05, c.l / Math.max(1, words.length))))) : -1;
  const cx = w / 2 + V('x') / 100 * w, cy = h * V('y') / 100 + dy, s2 = sc * V('scale') / 100;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, cy); ctx.rotate(V('rot') * Math.PI / 180); ctx.scale(s2, s2); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let maxTw = 0;
  L.forEach((ln, i) => {
    const tw = ln.reduce((s, o) => s + o.ww, 0) + sp * (ln.length - 1), yy = (i - (L.length - 1) / 2) * lh; let x = -tw / 2; maxTw = Math.max(maxTw, tw);
    if (c.style === 'encadre') { ctx.fillStyle = c.box || '#fff'; ctx.beginPath(); ctx.roundRect(x - px * .3, yy - lh / 2, tw + px * .6, lh, px * .18); ctx.fill(); }
    ln.forEach(o => {
      const on = hl.has(norm(o.wd)) || o.i === dit;
      let wa = 1, ws = 1; if (per) { const q = clamp((local - (tm ? tm[o.i] : o.i * per)) / .14, 0, 1); wa = q; ws = .6 + .4 * EASE.rebond(q); }
      if (kara) { const q = o.i === dit ? clamp((local - (tm ? tm[o.i] : 0)) / .12, 0, 1) : 0; ws = 1 + .14 * EASE.rebond(q); wa = o.i <= dit ? 1 : .55; }
      if (wa <= 0) { x += o.ww + sp; return; }
      ctx.save(); ctx.globalAlpha *= wa; ctx.translate(x + o.ww / 2, yy); ctx.scale(ws, ws); ctx.translate(-o.ww / 2, 0);
      if (c.style === 'encadre') { ctx.fillStyle = on ? acc : '#111'; ctx.fillText(o.wd, 0, 0); }
      else if (pix) { const d = Math.max(2, px * .09); ctx.fillStyle = AB.noir; ctx.fillText(o.wd, d, d); if (c.glow) { ctx.shadowColor = on ? acc : AB.papier; ctx.shadowBlur = px * .5; } ctx.fillStyle = on ? acc : (c.fill || AB.papier); ctx.fillText(o.wd, 0, 0); ctx.shadowBlur = 0; }
      else {
        ctx.lineJoin = 'round'; ctx.lineWidth = px * .18; ctx.strokeStyle = '#000'; ctx.strokeText(o.wd, 0, 0);
        if (c.glow) { ctx.shadowColor = on ? acc : 'rgba(255,255,255,.8)'; ctx.shadowBlur = px * .6; } else { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = px * .2; }
        ctx.fillStyle = on ? acc : (c.fill || '#fff'); ctx.fillText(o.wd, 0, 0); ctx.shadowBlur = 0;
      }
      ctx.restore(); x += o.ww + sp;
    });
  });
  ctx.restore();
  const bw = (maxTw + px * .6) * s2, bh = L.length * lh * s2; return [cx - bw / 2, cy - bh / 2, bw, bh];
}
function badge(ctx, c, local, w, h) {
  const u = Math.min(w, h), p = prod(c), px = u * .04, a = clamp(local / .25, 0, 1) * clamp((c.l - local) / .2, 0, 1) * val(c, 'opacity', local) / 100; ctx.save(); ctx.globalAlpha *= a;
  ctx.font = `800 ${px}px Montserrat, sans-serif`; const tw = ctx.measureText(c.txt || p.n).width, bh = px * 1.9, bw = tw + bh * 1.25, x = w * .06, y = h * (h > w ? .075 : .06);
  ctx.fillStyle = 'rgba(10,10,12,.62)'; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, bh / 2); ctx.fill(); ctx.fillStyle = accOf(p); ctx.beginPath(); ctx.arc(x + bh * .5, y + bh / 2, bh * .18, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(c.txt || p.n, x + bh * .85, y + bh / 2 + px * .04); ctx.restore(); return [x, y, bw, bh];
}
function cta(ctx, c, local, w, h) {
  const u = Math.min(w, h), p = prod(c), k = EASE.out(clamp(local / .35, 0, 1)) * val(c, 'opacity', local) / 100; ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(0,0,0,${.35 * k})`); g.addColorStop(1, `rgba(0,0,0,${.88 * k})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha *= k; const cy = h * .5 + (1 - k) * u * .08; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.font = `900 ${u * .17}px Montserrat, sans-serif`; ctx.fillText(p.n, w / 2, cy - u * .06);
  ctx.fillStyle = 'rgba(255,255,255,.86)'; ctx.font = `600 ${u * .045}px Inter, sans-serif`; ctx.fillText(p.d || '', w / 2, cy + u * .07);
  ctx.font = `800 ${u * .05}px Montserrat, sans-serif`; const ct = c.txt || p.appel || 'Lien en bio'; const bw = ctx.measureText(ct).width + u * .14, bh = u * .11; ctx.fillStyle = accOf(p); ctx.beginPath(); ctx.roundRect(w / 2 - bw / 2, cy + u * .16, bw, bh, bh / 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(ct, w / 2, cy + u * .16 + bh / 2 + u * .004); ctx.restore();
  return [0, 0, w, h];
}
/* texte « terminal » des pubs RAW 2 : « > » puis les lettres qui se tapent, police mono */
function term(ctx, c, local, w, h) {
  const u = Math.min(w, h), V = p => val(c, p, local), px = c.size / 100 * u * .045, acc = c.color || accOf(prod(c));
  const lines = String(c.txt || '').toUpperCase().split('\n').map(x => '> ' + x.trim()), cps = 34; let left = Math.floor(local * cps);
  ctx.save(); ctx.font = `500 ${px}px ${MONO}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const tw = Math.max(...lines.map(l => ctx.measureText(l).width)), lh = px * 1.55, x0 = w / 2 + V('x') / 100 * w - tw / 2, y0 = h * V('y') / 100 - (lines.length - 1) * lh / 2;
  ctx.globalAlpha *= V('opacity') / 100 * clamp((c.l - local) / .12, 0, 1);
  const hl = new Set(String(c.hl || '').toUpperCase().split(/\s+/).filter(Boolean));
  lines.forEach((l, i) => { if (left <= 0) return; const vis = l.slice(0, left); left -= l.length; let x = x0;
    vis.split(/(\s+)/).forEach(wd => { ctx.fillStyle = hl.has(wd) ? acc : 'rgba(244,244,240,.92)'; ctx.fillText(wd, x, y0 + i * lh); x += ctx.measureText(wd).width; });
    if (left <= 0 && Math.floor(local * 3) % 2 === 0) { ctx.fillStyle = acc; ctx.fillRect(x + px * .15, y0 + i * lh - px * .5, px * .55, px); } });
  ctx.restore(); return [x0, y0 - lh / 2, tw, lines.length * lh];
}
/* badge ABRASION : référence technique tapée à la machine, nom en pixels, badge d'édition */
function badgeHud(ctx, c, local, w, h) {
  const u = Math.min(w, h), p = prod(c), a = clamp(local / .2, 0, 1) * clamp((c.l - local) / .2, 0, 1) * val(c, 'opacity', local) / 100, x = w * .06, y = h * (h > w ? .07 : .07);
  ctx.save(); ctx.globalAlpha *= a; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  const ref = `${(p.marque || 'ABRASION')} // SPEC.NO ${p.spec || ''}`.trim(), n = Math.floor(local * 40);
  ctx.font = `500 ${u * .022}px ${MONO}`; ctx.fillStyle = 'rgba(244,244,240,.62)'; ctx.fillText(ref.slice(0, n), x, y);
  ctx.font = `700 ${u * .05}px ${PIX}`; const name = (c.txt || p.n).toUpperCase(); ctx.fillStyle = AB.noir; ctx.fillText(name, x + u * .004, y + u * .038); ctx.fillStyle = AB.papier; ctx.fillText(name, x, y + u * .034);
  let bw = Math.max(ctx.measureText(name).width, u * .3), bh = u * .095;
  const ed = c.edition ?? [c.noel ? 'ÉDITION NOËL' : '', p.remise].filter(Boolean).join(' · ');
  if (ed) { ctx.font = `700 ${u * .022}px ${PIX}`; const ew = ctx.measureText(ed).width + u * .03; ctx.fillStyle = accOf(p); ctx.fillRect(x, y + u * .1, ew, u * .04); ctx.fillStyle = AB.noir; ctx.textBaseline = 'middle'; ctx.fillText(ed, x + u * .015, y + u * .12 + u * .002); bw = Math.max(bw, ew); bh = u * .14; }
  ctx.restore(); return [x, y, bw, bh];
}
/* écran final ABRASION : nom en pixels, offre en orange, bouton qui bat la mesure, site, tampon qui s'écrase */
function ctaHud(ctx, c, local, w, h) {
  const u = Math.min(w, h), p = prod(c), acc = accOf(p), k = EASE.out(clamp(local / .3, 0, 1)) * val(c, 'opacity', local) / 100, bpm = c.bpm || 120, ph = (local * bpm / 60) % 1, beat = Math.max(0, 1 - ph * 4);
  ctx.save(); ctx.globalAlpha = .93 * k; ctx.fillStyle = AB.noir; ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = .07 * k; ctx.strokeStyle = AB.papier; ctx.lineWidth = Math.max(1, u * .0015); for (let x = 0; x < w; x += u * .05) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); } for (let y = 0; y < h; y += u * .05) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const cx = w / 2, cy = h * .5 + (1 - k) * u * .05, fit = (txt, font, size, max) => { ctx.font = `${font.replace('$', size)}`; const tw = ctx.measureText(txt).width; if (tw > max) ctx.font = font.replace('$', size * max / tw); };
  ctx.font = `500 ${u * .022}px ${MONO}`; ctx.fillStyle = 'rgba(244,244,240,.6)'; ctx.fillText(`${p.marque || 'ABRASION'} PRÉSENTE`, cx, cy - u * .3);
  const name = p.n.toUpperCase(); fit(name, `700 $px ${PIX}`, u * .17, w * .86); const d = u * .012; ctx.fillStyle = acc; ctx.fillText(name, cx + d, cy - u * .17 + d); ctx.fillStyle = AB.papier; ctx.fillText(name, cx, cy - u * .17);
  const sub = String(c.sub ?? p.d ?? '').toUpperCase(); fit(sub, `500 $px ${MONO}`, u * .028, w * .86); ctx.fillStyle = 'rgba(244,244,240,.82)'; ctx.fillText(sub, cx, cy - u * .05);
  const offre = /^non$/i.test(c.offre || '') ? [] : String(c.offre ?? p.offre ?? '').split(/\n|\s*\/\s*/).filter(Boolean); ctx.fillStyle = acc; offre.forEach((l, i) => { fit(l, `700 $px ${PIX}`, u * .04, w * .86); ctx.fillText(l, cx, cy + u * .04 + i * u * .055); });
  const by = cy + u * .07 + Math.max(1, offre.length) * u * .055, btxt = (c.txt || p.appel || 'DISPONIBLE').toUpperCase(); ctx.font = `700 ${u * .036}px ${PIX}`; const bw = Math.min(w * .9, ctx.measureText(btxt).width + u * .1), bh = u * .095, sc = 1 + .045 * beat;
  ctx.save(); ctx.translate(cx, by + bh / 2); ctx.scale(sc, sc); ctx.fillStyle = acc; ctx.fillRect(-bw / 2, -bh / 2, bw, bh); ctx.fillStyle = AB.noir; fit(btxt, `700 $px ${PIX}`, u * .036, bw - u * .06); ctx.fillText(btxt, 0, u * .003); ctx.restore();
  ctx.font = `500 ${u * .026}px ${MONO}`; ctx.fillStyle = 'rgba(244,244,240,.7)'; ctx.fillText(p.site || '', cx, by + bh + u * .06);
  const st = /^non$/i.test(c.stamp || '') ? '' : String(c.stamp ?? (p.remise || (p.prix === 'Gratuit' ? 'GRATUIT' : ''))).toUpperCase();
  if (st && local > .45) {
    const q = clamp((local - .45) / .16, 0, 1), sx = cx + u * .27, sy = cy - u * .3, s2 = (2.6 - 1.6 * EASE.out(q)) * (q >= 1 ? 1 + .06 * beat : 1), sh = local < .9 && q >= 1 ? Math.sin(local * 90) * u * .006 * (1 - (local - .61) / .29) : 0;
    ctx.save(); ctx.globalAlpha = k * clamp(q * 3, 0, 1); ctx.translate(sx + sh, sy - sh); ctx.rotate(-14 * Math.PI / 180); ctx.scale(s2, s2);
    ctx.font = `700 ${u * (st.length > 5 ? .07 : .1)}px ${MONO}`; const tw = ctx.measureText(st).width, pw = tw + u * .07, phh = u * (st.length > 5 ? .11 : .14);
    ctx.fillStyle = acc; ctx.fillRect(-pw / 2, -phh / 2, pw, phh); ctx.strokeStyle = AB.papier; ctx.lineWidth = u * .006; ctx.strokeRect(-pw / 2 + u * .012, -phh / 2 + u * .012, pw - u * .024, phh - u * .024);
    ctx.fillStyle = AB.papier; ctx.fillText(st, 0, u * .004); ctx.restore();
  }
  ctx.restore(); return [0, 0, w, h];
}
/* neige en pixels (édition Noël) : carrés blancs et quelques braises orange, calculés à partir du temps */
function neige(ctx, c, t, local, w, h) {
  const u = Math.min(w, h), n = c.n || 170, a = clamp(local / .5, 0, 1) * clamp((c.l - local) / .5, 0, 1) * val(c, 'opacity', local) / 100, acc = accOf(prod(c));
  const hsh = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  ctx.save(); ctx.globalAlpha *= a;
  for (let i = 0; i < n; i++) {
    const sz = Math.round(u * (.004 + .006 * hsh(i + 3)) / 2) * 2 || 2, sp = u * (.05 + .1 * hsh(i + 7)), y = ((hsh(i + 11) * (h + u * .1) + t * sp) % (h + u * .1)) - u * .05, x = (hsh(i) * w + Math.sin(t * .9 + i) * u * .02 + w) % w;
    ctx.fillStyle = hsh(i + 19) < .08 ? acc : `rgba(244,244,240,${.55 + .45 * hsh(i + 23)})`; ctx.fillRect(Math.round(x / sz) * sz, Math.round(y / sz) * sz, sz, sz);
  }
  ctx.restore(); return null;
}
function overlay(ctx, c, m, local, w, h) {
  if (!m || !m.el) return null; const V = p => val(c, p, local), iw = m.el.naturalWidth || 1, ih = m.el.naturalHeight || 1, bw = w * V('scale') / 100, bh = bw * ih / iw, k = EASE.rebond(clamp(local / .25, 0, 1));
  const cx = w / 2 + V('x') / 100 * w, cy = h / 2 + V('y') / 100 * h;
  ctx.save(); ctx.globalAlpha *= V('opacity') / 100; ctx.translate(cx, cy); ctx.rotate(V('rot') * Math.PI / 180); ctx.scale(k, k); ctx.drawImage(m.el, -bw / 2, -bh / 2, bw, bh); ctx.restore();
  return [cx - bw / 2, cy - bh / 2, bw, bh];
}
function layer3d(ctx, c, local, L, w, h) {
  if (!G.OK) return null;
  const { img, bb } = G.d3(c, local, prod(c), L, w, h, mBy);
  const a = clamp(local / .12, 0, 1) * clamp((c.l - local) / .15, 0, 1) * val(c, 'opacity', local) / 100;
  ctx.save(); ctx.globalAlpha *= a;
  if (c.glow) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = `blur(${Math.round(Math.min(w, h) * .012 * c.glow / 50)}px)`; ctx.globalAlpha *= .9; ctx.drawImage(img, 0, 0, w, h); ctx.restore(); }
  ctx.drawImage(img, 0, 0, w, h); ctx.restore();
  return bb;
}

/* dessine une image complète. opts.fetch(m, t) fournit l'image exacte d'un rush (export) */
export function render(ctx, t, opts = {}) {
  const w = ctx.canvas.width, h = ctx.canvas.height, u = Math.min(w, h), boxes = [];
  ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  const L = level(t), act = tr => S.on[tr] || tr === 'm' ? S.clips.filter(c => c.tr === tr && t >= c.s && t < c.s + c.l) : [];
  if (!S.clips.length) { ctx.fillStyle = '#6b6e75'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 ${u * .04}px Inter, sans-serif`; ctx.fillText('Importe une capture ou lance « Monter avec Claude »', w / 2, h / 2); }
  act('v').forEach(c => {
    const local = t - c.s, m = c.m && mBy(c.m);
    if (c.k === 'gen') { if (G.OK) { ctx.save(); ctx.globalAlpha = val(c, 'opacity', local) / 100; ctx.drawImage(G.gen(c, local, prod(c), L, w, h), 0, 0, w, h); ctx.restore(); } }
    else if (c.k === 'color') { ctx.save(); ctx.globalAlpha = val(c, 'opacity', local) / 100; ctx.fillStyle = c.bg; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    else if (m) { cover(ctx, c, m, local, w, h, opts.fetch); boxes.push([c, [0, 0, w, h]]); }
  });
  act('d').forEach(c => { const bb = layer3d(ctx, c, t - c.s, L, w, h); if (bb) boxes.push([c, bb]); });
  act('e').forEach(c => {
    const local = t - c.s; let bb = null;
    if (c.k === 'badge') bb = (c.v === 'hud' ? badgeHud : badge)(ctx, c, local, w, h); else if (c.k === 'cta') bb = (c.v === 'hud' ? ctaHud : cta)(ctx, c, local, w, h); else if (c.k === 'neige') bb = neige(ctx, c, t, local, w, h); else if (c.k === 'overlay' || c.k === 'image') bb = overlay(ctx, c, mBy(c.m), local, w, h);
    if (bb) boxes.push([c, bb]);
  });
  const fl = act('x');
  if (fl.length && G.OK) ctx.drawImage(G.post(ctx.canvas, fl.map(c => ({ fxk: c.fxk, amt: val(c, 'amt', t - c.s) / 100 * clamp((t - c.s) / .08, 0, 1) * clamp((c.s + c.l - t) / .08, 0, 1) })), t, L * (fl[0].react ?? 60) / 100), 0, 0, w, h);
  act('t').forEach(c => boxes.push([c, rich(ctx, c, t - c.s, w, h)]));
  if (!opts.clean) {
    if (S.safeOn && h > w) { ctx.save(); ctx.fillStyle = 'rgba(224,35,46,.16)'; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.setLineDash([14, 10]); ctx.lineWidth = 3; [[w * .86, h * .42, w * .14, h * .4], [0, h * .82, w, h * .18], [0, 0, w, h * .065]].forEach(r => { ctx.fillRect(...r); ctx.strokeRect(...r); }); ctx.restore(); }
    const sel = boxes.find(b => b[0].id === S.selId);
    if (sel && sel[0].tr !== 'v') {
      const [x, y, bw, bh] = sel[1]; ctx.save(); ctx.strokeStyle = '#5b8cff'; ctx.lineWidth = Math.max(2, u * .003); ctx.setLineDash([]); ctx.strokeRect(x, y, bw, bh);
      ctx.fillStyle = '#fff'; const hs = u * .012;[[x, y], [x + bw, y], [x, y + bh], [x + bw, y + bh]].forEach(([a, b]) => { ctx.fillRect(a - hs / 2, b - hs / 2, hs, hs); ctx.strokeRect(a - hs / 2, b - hs / 2, hs, hs); }); ctx.restore();
    }
  }
  return boxes;
}
