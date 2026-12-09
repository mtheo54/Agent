# Public simulé : comment les spectateurs réagissent à chaque choix de montage

**À lire d'abord.** Personne n'a publié de mesure de l'effet de ces choix précis (coupes, transitions, zoom sur le
clic, bruitages) sur les vues TikTok. Les réactions du public sont donc **inventées**, mais dans des fourchettes tirées
de ce qui existe : études sur l'étiquetage IA, sondages sur la vidéo IA, méta-analyses sur l'apprentissage par vidéo,
repères de rétention des outils du métier. Le modèle est tiré 400 fois dans ces fourchettes (400 « mondes ») : ce qui
tient dans presque tous les mondes est solide, ce qui change de signe ne l'est pas.

**Ce qui vient de mes hypothèses, pas de la simulation** : j'ai supposé qu'un signe de « montage automatique » ne peut
pas aider (au pire, le public ne le remarque pas). Le sens du résultat (le nouveau montage fait au moins aussi bien)
en découle en grande partie. Seul le bruitage peut nuire, car la recherche et les blogs se contredisent. Ce que la
simulation apporte, c'est **la taille** de l'écart, et **ce qui en décide**.

Code : `tools/sim/publicsim.py` (`python3 tools/sim/publicsim.py 7`, et `… 7 prudent`). Les montages comparés sont ceux
du banc d'essai (`montagesim_rapport.md`), rendus pour de vrai : **avant**, **maintenant** (avant le banc), **corrigé**.

## Comment le public réagit (les fourchettes)

