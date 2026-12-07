/* Moteur 3D réel (three.js) : modèles importés GLB/GLTF/OBJ/FBX/STL/PLY/USDZ, HDRI, texte extrudé,
   ombres portées sur la vidéo, et passes d'effets GLSL façon TouchDesigner. Tout est rendu hors écran. */
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import opentype from 'opentype.js';
import { clamp, EASE } from './util.js';
import { val } from './state.js';

export const OK = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch (e) { return false; } })();
let R = null, W = 0, H = 0, RT = [], FB = [], fbT = -1, ENV = null;
function init() {
  if (R) return R;
  R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.setPixelRatio(1); R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  const pm = new T.PMREMGenerator(R); ENV = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  return R;
}
const mkRT = () => new T.WebGLRenderTarget(W, H, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false });
function size(w, h) { init(); if (w === W && h === H) return; W = w; H = h; R.setSize(w, h, false); [...RT, ...FB].forEach(r => r.dispose()); RT = [mkRT(), mkRT()]; FB = [mkRT(), mkRT()]; fbT = -1; }

/* ---------- import de modèles ---------- */
const draco = new DRACOLoader(); draco.setDecoderPath('draco/');
const gltfL = new GLTFLoader(); gltfL.setDRACOLoader(draco); gltfL.setMeshoptDecoder(MeshoptDecoder);
export const MODEL_EXT = ['glb', 'gltf', 'obj', 'fbx', 'stl', 'ply', 'usdz'];
export const HDR_EXT = ['hdr'];
export async function loadModel(file) {
  const ext = file.name.split('.').pop().toLowerCase(), buf = await file.arrayBuffer();
  let obj, anims = [];
  if (ext === 'glb' || ext === 'gltf') {
    const g = await new Promise((ok, ko) => gltfL.parse(ext === 'gltf' ? new TextDecoder().decode(buf) : buf, '', ok, ko));
    obj = g.scene; anims = g.animations || [];
  } else if (ext === 'fbx') { obj = new FBXLoader().parse(buf, ''); anims = obj.animations || []; }
  else if (ext === 'obj') obj = new OBJLoader().parse(new TextDecoder().decode(buf));
  else if (ext === 'usdz') obj = new USDLoader().parse(buf);
  else {
    const geo = ext === 'stl' ? new STLLoader().parse(buf) : new PLYLoader().parse(buf); geo.computeVertexNormals();
    obj = new T.Mesh(geo, new T.MeshStandardMaterial({ color: geo.hasAttribute('color') ? 0xffffff : 0xbfc3c9, vertexColors: geo.hasAttribute('color'), metalness: .2, roughness: .45 }));
  }
  /* recentrer et ramener à une taille unité */
  const box = new T.Box3().setFromObject(obj), sz = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3());
  const k = 2 / Math.max(sz.x, sz.y, sz.z, 1e-6), wrap = new T.Group();
  obj.position.sub(ctr); wrap.add(obj); wrap.scale.setScalar(k);
  let tris = 0; obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const g = o.geometry; tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; } });
  return { obj: wrap, anims, tris: Math.round(tris), ext };
}
export async function loadHDR(file) {
  init(); const url = URL.createObjectURL(file);
  try { const tex = await new HDRLoader().loadAsync(url); tex.mapping = T.EquirectangularReflectionMapping; const pm = new T.PMREMGenerator(R); const env = pm.fromEquirectangular(tex).texture; pm.dispose(); return { env, tex }; }
  finally { URL.revokeObjectURL(url); }
}
/* vignette d'un modèle (pour la bibliothèque) */
export function thumbModel(m) {
  size(Math.max(W, 2), Math.max(H, 2));
  const sc = new T.Scene(); sc.environment = ENV; const o = m.obj.clone(true); sc.add(o); sc.add(new T.DirectionalLight(0xffffff, 2).translateX(2).translateY(3).translateZ(4));
  const cam = new T.PerspectiveCamera(30, 16 / 9, .1, 50); cam.position.set(2.6, 1.6, 4.4); cam.lookAt(0, 0, 0);
  const rt = new T.WebGLRenderTarget(320, 180, { samples: 4 }); R.setRenderTarget(rt); R.setClearColor(0x1b1d22, 1); R.clear(); R.render(sc, cam);
  const px = new Uint8Array(320 * 180 * 4); R.readRenderTargetPixels(rt, 0, 0, 320, 180, px); R.setRenderTarget(null); R.setClearColor(0, 0); rt.dispose();
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), id = g.createImageData(320, 180);
  for (let y = 0; y < 180; y++) id.data.set(px.subarray((179 - y) * 1280, (180 - y) * 1280), y * 1280);
  g.putImageData(id, 0, 0); return c.toDataURL('image/jpeg', .8);
}

