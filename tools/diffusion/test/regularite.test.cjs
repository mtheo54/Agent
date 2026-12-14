/* Rappel de régularité (src/regularite.js) : « jamais deux jours manqués de suite ».
   Usage : node test/regularite.test.cjs */
(async () => {
  const { regularite } = await import('../src/regularite.js');
  let fails = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'ÉCHEC ') + m); if (!c) fails++; };
  const H = 3600e3, now = Date.parse('2026-12-14T12:00:00Z'), iso = t => new Date(t).toISOString();
  check(regularite([], [], 0, 0, now) === null, 'jamais publié : pas de rappel');
  check(regularite([{ pubAt: iso(now - 20 * H) }], [], 0, 0, now) === null, 'publié il y a 20 h : pas de rappel');
  const r = regularite([{ pubAt: iso(now - 40 * H) }, { pubAt: iso(now - 90 * H) }], [], 2, 0, now);
  check(r && r.includes('40 h') && r.includes('2 vidéos attendent ton feu vert'), 'rien depuis 40 h, 2 feux verts en attente : rappel qui le dit');
  check((regularite([{ pubAt: iso(now - 40 * H) }], [], 0, 0, now) || '').includes('laisse le PC au repos'), 'rien de prêt : il dit de laisser le PC au repos');
  check(regularite([{ pubAt: iso(now - 40 * H) }], [{ st: 'prog', at: iso(now + 3 * H) }], 0, 0, now) === null, 'une vidéo programmée dans 3 h : pas de rappel');
  check(regularite([{ pubAt: iso(now - 40 * H) }], [{ st: 'prog', at: iso(now + 20 * H) }], 0, 0, now) !== null, 'programmée seulement dans 20 h : rappel');
  check(regularite([{ pubAt: iso(now - 40 * H) }], [], 0, now - 5 * H, now) === null, 'déjà rappelé il y a 5 h : pas deux fois par jour');
  check(regularite([{ pubAt: iso(now + 5 * H) }, { pubAt: 'n/a' }], [], 0, 0, now) === null, 'date future ou illisible : ignorée');
  console.log(fails ? `\n${fails} échec(s)` : '\nrégularité : tout est bon'); process.exit(fails ? 1 : 0);
})();
