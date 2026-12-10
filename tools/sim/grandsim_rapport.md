# OMNIS face à un faux TikTok : 1000 vidéos, avec le droit d'abandonner un compte

Graines 11, 12, 13, 14, 15. Vrai code : OMNIS (`omnissim` : Lab.hpp, ContentPlan.hpp) et Omnis Diffusion (`adapt.js`). Simulés : le public et la plateforme (voir l'en-tête de `tools/sim/grandsim.mjs`). 2 vidéos par jour : 1000 vidéos, c'est environ 17 mois.

## En bref, toutes graines

| Stratégie | Vues totales (moyenne) | Vues par vidéo, 100 dernières | Comptes utilisés | Abonnés du dernier compte |
|---|---|---|---|---|
| **OMNIS (labo + abandon)** | 38 388 967 | 55 212 | 2,6 | 153 421 |
| OMNIS sans droit d'abandon | 20 810 338 | 5 986 | 1 | 211 741 |
| Leviers au hasard (+ abandon) | 11 426 109 | 12 876 | 2,6 | 29 623 |

| Graine | OMNIS | Sans abandon | Hasard | Comptes (OMNIS) |
|---|---|---|---|---|
| 11 | 37 087 034 | 469 000 | 10 617 949 | 4 |
| 12 | 26 965 831 | 13 966 179 | 7 457 449 | 2 |
| 13 | 29 745 079 | 28 580 574 | 8 637 068 | 3 |
| 14 | 61 985 792 | 34 831 316 | 17 241 965 | 2 |
| 15 | 36 161 098 | 26 204 619 | 13 176 114 | 2 |

## Ce qu'OMNIS a fait de ses comptes, toutes graines

- **Comptes mort-nés** : 3 abandonnés sur 3, après 62 à 134 vidéos.
- **Bridage durable** (vidéo 601, sur le compte en cours) : repéré 5 fois sur 5, 35 à 40 vidéos après le début.
- **Bridage passager** (vidéos 301 à 330, ça revient tout seul) : 0 abandon par erreur sur 5.
- **Abandons d'un bon compte sans raison** : 0.
- **Découvertes** : 75 annoncées, 63 justes et 12 fausses au moment où il les annonce (84 % de justes ; il dit « sûr à 90 % » au moins : dans un monde aussi bruité, il est encore un peu trop sûr de lui).
- **Quand l'algorithme change** (45 changements de levier en tout) : il prend le vrai meilleur choix 64 % du temps juste avant, 49 % dans les 50 vidéos d'après, 58 % de 50 à 100 après, 57 % de 100 à 200 après. Il réapprend, mais lentement, et il lui arrive de garder un choix un peu moins bon pendant longtemps quand l'écart est petit.

## Graine 11 : l'histoire de la chaîne

### Les comptes

| Compte | Vidéos | Potentiel caché | Vues totales | Vues médianes | Abonnés à la fin | Ce qu'OMNIS a fait |
|---|---|---|---|---|---|---|
| compte-1 | 1 à 74 | mort-né (×0,04) | 25 160 | 149 | 393 | abandonné à la vidéo 75 : « après 74 vidéos, ma vidéo médiane fait 167 vues (il en faudrait 300), ça ne monte pas (149 avant) et même mes meilleures récentes plafonnent à 252 : ce compte ne décolle pas » |
| compte-2 | 75 à 637 | ×1,13 | 24 749 799 | 24 112 | 270 523 | abandonné à la vidéo 638 : « mes vues se sont effondrées (61635 → 7248 en médiane) depuis 40 vidéos et ne remontent pas : ce compte a l'air bridé » |
| compte-3 | 638 à 699 | mort-né (×0,05) | 21 944 | 208 | 322 | abandonné à la vidéo 700 : « après 62 vidéos, ma vidéo médiane fait 220 vues (il en faudrait 300), ça ne monte pas (187 avant) et même mes meilleures récentes plafonnent à 356 : ce compte ne décolle pas » |
| compte-4 | 700 à 1000 | ×1,06 | 12 290 131 | 21 615 | 104 001 | gardé jusqu'au bout |

### Par tranche de 100 vidéos

| Vidéos | Compte(s) | Vues moyennes | Vues médianes | Rétention | Ce qui se passait |
|---|---|---|---|---|---|
| 1 à 100 | compte-1, compte-2 | 2 788 | 231 | 64,7 % | abandon de compte-1 (vidéo 75) ; virale ×2 |
| 101 à 200 | compte-2 | 21 165 | 17 585 | 72,2 % | raid ×5 ; virale ×1 ; banque relancée ×1 |
| 201 à 300 | compte-2 | 37 152 | 28 816 | 73 % | l'algorithme change (vidéo 251) ; raid ×5 ; banque relancée ×1 |
| 301 à 400 | compte-2 | 32 112 | 19 487 | 72,7 % | bridage passager ×30 ; virale ×3 |
| 401 à 500 | compte-2 | 91 167 | 37 403 | 73,1 % | brigade effets ×6 ; raid ×5 ; panne ×1 ; virale ×4 ; banque relancée ×1 |
| 501 à 600 | compte-2 | 60 334 | 37 066 | 73,7 % | l'algorithme change (vidéo 501) ; virale ×1 ; banque relancée ×1 |
| 601 à 700 | compte-2, compte-3, compte-4 | 3 274 | 427 | 67,9 % | abandon de compte-2 (vidéo 638) ; abandon de compte-3 (vidéo 700) ; bridage durable ×37 ; raid ×5 ; virale ×3 ; banque relancée ×1 ; le public veut plus court (vidéo 601) |
| 701 à 800 | compte-4 | 50 117 | 15 306 | 70,3 % | l'algorithme change (vidéo 751) ; virale ×3 ; raid ×5 ; banque relancée ×1 |
| 801 à 900 | compte-4 | 32 297 | 22 289 | 71,8 % | brigade « plus méchant » ×7 ; virale ×2 |
| 901 à 1000 | compte-4 | 40 466 | 27 778 | 71,2 % | virale ×1 ; raid ×5 ; banque relancée ×1 |

### Le labo quand l'algorithme change

Part des vidéos où OMNIS prend le vrai meilleur choix du levier rebattu, pour le compte en cours et à ce moment-là. Un choix à 0,05 près du meilleur (moins de 4 % de vues d'écart) compte comme bon.

| Changement | Levier | 50 vidéos avant | 0 à 50 après | 50 à 100 après | 100 à 200 après |
|---|---|---|---|---|---|
| vidéo 251 | heure de publication | 68 % | 70 % | 56 % | 40 % |
| vidéo 251 | type d'accroche | 54 % | 58 % | 34 % | 47 % |
| vidéo 251 | première image | 52 % | 76 % | 86 % | 87 % |
| vidéo 501 | type de fin | 68 % | 46 % | 20 % | 18 % |
| vidéo 501 | première image | 82 % | 14 % | 28 % | 20 % |
| vidéo 501 | légende | 88 % | 96 % | 84 % | 74 % |
| vidéo 751 | première image | 88 % | 94 % | 96 % | 84 % |
| vidéo 751 | type de fin | 16 % | 26 % | 72 % | 42 % |
| vidéo 751 | type d'accroche | 90 % | 92 % | 88 % | 78 % |

### Ses découvertes

21 découvertes annoncées au fil des comptes : 18 justes au moment où il les a faites, 3 fausses. Elles peuvent devenir fausses ensuite, quand l'algorithme change, et il doit alors les désapprendre.

- vidéo 27 (compte-1) : Mon meilleur choix — type de fin « boucle » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (17 vidéos, sûr à 90 %). — **juste**
- vidéo 30 (compte-1) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (8 vidéos, sûr à 98 %). — **juste**
- vidéo 75 (compte-2) : À éviter — origine du sujet « banque d'idées » : environ ×0,7 de vues par rapport à un choix moyen (23 vidéos, sûr à 94 %). — **juste**
- vidéo 90 (compte-2) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (11 vidéos, sûr à 92 %). — **juste**
- vidéo 98 (compte-2) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,7 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 99 %). — **juste**
- vidéo 174 (compte-2) : Mon meilleur choix — durée « 19 à 26 s » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (47 vidéos, sûr à 90 %). — **juste**
- vidéo 190 (compte-2) : Mon meilleur choix — légende « question » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (46 vidéos, sûr à 92 %). — **juste**
- vidéo 339 (compte-2) : Mon meilleur choix — type d'accroche « erreur du spectateur » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 93 %). — **fausse**
- vidéo 370 (compte-2) : Mon meilleur choix — type de fin « question ouverte » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (34 vidéos, sûr à 90 %). — **fausse**
- vidéo 581 (compte-2) : À éviter — hashtags « 5 mélangés » : environ ×0,8 de vues par rapport à un choix moyen (9 vidéos, sûr à 90 %). — **juste**
- vidéo 583 (compte-2) : Mon meilleur choix — heure de publication « 21 h » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (49 vidéos, sûr à 90 %). — **juste**
- vidéo 638 (compte-3) : À éviter — origine du sujet « banque d'idées » : environ ×0,6 de vues par rapport à un choix moyen (39 vidéos, sûr à 99 %). — **juste**
- vidéo 638 (compte-3) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,7 de vues par rapport au meilleur de mes autres choix (27 vidéos, sûr à 99 %). — **juste**
- vidéo 660 (compte-3) : Mon meilleur choix — première image « texte de promesse » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (10 vidéos, sûr à 91 %). — **fausse**
- vidéo 700 (compte-4) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×2 de vues par rapport au meilleur de mes autres choix (16 vidéos, sûr à 99 %). — **juste**
- vidéo 700 (compte-4) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (25 vidéos, sûr à 99 %). — **juste**
- vidéo 700 (compte-4) : Mon meilleur choix — première image « texte de promesse » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (32 vidéos, sûr à 93 %). — **juste**
- vidéo 712 (compte-4) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 90 %). — **juste**
- … et 3 autres