/* ---------- texte 3D extrudé (vraie géométrie à partir de la police) ---------- */
let FONT = null; const fontP = fetch('fonts/montserrat-latin-900-normal.woff').then(r => r.arrayBuffer()).then(b => { FONT = opentype.parse(b); }).catch(() => { });
export const fontReady = () => fontP;
function textGeo(txt, depth, bevel) {
  if (!FONT) return null;
  const path = FONT.getPath(txt || ' ', 0, 0, 1), sp = new T.ShapePath();
  for (const c of path.commands) {
    if (c.type === 'M') sp.moveTo(c.x, -c.y); else if (c.type === 'L') sp.lineTo(c.x, -c.y);
    else if (c.type === 'Q') sp.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y); else if (c.type === 'C') sp.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
  }
  const shapes = sp.toShapes(false);
  const geo = new T.ExtrudeGeometry(shapes, { depth, curveSegments: 10, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * .6, bevelSegments: 4 });
  geo.computeBoundingBox(); const b = geo.boundingBox; geo.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -depth / 2);
  return geo;
}

/* ---------- matières ---------- */
export const MATS = [['origine', 'Matière d\'origine'], ['chrome', 'Chrome miroir'], ['or', 'Métal coloré'], ['laque', 'Laqué brillant'], ['verre', 'Verre'], ['mat', 'Plastique mat'], ['neon', 'Néon lumineux'], ['fil', 'Fil de fer']];
function material(kind, acc) {
  switch (kind) {
    case 'chrome': return new T.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .05 });
    case 'or': return new T.MeshStandardMaterial({ color: acc, metalness: 1, roughness: .22 });
    case 'laque': return new T.MeshPhysicalMaterial({ color: acc, metalness: .1, roughness: .28, clearcoat: 1, clearcoatRoughness: .05 });
    case 'verre': return new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .04, transmission: 1, thickness: .6, ior: 1.45, attenuationColor: acc, attenuationDistance: 1.6 });
    case 'mat': return new T.MeshStandardMaterial({ color: acc, metalness: 0, roughness: .8 });
    case 'neon': return new T.MeshBasicMaterial({ color: acc.clone().multiplyScalar(1.6), toneMapped: false });
    case 'fil': return new T.MeshBasicMaterial({ color: acc, wireframe: true, toneMapped: false });
    default: return null;
  }
}
const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
function labelCanvas(P) {
  /* plaque à la charte ABRASION : noir, grille, nom en pixels, référence en mono, accent orange */
  const c = document.createElement('canvas'); c.width = 1200; c.height = 750; const g = c.getContext('2d'), A = P.a || P.c;
  g.fillStyle = '#0D0D0D'; g.fillRect(0, 0, 1200, 750);
  g.strokeStyle = 'rgba(244,244,240,.07)'; g.lineWidth = 2; for (let x = 0; x < 1200; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 750); g.stroke(); } for (let y = 0; y < 750; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(1200, y); g.stroke(); }
  g.fillStyle = A; g.fillRect(1050, 90, 60, 60); g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(244,244,240,.62)'; g.font = '500 40px "JetBrains Mono", monospace'; g.fillText(`${P.marque || 'ABRASION'} // SPEC.NO ${P.spec || ''}`, 94, 150);
  const N = P.n.toUpperCase(); let px = 230; g.font = `700 ${px}px Silkscreen, monospace`; while (g.measureText(N).width > 1000 && px > 80) { px -= 10; g.font = `700 ${px}px Silkscreen, monospace`; }
  g.fillStyle = A; g.fillText(N, 104, 440); g.fillStyle = '#F4F4F0'; g.fillText(N, 94, 430);
  g.fillStyle = 'rgba(244,244,240,.8)'; let fs = 40; g.font = `500 ${fs}px "JetBrains Mono", monospace`; const d = (P.d || '').toUpperCase(); while (g.measureText(d).width > 1020 && fs > 20) { fs -= 2; g.font = `500 ${fs}px "JetBrains Mono", monospace`; } g.fillText(d, 94, 540);
  g.fillStyle = A; g.fillRect(94, 600, 180, 12); return c;
}

