# Essai réel de la partie test d'OMNIS

Fait le 21 décembre 2026, sous Linux, avec :
- **le vrai code** : la veille (`tools/veille`), l'étude (`Exemples.hpp`, l'appel même de ContentStudio), son skill tree (`assets/arbre`), son juge (`Juge.hpp`) et le contrôle de ses scripts (`ContentPlan.hpp`) ;
- **son vrai cerveau local** : `LocalBrain.cpp` sur llama.cpp, avec Qwen3.5 4B sur le processeur. Sur ton PC, il prendra plutôt le 9B, sur la carte graphique.

Pas sur le vrai TikTok : ses conditions interdisent l'accès automatisé, et ce serait moi qui le ferais depuis un serveur. À la place, un faux TikTok local (`partietest/faux_tiktok.py`) avec 20 vraies vidéos fabriquées : voix de synthèse, musique, coupes, texte à l'écran, chiffres et commentaires. Pour chacune, on sait d'avance ce qu'OMNIS devrait en conclure.

Pour le relancer : `tools/sim/partietest/lancer.sh dossier_de_travail`.

## Ce que l'essai a trouvé, et ce qui est corrigé

| Essai | Problème | Correction |
|---|---|---|
| 1 | **Plantage** dès l'ouverture d'un chantier (une boucle parcourait une copie déjà détruite). OMNIS aurait planté sur ton PC. | Copie gardée avant la boucle |
| 1 | « Tendance » collée à 15 vidéos sur 20 : #flstudio et #lol sont partout, puisque c'est la niche | Un hashtag de la niche, ou présent sur plus de 40 % des vidéos, n'est pas une tendance |
| 1 | Des vidéos de cuisine passaient pour sa niche : le vocabulaire venait des titres de ses idées (« arrête », « tes »…) | Niche reconnue par ses sujets et les étiquettes de ses idées |
| 1 | Whisper se trompait de langue (du japonais, du tchèque) | Français par défaut (`--langue`), et le modèle `small` |
| 1 | Texte court à l'écran (« MON AVIS ») pas vu | Détection par fenêtres plus étroites |
| 1 | Commentaires jamais lus pour une pépite (moins de 20 000 j'aime) | Lus aussi quand une vidéo est très partagée ou très commentée |
| 2 | **Versions 2 et 3 du chantier jamais écrites** : renvoyer toute la conversation dépassait les 4 096 jetons du contexte (la même taille que sur ton PC) | Chaque version est écrite à neuf, avec ce qu'il faut corriger |
| 2 | Rythme noté à l'envers : une cible fixe de 6 coupes par 10 s notait 2,5/10 les vidéos les plus vues | Cible = le rythme des meilleures vidéos vues |
| 3 | Une vidéo plate passait « pépite » sur sa seule forme | Une pépite doit être prouvée par son public (engagement, partages ou commentaires) |
| 4 | Les 3 versions reprenaient la même accroche | Chaque version reçoit les accroches déjà essayées |

Sur les mêmes 20 vidéos, OMNIS en rangeait **9 comme attendu** au premier essai, **20 au dernier**.

## Ce qui reste imparfait

- **La transcription d'une voix couverte par de la musique.** Même avec Whisper `small`, l'accroche « Neuf joueurs sur dix ratent leur wave management » est devenue « Le fous est sur le matra wave management ». Sans accroche comprise, la recette n'a pas de type d'accroche. Ma voix de synthèse est robotique, une vraie voix passera mieux, mais une voix sous une musique forte restera difficile.
- **Le petit modèle (4B) fait des fautes** dans les textes à l'écran (« RENTRA A LA BASE », « ELLS MEURTRENT SEULS »), et son juge ne les voit pas (il note la forme, pas l'orthographe). Ces vidéos passent ensuite par l'atelier et par tes feux verts avant de sortir. Le 9B de ton PC devrait faire mieux.
- **Les seuils** (parfaite, pépite, sortie à 0,62) ont été réglés sur ce faux TikTok, pas sur le vrai.

## Le dernier essai, tel qu'OMNIS l'a fait

## 1. Étude des vidéos vues par la veille