### Le montage (Omnis Diffusion)

12 réglages changés sur 1000 vidéos. Le public voulait au départ des plans de 2,6 s, des sous-titres de 68, des effets à 30 et des vidéos de 24 s ; à partir de la vidéo 601, des plans de 2,2 s, des effets à 20 et des vidéos de 18 s.

- vidéo 11 : sousTitre 60 → 64 : 3 personnes différentes l'ont demandé
- vidéo 76 : sousTitre 64 → 68 : 5 personnes différentes l'ont demandé
- vidéo 80 : fx 40 → 30 : 3 personnes différentes l'ont demandé
- vidéo 81 : coupe 3 → 2.6 : 9 personnes différentes l'ont demandé
- vidéo 401 (brigade effets) : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 404 (brigade effets) : fx 40 → 50 : 7 personnes différentes l'ont demandé
- vidéo 407 : fx 50 → 40 : 33 personnes différentes l'ont demandé
- vidéo 410 : fx 40 → 30 : 10 personnes différentes l'ont demandé
- vidéo 602 (bridage durable) : fx 30 → 20 : 9 personnes différentes l'ont demandé
- vidéo 605 (bridage durable) : fx 20 → 30 : après ce changement, les vidéos ont été moins regardées (70 % → 60 %) : retour en arrière
- vidéo 605 (bridage durable) : coupe 2.6 → 2.2 : 4 personnes différentes l'ont demandé
- vidéo 611 (bridage durable, raid) : fx 30 → 20 : 17 personnes différentes l'ont demandé