/* ---------- construction d'une scène par calque ---------- */
const cache = new Map();
function dispose(e) { e.sc.traverse(o => { if (o.geometry) o.geometry.dispose(); [].concat(o.material || []).forEach(m => { if (m.map && m.map !== dot) m.map.dispose(); m.dispose && m.dispose(); }); }); }
function build(c, P, media) {
  const acc = new T.Color(P.a || P.c), sc = new T.Scene(), root = new T.Group(), pivot = new T.Group(); pivot.add(root); sc.add(pivot);
  const hdr = c.env && media(c.env); sc.environment = hdr && hdr.env ? hdr.env : ENV; sc.environmentIntensity = (c.envI ?? 100) / 100;
  sc.add(new T.AmbientLight(0xffffff, .15));
  const key = new T.DirectionalLight(0xffffff, (c.lumI ?? 100) / 100 * 2.2); key.position.set(-3, 5, 5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 20 }); key.shadow.bias = -.0004; key.shadow.radius = 6; sc.add(key);
  const rim = new T.PointLight(acc, 6, 30); rim.position.set(3, -1.5, -2.5); sc.add(rim);
  const ground = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: .45 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.visible = false; sc.add(ground);
  let mixer = null, act = null, upd = null, bw = 2;
  const k3 = c.k3;
  if (k3 === 'modele') {
    const m = media(c.m);
    if (m && m.obj) {
      const o = m.anims.length ? SkeletonUtils.clone(m.obj) : m.obj.clone(true); root.add(o);
      const mk = material(c.mat || 'origine', acc);
      if (mk) o.traverse(x => { if (x.isMesh) x.material = mk; });
      if (m.anims.length) { mixer = new T.AnimationMixer(o); act = mixer.clipAction(m.anims[clamp(c.anim3 | 0, 0, m.anims.length - 1)]); act.play(); }
    }
  } else if (k3 === 'texte') {
    const geo = textGeo(c.txt || P.n, (c.depth ?? 30) / 100, (c.bevel ?? 3) / 100);
    if (geo) {
      const face = material(c.mat && c.mat !== 'origine' ? c.mat : 'laque', acc) || material('laque', acc);
      const side = c.mat === 'chrome' || c.mat === 'verre' || c.mat === 'neon' || c.mat === 'fil' ? face : new T.MeshStandardMaterial({ color: acc.clone().multiplyScalar(.55), metalness: .6, roughness: .3 });
      const mesh = new T.Mesh(geo, [face, side]); mesh.castShadow = true; root.add(mesh); bw = geo.boundingBox.max.x - geo.boundingBox.min.x;
      const fit = 2.6 / Math.max(bw, .5); root.scale.setScalar(fit); bw = 2.6;
    }
  } else if (k3 === 'carte') {
    const w = 2.4, h = 1.5, r = .18, s = new T.Shape(); s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const geo = new T.ExtrudeGeometry(s, { depth: .14, bevelEnabled: true, bevelThickness: .04, bevelSize: .04, bevelSegments: 5, curveSegments: 14 }); geo.translate(0, 0, -.07);
    const tex = new T.CanvasTexture(labelCanvas(P)); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; tex.repeat.set(1 / w, 1 / h); tex.offset.set(.5, .5);
    const mesh = new T.Mesh(geo, [new T.MeshPhysicalMaterial({ map: tex, metalness: .2, roughness: .3, clearcoat: .6 }), new T.MeshStandardMaterial({ color: acc, metalness: 1, roughness: .2 })]); mesh.castShadow = true; root.add(mesh); bw = w;
  } else if (k3 === 'objet') {
    const geo = c.forme === 'tore' ? new T.TorusGeometry(1, .36, 64, 180) : c.forme === 'cristal' ? new T.IcosahedronGeometry(1.15, 0) : c.forme === 'sphere' ? new T.SphereGeometry(1.1, 128, 96) : c.forme === 'cube' ? new T.BoxGeometry(1.5, 1.5, 1.5, 1, 1, 1) : new T.TorusKnotGeometry(.82, .27, 260, 36);
    const mat = material(c.mat && c.mat !== 'origine' ? c.mat : 'chrome', acc); if (c.forme === 'cristal' && mat.flatShading !== undefined) mat.flatShading = true;
    const mesh = new T.Mesh(geo, mat); mesh.castShadow = true; root.add(mesh); bw = 2.4;
    if (c.forme === 'sphere') { const base = geo.attributes.position.array.slice(0); upd = (l, L) => { const p = geo.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const x = base[i], y = base[i + 1], z = base[i + 2], n = 1 + .09 * (1 + L * 2) * Math.sin(x * 4 + l * 2.2) * Math.sin(y * 4 + l * 1.7) * Math.sin(z * 4 + l * 1.3); p[i] = x * n; p[i + 1] = y * n; p[i + 2] = z * n; } geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); }; }
  } else if (k3 === 'particules') {
    const N = 3000, pos = new Float32Array(N * 3), z0 = new Float32Array(N); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) { const a = rnd() * 6.283, r = .35 + rnd() * 3.6; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.sin(a) * r; z0[i] = rnd() * 45; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    root.add(new T.Points(geo, new T.PointsMaterial({ size: .07, map: dot, color: acc.clone().lerp(new T.Color(0xffffff), .45), transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })));
    bw = 0; upd = (l, L, react) => { for (let i = 0; i < N; i++) pos[i * 3 + 2] = ((z0[i] + l * (9 + react * 6) + L * react * 2.5) % 45) - 40; geo.attributes.position.needsUpdate = true; root.rotation.z = l * .12; };
  }
  return { sc, root, pivot, ground, key, mixer, act, upd, bw };
}
const keyOf = (c, P, media) => { const m = c.m && media(c.m), e = c.env && media(c.env); return [c.k3, c.txt, c.depth, c.bevel, P.n, P.d, P.c, c.forme, c.mat, c.anim3, m && m.id, e && e.id, c.envI, c.lumI, !!FONT].join('|'); };