20 vidéos jugées, 9 utiles, 2 parfaites. OMNIS dit : « J'ai étudié 20 vidéos TikTok (9 utiles) : 2 parfaite, 1 pépite, 2 virale, 4 sur une tendance, 1 inspiration, 1 qui fait parler, 2 risquée. Je travaille sur un exemple qui a percé : je le teste avant de sortir quoi que ce soit. »

| Vidéo | Vérité attendue | Verdict d'OMNIS | Types | Perf | Qualité | Potentiel | Niche | Accroche | Rythme | Coupes vues | Parole entendue | Commentaires lus |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| /video/2000 | parfaite | parfaite | parfaite, virale | 9.5 | 7.1 | 1.4 | 6.7 | 10.0 | 3.0 | 29 | oui | 6 |
| /video/2001 | parfaite | parfaite | parfaite | 8.9 | 7.0 | 1.8 | 10.0 | 3.0 | 9.8 | 16 | oui | 5 |
| /video/2002 | pepite | pepite | pepite, conversation | 4.2 | 8.6 | 6.3 | 6.7 | 7.0 | 5.9 | 9 | oui | 4 |
| /video/2003 | inspiration | utile | virale, inspiration | 10.0 | 7.9 | 1.2 | 0.0 | 10.0 | 8.4 | 18 | oui | 3 |
| /video/2004 | inutile | inutile | risquee | 7.9 | 5.6 | 2.0 | 3.3 | 3.0 | 9.9 | 17 | oui | 2 |
| /video/2005 | risquee | utile | risquee | 8.4 | 5.3 | 1.6 | 3.3 | 3.0 | 10.0 | 17 | oui | 4 |
| /video/2006 | tendance | utile | tendance | 5.8 | 4.2 | 2.4 | 6.7 | 3.0 | 1.3 | 7 | oui | 0 |
| /video/2007 | tendance | utile | tendance | 7.4 | 3.8 | 1.6 | 6.7 | 3.0 | 1.3 | 7 | oui | 0 |
| /video/2008 | tendance | utile | tendance | 4.7 | 4.7 | 3.2 | 6.7 | 3.0 | 1.4 | 7 | oui | 0 |
| /video/2009 | tendance | utile | tendance | 6.3 | 4.1 | 2.1 | 6.7 | 3.0 | 1.6 | 8 | oui | 0 |
| /video/2010 | inutile | inutile | - | 1.1 | 0.9 | 1.0 | 6.7 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2011 | inutile | inutile | - | 3.2 | 0.6 | 0.5 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2012 | inutile | inutile | - | 0.5 | 1.4 | 1.6 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2013 | inutile | inutile | - | 5.3 | 0.5 | 0.3 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2014 | inutile | inutile | - | 1.6 | 0.8 | 0.7 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2015 | inutile | inutile | - | 2.6 | 0.6 | 0.6 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2016 | inutile | inutile | - | 3.7 | 0.5 | 0.4 | 6.7 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2017 | inutile | inutile | - | 0.0 | 2.1 | 2.4 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2018 | inutile | inutile | - | 6.8 | 0.5 | 0.2 | 3.3 | 1.5 | 0.2 | 0 | oui | 0 |
| /video/2019 | inutile | inutile | - | 2.1 | 0.7 | 0.6 | 6.7 | 1.5 | 0.2 | 0 | oui | 0 |

**20 sur 20 vidéos rangées comme attendu.**

### Ce qu'il a compris de la mieux notée

Accroche entendue : « Le fous est sur le matra wave management. » (type «  »)

- Accroche : « Le fous est sur le matra wave management. »
- Première coupe à 0.9 s.
- Rythme : 10.0 coupes par 10 s au début, 10.0 au milieu, 9.2 à la fin.
- Texte à l'écran sur 100 % des images.
- Musique à 100 battements par minute.
- Voix qui parle (le message passe par la voix).
- Durée : 18 s.
- 2 hashtags (peu et précis).
- 2 commentaires posent une question : elle donne envie de demander.
- 2 commentaires disent qu'elle sert (gardée, testée).

