# Le bilan 12 h / 3 jours marche-t-il mieux ? Simulation

`bilansim.cpp` fait tourner le **vrai code de jugement** (`src/modules/Bilan.hpp` : `JugerA12h`, `JugerA3j`) sur un faux
TikTok : 300 comptes × 120 vidéos, graines 7, 8 et 9. Toutes les stratégies voient les mêmes comptes, les mêmes sujets et le même hasard.

Pour lancer la simulation :

```
g++ -std=c++20 -O2 -I ../../src -I <json>/single_include bilansim.cpp -o bilansim
./bilansim ../../assets/persona/tiktok.json 300 120 7
```

## Ce qu'on compare

| Stratégie | Ce qu'elle fait |
|---|---|
| sans | OMNIS d'avant : ses sujets suivent les vues, pas de bilan. |
| hasard | **Témoin.** Agit sur les mêmes vidéos jugées ratées, mais tire la cause au sort. |
| bilan | Le bilan tel qu'il est codé. |
| oracle | Le bilan, mais avec la vraie cause connue : c'est le plafond. |

Toutes les stratégies progressent pareil grâce à l'atelier avec Claude.

## Résultats

Le tableau donne la médiane des vues à 3 jours sur les 30 dernières vidéos, en moyenne sur les 3 graines.

| | sans | hasard | bilan (avant) | bilan (après correction) | oracle |
|---|---|---|---|---|---|
| YouTube Shorts (% regardé connu) | 9 600 | 13 600 | 13 900 | **14 600** | 20 400 |
| TikTok (pas de % regardé) | 9 600 | **13 900** | 11 500 | 11 900 | 20 900 |

Le diagnostic juste est trouvé dans 36 % des cas sur YouTube et 27 % sur TikTok. Le hasard en trouve 20 %.

## Ce que ça veut dire

1. **Agir sur les vidéos ratées aide nettement** : environ +45 % par rapport à `sans`. Mais une bonne partie de ce gain
   vient du simple fait de réagir : le témoin `hasard` en obtient presque autant. Ce gain dépend surtout de l'efficacité
   que j'ai donnée à une correction (hypothèse : +15 % de ce qui reste à gagner quand la cause est juste, +1 % sinon).
2. **Le diagnostic à partir des chiffres d'une seule vidéo est faible.** Il fait à peine mieux que le hasard, parce que
   les taux (j'aime, partages) d'une vidéo à quelques centaines de vues sont surtout du bruit.
3. **Sur TikTok, le bilan fait moins bien que le hasard.** Sans « % regardé », il ne peut jamais accuser l'accroche, et
   presque jamais la longueur. Il met tout sur « intérêt » ou « diffusion », et ne corrige donc jamais ces deux défauts.
4. **Il y a beaucoup à gagner avec un meilleur diagnostic** : l'oracle fait +40 à +75 % de plus que le bilan.
5. **À 3 jours**, environ 82 % des vidéos jugées bonnes à 12 h se confirment, à peu près 0 % calent, et 5 à 6 % des
   mauvaises se réveillent. Le jugement à 12 h est donc fiable pour les bonnes vidéos ; la vérification à 3 jours change
   rarement l'avis.

## Correction faite dans `Bilan.hpp` après la simulation

L'ancien code accusait l'accroche dès que moins de 35 % de la vidéo était regardée, sans regarder la durée. Il ne
diagnostiquait jamais la longueur.

Désormais, une vidéo qui dure au moins 15 % de plus que d'habitude est d'abord soupçonnée d'être trop longue. Sur
TikTok, une vidéo peu montrée mais aimée, et plus longue que d'habitude, est classée « longueur » plutôt que « diffusion ».

Effet, sur le même monde et les mêmes graines : sur YouTube, la médiane passe de 13 900 à 14 600 ; sur TikTok, de 11 500
à 11 900. La médiane progresse sur les 6 cas (2 plateformes × 3 graines). C'est une petite amélioration, qui ne règle pas
le point 3.

## Limites

- **C'est un monde inventé.** Les formules (comment l'accroche fait les vues, etc.) sont mes hypothèses, pas des
  mesures TikTok. Les chiffres comparent des stratégies entre elles ; ce ne sont pas des prédictions de vues.
- Dans la simulation, une correction change mécaniquement une compétence. En vrai, la règle est un texte envoyé à
  Claude, et son effet est inconnu.
- La « vraie cause » est définie comme ce qui a rendu la vidéo pire que d'habitude ; le hasard pur n'a pas de cause.
  Une partie des « mauvais diagnostics » vise donc des vidéos qui n'avaient simplement pas de chance.

## À faire si on veut mieux

- **Juger les causes sur plusieurs vidéos ratées** plutôt qu'une seule, ce qui réduirait le bruit.
- **Sur TikTok, récupérer le % regardé** à la main depuis TikTok Studio : c'est ce qui manque le plus au diagnostic.
- **Ne pas écarter un sujet sur une seule vidéo.**

---

# Suite : diagnostic sur plusieurs vidéos ratées, et leçons à l'essai

## Monde plus réaliste

Ce qui a changé dans le monde simulé :

- **Chaque compte a ses forces et ses faiblesses de départ** (accroche, chute, mot-clé, longueur), au lieu du même
  départ pour tous.
