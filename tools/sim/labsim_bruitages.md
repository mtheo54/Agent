# Le levier « bruitages » dans le labo d'OMNIS

## Pourquoi un levier et pas une règle

Personne ne sait si les bruitages aident :

- Les blogs de montage disent qu'ils retiennent, sans donner de chiffres.
- La recherche sur l'apprentissage par vidéo dit que les sons ajoutés gênent la compréhension (Moreno & Mayer 2000, « coherence effect »).
- Dans le public simulé ([publicsim_rapport.md](publicsim_rapport.md)), c'est la réaction la plus incertaine.

Le labo le découvre donc sur la chaîne, sans a priori.

## Ce qui a été ajouté

- **Levier `bruitages`** (`assets/persona/tiktok.json`), `qui: "diffusion"`, avec deux bras, tous deux à a priori 0 :
  - `aucun` : seulement la voix ;
  - `complet` : souffle sur certaines coupes, pop sur les textes, clic sur les clics filmés, très bas.
- **OMNIS** (`ContentStudio.cpp`) passe à Omnis Diffusion tous les leviers « diffusion » lus dans le JSON. Il ne les met jamais dans le script (`LabConsignes`).
- **Omnis Diffusion** (`src/omnis.js`) :
  - Il joue le bras demandé.
  - Il dit à Claude de ne pas juger les bruitages pendant la relecture : sinon Claude « corrigerait » l'expérience.
  - Il renvoie dans le retour le bras **vraiment joué**. Si aucun son de bruitage n'est disponible, c'est « aucun », même si le labo avait demandé « complet ».
- **Tests** : `labtest.cpp` vérifie le levier, ses 2 bras et l'absence de « bruitages » dans le script.

## Simulation (labsim, vrai code du labo)

Conditions de la simulation :

- 200 vidéos, 10 graines.
- Les effets cachés viennent des extrêmes du public simulé, en log2 des vues :
  - **aide** : `complet` +0,27 sur un tuto filmé, +0,1 ailleurs ;
  - **nuit** : `complet` −0,19 sur un tuto filmé, −0,08 ailleurs ;
  - **rien** : aucun effet.
- La « perte » est ce que le labo perd en moyenne par rapport au meilleur choix à chaque vidéo (log2 des vues ; 0,1 ≈ 7 % de vues).

### Première version : 3 bras (aucun / clics seuls / complet)

Part de chaque bras dans les vidéos 151 à 200 :

| Monde | Le labo renvoie | aucun / clics / complet | Perte totale |
|---|---|---|---|
| aide | bras joué | 5 / 53 / 43 % | 0,071 |
| aide | bras demandé | 8 / 22 / 70 % | 0,057 |
| aide | rien si pas joué | 5 / 55 / 40 % | 0,066 |
| nuit | bras joué | 53 / 42 / 5 % | 0,046 |
| nuit | bras demandé | 46 / 34 / 20 % | 0,053 |
| nuit | rien si pas joué | 60 / 30 / 10 % | 0,047 |

Le bras « clics seuls » ne joue rien sans tournage (rien à cliquer), soit sur environ la moitié des vidéos. Le labo, qui ne sépare pas les tutos du reste, le juge donc sur un mélange qui change selon ce qu'il renvoie :

- S'il renvoie le bras joué, « clics » n'est mesuré que sur les tutos, là où il aide le plus. Le labo le surestime et le garde une fois sur deux dans le monde « aide ».
- S'il renvoie le bras demandé, l'erreur part dans l'autre sens dans le monde « nuit ».

Aucune des trois façons de renvoyer le résultat ne règle le problème.

### Version gardée : 2 bras (aucun / complet)

| Monde | aucun / complet, vidéos 1–50 | aucun / complet, vidéos 151–200 | Perte totale |
|---|---|---|---|
| aide | 27 / 73 % | 11 / 89 % | **0,026** (contre 0,057 à 0,071) |
| nuit | 65 / 35 % | 78 / 22 % | **0,032** (contre 0,046 à 0,053) |
| rien | 53 / 47 % | 37 / 63 % | 0 (rien à perdre) |

Avec deux bras, le labo perd environ deux fois moins et penche du bon côté dès les 50 premières vidéos. Quand les bruitages ne changent rien, il n'invente pas de préférence forte.

Les vues totales médianes varient de moins de 3 % entre toutes les versions. C'est dans le bruit : sur 200 vidéos, un levier de ±0,2 doublement pèse peu à côté de l'accroche, du format et de la chance.

## Limites, honnêtement

- Les tailles d'effet sont **inventées** à partir des extrêmes du public simulé, lui-même bâti sur des fourchettes tirées de la recherche. Le vrai effet peut être plus petit, et c'est même probable. Le labo mettrait alors plus longtemps à trancher, ou ne trancherait jamais, ce qui serait le bon résultat.
- TikTok ne donne ni la rétention ni le taux de visionnage, seulement les vues et les partages. Le labo apprend donc avec beaucoup de bruit : il faut **une centaine de vidéos** pour un avis net, soit environ 50 jours à 2 vidéos par jour.
- Le labo ne sépare pas « tuto filmé » et « reste ». Si les bruitages aident les tutos et gênent les autres, il choisira ce qui marche en moyenne.
- `vues` ne dépend que de ce que le labo a réellement fait jouer. Si les sons de bruitage manquent sur le PC, Omnis Diffusion renvoie « aucun » pour ne pas fausser le labo.

## Relancer

```bash
LABSIM_BRUIT=aide LABSIM_JSON=/tmp/lb.json node labsim.mjs <omnissim> 200 10 /tmp/lb.md
```

- `LABSIM_BRUIT` : `aide`, `nuit` ou `rien`.
- `LABSIM_JOUE` : `1` (bras joué), `0` (bras demandé) ou `retire`.
