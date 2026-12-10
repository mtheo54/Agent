# Une vidéo toutes les 12 h : bugs corrigés et chaîne accélérée

Revue complète de la chaîne : OMNIS écrit, Claude juge (atelier), le montage est rendu, puis la vidéo est publiée. Il y avait deux sortes de problèmes : ceux qui pouvaient casser quelque chose, et ceux qui ralentissaient.

## Bugs corrigés

| Où | Le problème | Ce qui pouvait arriver | Correction |
|---|---|---|---|
| Diffusion, publication TikTok | La minuterie de 5 min relançait l'envoi pendant qu'un envoi long était encore en cours. | **La même vidéo publiée deux fois.** | Un seul envoi à la fois. |
| Diffusion, publication TikTok | Après un échec (quota, réseau), l'envoi était retenté toutes les 5 min, sans fin. | TikTok frappé en boucle, risque de blocage de l'appli. | Attente croissante entre deux essais (5 min, 10, 20… jusqu'à 6 h). |
| Diffusion, atelier | Pendant l'attente d'un tournage, le fichier d'atelier était réécrit à chaque passage, et cette écriture déclenchait un nouveau passage. | Boucle de passages (et d'appels) sans fin. | Écrit une seule fois, quand le script vient d'être validé. |
| Diffusion, atelier | La voix d'OMNIS était réimportée à chaque passage (toutes les heures, pour chaque vidéo en cours). | Mémoire qui grossit sans fin, appli qui ralentit. | La voix déjà importée est reprise. |
| Diffusion, pont | Si OMNIS répondait pendant un passage déjà en cours, le signal était perdu. | Jusqu'à 1 h d'attente pour rien. | Un nouveau passage est fait juste après. |
| Diffusion, pont | Si tu utilisais l'éditeur au moment où OMNIS répondait, rien n'était repris avant l'heure suivante. | Jusqu'à 1 h d'attente pour rien. | Nouvel essai dans 5 min. |
| Diffusion, créneaux | Fermer l'appli pendant un rendu laissait le créneau « en préparation » pour toujours. | Un créneau perdu. | Au démarrage, ce créneau redevient libre. |
| Diffusion, statistiques | Un brouillon TikTok jamais publié était interrogé toutes les heures, sans fin. | Requêtes inutiles qui s'accumulent. | Il n'est plus interrogé au bout de 7 jours. |
| OMNIS, séances | Avec l'étude vidéo coupée et aucun sujet à apprendre, il ne lançait plus de séance. | **Plus aucune vidéo.** | Le studio TikTok compte aussi pour lancer une séance. |
| OMNIS, séances | Il répondait à Claude après l'étude vidéo, qui est longue. | Si tu revenais sur le PC entre-temps, la séance s'arrêtait sans avoir répondu. | Le studio (atelier compris) passe en premier. |

## Accélérations

| Quoi | Avant | Maintenant |
|---|---|---|
| Réponse d'OMNIS à Claude | à sa séance suivante : jusqu'à 2 h plus tard, après 25 min d'étude vidéo | courte séance « atelier » dès 15 min d'inactivité du PC (`atelierEveryMinutes`) |
| Images du montage pour Claude, à chaque tour | rendu et encodage de toute la vidéo (97 s ici) | les 6 images seulement (**1,3 s**), strictement identiques |
| Rendu final | 131 s pour 31 s de vidéo | **93 s** (−29 %) : la capture est lue dans l'ordre au lieu d'être recherchée image par image ; images identiques |
| Tours d'atelier | un tour de plus quand il ne restait que des détails | les détails (gravité 1) n'ouvrent plus de tour : OMNIS les applique en validant |
| Corrections de Claude | parfois données en plusieurs fois | consigne : toutes les corrections dès le premier tour |
| Attente d'un tournage | 24 h | 8 h (`atelier.attente_tournage_h`), puis montage sans tournage |

Les temps de rendu ont été mesurés dans ce conteneur, sans carte graphique. Sur ton PC, l'encodage matériel ira plus vite. Le gain relatif (décodage dans l'ordre, images seules) reste le même.

## Simulation de la cadence

Script : `cadencesim.py`, 60 jours, 40 graines. Ce qui suit le vrai code :

- Quota : 2 vidéos par 24 h, 4 en attente au plus.
- Créneaux OMNIS : YouTube à 17 h et TikTok à 20 h 30.
- OMNIS ne travaille que quand le PC est inactif.

Ce qui est supposé (à remplacer par tes vrais chiffres) :

- 0 à 2 tours de corrections au script, 0 à 2 au montage ;
- 35 % de tutos qui demandent un tournage, et tu en lances la moitié ;
- les horaires d'utilisation du PC du tableau.

| Usage du PC | Version | Vidéos par jour | Créneaux remplis | Délai médian de l'idée à la mise en ligne | 9 vidéos sur 10 en moins de |
|---|---|---|---|---|---|
| PC souvent libre | avant | 1,98 | 99 % | 39 h | 41 h |
| PC souvent libre | après | 2,00 | 100 % | 16 h | 19 h |
| Jeu le soir, PC allumé la nuit | avant | 1,99 | 99 % | 40 h | 44 h |
| Jeu le soir, PC allumé la nuit | après | 2,00 | 100 % | 17 h | 20 h |
| Jeu le soir, PC éteint la nuit | avant | 1,99 | 99 % | 52 h | 60 h |
| Jeu le soir, PC éteint la nuit | après | 2,00 | 100 % | 14 h | 17 h |
| PC rarement libre, éteint la nuit | avant | 1,47 | 74 % | 75 h | 93 h |
| PC rarement libre, éteint la nuit | après | 2,00 | 100 % | 33 h | 33 h |

Ce qu'il faut en retenir :

- **Une vidéo toutes les 12 h, c'est tenu** dans tous ces cas, même quand le PC est rarement libre. Avant, on tombait à 1,5 vidéo par jour dans ce dernier cas.
- Une vidéo met maintenant **14 à 20 h** de l'idée à la mise en ligne, au lieu de 39 à 52 h. Elle colle donc beaucoup plus à l'actualité (patchs, tendances).

## Limites, honnêtement

- La simulation ne compte pas les vidéos refusées par Claude ou abandonnées après 8 tours. Chaque refus laisse un créneau vide, sauf si une autre vidéo est prête. À surveiller dans le Bilan.
- **Omnis Diffusion doit rester ouvert** : c'est lui qui appelle Claude et publie. Et **le PC doit être allumé** : OMNIS ne travaille que PC allumé et inactif.
- Les deux créneaux par défaut (17 h et 20 h 30) sont à 3 h 30 d'écart. Pour un vrai rythme toutes les 12 h, mets-les par exemple à 8 h 30 et 20 h 30 dans la conduite. Ça ne change pas le nombre de vidéos.
- Les fichiers C++ n'ont pas pu être compilés ici : ils dépendent de Windows. Les tests C++ qui ne dépendent pas de Windows passent : `labtest`, `contenttest` et `ateliertest`. Tous les tests d'Omnis Diffusion passent aussi : atelier, montage et tournage. **À compiler sur ton PC avant usage.**
