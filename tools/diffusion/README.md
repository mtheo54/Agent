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

Le quota gratuit de l'API permet environ 6 envois par jour. Tant que le projet Google n'est pas vérifié, YouTube peut garder les vidéos envoyées par l'API en privé.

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
