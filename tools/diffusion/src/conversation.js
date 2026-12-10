/* La conversation d'une vidéo d'OMNIS, en une page HTML autonome (lisible depuis le launcher d'OMNIS ou l'onglet OMNIS) :
   la proposition d'OMNIS, tes réponses aux feux verts, chaque tour Claude ↔ OMNIS (ce que Claude demande, ce qu'OMNIS
   accepte ou refuse et pourquoi), puis ce qui a été demandé à Gemini (images Nano Banana, clips Veo) et ce qu'il a répondu.
   Tout le texte est échappé : il vient de modèles et de fichiers, jamais interprété comme du HTML. Pas de script. */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const quand = t => { const n = +t; if (!n) return ''; const d = new Date(n < 1e12 ? n * 1000 : n); return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const REP = { ok: 'oui', sans: 'oui, sans cette étape', non: 'non (vidéo abandonnée)' };
const ETAT = { claude: 'au tour de Claude', omnis: 'au tour d\'OMNIS', valide: 'validée par les deux', abandon: 'abandonnée', publie: 'publiée' };
const fichier = f => esc(String(f || '').split(/[\\/]/).pop());

export function conversationHtml({ prop, at, feux, etapes }) {
  const p = prop || {}, a = at || { tours: [] }, F = feux || {}, E = etapes || {};
  const h = [];
  h.push(`<h1>« ${esc(p.titre)} »</h1><p class="m">${esc(p.format)} · ${esc(p.sujet)}${a.etat ? ` · ${esc(ETAT[a.etat] || a.etat)}` : ''}${a.etape ? ` · étape ${esc(a.etape)}` : ''}</p>`);

  h.push('<h2>La proposition d\'OMNIS</h2>');
  if (p.accroche) h.push(`<p><b>Accroche :</b> ${esc(p.accroche)}</p>`);
  if (Array.isArray(p.lignes) && p.lignes.length) h.push('<ol>' + p.lignes.map(l => `<li>« ${esc(l.voix)} »${l.ecran ? ` <span class="m">écran : ${esc(l.ecran)}</span>` : ''}</li>`).join('') + '</ol>');

  const fx = Object.keys(E).filter(k => F[k]);
  if (fx.length) {
    h.push('<h2>Tes validations</h2><ul>');
    for (const k of fx) { const f = F[k]; h.push(`<li><b>${esc(E[k])}</b> — demandé ${esc(quand(f.depuis))} : ${f.rep ? `<span class="${f.rep === 'non' ? 'non' : 'oui'}">${esc(REP[f.rep] || f.rep)}</span> ${esc(quand(f.le))}` : '<span class="att">attend ta réponse</span>'}</li>`); }
    h.push('</ul>');
  }

  h.push('<h2>Claude ↔ OMNIS</h2>');
  if (!(a.tours || []).length) h.push('<p class="m">Pas encore de tour.</p>');
  for (const t of a.tours || []) {
    const c = t.claude || {}, o = t.omnis || null, av = (o && o.avis) || [];
    const notes = Object.entries(c.notes || {}).map(([k, v]) => `${esc(k)} ${esc(v)}`).join(', ');
    h.push(`<section><h3>Tour ${esc(t.tour)} · ${esc(t.etape)} <span class="m">${esc(quand(t.le))}</span></h3>`);
    h.push(`<div class="b c"><b>Claude</b>${notes ? ` <span class="m">notes : ${notes}</span>` : ''}${c.avis ? `<p>${esc(c.avis)}</p>` : ''}`);
    if ((c.points || []).length) {
      h.push('<ul>');
      (c.points || []).forEach((x, k) => {
        const r = av[k];
        const quoi = x.ligne != null && x.cible !== 'style' ? `${x.cible === 'video' ? 'clip' : x.cible === 'image' ? 'image' : esc(x.cible || x.quoi)} ligne ${esc(x.ligne)}` : esc(x.quoi || x.cle || x.cible);
        h.push(`<li><b>${quoi}</b>${x.avant ? ` : « ${esc(x.avant)} » →` : ' :'} « ${esc(x.apres)} »${x.pourquoi ? `<br><span class="m">pourquoi : ${esc(x.pourquoi)}</span>` : ''}`
          + (o ? `<br>OMNIS : ${r ? (r.accord ? '<span class="oui">d\'accord</span>' : '<span class="non">refuse</span>') : 'pas de réponse'}${r && r.pourquoi ? ` — « ${esc(r.pourquoi)} »` : ''}` : '') + '</li>');
      });
      h.push('</ul>');
    }
    if ((t.controle || []).length) h.push(`<p class="m">Contrôle automatique des prompts : ${t.controle.map(x => `ligne ${esc(x.ligne)} ${x.abandonne ? `abandonnée (${esc(x.abandonne.join(' ; '))})` : `réécrite par Claude (${esc((x.corrige || []).join(' ; '))})`}`).join(' · ')}</p>`);
    h.push('</div>');
    if (o) h.push(`<div class="b o"><b>OMNIS</b> <span class="m">${esc(quand(o.le))}</span>${o.objections ? `<p>Ce qui le gêne : ${esc(o.objections)}</p>` : ''}${o.valide ? '<p class="oui">Il valide.</p>' : ''}</div>`);
    else h.push('<div class="b o"><span class="att">OMNIS n\'a pas encore répondu.</span></div>');
    h.push('</section>');
  }

  const imgs = Object.entries(a.imagesFaites || {}), clips = Object.entries(a.clipsFaits || {});
  h.push('<h2>Gemini</h2>');
  if (!imgs.length && !clips.length) h.push('<p class="m">Rien n\'a été demandé à Gemini pour cette vidéo.</p>');
  for (const [ligne, x] of imgs) {
    h.push(`<section><h3>Image Nano Banana · ligne ${esc(ligne)} <span class="m">${esc(quand(x.le))}</span></h3><div class="b c"><b>Envoyé</b><p>${esc(x.prompt)}</p></div>`
      + `<div class="b g"><b>Gemini</b>${x.fichier ? `<p class="oui">Image ${x.reutilise ? "reprise (déjà générée, rien payé)" : "reçue"} : ${fichier(x.fichier)}</p><p class="m">${esc(x.modele)}${x.usd ? ` · ${esc(x.usd)} $` : ''}</p>` : x.erreur ? `<p class="non">${esc(x.erreur)}</p>` : '<p class="att">en cours</p>'}</div></section>`);
  }
  for (const [ligne, x] of clips) {
    const mode = x.par === 'api' || x.mode === 'api' ? 'API Veo' : 'Gemini dans Chrome';
    h.push(`<section><h3>Clip Veo · ligne ${esc(ligne)} <span class="m">${esc(mode)} · ${esc(quand(x.le || x.demande))}</span></h3><div class="b c"><b>Envoyé</b><p>${esc(x.prompt)}</p></div>`
      + `<div class="b g"><b>Gemini</b>${x.reponse ? `<p>« ${esc(x.reponse)} »</p>` : ''}${x.fichier ? `<p class="oui">Clip ${x.reutilise ? "repris (déjà généré, rien demandé)" : "reçu"} : ${fichier(x.fichier)}</p>${x.modele ? `<p class="m">${esc(x.modele)}${x.usd ? ` · ${esc(x.usd)} $` : ''}</p>` : ''}` : x.erreur ? `<p class="non">${esc(x.erreur)}</p>` : '<p class="att">en attente du clip</p>'}</div></section>`);
  }

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Conversation · ${esc(p.titre)}</title><style>
body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;background:#101114;color:#e6e6e6;max-width:820px;margin:0 auto;padding:24px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;text-transform:uppercase;letter-spacing:.08em;color:#9aa;margin:28px 0 8px;border-bottom:1px solid #2a2d33;padding-bottom:4px}
h3{font-size:14px;margin:16px 0 6px}.m{color:#8a8f98;font-size:13px}p{margin:4px 0}ul,ol{margin:4px 0;padding-left:22px}li{margin:4px 0}
.b{border-left:3px solid #444;padding:6px 10px;margin:6px 0;background:#16181c;border-radius:4px}.c{border-color:#d08a3a}.o{border-color:#3aa0d0}.g{border-color:#7a6ad0}
.oui{color:#6c6}.non{color:#e66}.att{color:#e3b341}
</style></head><body>${h.join('\n')}</body></html>`;
}
