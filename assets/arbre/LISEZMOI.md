# Skill tree d'OMNIS

Fichiers chargés par OMNIS (tous les `.json` de ce dossier, `sources/` exclu) :

- `video.json` : les **décisions**, parcourues dans l'ordre pour chaque vidéo (cockpit → sujet → format → accroche →
  script → son → visuels → style → montage → publier → bilan).
- `competences.json` : le **savoir** de Claude (stratégie, idées, écriture, son, visuels, montage, publication, analyse,
  communauté).
- `video_ia.json` : la branche **vidéo IA**, d'après l'arbre de Gemini (`sources/gemini_veo_v4.json`), relue et convertie.

OMNIS le fait évoluer seul, dans `%LOCALAPPDATA%\CompanionAI\arbre_appris.json` :

- il range ce qu'il apprend (bilans, atelier, retours, labo, veille) dans la bonne compétence, 12 au plus par compétence ;
- il compte les vidéos bonnes, moyennes et ratées de chaque règle ; s'il y a 60 % de ratées sur 6 vidéos ou plus, la
  règle est mise en doute et ignorée ; si plus rien ne décide, Claude propose mieux ;
- une règle apprise qui marche sur 5 vidéos est confirmée ;
- ce que son labo prouve devient un fait (`labo_accroche = chiffre`…) que les règles lisent.

Pour défaire un apprentissage : enlever la ligne de `arbre_appris.json`. Les niveaux de chaque compétence (0 à 5) sont dans
`Vidéos\Omnis Diffusion\OMNIS\arbre\etat.json`.

## Ajouter une branche (Claude, Gemini ou toi)

Déposer un fichier `.json` dans `Vidéos\Omnis Diffusion\OMNIS\arbre\import\`. À sa séance suivante, OMNIS le vérifie,
garde ce qui est bon, refuse le reste (raisons dans `<fichier>.rapport.txt`) et renomme le fichier en `.lu`.

```json
{
 "par": "gemini",
 "noeuds": [
  {"id": "eclairage", "parent": "art_visuel", "titre": "Éclairage", "mots": ["éclairage", "lumière"],
   "pour": ["visuels"], "savoir": ["Une source principale nommée, un remplissage doux, un contre-jour pour détacher le sujet."]}
 ],
 "greffes": [
  {"noeud": "visuels", "regle": {"si": "format = pov et pas visuels_internet", "alors": "Photo du créateur et parallaxe légère, texte par-dessus.", "pose": {"ia_visuels": "non"}}}
 ]
}
```

Règles de vérification :

- **`id`** : minuscules, chiffres, `_` ou `-`, 40 caractères au plus, et pas déjà pris.
- **`parent`** : une compétence existante ou du même fichier.
- **`pour`** : uniquement des nœuds de décision (`cockpit`, `sujet`, `format`, `accroche`, `script`, `son`, `visuels`, `style`, `montage`, `publier`, `bilan`).
- **`savoir`** : 10 à 500 caractères, sans lien, 30 au plus.
- **`greffes`** :
  - la condition est obligatoire et lisible : `cle op valeur` reliés par `et` (`=`, `!=`, `<`, `<=`, `>`, `>=`), `cle` seule ou `pas cle` ;
  - pas de condition déjà présente dans le nœud.

Faits connus des décisions :
`format`, `duree`, `duree_cible`, `nb_lignes`, `voix`, `musique`, `bpm`, `besoin`, `visuels_internet` (Omnis Diffusion peut chercher des images libres de droits : `capacites.json` du pont), `videos_internet` (vidéos Pexels : une clé est réglée), `generateur_local` (images ou clips : le générateur du PC tourne), `en_attente`,
`publiees_aujourdhui`, `jours_sans_post`, `dernier_bilan`, `dernier_format`, `demande_spectateur`, `serie_en_cours`,
`coupes`, `ia_visuels` et `labo_<levier>` / `labo_<levier>_eviter`.

## Prompt à donner à Gemini (ou à un autre modèle) pour une nouvelle branche

> Écris une branche de skill tree pour OMNIS, une IA locale qui fait des vidéos TikTok verticales, au format JSON
> exact ci-dessous (colle l'exemple). Sujet : [le sujet]. Contraintes : identifiants en minuscules ; chaque `savoir` est
> une consigne concrète et vérifiable (chiffres, durées, réglages), en français, sans lien ; dis « (à construire) »
> si l'outil n'existe pas encore ; pas de formulation négative dans les prompts d'image ou de vidéo (le guide de Google
> recommande de décrire ce qu'on veut) ; `parent` parmi : omnis, strategie, idee, ecriture, voix_son, art_visuel,
> art_montage, publication, analyse, communaute, video_ia ; `pour` parmi les nœuds de décision listés.