/* rendu d'un calque 3D à l'instant local. Retourne le canvas et le cadre à l'écran (pour la sélection). */
const cam = new T.PerspectiveCamera(35, 1, .1, 200);
export function d3(c, local, P, L, w, h, media) {
  size(w, h); let e = cache.get(c.id); const k = keyOf(c, P, media);
  if (!e || e.key !== k) { if (e) dispose(e); e = { ...build(c, P, media), key: k }; cache.set(c.id, e); }
  cam.aspect = w / h; cam.fov = c.fov || 35; cam.position.set(0, 0, 7); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  const vh = 2 * 7 * Math.tan(cam.fov / 2 * Math.PI / 180), vw = vh * w / h, react = (c.react || 0) / 100;
  const V = p => val(c, p, local);
  let s = e.bw ? Math.min(vw * .84, vh * .62) / e.bw : 1; s *= V('scale') / 100 * (1 + .25 * react * L);
  /* mouvement automatique (en plus des images clés) */
  let rx = 0, ry = 0, py = 0, pz = 0; const an = c.anim || 'fixe';
  if (an === 'entree') { const q = EASE.out(clamp(local / .9, 0, 1)); pz = -9 * (1 - q); ry = -1.3 * (1 - q) + .18 * Math.sin(local * .9); rx = .35 * (1 - q); }
  else if (an === 'rotation') ry = local * 1.3;
  else if (an === 'flottement') { py = .07 * Math.sin(local * 2); ry = .38 * Math.sin(local * .9); rx = .12 * Math.sin(local * 1.3); }
  else if (an === 'orbite') { ry = local * .7; rx = .3; }
  const D = Math.PI / 180;
  e.pivot.position.set(V('x') / 100 * vw, -V('y') / 100 * vh + py, V('z') + pz);
  e.pivot.rotation.set(V('rx') * D + rx, V('ry') * D + ry, V('rz') * D);
  e.pivot.scale.setScalar(s);
  if (e.mixer) { e.act.timeScale = 1; e.mixer.setTime(local * (c.speed3 ?? 1)); }
  if (e.upd) e.upd(local, L, react);
  /* sol qui reçoit l'ombre, posé sous l'objet */
  e.ground.visible = !!c.shadow;
  if (c.shadow) { e.pivot.updateMatrixWorld(true); const b = new T.Box3().setFromObject(e.root); e.ground.position.y = b.min.y - .002; }
  R.toneMapping = T.AgXToneMapping; R.toneMappingExposure = (c.expo ?? 100) / 100; R.outputColorSpace = T.SRGBColorSpace;
  R.setRenderTarget(null); R.setClearColor(0, 0); R.clear(); R.render(e.sc, cam);
  /* cadre à l'écran */
  let bb = null;
  if (e.bw || c.k3 === 'modele') {
    const b = new T.Box3().setFromObject(e.root);
    if (!b.isEmpty()) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const v = new T.Vector3();
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      bb = [(x0 + 1) / 2 * w, (1 - y1) / 2 * h, (x1 - x0) / 2 * w, (y1 - y0) / 2 * h];
    }
  }
  return { img: R.domElement, bb };
}
export function forget(ids) { for (const [k, e] of cache) if (!ids.has(k)) { dispose(e); cache.delete(k); } }

