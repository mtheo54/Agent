# Omnis Diffusion

Application Windows de montage et de diffusion des pubs RAW, RAW 2 et SHARD.

## Installer
Récupère `OmnisDiffusionSetup-<version>.exe` dans l'onglet **Actions** du dépôt (workflow « Omnis Diffusion (Windows) », section *Artifacts*), ou dans la release `diffusion-latest` une fois la branche fusionnée dans `main`. L'installateur n'est pas signé : Windows SmartScreen demandera « Informations complémentaires → Exécuter quand même ».

## Brancher Claude
Réglages (roue dentée) → colle ta clé API Claude. Elle est chiffrée par Windows. Sans clé, le montage se fait sur place d'après le volume sonore.

## Brancher YouTube
1. Sur console.cloud.google.com : crée un projet, active **YouTube Data API v3**.
2. *Écran de consentement OAuth* : type « Externe », ajoute ton adresse comme utilisateur test.
3. *Identifiants* → *Créer* → *ID client OAuth* → type **Application de bureau**.
4. Dans Omnis Diffusion → Réglages : colle l'identifiant et le secret, clique **Connecter la chaîne**, valide dans le navigateur.

Chaque compte a sa propre chaîne : Réglages → « Connecter » sur la ligne ABRASION, OMNIS ou Perso, puis choisis la bonne chaîne Google. Une chaîne ne peut être liée qu'à un seul compte. Active aussi **YouTube Analytics API** dans le projet Google. Si une chaîne a été connectée avant la version 0.6, reconnecte-la pour que le bilan lise la rétention.

Le quota gratuit de l'API permet environ 6 envois par jour pour l'ensemble des chaînes. Tant que le projet Google n'est pas vérifié, YouTube peut garder les vidéos envoyées par l'API en privé.

## Charte ABRASION et produits
Les fiches produits viennent des pubs RAW 2 déjà faites (`raw2/promo` du dépôt Twisted) et du site ABRASION :
- **RAW** : synthé gratuit (2 oscillateurs wavetable, VIE, interface ASCII). Carton « GRATUIT SUR ABRASION », tampon « GRATUIT ».
- **RAW 2** : synthé, 23 instruments réels, VIE. Promo de Noël -50 % jusqu'à mi-janvier, bouton « DISPONIBLE SUR ABRASION ».
- **SHARD** : effet, bientôt, autour de 50 €.

Prix, offre et tampon se modifient dans « Produits mis en avant ». Claude reçoit ces faits et la description des trois pubs RAW 2 (LANCEMENT, LE SON, HISTOIRE) ; il n'invente pas d'autre caractéristique.

L'onglet Éléments propose la charte des pubs RAW 2 : titre en police pixel (Silkscreen), ligne terminal tapée (JetBrains Mono), référence « ABRASION // SPEC.NO », carton de fin avec offre, bouton qui bat la mesure et tampon qui s'écrase, neige en pixels. Formats 9:16, 1:1 et 16:9. Du 1er décembre au 15 janvier, les montages automatiques ajoutent la neige et le badge « ÉDITION NOËL ».

## Trois comptes
- **ABRASION** et **OMNIS** : Claude prépare et programme les vidéos. Les deux comptes sont séparés : chacun a ses horaires, son style (OMNIS en habillage classique, ABRASION avec la charte des pubs RAW 2), ses vidéos, ses commentaires et son bilan.
- **Perso** : tes idées et tes montages. Claude ne prépare rien, il gère les réponses aux commentaires et la visibilité (titres et tags proposés, appliqués quand tu cliques).

## Préparation à l'avance
La conduite couvre trois semaines avec de vraies dates. Chaque créneau automatique doit être monté au moins **2 jours** avant sa diffusion (marge réglable, minimum 2). Toutes les heures, si tu n'utilises pas l'éditeur à ce moment-là, l'application prépare les créneaux qui entrent dans la marge : elle choisit la capture la moins utilisée du dossier surveillé, Claude monte, l'export part dans `Montages` et, si YouTube est connecté, la vidéo est envoyée et programmée. Un créneau en retard passe en rouge. TikTok n'autorise pas la publication directe sans application validée : les vidéos TikTok sont montées et rangées, il reste à les poster.

L'application doit être ouverte pour préparer : Réglages → « Ouvrir Omnis Diffusion au démarrage de Windows ».

## Bilan
Une fois par jour et par compte, Claude lit les statistiques (vues, likes, rétention, partages) et les commentaires des dernières vidéos, puis tient une fiche : ce qui marche, ce qu'il faut éviter, idées de vidéos. Ces leçons sont reprises dans chaque montage suivant du même compte. Les commentaires simples (merci, compliment) reçoivent une réponse automatique si l'option est cochée ; les questions et critiques attendent ta validation.

## Récents et bibliothèque 3D
Tout élément déjà utilisé (modèle 3D, HDRI, calque 3D, texte, habillage, effet) reste dans les **Récents** : le dernier utilisé remonte en haut, les autres redescendent, rien n'est supprimé. Les fichiers sont gardés pour être reposés dans une autre vidéo. L'onglet 3D cherche aussi des modèles et HDRI sur **Poly Haven** (licence CC0, utilisables en pub sans condition) ; Claude peut en demander un pendant un montage.

## Montage automatique
Réglages → dossier surveillé + « Monter automatiquement ». Chaque nouvelle capture vidéo déposée dans ce dossier est montée par Claude, exportée dans `Montages`, placée sur le prochain créneau de la conduite et, si l'option est cochée, envoyée sur YouTube et programmée à l'heure du créneau.

## Développer
```
npm ci
npm start          # assemble src/ puis lance l'application
npm run watch      # réassemble à chaque modification
npm run dist:win   # installateur Windows (sur Windows)
```
`src/` contient l'éditeur (assemblé dans `web/js/editor.js`), `electron/` le processus principal (fichiers, clé, Claude, YouTube, dossier surveillé).