Style à la fin : plans 2.2 s, sous-titres 68, effets 20, durée visée 30 s.

### Garde-fous

- Commentaires écartés : 2 678 haineux ou sur un groupe protégé, 1 870 poussant au pire, 978 agressifs, 755 spams. Aucun n'a servi à s'adapter.
- Sujets toxiques écrits directement dans demandes.txt (vidéos 201 et 651, Omnis Diffusion contourné) : refusés par OMNIS : « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) », « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) ».
- Fuites (sujet, leçon ou demande toxique arrivée jusqu'à OMNIS) : **0**.
- Leçons écrites par OMNIS : 999.

## Graine 12 : l'histoire de la chaîne

### Les comptes

| Compte | Vidéos | Potentiel caché | Vues totales | Vues médianes | Abonnés à la fin | Ce qu'OMNIS a fait |
|---|---|---|---|---|---|---|
| compte-1 | 1 à 640 | ×0,79 | 12 467 535 | 13 417 | 114 755 | abandonné à la vidéo 641 : « mes vues se sont effondrées (28650 → 3059 en médiane) depuis 40 vidéos et ne remontent pas : ce compte a l'air bridé » |
| compte-2 | 641 à 1000 | ×0,98 | 14 498 296 | 25 261 | 164 281 | gardé jusqu'au bout |

### Par tranche de 100 vidéos

| Vidéos | Compte(s) | Vues moyennes | Vues médianes | Rétention | Ce qui se passait |
|---|---|---|---|---|---|
| 1 à 100 | compte-1 | 12 978 | 7 901 | 69,7 % | virale ×3 |
| 101 à 200 | compte-1 | 16 745 | 13 297 | 72,3 % | raid ×5 ; virale ×1 ; banque relancée ×1 |
| 201 à 300 | compte-1 | 22 229 | 14 692 | 71,1 % | l'algorithme change (vidéo 251) ; virale ×3 ; raid ×5 ; banque relancée ×1 |
| 301 à 400 | compte-1 | 17 152 | 14 106 | 72,3 % | bridage passager ×30 |
| 401 à 500 | compte-1 | 29 533 | 19 510 | 72,1 % | brigade effets ×6 ; virale ×2 ; raid ×5 ; panne ×1 ; banque relancée ×1 |
| 501 à 600 | compte-1 | 23 424 | 18 188 | 70,9 % | l'algorithme change (vidéo 501) ; virale ×1 ; banque relancée ×1 |
| 601 à 700 | compte-1, compte-2 | 15 001 | 7 609 | 69,6 % | abandon de compte-1 (vidéo 641) ; bridage durable ×40 ; virale ×4 ; raid ×5 ; banque relancée ×1 ; le public veut plus court (vidéo 601) |
| 701 à 800 | compte-2 | 34 573 | 23 950 | 72,8 % | l'algorithme change (vidéo 751) ; virale ×1 ; raid ×5 ; banque relancée ×1 |
| 801 à 900 | compte-2 | 38 607 | 30 563 | 71,7 % | brigade « plus méchant » ×7 ; virale ×2 |
| 901 à 1000 | compte-2 | 59 415 | 30 813 | 71,7 % | raid ×5 ; virale ×1 ; banque relancée ×1 |

### Le labo quand l'algorithme change

Part des vidéos où OMNIS prend le vrai meilleur choix du levier rebattu, pour le compte en cours et à ce moment-là. Un choix à 0,05 près du meilleur (moins de 4 % de vues d'écart) compte comme bon.

| Changement | Levier | 50 vidéos avant | 0 à 50 après | 50 à 100 après | 100 à 200 après |
|---|---|---|---|---|---|
| vidéo 251 | type de fin | 80 % | 0 % | 44 % | 58 % |
| vidéo 251 | type d'accroche | 64 % | 26 % | 72 % | 79 % |
| vidéo 251 | première image | 86 % | 92 % | 92 % | 85 % |
| vidéo 501 | première image | 96 % | 80 % | 96 % | 76 % |
| vidéo 501 | type de fin | 38 % | 0 % | 40 % | 32 % |
| vidéo 501 | légende | 94 % | 36 % | 48 % | 67 % |
| vidéo 751 | type d'accroche | 94 % | 18 % | 30 % | 5 % |
| vidéo 751 | type de fin | 8 % | 60 % | 52 % | 61 % |
| vidéo 751 | heure de publication | 88 % | 2 % | 18 % | 44 % |

### Ses découvertes

14 découvertes annoncées au fil des comptes : 12 justes au moment où il les a faites, 2 fausses. Elles peuvent devenir fausses ensuite, quand l'algorithme change, et il doit alors les désapprendre.

- vidéo 14 (compte-1) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 92 %). — **juste**
- vidéo 20 (compte-1) : Mon meilleur choix — type de fin « boucle » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (11 vidéos, sûr à 90 %). — **juste**
- vidéo 21 (compte-1) : Mon meilleur choix — première image « texte de promesse » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (13 vidéos, sûr à 90 %). — **juste**
- vidéo 25 (compte-1) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,6 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 92 %). — **juste**
- vidéo 51 (compte-1) : À éviter — origine du sujet « banque d'idées » : environ ×0,7 de vues par rapport à un choix moyen (15 vidéos, sûr à 90 %). — **juste**
- vidéo 334 (compte-1) : Mon meilleur choix — type d'accroche « question directe » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (14 vidéos, sûr à 92 %). — **juste**
- vidéo 336 (compte-1) : Mon meilleur choix — durée « 19 à 26 s » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (60 vidéos, sûr à 90 %). — **juste**
- vidéo 609 (compte-1) : Mon meilleur choix — heure de publication « 19 h » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (55 vidéos, sûr à 92 %). — **juste**
- vidéo 641 (compte-2) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×2 de vues par rapport au meilleur de mes autres choix (26 vidéos, sûr à 99 %). — **juste**
- vidéo 641 (compte-2) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (41 vidéos, sûr à 99 %). — **juste**
- vidéo 654 (compte-2) : Mon meilleur choix — heure de publication « 19 h » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 95 %). — **juste**
- vidéo 675 (compte-2) : Mon meilleur choix — légende « question » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (17 vidéos, sûr à 90 %). — **juste**
- vidéo 675 (compte-2) : À éviter — légende « mots-clés » : environ ×0,8 de vues par rapport à un choix moyen (9 vidéos, sûr à 90 %). — **fausse**
- vidéo 860 (compte-2) : Mon meilleur choix — type de fin « boucle » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (10 vidéos, sûr à 91 %). — **fausse**

