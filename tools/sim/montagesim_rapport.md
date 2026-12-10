# Banc d'essai du montage : l'ancien contre le nouveau

**Question posée** : est-ce que le nouveau montage (tournage sur le PC, coupes sur les phrases, bruitages, zooms et
anneaux sur les clics) marche mieux que l'ancien ?

**Ce que ce banc mesure, et ce qu'il ne mesure pas.** Il mesure si le montage fait ce que disent les règles de montage
d'OMNIS (`assets/persona/tiktok.json`, rubriques `montage` et `humain`, tirées de recherches) : couper sur le sens et pas au
chronomètre, peu d'effets forts, pas de transition à chaque plan, un zoom qui montre le clic, pas de fond « plasma »,
bruitages sous la voix. Il ne dit **pas** si une vidéo fera plus de vues : aucune simulation ne peut le dire sans
inventer l'effet de chaque choix sur le public, et la conclusion serait alors celle qu'on y a mise. Ça, seul le vrai
TikTok peut le dire.

## Comment

- Un **faux tournage** : une fenêtre de logiciel factice (960×540, 5 min) où chaque clic est un carré magenta pendant
  1,2 s (80 clics). Sur les images rendues, on voit donc si le clic est à l'écran, s'il est centré et à quel zoom.
- Les **mêmes scripts** (3 à 6 phrases, mots tirés au hasard, graine fixe) sont montés par chaque version, dans la
  vraie page d'Omnis Diffusion, puis **rendus pour de vrai** (une image toutes les 0,2 s pour les tournages).
- Trois cas : **tournage** (capture + journal des clics et des passages, 6 vidéos), **capture** seule sans journal
  (24 vidéos), **sans** capture (24 vidéos).
- Quatre versions :
  - **avant** : le montage d'avant cette série de changements (commit 2610aab) ;
  - **tournage** : tournage, zoom sur les clics, mais encore les coupes au chronomètre (a2ba7ce) ;
  - **maintenant** : la version livrée juste avant ce banc (f76d1d7) ;
  - **corrigé** : après les trois défauts que le banc a trouvés (ci-dessous).

Outils : `tools/diffusion/test/montagesim.cjs` (le banc), `tools/diffusion/test/montagesim_analyse.py` (les tableaux).

## Résultat

Le nouveau montage respecte nettement mieux les règles que l'ancien, sur tout ce qui se mesure :

| Mesure (règle) | avant | corrigé |
|---|---|---|
| Plans consécutifs de même longueur (pas de coupes au chronomètre) | 96 à 100 % | 7 à 8 % |
| Changements de phrase marqués par une coupe (couper sur le sens) | 0 à 6 % | 100 % |
| Effets forts par vidéo (2 ou 3 au plus) | 3,2 à 9,2 | 1,4 à 1,5 |
| Coupes avec une transition (pas à chaque plan) | 100 % (avec capture) | 19 à 31 % |
| Temps sur fond « plasma » sans capture | 40 % | 0 % |
| Tournage : chaque phrase montre son passage filmé | 0 % | 95 % |
| Tournage : le clic se voit à l'écran pendant sa phrase | 55 % (au mieux, voir plus bas) | 100 % |
| Tournage : le clic arrive au centre | 0 % | 78 % |
| Tournage : zoom sur le clic | ×0,86 (coupé par le cadre) | ×1,84 |
| Tournage : images avec une bande noire | — | 0 % |
| Bruitages par seconde, volume max (voix = 1) | 0 | 0,26 à 0,73, 0,23 à 0,33 |

Le chiffre « avant » du clic visible (55 %) est généreux : il compte n'importe quel clic visible pendant la phrase,
même un autre que le sien, car l'ancien montage montre la capture au hasard.

![avant (en haut) et maintenant (en bas), aux mêmes instants](montagesim_avant_maintenant.jpg)

*Avant (en haut) : la capture est posée au hasard, le clic n'est presque jamais à l'écran. Maintenant (en bas) : zoom
sur le clic, anneau, mais une bande noire en haut (défaut 2 ci-dessous).*

## Trois défauts trouvés par le banc, et corrigés

1. **Trop d'effets forts.** Une « aberration » (glitch) à chaque phrase : 3 à 3,3 par vidéo, au-dessus de la règle
   (2 ou 3 au plus, sur un moment fort). Maintenant : 2 au plus, sur l'entrée d'un texte (sinon la 2e phrase).
