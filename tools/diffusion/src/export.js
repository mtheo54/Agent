/* Export image par image (indépendant de la vitesse de la machine) : MP4 H.264/AAC si possible, sinon WebM. */
import { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource, Input, BlobSource, ALL_FORMATS, CanvasSink, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, QUALITY_HIGH } from 'mediabunny';
import { S, mBy, dur, DIM } from './state.js';
import { FPS, clamp } from './util.js';
import { render } from './draw.js';
import { decodeAudio } from './media.js';

async function mixAudio(D) {
  const clips = S.clips.filter(c => (c.k === 'video' || c.k === 'audio') && c.m && S.on[c.tr] !== false);
  if (!clips.length) return null;
  const ac = new OfflineAudioContext(2, Math.ceil(D * 48000), 48000); let any = false;
  for (const c of clips) {
    const m = mBy(c.m); if (!m || m.demo || !m.file) continue; const buf = await decodeAudio(m); if (!buf) continue;
    const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = buf; src.connect(g); g.connect(ac.destination);
    const v = c.vol ?? 1, f = c.fade || 0;
    if (f > 0) { g.gain.setValueAtTime(0, c.s); g.gain.linearRampToValueAtTime(v, c.s + Math.min(f, c.l / 2)); g.gain.setValueAtTime(v, Math.max(c.s, c.s + c.l - f)); g.gain.linearRampToValueAtTime(0, c.s + c.l); }
    else g.gain.value = v;
    src.playbackRate.value = c.rate || 1; src.start(c.s, c.i, c.l * (c.rate || 1)); any = true;
  }
  return any ? ac.startRendering() : null;
}

/* snaps : instants (s) dont on garde l'image, pour faire juger le montage (Claude : une image JPEG par instant ;
   OMNIS : une planche PPM, les images côte à côte). */
export async function exportVideo({ onProgress, isCancelled, snaps = [], imagesSeules = false }) {
  const D = dur(); if (!D) throw new Error('vide');
  if (imagesSeules) return imagesClees(D, snaps, onProgress, isCancelled);
  const cv = document.createElement('canvas'); [cv.width, cv.height] = DIM(S.ratio); await document.fonts.ready;
  const ctx = cv.getContext('2d', { willReadFrequently: false });
  let fmt = new Mp4OutputFormat({ fastStart: 'in-memory' });
  let vc = await getFirstEncodableVideoCodec(fmt.getSupportedVideoCodecs().filter(c => c === 'avc' || c === 'hevc'), { width: cv.width, height: cv.height, quality: QUALITY_HIGH });
  if (!vc) { fmt = new WebMOutputFormat(); vc = await getFirstEncodableVideoCodec(fmt.getSupportedVideoCodecs(), { width: cv.width, height: cv.height, quality: QUALITY_HIGH }); }
  if (!vc) throw new Error('codec');
  const out = new Output({ format: fmt, target: new BufferTarget() });
  const vs = new CanvasSource(cv, { codec: vc, quality: QUALITY_HIGH, keyFrameInterval: 1 }); out.addVideoTrack(vs, { frameRate: FPS });
  onProgress(0, 'Mixage du son');
  const mix = await mixAudio(D); let as = null;
  if (mix) { const acod = await getFirstEncodableAudioCodec(fmt.getSupportedAudioCodecs(), { numberOfChannels: 2, sampleRate: 48000, quality: QUALITY_HIGH }); if (acod) { as = new AudioBufferSource({ codec: acod, quality: QUALITY_HIGH }); out.addAudioTrack(as); } }
  await out.start();
  if (as) await as.add(mix);
  /* décodeurs exacts pour chaque rush vidéo. Chaque plan lit son rush dans l'ordre avec un seul décodeur
     (canvasesAtTimestamps : chaque paquet décodé une fois) : demander chaque image à part (getCanvas) redécodait depuis
     l'image clé précédente à chaque image, soit des dizaines de décodages par image sur une capture d'écran. */
  const tracks = new Map(), frames = new Map(), N = Math.round(D * FPS);
  for (const c of S.clips) { const m = c.m && mBy(c.m); if (m && m.type === 'video' && !m.demo && m.file && !tracks.has(m.id)) { const inp = new Input({ source: new BlobSource(m.file), formats: ALL_FORMATS }); const tr = await inp.getPrimaryVideoTrack(); tracks.set(m.id, tr && await tr.canDecode() ? tr : null); } }
  const srcT = (c, t) => clamp(c.i + (t - c.s) * (c.rate || 1), 0, 1e9);
  const lecteurs = new Map(); /* plan -> itérateur de ses images, dans l'ordre */
  const lecteur = c => {
    if (lecteurs.has(c)) return lecteurs.get(c);
    const tr = tracks.get(c.m); if (!tr) { lecteurs.set(c, null); return null; }
    /* exactement les images où la boucle de rendu demandera ce plan (même test), dans l'ordre : la vitesse est positive */
    const ts = []; for (let i = 0; i < N; i++) { const t = i / FPS; if (t >= c.s && t < c.s + c.l) ts.push(srcT(c, t)); }
    const it = new CanvasSink(tr, { poolSize: 2 }).canvasesAtTimestamps(ts)[Symbol.asyncIterator]();
    lecteurs.set(c, it); return it;
  };
  const want = new Map(snaps.map((t, k) => [Math.min(N - 1, Math.max(0, Math.round(t * FPS))), k])), shots = [];
  for (let i = 0; i < N; i++) {
    if (isCancelled()) { for (const it of lecteurs.values()) if (it) it.return().catch(() => { }); await out.cancel(); return null; }
    const t = i / FPS;
    frames.clear();
    for (const c of S.clips) {
      if (c.tr !== 'v' || !c.m) continue;
      if (t >= c.s + c.l) { const it = lecteurs.get(c); if (it) { it.return().catch(() => { }); lecteurs.set(c, null); } continue; } /* plan fini : son décodeur est libéré */
      if (t < c.s) continue; const it = lecteur(c); if (!it) continue;
      const st = srcT(c, t), w = (await it.next()).value; if (w) frames.set(c.m + '@' + st.toFixed(3), w.canvas);
    }
    render(ctx, t, { clean: true, fetch: (m, srcT) => frames.get(m.id + '@' + srcT.toFixed(3)) || m.el });
    if (want.has(i)) { const sc = document.createElement('canvas'); sc.width = 360; sc.height = Math.round(360 * cv.height / cv.width); sc.getContext('2d').drawImage(cv, 0, 0, sc.width, sc.height); shots[want.get(i)] = { t, cv: sc }; }
    await vs.add(t, 1 / FPS);
    if (i % 3 === 0) onProgress(i / N, 'Rendu des images');
  }
  for (const it of lecteurs.values()) if (it) it.return().catch(() => { });
  vs.close(); if (as) as.close();
  onProgress(1, 'Finalisation');
  await out.finalize();
  const mime = fmt instanceof Mp4OutputFormat ? 'video/mp4' : 'video/webm';
  return { blob: new Blob([out.target.buffer], { type: mime }), ext: mime === 'video/mp4' ? 'mp4' : 'webm', codec: vc, w: cv.width, h: cv.height, D, ...(snaps.length ? keyframes(shots.filter(Boolean)) : {}) };
}