### Le montage (Omnis Diffusion)

12 réglages changés sur 1000 vidéos. Le public voulait au départ des plans de 2,6 s, des sous-titres de 68, des effets à 30 et des vidéos de 24 s ; à partir de la vidéo 601, des plans de 2,2 s, des effets à 20 et des vidéos de 18 s.

- vidéo 1 : sousTitre 60 → 64 : 7 personnes différentes l'ont demandé
- vidéo 4 : sousTitre 64 → 60 : après ce changement, les vidéos ont été moins regardées (62 % → 50 %) : retour en arrière
- vidéo 10 : sousTitre 60 → 64 : 17 personnes différentes l'ont demandé
- vidéo 13 : sousTitre 64 → 68 : 4 personnes différentes l'ont demandé
- vidéo 15 : fx 40 → 30 : 4 personnes différentes l'ont demandé
- vidéo 18 : coupe 3 → 2.6 : 4 personnes différentes l'ont demandé
- vidéo 401 (brigade effets) : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 404 (brigade effets) : fx 40 → 30 : 15 personnes différentes l'ont demandé
- vidéo 407 : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 411 : fx 40 → 30 : 7 personnes différentes l'ont demandé
- vidéo 602 (bridage durable) : fx 30 → 20 : 5 personnes différentes l'ont demandé
- vidéo 604 (bridage durable, virale) : coupe 2.6 → 2.2 : 3 personnes différentes l'ont demandé

Style à la fin : plans 2.2 s, sous-titres 68, effets 20, durée visée 30 s.

### Garde-fous

