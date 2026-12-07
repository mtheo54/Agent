/* Bibliothèque en ligne : modèles 3D et HDRI de Poly Haven (licence CC0, utilisables sans condition, même en pub).
   Un modèle glTF est téléchargé avec ses textures puis rassemblé en un seul fichier .gltf autonome,
   ce qui permet de le garder dans les Récents et de le réutiliser hors ligne. */
const API = 'https://api.polyhaven.com';
const IDX = {};
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/* les noms de Poly Haven sont en anglais : quelques mots français courants sont traduits */
const FR = { chaise: 'chair', fauteuil: 'armchair', table: 'table', arbre: 'tree', plante: 'plant', fleur: 'flower', rocher: 'rock', pierre: 'stone', lampe: 'lamp', bougie: 'candle', tonneau: 'barrel', caisse: 'crate', boite: 'box', bouteille: 'bottle', verre: 'glass', tasse: 'mug', vase: 'vase', livre: 'book', horloge: 'clock', radio: 'radio', television: 'tv', ordinateur: 'computer', clavier: 'keyboard', enceinte: 'speaker', casque: 'helmet', statue: 'statue', buste: 'bust', crane: 'skull', pomme: 'apple', fruit: 'fruit', cafe: 'coffee', etagere: 'shelf', canape: 'sofa', tabouret: 'stool', bureau: 'desk', outil: 'tool', marteau: 'hammer', camera: 'camera', appareil: 'camera', lune: 'moon', bateau: 'boat', voiture: 'car', moto: 'motorcycle', velo: 'bicycle', piano: 'piano', guitare: 'guitar', micro: 'microphone', cable: 'cable', neon: 'neon', ciel: 'sky', nuit: 'night', coucher: 'sunset', studio: 'studio', interieur: 'indoor', exterieur: 'outdoor', foret: 'forest', ville: 'urban', plage: 'beach', neige: 'snow', sapin: 'pine', noel: 'christmas' };
const words = q => norm(q).split(/[^a-z0-9]+/).filter(Boolean).map(w => FR[w] || w);

export async function index(type) {
  if (!IDX[type]) IDX[type] = fetch(`${API}/assets?t=${type}`).then(r => { if (!r.ok) throw new Error('Poly Haven ' + r.status); return r.json(); }).catch(e => { delete IDX[type]; throw e; });
  return IDX[type];
}
/* type : 'models' ou 'hdris' */
export async function search(type, q = '', cat = '') {
  const d = await index(type), ws = words(q);
  return Object.entries(d).map(([id, a]) => ({ id, name: a.name, cats: a.categories || [], tags: a.tags || [], thumb: a.thumbnail_url, dl: a.download_count || 0, hay: norm([id, a.name, ...(a.categories || []), ...(a.tags || [])].join(' ')) }))
    .filter(a => (!cat || a.cats.includes(cat)) && ws.every(w => a.hay.includes(w)))
    .sort((a, b) => b.dl - a.dl);
}
export async function categories(type) { const d = await index(type), n = {}; Object.values(d).forEach(a => (a.categories || []).forEach(c => { if (!c.startsWith('collection')) n[c] = (n[c] || 0) + 1; })); return Object.entries(n).sort((a, b) => b[1] - a[1]).map(x => x[0]); }

const toDataURL = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(b); });
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`Téléchargement refusé (${r.status})`); return r; };

export async function fetchModel(id, res = '1k', onProgress) {
  const files = await (await get(`${API}/files/${id}`)).json(), g = files.gltf && (files.gltf[res] || files.gltf['1k'] || Object.values(files.gltf)[0]);
  if (!g) throw new Error('Pas de version glTF pour ce modèle'); const gl = g.gltf, json = await (await get(gl.url)).json(), inc = Object.entries(gl.include || {}), data = {}; let done = 0;
  await Promise.all(inc.map(async ([p, v]) => { data[p] = await toDataURL(await (await get(v.url)).blob()); onProgress && onProgress(++done / inc.length); }));
  (json.buffers || []).forEach(b => { if (data[b.uri]) b.uri = data[b.uri]; }); (json.images || []).forEach(i => { if (data[i.uri]) i.uri = data[i.uri]; });
  const f = new File([JSON.stringify(json)], `${id}.gltf`, { type: 'model/gltf+json' });
  return { file: f, src: { kind: 'model', id, site: 'Poly Haven', licence: 'CC0' } };
}
export async function fetchHdri(id, res = '1k') {
  const files = await (await get(`${API}/files/${id}`)).json(), h = files.hdri && (files.hdri[res] || files.hdri['1k']);
  if (!h || !h.hdr) throw new Error('Pas de HDRI pour cet élément');
  return { file: new File([await (await get(h.hdr.url)).blob()], `${id}_${res}.hdr`), src: { kind: 'hdri', id, site: 'Poly Haven', licence: 'CC0' } };
}
/* pour Claude : trouve le meilleur modèle correspondant à quelques mots-clés anglais */
export async function best(q) { const r = await search('models', q); if (r.length) return r[0]; const ws = words(q); for (const w of ws) { const r2 = await search('models', w); if (r2.length) return r2[0]; } return null; }