2. **Bande noire au bord.** Quand le clic est près du bord de la fenêtre filmée, le zoom décalait l'image au-delà de
   son bord : 29 % des images du tournage montraient une bande noire. Le décalage est maintenant borné : 0 %. Le prix :
   près d'un bord, le clic n'arrive plus pile au centre (78 % centrés au lieu de 100 %), mais il reste à l'écran.
3. **Une transition à chaque changement de phrase** avec un tournage (100 % des coupes), exactement le signe « transitions
   à chaque plan » des règles. Maintenant : coupes franches, une transition sur trois changements de phrase (31 %).

Et un quatrième, vu sur les images : le **texte à l'écran pouvait cacher le clic** quand celui-ci est en haut de la
fenêtre. Le texte passe maintenant sous les sous-titres dans ce cas.

![corrigé, mêmes instants](montagesim_corrige.jpg)

## Limites

- **Rien ici ne prédit les vues.** Le banc vérifie le métier (ce que disent les règles), pas la réaction du public.
- Les règles elles-mêmes viennent de recherches et de l'usage des monteurs, pas de chiffres prouvés (le fichier le dit).
- Sans les temps de chaque mot de la voix, une phrase longue coupée en 2 ou 3 plans peut l'être au milieu d'un mot
  (37 à 51 % des coupes tombent dans une phrase, sur ces découpes voulues).
- 6 tournages seulement (le rendu est lent), mais les écarts sont très grands devant la variation d'une vidéo à l'autre.
- Le faux tournage n'est pas un vrai logiciel : le vrai rendu sur Windows (capture, souris, MIDI) n'est toujours pas
  essayé.

## Pour savoir si ça fait plus de vues

Il faut le vrai TikTok : publier, puis comparer. Le bilan à 12 h et à 3 jours le suit déjà vidéo par vidéo. Un test
A/B propre (ancien contre nouveau montage) coûterait des vidéos montées « à l'ancienne », dont on sait déjà qu'elles
enfreignent les règles ; je ne l'ai pas branché.

## Tableaux complets


### Cas « tournage »

| Mesure | Règle | avant | tournage | maintenant | corrigé |
|---|---|---|---|---|---|
| Plans par vidéo |  | 6.8 ±0.65 | 4.3 ±0.21 | 4.3 ±0.21 | 4.3 ±0.21 |
| Irrégularité des plans (écart-type / moyenne) | pas de coupes au chronomètre | 0.00 | 0.34 ±0.06 | 0.34 ±0.06 | 0.34 ±0.06 |
| Plans consécutifs de même longueur | pas de coupes au chronomètre | 100% | 8% ±8 | 8% ±8 | 8% ±8 |
| Changements de phrase marqués par une coupe | couper sur le sens | 6% ±6 | 100% | 100% | 100% |
| Coupes au milieu d'une phrase | couper sur le sens | 96% ±4 | 0% | 0% | 0% |
| Effets forts (flash, glitch) par vidéo | 2 ou 3 au plus | 9.2 ±0.83 | 3.3 ±0.21 | 3.3 ±0.21 | 1.5 ±0.22 |
| Coupes avec une transition (flash, glisse, zoom…) | pas de transition à chaque plan | 100% | 100% | 100% | 31% ±2 |
| Plus long moment sans relance visuelle (s) | relance toutes les 6 à 10 s | 3.0 | 2.7 ±0.13 | 2.7 ±0.13 | 2.7 ±0.13 |
| Bruitages par seconde | bruitage court sur ce qui bouge | 0.00 | 0.00 | 0.73 ±0.02 | 0.73 ±0.02 |
| Volume max d'un bruitage (voix = 1) | jamais plus fort que la voix | 0.00 | 0.00 | 0.33 ±0.01 | 0.33 ±0.01 |
| Part du temps sur fond « plasma » | pas de fond génératif sans rapport | 0% | 0% | 0% | 0% |
| Chaque ligne montre son passage filmé (part du temps) | zéro preuve = signe d'IA | 0% | 95% ±1 | 95% ±1 | 95% ±1 |
| Lignes avec un clic où le clic se voit à l'écran | le zoom guide l'œil | 55% ±7 | 100% | 100% | 100% |
| … et où il arrive au centre de l'image | zoom centré sur le clic | 0% | 100% | 100% | 78% ±5 |
| Zoom sur le clic quand il se voit | ×1,6 à ×2,2 | ×0.86 ±0.01 | ×1.84 ±0.00 | ×1.84 ±0.00 | ×1.84 ±0.00 |
| Images avec une bande noire (bord de la capture visible) | un montage propre ne montre pas le bord | — | — | 29% ±3 | 0% |
| Anneaux de clic par vidéo |  | 0.0 | 0.0 | 11.0 ±1.59 | 11.0 ±1.59 |