/* ---------- passes plein écran ---------- */
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HEAD = `varying vec2 vUv;uniform sampler2D tD;uniform sampler2D tP;uniform float uA,uT,uL,uM,uS;uniform vec2 uR;uniform vec3 uC;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
`;
const FS = {
  copy: 'void main(){gl_FragColor=vec4(texture2D(tD,vUv).rgb,1.);}',
  glitch: `void main(){float a=uA*(.35+uL*1.3);float fr=floor(uT*14.);float band=floor(vUv.y*22.+hash(vec2(fr,1.))*9.);float r=hash(vec2(band,fr));vec2 uv=vUv;
 if(r>1.-a*.55)uv.x+=(hash(vec2(band,fr+3.))-.5)*a*.3;float sh=a*.014*(1.+r);
 vec3 c=vec3(texture2D(tD,uv+vec2(sh,0.)).r,texture2D(tD,uv).g,texture2D(tD,uv-vec2(sh,0.)).b);
 c+=(hash(vUv*uR+fr)-.5)*a*.16;c*=1.-a*.18*step(.5,fract(vUv.y*uR.y*.22));gl_FragColor=vec4(c,1.);}`,
  feedback: `void main(){vec2 p=vUv-.5;float z=1.-.01*uA-.018*uL*uA;float an=.006*uA;p=mat2(cos(an),-sin(an),sin(an),cos(an))*p*z;
 vec3 prev=texture2D(tP,p+.5).rgb;vec3 cur=texture2D(tD,vUv).rgb;gl_FragColor=vec4(max(cur,prev*(.84+.13*uA)),1.);}`,
  kaleido: `void main(){float ar=uR.x/uR.y;vec2 p=vUv-.5;p.x*=ar;float r=length(p)*(1.-uL*.12*uA);float an=atan(p.y,p.x)+uT*.25;float seg=6.2831853/(3.+floor(uA*7.));
 an=mod(an,seg);an=abs(an-seg*.5);vec2 q=vec2(cos(an),sin(an))*r;q.x/=ar;vec3 k=texture2D(tD,q+.5).rgb;gl_FragColor=vec4(mix(texture2D(tD,vUv).rgb,k,clamp(uA*1.6,0.,1.)),1.);}`,
  liquide: `void main(){vec2 uv=vUv;float n=fbm(uv*3.5+vec2(0.,uT*.5)),m=fbm(uv*3.5+vec2(5.2,1.3)-uT*.45);uv+=(vec2(n,m)-.5)*uA*(.09+uL*.12);
 gl_FragColor=vec4(texture2D(tD,uv).rgb,1.);}`,
  pixels: `void main(){float cells=mix(200.,26.,uA);vec2 g=vec2(cells,cells*uR.y/uR.x);vec2 id=(floor(vUv*g)+.5)/g;vec3 c=texture2D(tD,id).rgb;
 vec2 f=fract(vUv*g)-.5;float d=smoothstep(.5,.32,length(f));c=c*d*(1.35+uL*.8);gl_FragColor=vec4(mix(texture2D(tD,vUv).rgb,c,clamp(uA*1.8,0.,1.)),1.);}`,
  grain: `void main(){vec3 c=texture2D(tD,vUv).rgb;float g=hash(vUv*uR*.5+fract(uT*7.))-.5;c+=g*.2*uA;float v=smoothstep(.95,.25,length((vUv-.5)*vec2(1.,uR.y/uR.x*.6)));c*=mix(1.,v,uA*.75);
 c+=uA*(.12+uL*.15)*vec3(1.,.42,.18)*smoothstep(.7,0.,length(vUv-vec2(.92+.06*sin(uT*.7),.12)));gl_FragColor=vec4(c,1.);}`,
  bloom: `void main(){vec3 c=texture2D(tD,vUv).rgb;vec3 s=vec3(0.);float tot=0.;for(int i=0;i<24;i++){float a=float(i)*2.39996;float r=sqrt(float(i)/24.)*.035*(1.+uL);vec2 o=vec2(cos(a),sin(a))*r*vec2(uR.y/uR.x,1.);vec3 k=texture2D(tD,vUv+o).rgb;s+=max(k-.55,0.);tot+=1.;}
 gl_FragColor=vec4(c+s/tot*uA*3.,1.);}`,
  aberration: `void main(){vec2 d=(vUv-.5)*uA*(.025+uL*.03);vec3 c=vec3(texture2D(tD,vUv+d).r,texture2D(tD,vUv).g,texture2D(tD,vUv-d).b);gl_FragColor=vec4(c,1.);}`,
  gen: `void main(){vec2 p=(vUv-.5)*vec2(uR.x/uR.y,1.);float t=uT*uS;vec3 col;
 if(uM<.5){float n=fbm(p*2.2+vec2(t*.15,-t*.1));float m=fbm(p*3.+n*1.6+t*.2);col=mix(vec3(.025,.025,.035),uC,smoothstep(.32,.92,m));col+=pow(smoothstep(.55,1.,n),3.)*(.6+uL*.9);}
 else if(uM<1.5){float r=length(p);float w=pow(sin(r*38.-t*5.-uL*5.)*.5+.5,10.);col=vec3(.015)+uC*w*(1.25-r*1.4)+uC*.2*smoothstep(.55,0.,r)*(1.+uL*2.);}
 else{float hz=-.04;if(p.y<hz){float d=1./(hz-p.y);vec2 g=vec2(p.x*d*1.6,d+t*1.6);vec2 f=abs(fract(g)-.5)*2.;float l=max(smoothstep(.9,1.,f.x),smoothstep(.9,1.,f.y));col=uC*l*clamp((hz-p.y)*3.,0.,1.)*(1.2+uL)+vec3(.02,.01,.04);}
  else{col=mix(uC*.45,vec3(.015,.01,.04),smoothstep(0.,.55,p.y-hz));float sd=length(p-vec2(0.,.2));col=mix(col,mix(vec3(1.,.85,.55),uC,.25),smoothstep(.2+uL*.03,.19,sd)*step(0.,sin((p.y-.2)*90.)+.6-(.2-p.y)*4.));}}
 gl_FragColor=vec4(col,1.);}`
};
export const FXN = { glitch: 'Glitch RVB', feedback: 'Feedback', kaleido: 'Kaléidoscope', liquide: 'Liquide', pixels: 'Pixels LED', grain: 'Grain film', bloom: 'Halo lumineux', aberration: 'Aberration' };
const MAT = {};
const mat = k => MAT[k] || (MAT[k] = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: HEAD + FS[k], depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, tP: { value: null }, uA: { value: 0 }, uT: { value: 0 }, uL: { value: 0 }, uM: { value: 0 }, uS: { value: 1 }, uR: { value: new T.Vector2() }, uC: { value: new T.Color() } } }));
const qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
let srcTex = null, srcCv = null;
function pass(k, u, target) { const m = mat(k); for (const [a, v] of Object.entries(u)) { if (a === 'uR') m.uniforms.uR.value.set(W, H); else if (a === 'uC') m.uniforms.uC.value.set(v); else m.uniforms[a].value = v; } quad.material = m; R.setRenderTarget(target); R.render(qs, qc); }
const plain = () => { R.toneMapping = T.NoToneMapping; R.outputColorSpace = T.LinearSRGBColorSpace; };
export function post(cv, list, time, L) {
  size(cv.width, cv.height); plain();
  if (srcCv !== cv || srcTex.image.width !== srcTex._w || srcTex.image.height !== srcTex._h) { srcTex && srcTex.dispose(); srcTex = new T.CanvasTexture(cv); srcTex._w = cv.width; srcTex._h = cv.height; srcTex.minFilter = T.LinearFilter; srcTex.generateMipmaps = false; srcCv = cv; }
  srcTex.needsUpdate = true; let inp = srcTex;
  list.forEach((f, i) => {
    const u = { tD: inp, uA: f.amt, uT: time, uL: L, uR: 1 };
    if (f.fxk === 'feedback') { u.tP = (fbT < 0 || Math.abs(time - fbT) > .3) ? inp : FB[0].texture; pass('feedback', u, FB[1]); FB.reverse(); fbT = time; inp = FB[0].texture; }
    else { pass(FS[f.fxk] ? f.fxk : 'copy', u, RT[i % 2]); inp = RT[i % 2].texture; }
  });
  pass('copy', { tD: inp, uR: 1 }, null); R.setRenderTarget(null); return R.domElement;
}
export function gen(c, l, P, L, w, h) { size(w, h); plain(); pass('gen', { uT: l, uL: L * (c.react || 0) / 100, uM: c.mode === 'ondes' ? 1 : c.mode === 'grille' ? 2 : 0, uS: c.speed || 1, uC: P.a || P.c, uR: 1 }, null); return R.domElement; }
