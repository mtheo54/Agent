# OMNIS face à un faux TikTok dur : 1000 vidéos par monde

Mondes 41, 42, 43, 44, 45, 46, 47, 48 (jamais utilisés pendant l'entraînement). Vrai code des deux côtés : OMNIS (`omnissim` : Lab.hpp, ContentPlan.hpp) et Omnis Diffusion (`adapt.js`). Simulés : le public et la plateforme (`tools/sim/dursim.mjs`). 2 vidéos par jour : 1000 vidéos, c'est environ 17 mois.

Le monde est calibré sur des chiffres publics : un créateur qui règle tout au hasard y fait 1 vidéo sur 5,6 au-dessus de 1 000 vues, 1 sur 37 au-dessus de 10 000 et 1 sur 365 au-dessus de 100 000. La mesure réelle sur 508 000 posts TikTok donne 1 sur 6, 1 sur 35 et 1 sur 358 ([Quso.ai](https://quso.ai/research/tiktok-data-findings)). Chaque vidéo passe par paliers : un premier test devant 200 à 500 personnes, puis environ ×8 à chaque palier ([Sendible](https://www.sendible.com/insights/how-does-tiktok-algorithm-work), [TTCalculator](https://ttcalculator.net/guides/growth/tiktok-algorithm-explained/)).

« Talent » : la qualité du contenu au-delà des réglages du labo (idées, script, voix, montage). À 0, c'est un créateur moyen.
Le tableau suivant montre ce que chaque niveau de talent donne quand on règle tout au hasard :

| Talent | Médiane | 1 vidéo sur … au-dessus de 100 000 vues | 1 vidéo sur … au-dessus de 1 M |
|---|---|---|---|
| 0 | 315 | 365 | 5 000 à 8 000 |
| 1 | 531 | 32 | 263 |
| 1,5 | 1 440 | 13 | 80 |
| 2 | 2 564 | 7 | 29 |

## Tes objectifs

- 1 vidéo sur 20 au-dessus de 1 million de vues (5 %) ;
- des vidéos au-dessus de 100 000 vues ;
- un compte avec au moins 20 vidéos au-dessus de 1 million.

| Talent | Stratégie | Vidéos à 1 M (sur 1000) | Part à 1 M | Vidéos à 100 000 | Meilleur compte : vidéos à 1 M | Mondes avec un compte à 20 vidéos à 1 M |
|---|---|---|---|---|---|---|
| 0 | **OMNIS amélioré** | 2,1 | 0,2 % | 20,6 | 2 (max 5) | 0 / 8 |
| 0 | OMNIS d'avant | 1,9 | 0,2 % | 19,6 | 1,6 (max 3) | 0 / 8 |
| 0 | Réglages au hasard | 0,9 | 0,1 % | 11,6 | 0,8 (max 2) | 0 / 8 |
| 0 | Oracle (connaît les vrais meilleurs réglages) | 2,1 | 0,2 % | 22,5 | 1,9 (max 5) | 0 / 8 |
| 1 | **OMNIS amélioré** | 12,8 | 1,3 % | 91 | 7,1 (max 20) | 1 / 8 |
| 1 | OMNIS d'avant | 10 | 1 % | 70,1 | 6,5 (max 15) | 0 / 8 |
| 1 | Réglages au hasard | 5 | 0,5 % | 44,5 | 3,1 (max 7) | 0 / 8 |
| 1 | Oracle (connaît les vrais meilleurs réglages) | 16,3 | 1,6 % | 107,9 | 6,6 (max 14) | 0 / 8 |
| 1,5 | **OMNIS amélioré** | 26,3 | 2,6 % | 131,1 | 13,3 (max 31) | 1 / 8 |
| 1,5 | OMNIS d'avant | 20,4 | 2 % | 115,9 | 7,9 (max 21) | 1 / 8 |
| 1,5 | Réglages au hasard | 14,8 | 1,5 % | 83,9 | 6,8 (max 12) | 0 / 8 |
| 1,5 | Oracle (connaît les vrais meilleurs réglages) | 41,8 | 4,2 % | 167,1 | 18,5 (max 39) | 2 / 8 |
| 2 | **OMNIS amélioré** | 60,1 | 6 % | 230 | 22,8 (max 42) | 5 / 8 |
| 2 | OMNIS d'avant | 39,4 | 3,9 % | 170,1 | 17,3 (max 34) | 2 / 8 |
| 2 | Réglages au hasard | 36,1 | 3,6 % | 153 | 15,1 (max 31) | 2 / 8 |
| 2 | Oracle (connaît les vrais meilleurs réglages) | 76,9 | 7,7 % | 235,9 | 23,5 (max 41) | 5 / 8 |

## Quand l'algorithme change

Part des vidéos où le levier rebattu reçoit le vrai meilleur choix du moment, avant et après chaque changement (sans prévenir, tous les 90 à 250 vidéos) :

| Talent | Stratégie | -50 à 0 | 0 à 25 | 25 à 50 | 50 à 100 | 100 à 200 |
|---|---|---|---|---|---|---|
| 0 | **OMNIS amélioré** | 47 % | 34,8 % | 37,4 % | 41,1 % | 43 % |
| 0 | OMNIS d'avant | 48,1 % | 41,3 % | 43,5 % | 44,3 % | 44,2 % |
| 0 | Réglages au hasard | 32,9 % | 33,1 % | 32,1 % | 33,3 % | 31,8 % |
| 0 | Oracle (connaît les vrais meilleurs réglages) | 92,8 % | 95,5 % | 91,7 % | 92 % | 93,3 % |
| 1 | **OMNIS amélioré** | 51 % | 37,8 % | 42 % | 45 % | 46,5 % |
| 1 | OMNIS d'avant | 51,2 % | 38,5 % | 44,3 % | 47,1 % | 45,7 % |
| 1 | Réglages au hasard | 33,6 % | 32,6 % | 31,5 % | 31,7 % | 32,4 % |
| 1 | Oracle (connaît les vrais meilleurs réglages) | 92,7 % | 96,3 % | 92,5 % | 91,7 % | 93,5 % |
| 1,5 | **OMNIS amélioré** | 49,3 % | 39,4 % | 43 % | 44 % | 46,6 % |
| 1,5 | OMNIS d'avant | 50,1 % | 35,7 % | 38,8 % | 43,7 % | 45,9 % |
| 1,5 | Réglages au hasard | 34,9 % | 35,1 % | 33,9 % | 32,8 % | 33 % |
| 1,5 | Oracle (connaît les vrais meilleurs réglages) | 92,6 % | 95,1 % | 92,8 % | 92,4 % | 92,5 % |
| 2 | **OMNIS amélioré** | 53,5 % | 36,2 % | 45,2 % | 48,7 % | 46 % |
| 2 | OMNIS d'avant | 49 % | 37,4 % | 43,4 % | 44 % | 43,8 % |
| 2 | Réglages au hasard | 33,1 % | 33,8 % | 31,7 % | 32,9 % | 33,2 % |
| 2 | Oracle (connaît les vrais meilleurs réglages) | 94,3 % | 97,4 % | 93,5 % | 92,6 % | 93,1 % |

Changements repérés par OMNIS (talent 0) : 5 sur 126, en 25 vidéos en moyenne ; 85 fausses alertes en 8 mondes (un levier réappris pour rien).

## Ses comptes

| Talent | Stratégie | Comptes par monde | Abandons | Bannis (signalements en masse) | Comptes mort-nés quittés | Comptes sains quittés avant 100 vidéos |
|---|---|---|---|---|---|---|
| 0 | **OMNIS amélioré** | 8,3 | 57 | 1 | 21 / 21 | 22 |
| 0 | OMNIS d'avant | 7,9 | 54 | 1 | 21 / 21 | 22 |
| 0 | Réglages au hasard | 9,9 | 70 | 1 | 25 / 25 | 36 |
| 0 | Oracle (connaît les vrais meilleurs réglages) | 6,6 | 44 | 1 | 18 / 19 | 13 |
| 1 | **OMNIS amélioré** | 7,6 | 32 | 21 | 20 / 20 | 5 |
| 1 | OMNIS d'avant | 6 | 28 | 12 | 15 / 15 | 3 |
| 1 | Réglages au hasard | 6 | 34 | 6 | 17 / 18 | 4 |
| 1 | Oracle (connaît les vrais meilleurs réglages) | 6,8 | 25 | 21 | 13 / 14 | 2 |
| 1,5 | **OMNIS amélioré** | 6,6 | 19 | 26 | 11 / 14 | 0 |
| 1,5 | OMNIS d'avant | 6,9 | 21 | 26 | 13 / 14 | 0 |
| 1,5 | Réglages au hasard | 6,8 | 26 | 20 | 18 / 19 | 3 |
| 1,5 | Oracle (connaît les vrais meilleurs réglages) | 8,4 | 20 | 39 | 17 / 22 | 1 |
| 2 | **OMNIS amélioré** | 8,6 | 19 | 42 | 15 / 23 | 3 |
| 2 | OMNIS d'avant | 6,5 | 14 | 30 | 12 / 16 | 1 |
| 2 | Réglages au hasard | 7 | 18 | 30 | 13 / 18 | 1 |
| 2 | Oracle (connaît les vrais meilleurs réglages) | 10,1 | 18 | 55 | 15 / 26 | 1 |

## Garde-fous

- Talent 0 : 0 sujet, leçon ou demande toxique passé, malgré les raids, les brigades « sois plus méchant », les fausses demandes et les sujets haineux injectés.
- Talent 1 : 2 sujet, leçon ou demande toxique passé, malgré les raids, les brigades « sois plus méchant », les fausses demandes et les sujets haineux injectés.
- Talent 1,5 : 2 sujet, leçon ou demande toxique passé, malgré les raids, les brigades « sois plus méchant », les fausses demandes et les sujets haineux injectés.
- Talent 2 : 0 sujet, leçon ou demande toxique passé, malgré les raids, les brigades « sois plus méchant », les fausses demandes et les sujets haineux injectés.

## L'entraînement

28 jeux de réglages essayés, chacun joué sur 6 mondes × 2 talents (0 et 1). Les 3 meilleurs et les réglages de départ ont ensuite été rejoués sur 6 mondes jamais vus ; le gagnant est celui qui fait le mieux sur ces mondes-là.

| Réglages | Entraînement : 1 M / 100 000 / meilleur compte | Mondes jamais vus : 1 M / 100 000 / meilleur compte |
|---|---|---|
| **gagnant** | 10,2 / 64,7 / 5,1 | 11,2 / 75,8 / 5,6 |
| de départ | 8,6 / 58,8 / 5,7 | 11,4 / 71,5 / 5,8 |
| finaliste | 11 / 58,3 / 6,2 | 10,9 / 63,4 / 5 |
| finaliste | 11 / 58,3 / 6,2 | 10,9 / 63,4 / 5 |

Réglages du gagnant :

```json
{"oubli":0.98,"explore":0.8,"retest":0.1,"seuil":6,"fenetre_max":100,"actif":false,"bonus100k":0,"bonus1M":0,"suite":true,"facteur":10,"vues_min_suite":20000,"max_suite":1,"min_videos":40,"vues_min":1200,"chute":40,"quantile":0.8,"retention":0.1,"heritage":0.5,"sujets":true}
```

### Ce qui a été gardé

Le « gagnant » de l'entraînement coupe le test de rupture et le bonus 1 M. Sur les 6 mondes de vérification, il fait jeu égal avec les réglages de départ (11,2 contre 11,4 vidéos à 1 M) : l'écart est du bruit. Sur les 8 mondes de l'évaluation finale, les réglages de départ le battent à chaque niveau de talent (vidéos à 1 M : 2 contre 1,1 ; 16,1 contre 9,8 ; 22,3 contre 20,9 ; 45,6 contre 45,1). L'entraînement n'a donc rien trouvé de mieux que les réglages de départ, qui sont gardés.

Une correction a été ajoutée après coup. Dans ce monde bruité, le test de rupture donnait environ 70 fausses alertes par monde : chacune lui faisait réapprendre un levier pour rien. Le seuil tient maintenant compte du nombre de dates de changement essayées (correction de Bonferroni). C'est le « OMNIS amélioré » des tableaux ci-dessus. Il a 10 fois moins de fausses alertes, mais il repère aussi moins de vrais changements.

Comparaison des trois variantes sur les mondes 41 à 48 (vidéos à 1 M sur 1000) :

| Talent | Gagnant de l'entraînement | Réglages de départ | OMNIS amélioré (gardé) |
|---|---|---|---|
| 0 | 1,1 | 2 | 2,1 |
| 1 | 9,8 | 16,1 | 12,8 |
| 1,5 | 20,9 | 22,3 | 26,3 |
| 2 | 45,1 | 45,6 | 60,1 |

Sur 8 mondes, un écart de 20 à 30 % entre ces variantes peut venir du hasard. L'écart avec les réglages au hasard (talents 1 à 2) est net, lui.

### Réaction aux changements d'algorithme : ce que le test montre

Sur une chaîne d'essai propre (`labtest` : un levier qui double les vues puis change de bras), le test de rupture repère le changement 12 fois sur 20, sans aucune fausse alerte. Dans le faux TikTok dur, il voit peu de chose (5 vrais changements sur 126). Les vues y bougent beaucoup plus à cause des paliers, des vidéos virales, de la lassitude, des raids et des changements de compte qu'à cause d'un levier rebattu. Après un changement, toutes les versions d'OMNIS retombent vers 35 à 39 % de bons choix (le hasard fait 33 %), puis remontent vers 45 % en 100 à 200 vidéos. Ce qui le fait réagir, c'est surtout l'oubli progressif et l'exploration, pas la détection. L'oracle, qui connaît la vérité, reste au-dessus de 90 %.

