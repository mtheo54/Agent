"""Cadence de la chaîne OMNIS -> atelier (Claude) -> montage -> publication : combien de vidéos sortent, et en combien de temps.

Simulation au pas de 5 min sur 60 jours, 40 graines. Ce qui est modélisé (le vrai fonctionnement du code) :
- OMNIS ne travaille que PC inactif (> 5 min sans toi, pas de jeu) : séance complète toutes les 2 h au plus
  (nouvelle vidéo si quota : 2 par 24 h, 4 en attente au plus), et il répond à Claude pendant ses séances ;
- Omnis Diffusion (Claude) répond dès qu'OMNIS a écrit ; un rendu à chaque tour de montage ;
- tour d'atelier : script jugé, puis montage jugé, puis validation finale d'OMNIS ; tuto logiciel : attente du tournage ;
- publication sur le prochain créneau OMNIS libre (YouTube 17 h, TikTok 20 h 30 : 2 par jour).

Ce qui est supposé (aucune mesure réelle : à remplacer par tes vrais chiffres quand ils existent) : voir HYP.
Usage : python3 cadencesim.py  (écrit le tableau en Markdown sur la sortie)
"""
import random
import statistics as st

PAS = 5  # minutes
GRAINES = 40
JOURS = 60

HYP = dict(
    tours_script=[(0, .35), (1, .45), (2, .2)],   # tours où Claude renvoie des points au script
    tours_montage=[(0, .3), (1, .5), (2, .2)],
    p_tuto=.35,            # part des vidéos qui veulent un tournage
    p_tournage_fait=.5,    # tu lances le tournage
    delai_tournage_h=(1, 10),  # quand tu le lances
    claude_min=4,          # un jugement de Claude (avec recherche web au 1er tour)
)


def profil_pc(nom):
    """minutes de la journée où le PC est occupé par toi (OMNIS ne peut pas travailler), PC allumé 24 h/24 ou non"""
    if nom == 'soirée jeu, PC allumé la nuit':
        occ = [(9 * 60, 12 * 60), (14 * 60, 18 * 60), (20 * 60, 24 * 60)]; eteint = []
    elif nom == 'soirée jeu, PC éteint la nuit':
        occ = [(9 * 60, 12 * 60), (14 * 60, 18 * 60), (20 * 60, 24 * 60)]; eteint = [(1 * 60, 8 * 60)]
    elif nom == 'PC rarement libre, éteint la nuit':
        occ = [(9 * 60, 13 * 60), (13 * 60 + 30, 19 * 60), (19 * 60 + 30, 24 * 60)]; eteint = [(1 * 60, 8 * 60)]
    else:  # 'PC souvent libre'
        occ = [(10 * 60, 12 * 60), (21 * 60, 23 * 60)]; eteint = []
    return occ, eteint


def tirage(R, d):
    x, acc = R.random(), 0
    for v, p in d:
        acc += p
        if x < acc: return v
    return d[-1][0]


