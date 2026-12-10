"""Analyse du banc d'essai du montage (test/montagesim.cjs).
Usage : python3 test/montagesim_analyse.py sim-avant.json sim-tournage.json sim-maintenant.json
Chaque mesure est rapportée à une règle de montage d'OMNIS (assets/persona/tiktok.json)."""
import json, math, statistics as st, sys

BOX_1X = 36 * (1920 / 540) * (360 / 1080)  # largeur du carré magenta sur une image de 360 px, sans zoom


def moy(xs):
    xs = [x for x in xs if x is not None]
    if not xs:
        return None, None, 0
    m = st.mean(xs)
    se = st.stdev(xs) / math.sqrt(len(xs)) if len(xs) > 1 else 0
    return m, se, len(xs)


def plans(c):
    return sorted([x for x in c['clips'] if x['tr'] == 'v'], key=lambda x: x['s'])


def timeline(c):
    T, seg, sh = c['T'], c['seg'], plans(c)
    L = [x['l'] for x in sh[:-1]] or [x['l'] for x in sh]
    debuts = [x['s'] for x in sh]
    lignes = [x['s'] for x in seg[1:]]
    pres = lambda t, ref: any(abs(t - r) < .1 for r in ref)
    coupes = [d for d in debuts if d > .05]
    fort = sum(1 for x in sh if x.get('tin') == 'flash') + sum(1 for x in c['clips'] if x['k'] == 'fx' and x.get('fxk') in ('aberration', 'glitch'))
    # relances visuelles : nouveau plan, texte à l'écran (hors sous-titres), début d'un zoom
    ev = set(round(d, 2) for d in debuts)
    ev |= {round(x['s'], 2) for x in c['clips'] if x['tr'] == 't' and x.get('style') != 'sous-titre'}
    for x in sh:
        kf = (x.get('kf') or {}).get('scale') or []
        for a, b in zip(kf, kf[1:]):
            if abs(b['v'] - a['v']) > 1 and b['v'] > a['v']:
                ev.add(round(x['s'] + a['t'], 2))
    ev = sorted(e for e in ev if 0 <= e <= T) + [T]
    trou = max(b - a for a, b in zip([0] + ev, ev))
    sfx = [x for x in c['clips'] if x['k'] == 'audio' and x['m'] in ('whoosh', 'pop', 'clic')]
    plasma = sum(x['l'] for x in sh if x['k'] == 'gen' and x.get('mode') == 'plasma') / T
    return {
        'plans': len(sh),
        'cv': (st.pstdev(L) / st.mean(L)) if len(L) > 1 else 0,
        'chrono': (sum(1 for a, b in zip(L, L[1:]) if abs(a - b) < .05) / (len(L) - 1)) if len(L) > 2 else 0,
        'phrase': (sum(1 for t in lignes if pres(t, debuts)) / len(lignes)) if lignes else None,
        'milieu': (sum(1 for d in coupes if not pres(d, lignes)) / len(coupes)) if coupes else 0,
        'fort': fort,
        'trans': (sum(1 for x in sh if x['s'] > .05 and x.get('tin')) / len(coupes)) if coupes else 0,
        'trou': trou,
        'sfx_s': len(sfx) / T,
        'sfx_vol': max([x['vol'] for x in sfx], default=0),
        'plasma': plasma,
    }


def tournage(c):
    T, seg, M = c['T'], c['seg'], c['log']['marques']
    sh = [x for x in plans(c) if x['m'] == 'rush']
    fen = [(s['s'], seg[k + 1]['s'] if k + 1 < len(seg) else T) for k, s in enumerate(seg)]
    # la ligne montre-t-elle SON passage filmé ?
    bon = tot = 0
    for k, (a, b) in enumerate(fen):
        t = a
        while t < b:
            x = next((x for x in sh if x['s'] <= t < x['s'] + x['l']), None)
            if x:
                src = x['i'] + (t - x['s']) * x['rate']
                bon += M[k]['t0'] - .05 <= src <= M[k]['t1'] + .05
            tot += 1
            t += .05
    ims = c.get('images') or []
    vus = centres = 0
    zooms, dists = [], []
    nlig = 0
    for k, (a, b) in enumerate(fen):
        # lignes dont le passage filmé contient un clic (le faux tournage en a un toutes les 2 à 5 s)
        n = sum(1 for cl in clics_globaux if M[k]['t0'] <= cl['t'] <= M[k]['t1'])
        if not n:
            continue
        nlig += 1
        win = [im for im in ims if a <= im['t'] < b and im['n'] >= 100]
        if not win:
            continue
        vus += 1
        best = min(win, key=lambda im: math.hypot(im['cx'] - im['w'] / 2, im['cy'] - im['h'] / 2))
        d = math.hypot(best['cx'] - best['w'] / 2, best['cy'] - best['h'] / 2) / best['w']
        dists.append(d)
        centres += d < .1
        zooms.append(max(im['bw'] for im in win) / BOX_1X)
    return {
        'passage': bon / tot if tot else None,
        'clic_vu': vus / nlig if nlig else None,
        'clic_centre': centres / nlig if nlig else None,
        'zoom': st.mean(zooms) if zooms else None,
        'anneaux': sum(x.get('cibles', 0) for x in sh),
        'noir': (sum(1 for im in ims if im.get('noir', 0) > 0) / len(ims)) if ims and 'noir' in ims[0] else None,
    }


