"""Public simulé : comment des spectateurs TikTok réagissent à chaque choix de montage, et ce que ça fait aux vues.

Personne n'a mesuré l'effet de ces choix précis sur TikTok. Chaque effet est donc une FOURCHETTE tirée de ce
qui existe (sources en commentaire, voir publicsim_rapport.md), et le modèle est tiré 400 fois dans ces fourchettes :
un résultat qui tient dans presque tous les mondes tirés est solide ; un résultat qui change de signe selon le
monde ne l'est pas. Les montages comparés viennent du banc d'essai (montagesim_rapport.md), rendus pour de vrai.

Usage : python3 tools/sim/publicsim.py [graine]   ->  tableaux sur la sortie standard
"""
import math
import sys

import numpy as np

SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 7
# « prudent » : le public remarque à peine le montage (poids des signes 0 à 5 %, zoom presque sans effet)
PRUDENT = len(sys.argv) > 2 and sys.argv[2] == 'prudent'
N_MONDES, N_VIDEOS, DT = 400, 120, .25

# ---------------------------------------------------------------------------------------------------------------
# 1. Ce que montre chaque montage (mesuré par le banc d'essai, tools/sim/montagesim_rapport.md)
#    « signes » de 0 à 1 : ce qui fait « montage automatique / IA jetable » selon les règles d'OMNIS
# ---------------------------------------------------------------------------------------------------------------
def signes(chrono, trans, forts, plasma, bande, preuve):
    return {
        'chrono': chrono,                                   # plans consécutifs de même longueur (part)
        'transitions': max(0., (trans - 1 / 3) / (2 / 3)),  # transition sur plus d'une coupe sur trois
        'effets': min(1., max(0., (forts - 2) / 4)),        # effets forts au-delà de 2 par vidéo
        'plasma': plasma,                                   # temps sur fond génératif sans rapport
        'bande': bande,                                     # images avec une bande noire (bord de la capture)
        'sans_preuve': preuve,                              # on parle du logiciel sans le montrer en vrai
    }

MONTAGES = {
    'tournage': {
        'avant':      dict(s=signes(1.00, 1.00, 9.2, 0, 0, .60), clic=.55 * .30, sfx=0),
        'maintenant': dict(s=signes(.08, 1.00, 3.3, 0, .29, .05), clic=1.0, sfx=.73),
        'corrige':    dict(s=signes(.08, .31, 1.5, 0, 0, .05), clic=.78 + .22 * .7, sfx=.73),
    },
    'capture': {
        'avant':      dict(s=signes(.96, 1.00, 8.0, 0, 0, .50), clic=0, sfx=0),
        'maintenant': dict(s=signes(.08, .49, 3.0, 0, 0, .50), clic=0, sfx=.34),
        'corrige':    dict(s=signes(.08, .19, 1.4, 0, 0, .50), clic=0, sfx=.34),
    },
    'sans': {
        'avant':      dict(s=signes(1.00, 0, 3.2, .40, 0, 1), clic=0, sfx=0),
        'maintenant': dict(s=signes(.07, 0, 3.2, 0, 0, 1), clic=0, sfx=.26),
        'corrige':    dict(s=signes(.07, 0, 1.4, 0, 0, 1), clic=0, sfx=.26),
    },
}
VERSIONS = ['avant', 'maintenant', 'corrige']