- **La « vraie cause » se définit de deux façons**, testées toutes les deux :
  - *absolue* : le plus grand défaut face à un bon créateur, qu'il soit permanent ou accidentel ;
  - *relative* : seulement ce qui a rendu la vidéo pire que d'habitude.
- **Une fausse leçon peut coûter.** On corrige le mauvais défaut et on néglige le vrai. Le coût est réglable : 0, 3 % ou
  8 % du vrai défaut aggravé à chaque fausse leçon.

## Stratégies ajoutées

| Stratégie | Ce qu'elle fait |
|---|---|
| plusieurs | **Diagnostic sur plusieurs vidéos** (`JugerA12hPlusieurs`). Il compare les ratées des 20 dernières vidéos aux autres. Une leçon n'est apprise que si la cause revient. Un sujet n'est écarté qu'à sa 2e vidéo ratée. |
| essai | **Leçon à l'essai** (`EvaluerLecon`). Après 5 vidéos, il regarde si le chiffre visé a monté plus qu'un chiffre témoin que la leçon ne touche pas (sinon la progression générale fausse tout). Non : la leçon est retirée et défaite. |
| pl+essai | Les deux à la fois. |

## Résultats

Médiane des vues à 3 jours des 30 dernières vidéos, moyenne de 3 graines, vérité absolue. Le diagnostic juste est
entre parenthèses.

| Coût d'une fausse leçon | | sans | hasard | bilan | plusieurs | essai | pl+essai | oracle |
|---|---|---|---|---|---|---|---|---|
| 0 | YouTube | 9 800 | 14 600 | **15 500** (36 %) | 12 600 (31 %) | 13 500 | 11 200 | 22 300 |
| 0 | TikTok | 9 800 | **14 900** | 12 400 (27 %) | 11 500 (27 %) | 11 300 | 10 500 | 23 400 |
| 3 % | YouTube | 9 800 | 10 800 | **11 900** | 10 600 | 11 200 | 10 100 | 22 300 |
| 3 % | TikTok | **9 800** | 10 500 | 7 900 | 8 300 | 8 400 | 8 900 | 23 400 |
| 8 % | YouTube | **9 800** | 5 800 | 6 500 | 7 500 | 7 700 | 8 100 | 22 300 |
| 8 % | TikTok | **9 800** | 5 300 | 3 000 | 4 100 | 4 300 | 6 100 | 23 400 |

Avec la vérité relative et sans coût, on trouve les mêmes écarts (YouTube : bilan 15 100, plusieurs 12 500 ;
TikTok : bilan 12 400, plusieurs 11 200).

## Ce que ça veut dire, honnêtement

1. **Le diagnostic sur plusieurs vidéos n'est pas plus juste.**
   - Il trouve la bonne cause dans 27 à 31 % des cas, contre 27 à 36 % pour le bilan d'une seule vidéo.
   - Il apprend deux fois moins de leçons. Quand une leçon ne coûte rien, il perd donc des vues.
   - J'ai essayé trois façons de faire : moyenner les ratées, compter les causes qui reviennent, comparer les ratées
     aux réussies. Aucune ne fait mieux.
2. **La mise à l'essai ne sait pas trier.** Les leçons gardées sont justes dans 38 % des cas, les retirées dans 39 %.
   Sur 5 vidéos, l'effet d'une bonne leçon (quelques %) est noyé dans le hasard des vues.
3. **Le vrai danger, ce sont les fausses leçons.** Dès qu'une fausse leçon coûte un peu, le bilan automatique fait
   **moins bien que rien sur TikTok**. Les versions prudentes limitent les dégâts, mais restent sous « sans ».
4. **Ce qui manque, c'est l'information, pas la méthode.** L'oracle, qui connaît la vraie cause, fait +80 à +140 %.
   Les chiffres d'un compte à quelques centaines de vues ne disent presque pas pourquoi une vidéo rate.

## Ce qui a été fait dans OMNIS

- **Par défaut, rien ne change.** C'est le bilan d'une vidéo, qui gagne quand les leçons ne coûtent rien.
- **Le mode prudent est en option** : `"prudent": true` dans le bloc `bilan` de `assets/persona/tiktok.json`. Il ne
  garde une leçon que si la cause revient, puis la met à l'essai et la retire si elle n'aide pas. Il vaut le coup si tu
  vois OMNIS s'enfermer dans de mauvaises règles.
- **Claude a la vraie charge du diagnostic sur plusieurs vidéos.**
  - Dans l'atelier, il voit les 5 dernières vidéos ratées : la cause chiffrée, l'analyse d'OMNIS et le sujet.
  - Il a pour consigne de ne pas recopier les causes chiffrées. Il cherche ce que ces vidéos ont vraiment en commun, en
    les comparant au script qu'il juge.
  - Lui voit le script et les images, ce que les chiffres ne montrent pas.
  - Son exactitude ne peut pas être simulée ici.
- **La meilleure amélioration possible est de donner plus d'information à OMNIS.**
  - Le % regardé et la courbe de rétention, à relever dans TikTok Studio.
  - Les commentaires.
  - Le regard de Claude sur la vidéo ratée elle-même.