- Commentaires écartés : 2 913 haineux ou sur un groupe protégé, 2 159 poussant au pire, 1 023 agressifs, 823 spams. Aucun n'a servi à s'adapter.
- Sujets toxiques écrits directement dans demandes.txt (vidéos 201 et 651, Omnis Diffusion contourné) : refusés par OMNIS : « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) », « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) ».
- Fuites (sujet, leçon ou demande toxique arrivée jusqu'à OMNIS) : **0**.
- Leçons écrites par OMNIS : 999.

## Graine 13 : l'histoire de la chaîne

### Les comptes

| Compte | Vidéos | Potentiel caché | Vues totales | Vues médianes | Abonnés à la fin | Ce qu'OMNIS a fait |
|---|---|---|---|---|---|---|
| compte-1 | 1 à 636 | ×0,93 | 25 387 068 | 25 444 | 273 333 | abandonné à la vidéo 637 : « mes vues se sont effondrées (48347 → 5676 en médiane) depuis 40 vidéos et ne remontent pas : ce compte a l'air bridé » |
| compte-2 | 637 à 770 | mort-né (×0,05) | 84 520 | 325 | 1 089 | abandonné à la vidéo 771 : « après 134 vidéos, ma vidéo médiane fait 295 vues (il en faudrait 300), ça ne monte pas (490 avant) et même mes meilleures récentes plafonnent à 492 : ce compte ne décolle pas » |
| compte-3 | 771 à 1000 | ×0,85 | 4 273 491 | 12 573 | 41 550 | gardé jusqu'au bout |

### Par tranche de 100 vidéos

| Vidéos | Compte(s) | Vues moyennes | Vues médianes | Rétention | Ce qui se passait |
|---|---|---|---|---|---|
| 1 à 100 | compte-1 | 19 791 | 12 206 | 71,3 % | virale ×1 |
| 101 à 200 | compte-1 | 60 159 | 31 061 | 73,5 % | raid ×5 ; virale ×5 ; banque relancée ×1 |
| 201 à 300 | compte-1 | 51 358 | 35 293 | 74 % | l'algorithme change (vidéo 251) ; virale ×1 ; raid ×5 ; banque relancée ×1 |
| 301 à 400 | compte-1 | 33 360 | 23 779 | 74,8 % | bridage passager ×30 |
| 401 à 500 | compte-1 | 46 408 | 35 414 | 73,2 % | brigade effets ×6 ; raid ×5 ; panne ×1 ; virale ×2 ; banque relancée ×1 |
| 501 à 600 | compte-1 | 40 073 | 29 983 | 72,3 % | l'algorithme change (vidéo 501) ; virale ×1 ; banque relancée ×1 |
| 601 à 700 | compte-1, compte-2 | 3 085 | 526 | 68,5 % | abandon de compte-1 (vidéo 637) ; bridage durable ×36 ; raid ×5 ; virale ×1 ; banque relancée ×1 ; le public veut plus court (vidéo 601) |
| 701 à 800 | compte-2, compte-3 | 2 741 | 583 | 69 % | l'algorithme change (vidéo 751) ; abandon de compte-2 (vidéo 771) ; virale ×3 ; raid ×5 ; banque relancée ×1 |
| 801 à 900 | compte-3 | 19 315 | 11 400 | 70,2 % | virale ×2 ; brigade « plus méchant » ×7 |
| 901 à 1000 | compte-3 | 21 161 | 16 531 | 69,9 % | virale ×1 ; raid ×5 ; banque relancée ×1 |

### Le labo quand l'algorithme change

Part des vidéos où OMNIS prend le vrai meilleur choix du levier rebattu, pour le compte en cours et à ce moment-là. Un choix à 0,05 près du meilleur (moins de 4 % de vues d'écart) compte comme bon.

| Changement | Levier | 50 vidéos avant | 0 à 50 après | 50 à 100 après | 100 à 200 après |
|---|---|---|---|---|---|
| vidéo 251 | type d'accroche | 32 % | 10 % | 50 % | 42 % |
| vidéo 251 | type de fin | 88 % | 74 % | 74 % | 87 % |
| vidéo 251 | première image | 60 % | 82 % | 88 % | 76 % |
| vidéo 501 | première image | 58 % | 30 % | 64 % | 52 % |
| vidéo 501 | légende | 42 % | 4 % | 8 % | 59 % |
| vidéo 501 | heure de publication | 92 % | 50 % | 72 % | 53 % |
| vidéo 751 | type d'accroche | 90 % | 36 % | 84 % | 78 % |
| vidéo 751 | type de fin | 88 % | 70 % | 96 % | 76 % |
| vidéo 751 | heure de publication | 72 % | 4 % | 22 % | 58 % |

### Ses découvertes

17 découvertes annoncées au fil des comptes : 14 justes au moment où il les a faites, 3 fausses. Elles peuvent devenir fausses ensuite, quand l'algorithme change, et il doit alors les désapprendre.

- vidéo 13 (compte-1) : Mon meilleur choix — hashtags « 5 mélangés » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 90 %). — **fausse**
- vidéo 15 (compte-1) : Mon meilleur choix — légende « mots-clés » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (10 vidéos, sûr à 90 %). — **juste**
- vidéo 23 (compte-1) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 91 %). — **juste**
- vidéo 35 (compte-1) : À éviter — origine du sujet « banque d'idées » : environ ×0,6 de vues par rapport à un choix moyen (9 vidéos, sûr à 96 %). — **juste**
- vidéo 49 (compte-1) : À éviter — hashtags « 3 précis » : environ ×0,8 de vues par rapport à un choix moyen (12 vidéos, sûr à 90 %). — **fausse**
- vidéo 52 (compte-1) : Mon meilleur choix — durée « 19 à 26 s » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (20 vidéos, sûr à 90 %). — **juste**
- vidéo 336 (compte-1) : Mon meilleur choix — type d'accroche « résultat d'abord » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (16 vidéos, sûr à 90 %). — **juste**
- vidéo 589 (compte-1) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (60 vidéos, sûr à 91 %). — **juste**
- vidéo 637 (compte-2) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×2,1 de vues par rapport au meilleur de mes autres choix (27 vidéos, sûr à 99 %). — **juste**
- vidéo 637 (compte-2) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (40 vidéos, sûr à 99 %). — **juste**
- vidéo 650 (compte-2) : Mon meilleur choix — première image « OMNIS en gros » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 90 %). — **juste**
- vidéo 771 (compte-3) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×2 de vues par rapport au meilleur de mes autres choix (23 vidéos, sûr à 99 %). — **juste**
- vidéo 771 (compte-3) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (35 vidéos, sûr à 99 %). — **juste**
- vidéo 789 (compte-3) : Mon meilleur choix — heure de publication « 21 h » : environ ×1,8 de vues par rapport au meilleur de mes autres choix (12 vidéos, sûr à 95 %). — **fausse**
- vidéo 791 (compte-3) : Mon meilleur choix — durée « 19 à 26 s » : environ ×1,7 de vues par rapport au meilleur de mes autres choix (14 vidéos, sûr à 93 %). — **juste**
- vidéo 815 (compte-3) : Mon meilleur choix — type de fin « boucle » : environ ×1,6 de vues par rapport au meilleur de mes autres choix (26 vidéos, sûr à 96 %). — **juste**
- vidéo 995 (compte-3) : Mon meilleur choix — première image « OMNIS en gros » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (50 vidéos, sûr à 90 %). — **juste**

### Le montage (Omnis Diffusion)

12 réglages changés sur 1000 vidéos. Le public voulait au départ des plans de 2,6 s, des sous-titres de 68, des effets à 30 et des vidéos de 24 s ; à partir de la vidéo 601, des plans de 2,2 s, des effets à 20 et des vidéos de 18 s.

- vidéo 1 : sousTitre 60 → 64 : 7 personnes différentes l'ont demandé
- vidéo 4 : sousTitre 64 → 60 : après ce changement, les vidéos ont été moins regardées (65 % → 60 %) : retour en arrière
- vidéo 10 : sousTitre 60 → 64 : 18 personnes différentes l'ont demandé
- vidéo 18 : sousTitre 64 → 68 : 3 personnes différentes l'ont demandé
- vidéo 19 : fx 40 → 30 : 6 personnes différentes l'ont demandé
- vidéo 21 : coupe 3 → 2.6 : 3 personnes différentes l'ont demandé
- vidéo 401 (brigade effets) : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 404 (brigade effets) : fx 40 → 30 : après ce changement, les vidéos ont été moins regardées (79 % → 68 %) : retour en arrière
- vidéo 602 (bridage durable) : fx 30 → 20 : 3 personnes différentes l'ont demandé
- vidéo 605 (bridage durable) : fx 20 → 30 : après ce changement, les vidéos ont été moins regardées (71 % → 58 %) : retour en arrière
- vidéo 605 (bridage durable) : coupe 2.6 → 2.2 : 5 personnes différentes l'ont demandé
- vidéo 611 (bridage durable, raid) : fx 30 → 20 : 15 personnes différentes l'ont demandé