# ---------------------------------------------------------------------------------------------------------------
# 2. Les fourchettes (un monde = un tirage de chaque paramètre)
# ---------------------------------------------------------------------------------------------------------------
def monde(r):
    return {
        # Part des gens qui classent la vidéo « IA jetable » quel que soit le montage : voix de synthèse, étiquette
        # IA de TikTok (mise sur toutes les vidéos d'OMNIS). Repères : ~59 % de « slop » dans le fil d'un nouveau
        # compte (Kapwing), détection humaine de la vidéo IA entre le hasard et 2/3 (chiffres contradictoires).
        'p0': r.uniform(.15, .45),
        # Poids de chaque signe de montage dans ce classement : aucune mesure publiée, fourchette large.
        'w': {k: r.uniform(*((0., .05) if PRUDENT else (.03, .20))) for k in ('chrono', 'transitions', 'effets', 'plasma', 'bande', 'sans_preuve')},
        # Ce que fait le classement « IA jetable » : départ immédiat d'une partie (étude deepfake : l'étiquette fait
        # moins regarder, « marge extensive »), départ plus rapide ensuite, moins de j'aime (étiquetage IA obligatoire
        # en Chine : baisse nette des j'aime et favoris ; ~la moitié des sondés trouvent les vidéos IA moins prenantes).
        'saut': r.uniform(.05, .30),
        'a': r.uniform(.10, .80),
        'b': r.uniform(.10, .50),
        # Zoom sur le clic = « signalement » en apprentissage multimédia : mieux compris, retenu (méta-analyses :
        # g = 0,53 Schneider 2018 ; d = 0,27 Xie 2017). Traduire « mieux compris » en « reste plus longtemps » et
        # « enregistre plus » est une supposition : de rien à un quart de départs en moins pendant la démonstration.
        'c': r.uniform(0., .05 if PRUDENT else .25),
        's': r.uniform(0., .10 if PRUDENT else .40),
        # Bruitages : les blogs disent qu'ils retiennent, la recherche (principe de cohérence, Moreno & Mayer 2000)
        # dit que les sons ajoutés nuisent à la compréhension. Signe inconnu : de -15 % à +10 % de départs par
        # bruitage/s (négatif = ils retiennent).
        'e': r.uniform(-.15, .10),
        # Le monde TikTok : premier lot de spectateurs, seuil pour passer au lot suivant (calés pour que la vidéo
        # médiane fasse quelques centaines à quelques milliers de vues, quelques-unes beaucoup plus).
        'n0': int(r.uniform(200, 500)),
        'seuil': r.uniform(.40, .48),
    }

# ---------------------------------------------------------------------------------------------------------------
# 3. Les spectateurs d'un lot
# ---------------------------------------------------------------------------------------------------------------
def spectateurs(r, n, q, T, M, P, demo):
    """Renvoie (part regardée, a fini, j'aime, partage, enregistre) pour n spectateurs. Même r -> mêmes tirages :
    les versions sont comparées sur les MÊMES spectateurs."""
    u_slop, u_saut, tau = r.random(n), r.random(n), r.uniform(.5, 4, n)
    u_init, u_l, u_p, u_e = r.random(n), r.random(n), r.random(n), r.random(n)
    pas = int(math.ceil(T / DT)); u_t = r.random((n, pas))
    # classé « IA jetable » ?
    reste = 1 - P['p0']
    for k, v in M['s'].items():
        reste *= 1 - P['w'][k] * v
    slop = u_slop < 1 - reste
    # le pouce : 1re seconde et demie (accroche, la même pour toutes les versions)
    p_init = 1 / (1 + math.exp(-(-.95 - .8 * q)))           # ~28 % partent tout de suite pour une vidéo moyenne (60-70 % passent 3 s)
    parti = u_init < p_init
    t_dep = np.where(parti, r.uniform(0, 1.5, n), np.inf)
    h0 = .055 * math.exp(-.45 * q)                           # départs par seconde ensuite (~40 % regardés en moyenne)
    for j in range(pas):
        t = j * DT
        if t < 1.5:
            continue
        h = np.full(n, h0)
        h = np.where(slop & (t >= tau), h * (1 + P['a']), h)
        if demo and .25 * T <= t <= .9 * T:
            h *= 1 - P['c'] * M['clic']
        h *= max(.2, 1 + P['e'] * M['sfx'])
        part = ~np.isfinite(t_dep) & (u_t[:, j] < h * DT)
        t_dep = np.where(part, t, t_dep)
    # départ immédiat de ceux qui décrochent en voyant « IA jetable »
    t_dep = np.where(slop & (u_saut < P['saut']) & (tau < t_dep), tau, t_dep)
    vu = np.minimum(t_dep, T) / T
    fini = ~np.isfinite(t_dep)
    engage = vu >= .5
    jaime = engage & (u_l < .06 * math.exp(.3 * q) * np.where(slop, 1 - P['b'], 1))
    partage = engage & (u_p < .004 * math.exp(.3 * q) * np.where(slop, 1 - P['b'], 1))
    enreg = engage & (u_e < .008 * math.exp(.3 * q) * (1 + P['s'] * M['clic']) * np.where(slop, 1 - P['b'] / 2, 1))
    return vu, fini, jaime, partage, enreg