Recette pour son labo : `{"duree":"court","hashtags":"niche3","legende":"courte"}`

## 2. Ce qui va dans son skill tree

- **accroche_art** : Exemple qui a percé dans ma niche : accroche de type « erreur », première coupe à 0.5 s.
- **sous_titres** : Exemple qui a percé : 20.0 coupes par 10 s au début, 18.6 ensuite, texte à l'écran presque tout le temps.
- **art_montage** : Exemple qui a percé : coupes calées sur le temps (120 battements par minute).
- **communaute** : Un exemple qui perce fait réclamer une partie 2 : prévoir la suite.
- **publication** : Exemple qui a percé : 2 hashtags, légende courte.
- **sous_titres** : Exemple qui a percé : 10.0 coupes par 10 s au début, 10.0 ensuite, texte à l'écran presque tout le temps.

6 leçon(s) rangée(s) dans le vrai arbre.

## 3. Le chantier : tester avant de sortir

Chantier ouvert sur un exemple parfait (/video/2001).

Son sujet à lui : « Le slow push expliqué en 30 s » (lol), format tech-lol, durée visée 16 s.

### Version 1 (78 s de génération)

**Slow Push LOL Zéro perte** — accroche : « Tu perds ta lane sans perdre un duel ? C'est ta vague. » (type « question »)

> Arrête de pincer les sbires. Tu te fais tout seul en haut de la tour ?  *[ARRÊTE DE PINCER]*
> Garde le caster loin, tu ne touches que ses jambes.  *[CASTER LOIN]*
> La vague pousse toute seule. Rentre à la base sans rien perdre.  *[RENTRA A LA BASE]*

Durée estimée 14 s · juge 8.3/10 · fidélité à la recette 100 % · score de test 0.90

Ce qu'il corrige à la version suivante :
- La première phrase (l'accroche) fait plus de 14 mots : coupe-la, elle doit claquer en 2 secondes.
- Trop court pour ce format (14 s) : développe la démonstration.

### Version 2 (66 s de génération)

**Le Slow Push LoL : Domine sans duel** — accroche : « Ta vague pousse, tu n'as jamais fait un seul duel. » (type «  »)

> Tu perds ta lane mais tu as une vague monstre ?  *[TA VAGUE PULSE]*
> Arrête de caster les sbires. Juste tire.  *[TUIRE, PAS CASTER]*
> Laisse-les mourir seul, ta vague grossit toute seule.  *[ELLS MEURTRENT SEULS]*
> Ecrase la tour, retourne à base avec 0 perte.  *[ZERO PERTE A BASE]*

Durée estimée 14 s · juge 8.7/10 · fidélité à la recette 100 % · score de test 0.92

Ce qu'il corrige à la version suivante :
- Trop court pour ce format (13 s) : développe la démonstration.

### Version 3 (66 s de génération)

**Slow Push LoL : La triche (qui marche)** — accroche : « Arrête de perdre ton lane. Fais ça, et tu gagnes tout. » (type « erreur »)

> On te dit de faire un duel, mais c'est naze. Tu perds ta lane pour rien.  *[ARRÊTE LES DUELS]*
> J'ai une autre façon. On tue juste les sbires casters pendant deux vagues.  *[TUE SEULEMENT CASTERS]*
> Ta vague grossit toute seule. Elle s'écrase sur la tour, tu rentres à la base sans un seul duel perdu.  *[LA VAGUE GROSSE SEULE]*

Durée estimée 19 s · juge 9.2/10 · fidélité à la recette 100 % · score de test 0.95

Ce qu'il corrige à la version suivante :
- La première phrase (l'accroche) fait plus de 14 mots : coupe-la, elle doit claquer en 2 secondes.

### Décision

Leçon des essais, rangée dans **accroche_art** : Testé 3 versions d'une recette qui a percé (accroche « sans type net ») : la meilleure fait 9.2/10 à mon juge, fidèle à 100 %.

**Elle sort** : « Slow Push LoL : La triche (qui marche) », score de test 0.95, juge 9.2/10. Elle part ensuite dans le circuit habituel (atelier, tes feux verts, publication).
