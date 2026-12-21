/* Ce qu'OMNIS étudie sur TikTok (pont/exemples.json, écrit par OMNIS) : ses jugements, son chantier, ses vérifications.
   Fonction pure (testée dans test/exemplesvue.test.cjs). Tout le texte vient d'OMNIS ou de TikTok : il est échappé. */
export const TYPES = { parfaite: 'parfaite', pepite: 'pépite', virale: 'virale', tendance: 'tendance', inspiration: 'inspiration', durable: 'durable', conversation: 'fait parler', risquee: 'risquée' };
export const CRITERES = { perf: 'performance', qualite: 'qualité (sans les vues)', potentiel: 'potentiel', engagement: 'engagement', partage: 'partages', conversation: 'conversation',
  accroche: 'accroche', rythme: 'rythme', niche: 'dans sa niche', tendance: 'tendance', originalite: 'originalité', durable: 'durée de vie', reproductible: 'refaisable', risque: 'risque' };
const ETATS = { a_tester: 'à tester', sorti: 'sortie, il attend ses chiffres à 3 jours', echec: 'aucune version assez bonne : rien n\'est sorti', confirme: 'recette confirmée sur sa chaîne',
  infirme: 'recette pas confirmée sur sa chaîne', abandonne: 'abandonné (pas testé à temps)', perdu: 'jamais publiée', sans_mesure: 'pas assez de chiffres pour conclure' };
const sur10 = x => (Math.round(Math.max(0, Math.min(1, +x || 0)) * 100) / 10).toLocaleString('fr-FR');
const lien = u => /^https:\/\/(www\.)?tiktok\.com\//.test(String(u || '')) ? String(u) : '';

export function vueExemples(ex, esc) {
  if (!ex || !Array.isArray(ex.fiches)) return '';
  const fiche = (f, court) => {
    const n = f.note || {}, c = n.criteres || {}, types = (Array.isArray(n.types) ? n.types : []).filter(t => TYPES[t]);
    const crit = Object.keys(CRITERES).filter(k => c[k] != null).map(k => `${CRITERES[k]} ${sur10(c[k])}`).join(' · ');
    const u = lien(f.url);
    return `<div class="ytcm om"><div class="who">${esc(f.auteur || 'vidéo TikTok')} <small>· ${esc(TYPES[n.verdict] || n.verdict || '')} · note ${sur10(n.score)}/10</small> ${types.map(t => `<span class="tag">${esc(TYPES[t])}</span>`).join(' ')}</div>`
      + (f.accroche ? `<div class="note">Accroche : « ${esc(f.accroche)} »${f.accroche_type ? ` (${esc(f.accroche_type)})` : ''}</div>` : '')
      + (crit ? `<div class="note">${esc(crit)} (sur 10)</div>` : '')
      + (!court && Array.isArray(n.raisons) && n.raisons.length ? `<ul class="corr">${n.raisons.slice(0, 5).map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '')
      + (!court && Array.isArray(f.pourquoi) && f.pourquoi.length ? `<div class="note">Pourquoi elle marche : ${esc(f.pourquoi.slice(0, 6).join(' '))}</div>` : '')
      + (u ? `<div class="note">${esc(u)}</div>` : '') + '</div>';
  };
  const ch = ex.chantier && typeof ex.chantier === 'object' ? ex.chantier : null, hist = Array.isArray(ex.historique) ? ex.historique.slice(-5).reverse() : [];
  const tests = t => Array.isArray(t) && t.length ? ` · ${t.length} version${t.length > 1 ? 's' : ''} testée${t.length > 1 ? 's' : ''}, meilleure ${sur10(Math.max(...t.map(x => +x.score || 0)))}/10` : '';
  return `<div class="ytcm om"><div class="who">Ce qu'OMNIS étudie sur TikTok <small>· ${ex.fiches.length} vidéo${ex.fiches.length > 1 ? 's' : ''} retenue${ex.fiches.length > 1 ? 's' : ''}</small></div>`
    + (ch ? `<div class="note"><b>Chantier en cours</b> (${esc(ch.depuis === 'pepite' ? 'une pépite' : 'un exemple parfait')}) : ${esc(ETATS[ch.etat] || ch.etat || '')}${tests(ch.tests)}</div>${fiche(ch.fiche || {}, true)}` : '<div class="note">Pas de chantier en cours : il attend une vidéo parfaite (ou une pépite) dans sa niche.</div>')
    + ex.fiches.slice(0, 8).map(f => fiche(f, false)).join('')
    + (hist.length ? `<div class="note"><b>Ses derniers tests</b></div><ul class="corr">${hist.map(h => `<li>${esc((h.fiche && h.fiche.auteur) || 'exemple')} : ${esc(ETATS[h.etat] || h.etat || '')}${tests(h.tests)}${h.bilan && h.bilan.ratio != null ? ` · ${esc(String(h.bilan.ratio))} fois sa médiane` : ''}</li>`).join('')}</ul>` : '')
    + '</div>';
}