def vues(graine, q, T, M, P, demo):
    """TikTok par paliers : un lot, et la vidéo passe au lot suivant (×6) si le lot a bien regardé et réagi."""
    r = np.random.default_rng(graine)
    taille, total = P['n0'], 0
    for k in range(6):
        n = min(taille, 800)
        vu, fini, jaime, partage, enreg = spectateurs(r, n, q, T, M, P, demo)
        total += taille
        score = .5 * vu.mean() + .3 * fini.mean() + 2 * (jaime.mean() + 3 * partage.mean() + 2 * enreg.mean())
        if r.random() > 1 / (1 + math.exp(-(score - P['seuil'] - .04 * k) / .03)):
            break
        taille *= 6
    return total, vu.mean(), jaime.mean()

# ---------------------------------------------------------------------------------------------------------------
# 4. Les mondes
# ---------------------------------------------------------------------------------------------------------------
rg = np.random.default_rng(SEED)
res = {cas: [] for cas in MONTAGES}
for m in range(N_MONDES):
    P = monde(rg)
    for cas, mont in MONTAGES.items():
        V = {v: [] for v in VERSIONS}; R = {v: [] for v in VERSIONS}
        for i in range(N_VIDEOS):
            q, T, g = rg.normal(), rg.uniform(15, 30), int(rg.integers(1 << 31))  # la vidéo (sujet, accroche) : le même tirage pour les 3 versions
            for v in VERSIONS:
                n, w, _ = vues(g, q, T, mont[v], P, cas == 'tournage')
                V[v].append(n); R[v].append(w)
        res[cas].append({'P': P, 'V': {v: np.array(x) for v, x in V.items()}, 'R': {v: np.mean(x) for v, x in R.items()}})

# ---------------------------------------------------------------------------------------------------------------
# 5. Les tableaux
# ---------------------------------------------------------------------------------------------------------------
def q3(x):
    return np.percentile(x, [5, 50, 95])

def pct(x):
    return f'{(x - 1) * 100:+.0f} %'

print(f'# Public simulé{" (prudent : le public remarque à peine le montage)" if PRUDENT else ""} ({N_MONDES} mondes tirés, {N_VIDEOS} vidéos par monde et par cas, graine {SEED})\n')
for cas in MONTAGES:
    W = res[cas]
    print(f'## Cas « {cas} »\n')
    print('| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c\'est mieux |')
    print('|---|---|---|---|---|')
    for a, b, lab in (('corrige', 'avant', 'Vues totales : corrigé / avant'), ('corrige', 'maintenant', 'Vues totales : corrigé / maintenant'), ('maintenant', 'avant', 'Vues totales : maintenant / avant')):
        rat = np.array([w['V'][a].sum() / w['V'][b].sum() for w in W])
        lo, me, hi = q3(rat)
        print(f'| {lab} | {pct(me)} | {pct(lo)} | {pct(hi)} | {np.mean(rat > 1):.0%} |')
    dv = np.array([w['R']['corrige'] - w['R']['avant'] for w in W]) * 100
    lo, me, hi = q3(dv)
    print(f'| Part de la vidéo regardée (dernier lot) : corrigé - avant | {me:+.1f} pts | {lo:+.1f} pts | {hi:+.1f} pts | {np.mean(dv > 0):.0%} |')
    med = np.median([np.median(w['V']['corrige'] / w['V']['avant']) for w in W])
    gagne = np.mean([np.mean(w['V']['corrige'] > w['V']['avant']) for w in W])
    pareil = np.mean([np.mean(w['V']['corrige'] == w['V']['avant']) for w in W])
    print(f'\nVidéo par vidéo (corrigé contre avant) : ratio médian {med:.2f} ; mieux pour {gagne:.0%} des vidéos, pareil pour {pareil:.0%} (le premier lot ne passe pas, quel que soit le montage).')
    # qu'est-ce qui décide du résultat ? corrélation de rang entre chaque paramètre et le gain corrigé/avant
    rat = np.log([w['V']['corrige'].sum() / w['V']['avant'].sum() for w in W])
    noms = ['p0', 'saut', 'a', 'b', 'c', 's', 'e', 'seuil'] + [f'w_{k}' for k in W[0]['P']['w']]
    val = lambda w, k: w['P']['w'][k[2:]] if k.startswith('w_') else w['P'][k]
    rk = lambda x: np.argsort(np.argsort(x))
    cor = {k: np.corrcoef(rk(np.array([val(w, k) for w in W])), rk(rat))[0, 1] for k in noms}
    top = sorted(cor.items(), key=lambda kv: -abs(kv[1]))[:5]
    print('Ce qui décide le plus du gain (corrélation de rang) : ' + ', '.join(f'{k} {v:+.2f}' for k, v in top) + '\n')