import os
clics_globaux = json.load(open(os.environ['CLICS'])) if os.environ.get('CLICS') else []
res = {}
for f in sys.argv[1:]:
    d = json.load(open(f))
    clics_globaux = d.get('clics_liste', clics_globaux)
    for nom, L in d['versions'].items():
        # même version dans plusieurs fichiers : les cas du fichier suivant remplacent ceux du précédent
        cas = {c['cas'] for c in L}
        res[nom] = [c for c in res.get(nom, []) if c['cas'] not in cas] + L

LIG = [
    ('plans', 'Plans par vidéo', '', '{:.1f}'),
    ('cv', 'Irrégularité des plans (écart-type / moyenne)', 'pas de coupes au chronomètre', '{:.2f}'),
    ('chrono', 'Plans consécutifs de même longueur', 'pas de coupes au chronomètre', '{:.0%}'),
    ('phrase', 'Changements de phrase marqués par une coupe', 'couper sur le sens', '{:.0%}'),
    ('milieu', 'Coupes au milieu d\'une phrase', 'couper sur le sens', '{:.0%}'),
    ('fort', 'Effets forts (flash, glitch) par vidéo', '2 ou 3 au plus', '{:.1f}'),
    ('trans', 'Coupes avec une transition (flash, glisse, zoom…)', 'pas de transition à chaque plan', '{:.0%}'),
    ('trou', 'Plus long moment sans relance visuelle (s)', 'relance toutes les 6 à 10 s', '{:.1f}'),
    ('sfx_s', 'Bruitages par seconde', 'bruitage court sur ce qui bouge', '{:.2f}'),
    ('sfx_vol', 'Volume max d\'un bruitage (voix = 1)', 'jamais plus fort que la voix', '{:.2f}'),
    ('plasma', 'Part du temps sur fond « plasma »', 'pas de fond génératif sans rapport', '{:.0%}'),
]
LIGT = [
    ('passage', 'Chaque ligne montre son passage filmé (part du temps)', 'zéro preuve = signe d\'IA', '{:.0%}'),
    ('clic_vu', 'Lignes avec un clic où le clic se voit à l\'écran', 'le zoom guide l\'œil', '{:.0%}'),
    ('clic_centre', '… et où il arrive au centre de l\'image', 'zoom centré sur le clic', '{:.0%}'),
    ('zoom', 'Zoom sur le clic quand il se voit', '×1,6 à ×2,2', '×{:.2f}'),
    ('noir', 'Images avec une bande noire (bord de la capture visible)', 'un montage propre ne montre pas le bord', '{:.0%}'),
    ('anneaux', 'Anneaux de clic par vidéo', '', '{:.1f}'),
]


def fmt(f, m, se):
    if m is None:
        return '—'
    s = f.format(m)
    if se and f.endswith('%}'):
        return f'{s} ±{se * 100:.0f}'
    if se:
        return f'{s} ±{se:.2f}'
    return s


noms = list(res)
for cas in ('tournage', 'capture', 'sans'):
    print(f'\n### Cas « {cas} »\n')
    print('| Mesure | Règle | ' + ' | '.join(noms) + ' |')
    print('|---|---|' + '---|' * len(noms))
    lignes = LIG + (LIGT if cas == 'tournage' else [])
    vals = {n: [dict(timeline(c), **(tournage(c) if cas == 'tournage' else {})) for c in res[n] if c['cas'] == cas] for n in noms}
    for k, lab, regle, f in lignes:
        cells = [fmt(f, *moy([v.get(k) for v in vals[n]])[:2]) for n in noms]
        print(f'| {lab} | {regle} | ' + ' | '.join(cells) + ' |')
    print(f'\n({len(vals[noms[0]])} vidéos par version ; ± = erreur type)')