def sim(version, profil, graine):
    R = random.Random(graine)
    av = version == 'avant'
    occ, eteint = profil_pc(profil)
    # paramètres qui changent avec les corrections
    seance_min = 120
    atelier_min = None if av else 15
    etude_min = 25 if av else 0          # avant : l'étude vidéo passait AVANT l'atelier dans la séance
    rendu_min = 2                         # rendu complet d'un tour de montage (après : 6 images, quelques secondes)
    rendu_tour = rendu_min if av else 0
    attente_tg = 24 * 60 if av else 8 * 60
    p_detail = .35 if av else 0           # avant : un tour de plus quand il ne restait que des détails
    p_goutte = .2 if av else .1           # Claude donne ses corrections en deux fois
    perdu_bloque = .5 if av else 0        # avant : signal du pont perdu pendant un passage -> attente du passage horaire
    videos, publiees, made = [], [], []
    dern_seance, dern_atelier = -10 ** 9, -10 ** 9
    creneaux = []  # (minute, pf) libres
    for d in range(JOURS + 2):
        creneaux += [d * 1440 + 17 * 60, d * 1440 + 20 * 60 + 30]
    inactif_depuis = 0
    seance_fin = None
    for t in range(0, JOURS * 1440, PAS):
        m = t % 1440
        allume = not any(a <= m < b for a, b in eteint)
        libre = allume and not any(a <= m < b for a, b in occ)
        if not libre:
            inactif_depuis = None; seance_fin = None
        elif inactif_depuis is None:
            inactif_depuis = t
        peut = libre and t - inactif_depuis >= 5
        # séance d'OMNIS
        if seance_fin is not None and t >= seance_fin:
            seance_fin = None
        attend = [v for v in videos if v['etat'] == 'omnis' and v['pret'] <= t]
        if peut and seance_fin is None:
            complete = t - dern_seance >= seance_min
            atelier = atelier_min is not None and attend and t - dern_atelier >= atelier_min
            if complete or atelier:
                rep = t + (etude_min if complete else 0) + 3
                for v in attend:
                    v['repond'] = rep
                if complete:
                    dern_seance = t
                    made[:] = [x for x in made if t - x < 1440]
                    pend = sum(1 for v in videos if v['etat'] not in ('publiee', 'abandon'))
                    if len(made) < 2 and pend < 4:
                        made.append(t)
                        ts = tirage(R, HYP['tours_script']); tm = tirage(R, HYP['tours_montage'])
                        if R.random() < p_detail: ts += 1
                        if R.random() < p_detail: tm += 1
                        if R.random() < p_goutte: tm += 1
                        tg = R.random() < HYP['p_tuto']
                        fait = tg and R.random() < HYP['p_tournage_fait']
                        tg_t = R.uniform(*HYP['delai_tournage_h']) * 60 if fait else attente_tg
                        tours = [('script', 1)] * ts + [('script', 0)] + [('montage', 1)] * tm + [('final', 0)]
                        videos.append(dict(cree=rep + 10, etat='claude', pret=rep + 10, tours=tours, k=0, tg=tg, tg_t=tg_t, tg_ok=None, repond=None))
                dern_atelier = t
                seance_fin = t + (etude_min if complete else 0) + (30 if complete else 6)
        # réponses d'OMNIS : seulement si la séance n'a pas été coupée avant (tu reviens sur le PC)
        for v in videos:
            if v['etat'] == 'omnis' and v['repond'] is not None and t >= v['repond']:
                if seance_fin is None and not libre:
                    v['repond'] = None; continue  # séance coupée avant sa réponse
                v['repond'] = None
                if v['tours'][v['k']][0] == 'final':
                    v['etat'] = 'valide'; v['valide'] = t
                else:
                    v['k'] += 1; v['etat'] = 'claude'
                    v['pret'] = t + (60 if R.random() < perdu_bloque * .3 else 1)
            elif v['etat'] == 'omnis' and v['repond'] is None and seance_fin is None:
                pass
        # Claude (Omnis Diffusion tourne en permanence)
        for v in videos:
            if v['etat'] == 'claude' and t >= v['pret']:
                etape = v['tours'][v['k']][0]
                if etape == 'montage' or (etape == 'final'):
                    if v['tg'] and v['tg_ok'] is None:
                        v['tg_ok'] = v['cree'] + v['tg_t']
                    if v['tg'] and t < v['tg_ok']:
                        continue
                v['etat'] = 'omnis'; v['pret'] = t + HYP['claude_min'] + (rendu_tour if etape != 'script' else 0)
        # publication
        for v in videos:
            if v['etat'] == 'valide':
                libres = [c for c in creneaux if c > t + 30 + rendu_min]
                if libres:
                    c = libres[0]; creneaux.remove(c)
                    v['etat'] = 'publiee'; publiees.append((c, c - v['cree']))
    jours = [c for c, _ in publiees if 7 * 1440 <= c < JOURS * 1440]
    delais = [dl / 60 for c, dl in publiees if 7 * 1440 <= c < JOURS * 1440]
    return len(jours) / (JOURS - 7), delais


def main():
    print('| Usage du PC | Version | Vidéos par jour | Créneaux remplis | Délai médian idée → mise en ligne | 9 vidéos sur 10 en moins de |')
    print('|---|---|---|---|---|---|')
    for profil in ('PC souvent libre', 'soirée jeu, PC allumé la nuit', 'soirée jeu, PC éteint la nuit', 'PC rarement libre, éteint la nuit'):
        for version in ('avant', 'après'):
            par, dl = [], []
            for g in range(GRAINES):
                a, b = sim(version, profil, g); par.append(a); dl += b
            dl.sort()
            print(f"| {profil} | {version} | {st.mean(par):.2f} | {st.mean(par) / 2:.0%} | {st.median(dl):.0f} h | {dl[int(.9 * len(dl))]:.0f} h |")


if __name__ == '__main__':
    main()
