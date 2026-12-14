# Générateur d'images d'OMNIS (sur ton PC)

OMNIS écrit lui-même les prompts de ses images et de ses clips (`src/modules/VisuelsOmnis.hpp`). Ce programme les génère
sur ta carte graphique avec **ComfyUI**, sans rien envoyer chez Google, et gratuitement.

## Installer (une fois)
1. Installe **ComfyUI Desktop** : depuis la version 0.7.0 il embarque le support AMD ROCm sous Windows. Ta RX 9060 XT
   (RDNA 4, gfx1200) n'est pas dans la liste officiellement testée par AMD, mais c'est la même architecture que les
   RX 9070 : ça devrait marcher, à vérifier par un `--essai`. Si ComfyUI ne démarre pas, désactive « Smart App Control »
   de Windows (problème connu chez AMD). Il doit répondre sur http://127.0.0.1:8188.
2. Un modèle d'images (au choix) :
   - **Z-Image Turbo** (conseillé, 16 Go) : dans ComfyUI, « Modèles » → le modèle officiel « Z-Image Turbo » (il télécharge
     `z_image_turbo_bf16`, `qwen_3_4b` et `ae`). Il comprend des phrases entières, comme les prompts d'OMNIS, et rend en
     8 à 9 étapes. Version bf16 un peu plus de 12 Go : si tu ajoutes des LoRA, prends la version fp8.
     Exporte ce modèle avec « Export (API) » et lance avec `--workflow-image ton_export.json`.
   - **SDXL** (le workflow par défaut, sans rien exporter) : un `.safetensors` SDXL dans `ComfyUI/models/checkpoints`.
     Son encodeur de texte ne lit que les 77 premiers jetons : la fin des longs prompts d'OMNIS est perdue.
3. Installe Python 3.10 ou plus récent (aucun paquet en plus : le programme n'utilise que la bibliothèque standard).

⚠ OMNIS et ComfyUI se partagent les 16 Go de la carte : génère quand OMNIS est en « mode montage » (petit cerveau) ou
pendant qu'il ne réfléchit pas, sinon ComfyUI manque de mémoire (« out of memory » : la demande est notée en échec et
la vidéo se monte sans ce visuel).

## Lancer
Double-clique `generation.bat` (ComfyUI déjà lancé) et laisse la fenêtre ouverte. Autre modèle SDXL :
`generation.bat --modele ton_modele.safetensors`. Pour vérifier tout de suite :
`python omnis_generation.py --essai "a small round chrome robot on a desk, vertical 9:16"`.

- **Un workflow exporté tel quel** (« Export (API) ») : le programme pose lui-même les repères (le prompt dans le texte
  branché sur « positive », le négatif sur « negative », la graine, la taille et le nombre d'images du nœud latent) et
  dit lesquels au démarrage. S'il ne trouve pas où mettre le prompt, mets toi-même `%PROMPT%`, `%NEGATIF%`, `%SEED%`,
  `%LARGEUR%`, `%HAUTEUR%` (et pour la vidéo `%DUREE%`, `%IMAGES%`) dans les champs voulus.
- **Des clips** : un workflow vidéo via `--workflow-video`. **Wan 2.2 5B** (modèle officiel « Wan 2.2 5B » de ComfyUI) :
  720p à 24 images/s, environ 5 s par clip, tient sur 8 Go grâce au délestage de ComfyUI mais prend plusieurs minutes ;
  lance avec `--ips 24`. `--clip-max` (5 s par défaut) borne la durée demandée ; le montage ralentit un clip court
  (jusqu'à ×0,5) pour couvrir sa phrase. Sans workflow vidéo, une demande de clip devient une image (zoom lent au montage).
- Si ComfyUI se coupe pendant un rendu, la demande attend et repart (3 essais) au lieu d'être perdue.

## Comment ça s'enchaîne
OMNIS écrit les prompts → ton feu vert « visuels » (sur le PC ou le téléphone) → Omnis Diffusion dépose les demandes dans
`<pont>/generation/demandes` → ce programme les fait → `<pont>/generation/rendus` → montage. Il écrit
`<pont>/generation/etat.json` toutes les 30 s : sans lui, OMNIS ne prévoit pas d'images, et Omnis Diffusion passe par
Gemini si c'est réglé (avec ton feu vert et le coût), sinon monte sans visuels générés. Une vidéo n'attend pas ses images
plus de 3 h. Arrêt : ferme la fenêtre, ou crée `<pont>/generation/STOP`.

Test : `python -I tools/generation/test/test_generation.py` (contre un faux ComfyUI). Le vrai ComfyUI sur ta carte n'a pas
pu être essayé pendant le développement : fais un premier `--essai`.
