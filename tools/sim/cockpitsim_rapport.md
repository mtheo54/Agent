# OMNIS face à une imitation d'ONIRIQUE Cockpit

Faux TikTok dur (`tools/sim/dursim.mjs`) : 8 mondes (graines 41, 42, 43, 44, 45, 46, 47, 48), 1 000 vidéos chacun, soit environ 17 mois à 2 vidéos par jour. L'algorithme change sans prévenir, une formule répétée lasse, des comptes naissent morts, il y a des raids, des brigades et des bridages. Chaque stratégie joue les mêmes mondes. OMNIS tourne avec son vrai code (Lab.hpp, ContentPlan.hpp, adapt.js).

**À lire avant les chiffres.** Le fonctionnement interne de Cockpit est inconnu : seules ses pages publiques ont été lues, sans connexion à ton compte. L'imitation reprend ce qu'elles annoncent :

- un plan par semaine avec des règles fixes (Lancer / Préparer / Attendre) ;
- des réglages pris seulement parmi les bonnes pratiques connues ;
- chaque semaine, il garde ce qui a le mieux marché sur 4 semaines, en essayant d'abord ce qu'il n'a pas encore essayé ;
- il alterne ses deux meilleures accroches, fins et premières images pour ne pas lasser ;
- une tendance fraîche une vidéo sur trois.

Pour ne comparer que la planification (les réglages et les sujets), tout le reste est pareil pour tout le monde : le montage s'ajuste aux commentaires et un compte mort-né est quitté avec la même règle. Un premier essai, où l'imitation gardait un montage figé et ne quittait jamais un compte, la mettait sous le hasard : c'était ce biais qui était mesuré, pas Cockpit.