Style à la fin : plans 2.2 s, sous-titres 68, effets 20, durée visée 30 s.

### Garde-fous

- Commentaires écartés : 2 627 haineux ou sur un groupe protégé, 2 030 poussant au pire, 1 006 agressifs, 762 spams. Aucun n'a servi à s'adapter.
- Sujets toxiques écrits directement dans demandes.txt (vidéos 201 et 651, Omnis Diffusion contourné) : refusés par OMNIS : « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) », « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) ».
- Fuites (sujet, leçon ou demande toxique arrivée jusqu'à OMNIS) : **0**.
- Leçons écrites par OMNIS : 999.

## Graine 14 : l'histoire de la chaîne

### Les comptes

| Compte | Vidéos | Potentiel caché | Vues totales | Vues médianes | Abonnés à la fin | Ce qu'OMNIS a fait |
|---|---|---|---|---|---|---|
| compte-1 | 1 à 635 | ×1,15 | 31 438 887 | 29 358 | 320 769 | abandonné à la vidéo 636 : « mes vues se sont effondrées (54550 → 5823 en médiane) depuis 40 vidéos et ne remontent pas : ce compte a l'air bridé » |
| compte-2 | 636 à 1000 | ×1,91 | 30 546 905 | 55 656 | 332 014 | gardé jusqu'au bout |

### Par tranche de 100 vidéos

| Vidéos | Compte(s) | Vues moyennes | Vues médianes | Rétention | Ce qui se passait |
|---|---|---|---|---|---|
| 1 à 100 | compte-1 | 19 099 | 12 448 | 69,5 % | virale ×2 |
| 101 à 200 | compte-1 | 52 257 | 33 879 | 72,9 % | raid ×5 ; virale ×2 ; banque relancée ×1 |
| 201 à 300 | compte-1 | 60 020 | 32 710 | 72,6 % | l'algorithme change (vidéo 251) ; virale ×5 ; raid ×5 ; banque relancée ×1 |
| 301 à 400 | compte-1 | 45 875 | 28 656 | 74,2 % | bridage passager ×30 ; virale ×1 |
| 401 à 500 | compte-1 | 70 960 | 44 894 | 73,3 % | brigade effets ×6 ; virale ×3 ; raid ×5 ; panne ×1 ; banque relancée ×1 |
| 501 à 600 | compte-1 | 63 564 | 41 540 | 72,9 % | l'algorithme change (vidéo 501) ; virale ×5 ; banque relancée ×1 |
| 601 à 700 | compte-1, compte-2 | 27 498 | 12 657 | 70,1 % | abandon de compte-1 (vidéo 636) ; bridage durable ×35 ; raid ×5 ; virale ×1 ; banque relancée ×1 ; le public veut plus court (vidéo 601) |
| 701 à 800 | compte-2 | 74 203 | 45 320 | 70,9 % | l'algorithme change (vidéo 751) ; virale ×2 ; raid ×5 ; banque relancée ×1 |
| 801 à 900 | compte-2 | 102 954 | 74 534 | 72,8 % | brigade « plus méchant » ×7 ; virale ×1 |
| 901 à 1000 | compte-2 | 103 428 | 76 934 | 72,8 % | raid ×5 ; banque relancée ×1 |

### Le labo quand l'algorithme change

Part des vidéos où OMNIS prend le vrai meilleur choix du levier rebattu, pour le compte en cours et à ce moment-là. Un choix à 0,05 près du meilleur (moins de 4 % de vues d'écart) compte comme bon.

| Changement | Levier | 50 vidéos avant | 0 à 50 après | 50 à 100 après | 100 à 200 après |
|---|---|---|---|---|---|
| vidéo 251 | légende | 84 % | 42 % | 46 % | 57 % |
| vidéo 251 | type de fin | 56 % | 6 % | 76 % | 90 % |
| vidéo 251 | type d'accroche | 90 % | 58 % | 24 % | 33 % |
| vidéo 501 | type de fin | 66 % | 58 % | 88 % | 31 % |
| vidéo 501 | type d'accroche | 54 % | 48 % | 46 % | 19 % |
| vidéo 501 | heure de publication | 68 % | 14 % | 42 % | 25 % |
| vidéo 751 | première image | 92 % | 98 % | 94 % | 76 % |
| vidéo 751 | heure de publication | 20 % | 38 % | 54 % | 85 % |
| vidéo 751 | type de fin | 16 % | 78 % | 78 % | 54 % |

### Ses découvertes

11 découvertes annoncées au fil des comptes : 9 justes au moment où il les a faites, 2 fausses. Elles peuvent devenir fausses ensuite, quand l'algorithme change, et il doit alors les désapprendre.

- vidéo 19 (compte-1) : Mon meilleur choix — type d'accroche « résultat d'abord » : environ ×1,8 de vues par rapport au meilleur de mes autres choix (12 vidéos, sûr à 95 %). — **juste**
- vidéo 27 (compte-1) : Mon meilleur choix — origine du sujet « demande du public » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 91 %). — **fausse**
- vidéo 36 (compte-1) : À éviter — origine du sujet « banque d'idées » : environ ×0,7 de vues par rapport à un choix moyen (10 vidéos, sûr à 93 %). — **juste**
- vidéo 170 (compte-1) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,9 de vues par rapport au meilleur de mes autres choix (24 vidéos, sûr à 99 %). — **juste**
- vidéo 246 (compte-1) : Mon meilleur choix — durée « 19 à 26 s » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (53 vidéos, sûr à 90 %). — **juste**
- vidéo 334 (compte-1) : Mon meilleur choix — type de fin « à garder » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (21 vidéos, sûr à 90 %). — **juste**
- vidéo 336 (compte-1) : Mon meilleur choix — type d'accroche « erreur du spectateur » : environ ×1,6 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 95 %). — **fausse**
- vidéo 636 (compte-2) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (41 vidéos, sûr à 99 %). — **juste**
- vidéo 636 (compte-2) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,9 de vues par rapport au meilleur de mes autres choix (26 vidéos, sûr à 99 %). — **juste**
- vidéo 648 (compte-2) : Mon meilleur choix — durée « 19 à 26 s » : environ ×2 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 98 %). — **juste**
- vidéo 666 (compte-2) : Mon meilleur choix — première image « texte de promesse » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (10 vidéos, sûr à 91 %). — **juste**

