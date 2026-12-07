# Le labo d'OMNIS face à un faux TikTok (100 vidéos, 6 graines)

Vrai code : `omnissim` (Lab.hpp, ContentPlan.hpp). Simulé : le public, avec des effets cachés par levier, des tendances qui ne paient que fraîches, et des abonnés qui viennent avec les vues. « Hasard » tire chaque levier au hasard ; « oracle » connaît la vérité (le plafond).

## Vues moyennes par vidéo

| Vidéos | Labo d'OMNIS | Hasard | Oracle |
|---|---|---|---|
| 1 à 10 | 2 653 | 1 727 | 4 588 |
| 11 à 25 | 2 866 | 1 993 | 5 075 |
| 26 à 50 | 3 400 | 1 871 | 5 887 |
| 51 à 75 | 4 272 | 2 118 | 6 983 |
| 76 à 100 | 4 753 | 2 273 | 7 422 |
| **Total** | **380 150** | 203 706 | 629 295 |
| Abonnés à la fin | 3 049 | 1 387 | 5 751 |

Sur le dernier quart, le labo fait **×2,09** de vues par rapport au hasard, soit 64 % du plafond (l'oracle).

## Ce qu'il a appris (dernier quart des vidéos)

| Levier | Le meilleur en vrai | Choisi par le labo |
|---|---|---|
| type d'accroche | chiffre choc | 43 % du temps |
| type de fin | boucle | 79 % du temps |
| durée | 19 à 26 s | 61 % du temps |
| heure de publication | 19 h | 53 % du temps |
| légende | mots-clés | 83 % du temps |
| hashtags | 3 précis | 78 % du temps |
| première image | résultat à l'image | 55 % du temps |
| origine du sujet | tendance du moment | 40 % du temps |

## Ses découvertes (annoncées par OMNIS à la fin, graine 1)

- À éviter — origine du sujet « banque d'idées » : environ ×0,7 de vues par rapport à un choix moyen (18 vidéos, sûr à 96 %). — **juste**
- Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (21 vidéos, sûr à 92 %). — **juste**

Toutes graines : 10 découvertes vérifiables, 10 justes.


---

# Scénario 2 : l'algorithme change à la 60e vidéo

À partir de la vidéo 60, les effets cachés changent (accroche « erreur » et fin « question » deviennent les meilleures, 12 h remplace 19 h). L'oracle garde l'ancienne vérité : il représente quelqu'un qui applique une recette figée.

Vrai code : `omnissim` (Lab.hpp, ContentPlan.hpp). Simulé : le public, avec des effets cachés par levier, des tendances qui ne paient que fraîches, et des abonnés qui viennent avec les vues. « Hasard » tire chaque levier au hasard ; « oracle » connaît la vérité (le plafond).

## Vues moyennes par vidéo

| Vidéos | Labo d'OMNIS | Hasard | Oracle |
|---|---|---|---|
| 1 à 10 | 2 769 | 1 777 | 4 748 |
| 11 à 25 | 2 805 | 1 999 | 5 206 |
| 26 à 50 | 3 395 | 1 883 | 5 928 |
| 51 à 75 | 3 498 | 1 999 | 5 086 |
| 76 à 120 | 3 801 | 2 225 | 3 734 |
| **Total** | **413 161** | 244 944 | 568 946 |
| Abonnés à la fin | 3 125 | 1 628 | 4 704 |

Sur le dernier quart, le labo fait **×1,74** de vues par rapport au hasard, soit 106 % du plafond (l'oracle).

## Ce qu'il a appris (dernier quart des vidéos)

| Levier | Le meilleur en vrai (après le changement) | Choisi par le labo |
|---|---|---|
| type d'accroche | erreur du spectateur | 11 % du temps |
| type de fin | question ouverte | 34 % du temps |
| durée | 19 à 26 s | 72 % du temps |
| heure de publication | 12 h | 25 % du temps |
| légende | mots-clés | 73 % du temps |
| hashtags | 3 précis | 75 % du temps |
| première image | résultat à l'image | 63 % du temps |
| origine du sujet | tendance du moment | 40 % du temps |

## Ses découvertes (annoncées par OMNIS à la fin, graine 1)

- À éviter — origine du sujet « banque d'idées » : environ ×0,6 de vues par rapport à un choix moyen (19 vidéos, sûr à 99 %). — **juste**

Toutes graines : 9 découvertes vérifiables, 9 justes.


---

## Réglages choisis d'après ces simulations

- **Exploration 0,4** (ampleur des tirages de Thompson) : 1,0 n'atteignait que 53 % du plafond, 0,4 en atteint 64 % et reste solide quand l'algorithme change.
- **Oubli 0,985** : avec 0,97, il s'adapte un peu mieux au changement (+2 % de vues) mais perd 6 % en temps normal.
- **Découvertes annoncées à 90 % de confiance et ×1,23 d'écart au moins.** Un « meilleur choix » doit battre le meilleur des autres bras, un « à éviter » doit perdre contre le bras médian. Sur 30 chaînes de test (`labtest`, 120 vidéos, bras au hasard), 4 annonces sur 63 étaient fausses (6 %). C'est pour ça qu'il dit « sûr à X % » et pas « c'est prouvé ».

## Limites

- Le public est simulé : effets cachés choisis à la main, bruit tiré au hasard. Ça montre que la méthode apprend, pas combien de vues tu feras.
- Il faut du volume : sur une vraie chaîne, compte une trentaine de vidéos publiées avant les premières découvertes sûres.
- Après un changement d'algorithme, il met plusieurs dizaines de vidéos à abandonner ses anciennes habitudes (11 % de bons choix d'accroche sur le dernier quart). Il bat quand même la recette figée.

Relancer : `node tools/sim/labsim.mjs chemin/omnissim 100 6 rapport.md` (ajoute `LABSIM_SHIFT=1` pour le scénario 2).