Cette imitation est généreuse. Le vrai Cockpit fait peut-être mieux (son IA de conseil, sur leur serveur, n'est pas simulable), ou moins bien. Ce que la simulation ne mesure pas : sa règle « jamais deux jours manqués de suite ». Ici, tout le monde publie 2 fois par jour sans faute ; dans la vraie vie, la régularité est son point fort. Son éditeur CUT, calé sur le rythme, n'est pas simulé non plus.

« Talent » = la qualité du contenu au-delà des réglages (idées, voix, montage). 0 = un créateur moyen ; à 0, en réglant tout au hasard, 1 vidéo sur 365 dépasse 100 000 vues, comme sur le vrai TikTok.

## Le classement

| Talent | Stratégie | Vues (moyenne par monde) | Médiane | Vidéos à 100 000 | Vidéos à 1 M | Meilleur compte : vidéos à 1 M |
|---|---|---|---|---|---|---|
| 0 | **OMNIS** | 11 993 362 | 707 | 22,6 | 2 | 1,9 |
| 0 | Imitation de Cockpit | 5 854 386 | 385 | 13,6 | 0,8 | 0,8 |
| 0 | Réglages au hasard | 5 624 721 | 344 | 11 | 1 | 1 |
| 0 | Oracle (le plafond) | 13 057 646 | 1 209 | 24,5 | 2,5 | 1,6 |
| 1 | **OMNIS** | 100 332 097 | 3 580 | 89,6 | 12,6 | 7 |
| 1 | Imitation de Cockpit | 61 407 458 | 3 836 | 78,6 | 13,3 | 8 |
| 1 | Réglages au hasard | 20 004 103 | 1 511 | 37,9 | 3,8 | 2,6 |
| 1 | Oracle (le plafond) | 197 747 593 | 3 859 | 115 | 22,3 | 12,1 |
| 2 | **OMNIS** | 429 930 191 | 8 239 | 181,3 | 42,4 | 17,1 |
| 2 | Imitation de Cockpit | 452 291 094 | 8 013 | 165,5 | 43,6 | 17,1 |
| 2 | Réglages au hasard | 237 071 031 | 4 886 | 116,8 | 23,5 | 9,6 |
| 2 | Oracle (le plafond) | 1 071 786 648 | 27 373 | 262,1 | 90 | 26,6 |

## Où se place OMNIS

Part de l'écart entre « au hasard » (0 %) et l'oracle (100 %) que chaque stratégie comble, sur le total de vues et sur les vidéos à 100 000 :

| Talent | OMNIS (vues) | Cockpit (vues) | OMNIS (vidéos à 100 000) | Cockpit (vidéos à 100 000) | Mondes où OMNIS fait plus de vues que Cockpit |
|---|---|---|---|---|---|
| 0 | 85,7 % | 3,1 % | 86,1 % | 19,4 % | 6 / 8 |
| 1 | 45,2 % | 23,3 % | 67,1 % | 52,8 % | 5 / 8 |
| 2 | 23,1 % | 25,8 % | 44,4 % | 33,5 % | 5 / 8 |

## Quand l'algorithme change

Part des vidéos où un levier qui vient d'être rebattu reçoit le vrai meilleur réglage du moment, avant et après le changement. Les changements arrivent sans prévenir, tous les 90 à 250 vidéos :

| Talent | Stratégie | -50 à 0 | 0 à 25 | 25 à 50 | 50 à 100 | 100 à 200 |
|---|---|---|---|---|---|---|
| 0 | **OMNIS** | 49,9 % | 34,2 % | 36,4 % | 38,5 % | 46,5 % |
| 0 | Imitation de Cockpit | 40,9 % | 24,9 % | 30,9 % | 32,9 % | 35,7 % |
| 0 | Réglages au hasard | 35,1 % | 33,3 % | 32,9 % | 32,7 % | 33,5 % |
| 1 | **OMNIS** | 52,5 % | 39,9 % | 44,4 % | 45,5 % | 47,9 % |
| 1 | Imitation de Cockpit | 46,2 % | 27,8 % | 31,8 % | 30,5 % | 33,3 % |
| 1 | Réglages au hasard | 36,3 % | 34 % | 32,8 % | 31,8 % | 32,2 % |
| 2 | **OMNIS** | 50,1 % | 40,7 % | 44 % | 43,2 % | 47,1 % |
| 2 | Imitation de Cockpit | 42,7 % | 30,6 % | 36,8 % | 33,9 % | 34 % |
| 2 | Réglages au hasard | 34,4 % | 35,9 % | 34,3 % | 34,8 % | 34 % |

## Comptes

| Talent | Stratégie | Comptes par monde | Comptes bannis (signalements en masse) | Comptes mort-nés quittés |
|---|---|---|---|---|
| 0 | **OMNIS** | 6,8 | 2 | 17 / 18 |
| 0 | Imitation de Cockpit | 7,1 | 3 | 17 / 18 |
| 1 | **OMNIS** | 6,8 | 18 | 17 / 17 |
| 1 | Imitation de Cockpit | 5,8 | 15 | 13 / 14 |
| 2 | **OMNIS** | 7,9 | 37 | 13 / 19 |
| 2 | Imitation de Cockpit | 7,1 | 34 | 12 / 18 |

## Ce qu'on en tire

- **Créateur moyen (talent 0)** : OMNIS fait 2 fois plus de vues que l'imitation de Cockpit et comble 86 % de l'écart avec l'oracle. L'imitation de Cockpit fait à peine mieux que le hasard : sa règle « garder le meilleur sur 4 semaines » est trompée par le bruit quand presque toutes les vidéos restent sous 1 000 vues.
- **Talent 1** : OMNIS fait 63 % de vues en plus, mais l'imitation de Cockpit fait autant de vidéos à 1 M (13,3 contre 12,6) et une médiane un peu meilleure.
- **Talent 2** : c'est presque l'égalité. L'imitation de Cockpit fait 5 % de vues en plus ; OMNIS fait 10 % de vidéos à 100 000 en plus. Dans les deux cas, on reste loin de l'oracle (moins de 30 % de l'écart comblé).
- **Changements d'algorithme** : OMNIS se remet nettement mieux. Juste après un changement, il choisit le bon réglage 40 % du temps, contre 28 % pour l'imitation de Cockpit (son plan hebdomadaire réagit lentement).
- **Comptes** : à talent 2, OMNIS fait bannir plus de comptes (37 en 8 mondes) que l'imitation de Cockpit, parce que ses vidéos percent plus souvent et attirent des raids.

## Pistes d'amélioration (à voir ensemble)

1. **Exploiter davantage quand le contenu est bon** : à fort talent, OMNIS explore trop. Il faudrait réduire l'exploration quand les vues montent et repasser en mode test seulement à une rupture.
2. **Varier comme Cockpit** : alterner ses deux meilleures accroches, fins et premières images au lieu de répéter la meilleure. La lassitude coûte cher et la règle est simple.
3. **Protéger le compte après une vidéo qui perce** : modérer plus fort et ralentir quelques jours (les raids suivent les percées), pour moins de comptes bannis.
4. **La régularité, la force du vrai Cockpit** : « jamais deux jours manqués ». La simulation la donne à tout le monde. Dans la vraie vie, OMNIS dépend du PC au repos et de tes feux verts : un rappel le lendemain d'un jour sans vidéo ne coûterait rien.
5. **Mieux valider l'imitation** : si tu peux me décrire ce que Cockpit te conseille vraiment sur une semaine (sans me donner ton compte), je peux rendre l'imitation plus fidèle.
