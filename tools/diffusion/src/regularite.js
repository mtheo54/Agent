/* Faut-il rappeler la régularité ? (fonction pure, testée dans test/regularite.test.cjs) vids : mémoire des vidéos
   d'OMNIS ({ pubAt }) ; slots : ses créneaux ({ at, st }) ; feux : nombre de feux verts qui t'attendent ; dernier :
   heure du dernier rappel. Renvoie le texte du rappel, ou null. */
export function regularite(vids, slots, feux, dernier, now) {
  const pubs = vids.map(v => Date.parse(v.pubAt)).filter(t => Number.isFinite(t) && t <= now);
  if (!pubs.length) return null;                                   /* il n'a encore jamais publié : rien à rappeler */
  if (now - Math.max(...pubs) < 30 * 3600e3) return null;
  if (slots.some(x => ['prog', 'cut'].includes(x.st) && Date.parse(x.at) > now && Date.parse(x.at) - now < 12 * 3600e3)) return null;
  if (dernier && now - dernier < 24 * 3600e3) return null;
  const h = Math.floor((now - Math.max(...pubs)) / 3600e3);
  return feux ? `Rien de publié depuis ${h} h : ${feux} vidéo${feux > 1 ? 's attendent' : ' attend'} ton feu vert (launcher d'OMNIS ou appli téléphone).`
    : `Rien de publié depuis ${h} h et rien de prêt : laisse le PC au repos un moment, OMNIS prépare ses vidéos quand il ne te gêne pas.`;
}
