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