(6 vidéos par version ; ± = erreur type)

### Cas « capture »

| Mesure | Règle | avant | tournage | maintenant | corrigé |
|---|---|---|---|---|---|
| Plans par vidéo |  | 6.0 ±0.37 | 6.0 ±0.37 | 7.2 ±0.43 | 7.2 ±0.43 |
| Irrégularité des plans (écart-type / moyenne) | pas de coupes au chronomètre | 0.00 | 0.00 | 0.18 ±0.01 | 0.18 ±0.01 |
| Plans consécutifs de même longueur | pas de coupes au chronomètre | 96% ±4 | 96% ±4 | 8% ±3 | 8% ±3 |
| Changements de phrase marqués par une coupe | couper sur le sens | 0% | 0% | 100% | 100% |
| Coupes au milieu d'une phrase | couper sur le sens | 100% | 100% | 51% ±2 | 51% ±2 |
| Effets forts (flash, glitch) par vidéo | 2 ou 3 au plus | 8.0 ±0.55 | 8.0 ±0.55 | 3.0 ±0.21 | 1.4 ±0.10 |
| Coupes avec une transition (flash, glisse, zoom…) | pas de transition à chaque plan | 100% | 100% | 49% ±2 | 19% ±1 |
| Plus long moment sans relance visuelle (s) | relance toutes les 6 à 10 s | 3.0 | 3.0 | 2.9 ±0.07 | 2.9 ±0.07 |
| Bruitages par seconde | bruitage court sur ce qui bouge | 0.00 | 0.00 | 0.34 ±0.02 | 0.34 ±0.02 |
| Volume max d'un bruitage (voix = 1) | jamais plus fort que la voix | 0.00 | 0.00 | 0.24 ±0.00 | 0.24 ±0.00 |
| Part du temps sur fond « plasma » | pas de fond génératif sans rapport | 0% | 0% | 0% | 0% |

(24 vidéos par version ; ± = erreur type)

### Cas « sans »

| Mesure | Règle | avant | tournage | maintenant | corrigé |
|---|---|---|---|---|---|
| Plans par vidéo |  | 6.6 ±0.29 | 6.6 ±0.29 | 6.2 ±0.33 | 6.2 ±0.33 |
| Irrégularité des plans (écart-type / moyenne) | pas de coupes au chronomètre | 0.00 | 0.00 | 0.19 ±0.01 | 0.19 ±0.01 |
| Plans consécutifs de même longueur | pas de coupes au chronomètre | 100% | 100% | 7% ±3 | 7% ±3 |
| Changements de phrase marqués par une coupe | couper sur le sens | 6% ±3 | 6% ±3 | 100% | 100% |
| Coupes au milieu d'une phrase | couper sur le sens | 96% ±2 | 96% ±2 | 37% ±2 | 37% ±2 |
| Effets forts (flash, glitch) par vidéo | 2 ou 3 au plus | 3.2 ±0.23 | 3.2 ±0.23 | 3.2 ±0.23 | 1.4 ±0.10 |
| Coupes avec une transition (flash, glisse, zoom…) | pas de transition à chaque plan | 0% | 0% | 0% | 0% |
| Plus long moment sans relance visuelle (s) | relance toutes les 6 à 10 s | 3.0 | 3.0 | 3.9 ±0.09 | 3.9 ±0.09 |
| Bruitages par seconde | bruitage court sur ce qui bouge | 0.00 | 0.00 | 0.26 ±0.01 | 0.26 ±0.01 |
| Volume max d'un bruitage (voix = 1) | jamais plus fort que la voix | 0.00 | 0.00 | 0.23 ±0.00 | 0.23 ±0.00 |
| Part du temps sur fond « plasma » | pas de fond génératif sans rapport | 40% ±1 | 40% ±1 | 0% | 0% |

(24 vidéos par version ; ± = erreur type)