| Réaction | Fourchette | D'où ça vient |
|---|---|---|
| Part du public qui classe la vidéo « IA jetable » quoi qu'il arrive (voix de synthèse, étiquette IA de TikTok, la même pour toutes les versions) | 15 à 45 % | ~59 % de « slop » dans le fil d'un nouveau compte (Kapwing) ; détection de la vidéo IA par les gens entre le hasard et 2/3 (chiffres contradictoires) |
| Poids de chaque signe de montage (coupes au chronomètre, transition partout, trop d'effets, fond plasma, bande noire, logiciel jamais montré) | +3 à +20 % chacun (prudent : 0 à 5 %) | aucune mesure publiée : fourchette large, c'est la plus grosse inconnue |
| Ceux qui la classent « IA jetable » : partent tout de suite | 5 à 30 % | étude sur les deepfakes étiquetés : les gens regardent moins (pas moins convaincus) |
| … partent plus vite ensuite | +10 à +80 % de départs | ~la moitié des sondés trouvent les vidéos IA moins prenantes (Techloy) |
| … aiment et partagent moins | -10 à -50 % | étiquetage IA obligatoire en Chine (2025) : baisse nette des j'aime et favoris |
| Zoom sur le clic : moins de départs pendant la démonstration | 0 à -25 % (prudent : 0 à -5 %) | « signalement » en apprentissage par vidéo : mieux retenu (g = 0,53, Schneider 2018 ; d = 0,27, Xie 2017). Passer de « mieux compris » à « reste plus » est une supposition |
| … plus d'enregistrements (tuto utile) | 0 à +40 % (prudent : 0 à +10 %) | idem |
| Bruitages (par bruitage/seconde) | de -15 % à +10 % de départs : **signe inconnu** | les blogs disent qu'ils retiennent (sans chiffres) ; la recherche dit que les sons ajoutés nuisent à la compréhension (Moreno & Mayer 2000) |
| Le pouce (accroche, la même pour toutes les versions) | ~28 % partent dans la 1re seconde et demie ; 60 % passent 3 s ; ~40 % de la vidéo regardée | repères de rétention TikTok des outils du métier (60–70 % à 3 s, 31–40 % de la vidéo regardée) |
| TikTok par paliers | un lot de 200 à 500 personnes, puis ×6 si le lot a regardé et réagi au-dessus d'un seuil ; la vidéo médiane fait ~320 vues | modèle des simulations précédentes (`tiktoksim`) |

Chaque vidéo a un sujet et une accroche tirés au hasard, qui comptent bien plus que le montage. Les trois versions
d'une même vidéo sont montrées **aux mêmes spectateurs** : la seule différence est le montage.

## Résultats

## Cas « tournage »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +93 % | +23 % | +397 % | 100% |
| Vues totales : corrigé / maintenant | +20 % | +1 % | +78 % | 100% |
| Vues totales : maintenant / avant | +55 % | +10 % | +231 % | 100% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +3.8 pts | +1.6 pts | +6.3 pts | 100% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 20% des vidéos, pareil pour 80% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : saut +0.36, e -0.26, w_effets +0.23, a +0.20, w_transitions +0.20

## Cas « capture »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +47 % | +4 % | +209 % | 100% |
| Vues totales : corrigé / maintenant | +3 % | +0 % | +25 % | 90% |
| Vues totales : maintenant / avant | +39 % | +2 % | +178 % | 100% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +2.2 pts | +0.9 pts | +3.9 pts | 100% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 12% des vidéos, pareil pour 88% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : saut +0.39, w_effets +0.26, w_transitions +0.24, e -0.22, w_chrono +0.19

## Cas « sans »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +24 % | +0 % | +109 % | 99% |
| Vues totales : corrigé / maintenant | +0 % | +0 % | +20 % | 75% |
| Vues totales : maintenant / avant | +18 % | +0 % | +102 % | 98% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +1.2 pts | +0.4 pts | +2.3 pts | 100% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 7% des vidéos, pareil pour 93% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : saut +0.31, w_chrono +0.30, e -0.23, b +0.17, a +0.11


### Scénario prudent : le public remarque à peine le montage

#### Cas « tournage »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +17 % | -0 % | +70 % | 90% |
| Vues totales : corrigé / maintenant | +1 % | +0 % | +23 % | 81% |
| Vues totales : maintenant / avant | +11 % | -2 % | +54 % | 82% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +1.1 pts | -0.3 pts | +2.7 pts | 87% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 7% des vidéos, pareil pour 93% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : e -0.60, saut +0.21, c +0.15, w_sans_preuve +0.13, w_transitions +0.12

#### Cas « capture »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +8 % | +0 % | +49 % | 91% |
| Vues totales : corrigé / maintenant | +0 % | +0 % | +11 % | 49% |
| Vues totales : maintenant / avant | +6 % | -0 % | +42 % | 86% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +0.6 pts | -0.1 pts | +1.4 pts | 92% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 4% des vidéos, pareil pour 96% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : e -0.40, saut +0.22, w_transitions +0.18, w_effets +0.17, a +0.13

#### Cas « sans »

| | médiane des mondes | 5 % des mondes en dessous | 5 % au-dessus | mondes où c'est mieux |
|---|---|---|---|---|
| Vues totales : corrigé / avant | +2 % | -0 % | +30 % | 85% |
| Vues totales : corrigé / maintenant | +0 % | +0 % | +11 % | 34% |
| Vues totales : maintenant / avant | +1 % | -1 % | +27 % | 78% |
| Part de la vidéo regardée (dernier lot) : corrigé - avant | +0.4 pts | -0.1 pts | +0.9 pts | 86% |

Vidéo par vidéo (corrigé contre avant) : ratio médian 1.00 ; mieux pour 3% des vidéos, pareil pour 97% (le premier lot ne passe pas, quel que soit le montage).
Ce qui décide le plus du gain (corrélation de rang) : e -0.51, w_plasma +0.18, saut +0.16, w_effets +0.14, w_chrono +0.12


## Ce qu'on peut en dire

1. **Le montage ne sauve pas une vidéo.** Pour 80 à 97 % des vidéos, le nombre de vues est exactement le même quel que
   soit le montage : le premier lot de spectateurs ne la pousse pas plus loin, à cause du sujet et de l'accroche.
2. **Mais il fait passer le palier à quelques vidéos de plus, et c'est là que sont les vues.** Le nouveau montage
   ne fait gagner que 1 à 4 points de « part de la vidéo regardée ». Ces quelques points suffisent parfois à passer
   un palier, et un palier, c'est ×6. D'où, sur l'ensemble, **+93 % de vues avec un tournage, +47 % avec une capture,
   +24 % sans capture** (médianes), et 0 à +70 % si le public remarque à peine le montage. Cet effet loupe est lui
   aussi une hypothèse (le seuil de TikTok entre deux paliers) : plus il est net, plus l'écart grossit.
3. **Le tournage est ce qui rapporte le plus** : la vidéo montre vraiment le logiciel, sur la bonne phrase, avec le
   clic zoomé. Les corrections faites après le banc (moins d'effets, moins de transitions, pas de bande noire)
   ajoutent environ +20 % sur les tournages, presque rien sans capture.
4. **Ce qui décide le plus, c'est combien de gens partent dès qu'ils trouvent la vidéo « IA jetable »**, puis le
   bruitage. Dans le scénario prudent, **le bruitage devient le facteur numéro un** : s'il agace plus qu'il ne
   retient, il peut annuler le gain. C'est la seule réaction dont on ne connaît même pas le sens.

## Ce qu'il faudrait mesurer pour de vrai

Le bruitage, en premier : c'est le seul choix qui peut se retourner contre OMNIS, et un test simple (la même vidéo
avec et sans) sur quelques publications le dirait. Ensuite, la part de gens qui partent en voyant « IA » : le bilan à
12 h la voit déjà (départs dans les 3 premières secondes).

## Sources

- Kapwing, part de « slop » montrée aux nouveaux comptes : https://thenextweb.com/news/tiktok-ai-slop-59-percent-new-users-kapwing-study
- Kapwing, statistiques sur la vidéo IA (détection, confiance) : https://www.kapwing.com/resources/55-ai-generated-video-statistics-disclosure-detection-and-trust/
- Étiquetage IA et engagement (Chine, 2025) : https://www.emerald.com/imds/article-abstract/doi/10.1108/IMDS-04-2026-0676/1409122/AI-labeling-and-user-engagement-differential?redirectedFrom=fulltext
- Deepfakes étiquetés : moins regardés, pas moins convaincants : https://www.dhagmann.com/papers/2026_labeling_deepfakes.pdf
- Sondage Techloy sur les vidéos IA : https://www.techloy.com/how-many-people-watch-ai-videos-survey/
- Signalement, méta-analyse Schneider et al. 2018 : https://doi.org/10.1016/j.edurev.2017.11.001
- Signalement, méta-analyse Xie et al. 2017 : https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5576760/
- Sons ajoutés et apprentissage, Moreno & Mayer 2000 : https://tecfa.unige.ch/tecfa/teaching/methodo/Moreno_Mayer00.pdf
- Rétention TikTok : https://www.emarketer.com/content/viewers-move-on-before-tiktok-videos-end et https://www.opus.pro/blog/tiktok-length-format-retention-data
- Bruitages (avis de métier, sans données) : https://fish.audio/blog/using-sound-effects-for-short-form-content