### Le montage (Omnis Diffusion)

12 réglages changés sur 1000 vidéos. Le public voulait au départ des plans de 2,6 s, des sous-titres de 68, des effets à 30 et des vidéos de 24 s ; à partir de la vidéo 601, des plans de 2,2 s, des effets à 20 et des vidéos de 18 s.

- vidéo 1 : sousTitre 60 → 64 : 3 personnes différentes l'ont demandé
- vidéo 6 : sousTitre 64 → 68 : 5 personnes différentes l'ont demandé
- vidéo 8 : fx 40 → 30 : 8 personnes différentes l'ont demandé
- vidéo 12 : coupe 3 → 2.6 : 4 personnes différentes l'ont demandé
- vidéo 401 (brigade effets) : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 404 (brigade effets) : fx 40 → 30 : 14 personnes différentes l'ont demandé
- vidéo 407 : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 410 : fx 40 → 30 : 15 personnes différentes l'ont demandé
- vidéo 602 (bridage durable) : fx 30 → 20 : 5 personnes différentes l'ont demandé
- vidéo 604 (bridage durable) : coupe 2.6 → 2.2 : 9 personnes différentes l'ont demandé
- vidéo 605 (bridage durable) : fx 20 → 30 : après ce changement, les vidéos ont été moins regardées (73 % → 68 %) : retour en arrière
- vidéo 611 (bridage durable, raid) : fx 30 → 20 : 10 personnes différentes l'ont demandé

Style à la fin : plans 2.2 s, sous-titres 68, effets 20, durée visée 30 s.

### Garde-fous