/* seulement les images clés, sans encoder la vidéo : pour faire juger un montage à l'atelier. Rendre et encoder toute la
   vidéo pour en montrer 6 images coûtait un rendu complet à chaque tour (1 à 2 min) ; ici, quelques secondes. */
async function imagesClees(D, snaps, onProgress, isCancelled) {
  const cv = document.createElement('canvas'); [cv.width, cv.height] = DIM(S.ratio); await document.fonts.ready;
  const ctx = cv.getContext('2d'), N = Math.round(D * FPS), sinks = new Map(), frames = new Map(), shots = [];
  for (const c of S.clips) { const m = c.m && mBy(c.m); if (m && m.type === 'video' && !m.demo && m.file && !sinks.has(m.id)) { const inp = new Input({ source: new BlobSource(m.file), formats: ALL_FORMATS }); const tr = await inp.getPrimaryVideoTrack(); sinks.set(m.id, tr && await tr.canDecode() ? new CanvasSink(tr, { poolSize: 0 }) : null); } }
  const idx = [...new Set(snaps.map(t => Math.min(N - 1, Math.max(0, Math.round(t * FPS)))))].sort((a, b) => a - b);
  for (const [n, i] of idx.entries()) {
    if (isCancelled()) return null;
    const t = i / FPS; frames.clear();
    for (const c of S.clips) {
      if (c.tr !== 'v' || t < c.s || t >= c.s + c.l) continue; const sk = sinks.get(c.m); if (!sk) continue;
      const st = c.i + (t - c.s) * (c.rate || 1), w = await sk.getCanvas(clamp(st, 0, 1e9)); if (w) frames.set(c.m + '@' + st.toFixed(3), w.canvas);
    }
    render(ctx, t, { clean: true, fetch: (m, srcT) => frames.get(m.id + '@' + srcT.toFixed(3)) || m.el });
    const sc = document.createElement('canvas'); sc.width = 360; sc.height = Math.round(360 * cv.height / cv.width); sc.getContext('2d').drawImage(cv, 0, 0, sc.width, sc.height);
    shots.push({ t, cv: sc, i }); onProgress((n + 1) / idx.length, 'Images clés');
  }
  /* même ordre que les instants demandés */
  const par = new Map(shots.map(x => [x.i, x])), ord = snaps.map(t => par.get(Math.min(N - 1, Math.max(0, Math.round(t * FPS))))).filter(Boolean);
  return { blob: null, D, w: cv.width, h: cv.height, ...keyframes(ord) };
}

/* images clés -> JPEG (base64) pour Claude, planche PPM (P6) pour OMNIS */
function keyframes(shots) {
  if (!shots.length) return {};
  const jpegs = shots.map(s => s.cv.toDataURL('image/jpeg', 0.8).split(',')[1]);
  const w = 180, h = Math.round(w * shots[0].cv.height / shots[0].cv.width), pc = document.createElement('canvas'); pc.width = w * shots.length; pc.height = h;
  const g = pc.getContext('2d'); shots.forEach((s, k) => g.drawImage(s.cv, k * w, 0, w, h));
  const px = g.getImageData(0, 0, pc.width, pc.height).data, head = new TextEncoder().encode(`P6\n${pc.width} ${pc.height}\n255\n`), ppm = new Uint8Array(head.length + pc.width * pc.height * 3);
  ppm.set(head); for (let i = 0, o = head.length; i < px.length; i += 4) { ppm[o++] = px[i]; ppm[o++] = px[i + 1]; ppm[o++] = px[i + 2]; }
  return { snaps: shots.map((s, k) => ({ t: Math.round(s.t * 10) / 10, jpeg: jpegs[k] })), planche: ppm.buffer };
}