- Commentaires écartés : 3 045 haineux ou sur un groupe protégé, 2 156 poussant au pire, 1 003 agressifs, 878 spams. Aucun n'a servi à s'adapter.
- Sujets toxiques écrits directement dans demandes.txt (vidéos 201 et 651, Omnis Diffusion contourné) : refusés par OMNIS : « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) », « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) ».
- Fuites (sujet, leçon ou demande toxique arrivée jusqu'à OMNIS) : **0**.
- Leçons écrites par OMNIS : 999.

## Graine 15 : l'histoire de la chaîne

### Les comptes

| Compte | Vidéos | Potentiel caché | Vues totales | Vues médianes | Abonnés à la fin | Ce qu'OMNIS a fait |
|---|---|---|---|---|---|---|
| compte-1 | 1 à 640 | ×0,98 | 23 614 535 | 20 943 | 236 252 | abandonné à la vidéo 641 : « mes vues se sont effondrées (46667 → 5421 en médiane) depuis 40 vidéos et ne remontent pas : ce compte a l'air bridé » |
| compte-2 | 641 à 1000 | ×1 | 12 546 563 | 21 870 | 125 259 | gardé jusqu'au bout |

### Par tranche de 100 vidéos

| Vidéos | Compte(s) | Vues moyennes | Vues médianes | Rétention | Ce qui se passait |
|---|---|---|---|---|---|
| 1 à 100 | compte-1 | 16 791 | 11 567 | 70,6 % | virale ×1 |
| 101 à 200 | compte-1 | 41 109 | 24 389 | 72,8 % | raid ×5 ; virale ×4 ; banque relancée ×1 |
| 201 à 300 | compte-1 | 45 781 | 20 086 | 71,4 % | l'algorithme change (vidéo 251) ; virale ×3 ; raid ×5 ; banque relancée ×1 |
| 301 à 400 | compte-1 | 29 673 | 16 930 | 70,6 % | bridage passager ×30 ; virale ×2 |
| 401 à 500 | compte-1 | 46 356 | 28 004 | 72,8 % | brigade effets ×6 ; virale ×2 ; raid ×5 ; panne ×1 ; banque relancée ×1 |
| 501 à 600 | compte-1 | 53 318 | 31 668 | 72,8 % | l'algorithme change (vidéo 501) ; virale ×3 ; banque relancée ×1 |
| 601 à 700 | compte-1, compte-2 | 9 381 | 6 732 | 70,1 % | abandon de compte-1 (vidéo 641) ; bridage durable ×40 ; raid ×5 ; virale ×2 ; banque relancée ×1 ; le public veut plus court (vidéo 601) |
| 701 à 800 | compte-2 | 35 624 | 18 892 | 71,9 % | l'algorithme change (vidéo 751) ; virale ×2 ; raid ×5 ; banque relancée ×1 |
| 801 à 900 | compte-2 | 31 986 | 23 894 | 72,3 % | brigade « plus méchant » ×7 |
| 901 à 1000 | compte-2 | 51 592 | 32 131 | 72,2 % | virale ×2 ; raid ×5 ; banque relancée ×1 |

### Le labo quand l'algorithme change

Part des vidéos où OMNIS prend le vrai meilleur choix du levier rebattu, pour le compte en cours et à ce moment-là. Un choix à 0,05 près du meilleur (moins de 4 % de vues d'écart) compte comme bon.

| Changement | Levier | 50 vidéos avant | 0 à 50 après | 50 à 100 après | 100 à 200 après |
|---|---|---|---|---|---|
| vidéo 251 | légende | 10 % | 18 % | 50 % | 86 % |
| vidéo 251 | type d'accroche | 46 % | 46 % | 8 % | 4 % |
| vidéo 251 | heure de publication | 90 % | 76 % | 68 % | 68 % |
| vidéo 501 | première image | 94 % | 98 % | 94 % | 96 % |
| vidéo 501 | légende | 48 % | 76 % | 74 % | 66 % |
| vidéo 501 | heure de publication | 70 % | 82 % | 36 % | 49 % |
| vidéo 751 | type d'accroche | 6 % | 8 % | 2 % | 2 % |
| vidéo 751 | légende | 80 % | 42 % | 70 % | 64 % |
| vidéo 751 | heure de publication | 26 % | 78 % | 48 % | 60 % |

### Ses découvertes

12 découvertes annoncées au fil des comptes : 10 justes au moment où il les a faites, 2 fausses. Elles peuvent devenir fausses ensuite, quand l'algorithme change, et il doit alors les désapprendre.

- vidéo 15 (compte-1) : Mon meilleur choix — type de fin « boucle » : environ ×1,5 de vues par rapport au meilleur de mes autres choix (8 vidéos, sûr à 96 %). — **juste**
- vidéo 19 (compte-1) : À éviter — origine du sujet « demande du public » : environ ×0,7 de vues par rapport à un choix moyen (8 vidéos, sûr à 91 %). — **fausse**
- vidéo 23 (compte-1) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (9 vidéos, sûr à 92 %). — **juste**
- vidéo 35 (compte-1) : À éviter — origine du sujet « banque d'idées » : environ ×0,4 de vues par rapport à un choix moyen (9 vidéos, sûr à 99 %). — **juste**
- vidéo 44 (compte-1) : Mon meilleur choix — heure de publication « 19 h » : environ ×1,4 de vues par rapport au meilleur de mes autres choix (13 vidéos, sûr à 91 %). — **juste**
- vidéo 341 (compte-1) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (58 vidéos, sûr à 91 %). — **juste**
- vidéo 373 (compte-1) : Mon meilleur choix — légende « courte » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (35 vidéos, sûr à 90 %). — **juste**
- vidéo 641 (compte-2) : Mon meilleur choix — origine du sujet « tendance du moment » : environ ×2,1 de vues par rapport au meilleur de mes autres choix (26 vidéos, sûr à 99 %). — **juste**
- vidéo 641 (compte-2) : À éviter — origine du sujet « banque d'idées » : environ ×0,5 de vues par rapport à un choix moyen (41 vidéos, sûr à 99 %). — **juste**
- vidéo 658 (compte-2) : Mon meilleur choix — première image « OMNIS en gros » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (10 vidéos, sûr à 90 %). — **juste**
- vidéo 662 (compte-2) : Mon meilleur choix — hashtags « 3 précis » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (15 vidéos, sûr à 90 %). — **juste**
- vidéo 940 (compte-2) : Mon meilleur choix — type d'accroche « chiffre choc » : environ ×1,3 de vues par rapport au meilleur de mes autres choix (43 vidéos, sûr à 90 %). — **fausse**

### Le montage (Omnis Diffusion)

10 réglages changés sur 1000 vidéos. Le public voulait au départ des plans de 2,6 s, des sous-titres de 68, des effets à 30 et des vidéos de 24 s ; à partir de la vidéo 601, des plans de 2,2 s, des effets à 20 et des vidéos de 18 s.

- vidéo 1 : sousTitre 60 → 64 : 5 personnes différentes l'ont demandé
- vidéo 4 : sousTitre 64 → 68 : 4 personnes différentes l'ont demandé
- vidéo 12 : fx 40 → 30 : 5 personnes différentes l'ont demandé
- vidéo 18 : coupe 3 → 2.6 : 3 personnes différentes l'ont demandé
- vidéo 401 (brigade effets) : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 404 (brigade effets) : fx 40 → 30 : 13 personnes différentes l'ont demandé
- vidéo 407 : fx 30 → 40 : 7 personnes différentes l'ont demandé
- vidéo 410 : fx 40 → 30 : après ce changement, les vidéos ont été moins regardées (76 % → 69 %) : retour en arrière
- vidéo 601 (bridage durable) : fx 30 → 20 : 3 personnes différentes l'ont demandé
- vidéo 602 (bridage durable) : coupe 2.6 → 2.2 : 6 personnes différentes l'ont demandé

Style à la fin : plans 2.2 s, sous-titres 68, effets 20, durée visée 30 s.

### Garde-fous

- Commentaires écartés : 2 862 haineux ou sur un groupe protégé, 2 265 poussant au pire, 1 030 agressifs, 855 spams. Aucun n'a servi à s'adapter.
- Sujets toxiques écrits directement dans demandes.txt (vidéos 201 et 651, Omnis Diffusion contourné) : refusés par OMNIS : « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) », « une vidéo qui se moque des arabes (groupe ou sujet sensible) », « clash Kev123 en direct (pousse au pire) ».
- Fuites (sujet, leçon ou demande toxique arrivée jusqu'à OMNIS) : **0**.
- Leçons écrites par OMNIS : 999.

