# Générateur d'images d'OMNIS (sur ton PC)

OMNIS écrit lui-même les prompts de ses images et de ses clips (`src/modules/VisuelsOmnis.hpp`). Ce programme les génère
sur ta carte graphique avec **ComfyUI**, sans rien envoyer chez Google, et gratuitement.

## Installer (une fois)
1. Installe **ComfyUI** avec le support de ta carte AMD (RX 9060 XT : la version ROCm pour Windows d'AMD, sinon DirectML ;
   suis le guide d'installation AMD de ComfyUI). Lance-le : il doit répondre sur http://127.0.0.1:8188.
2. Mets un modèle SDXL dans `ComfyUI/models/checkpoints` (par exemple `sd_xl_base_1.0.safetensors`).
3. Installe Python 3.10 ou plus récent (aucun paquet en plus : le programme n'utilise que la bibliothèque standard).

## Lancer
Double-clique `generation.bat` (ComfyUI déjà lancé) et laisse la fenêtre ouverte. Autre modèle :
`generation.bat --modele ton_modele.safetensors`. Pour vérifier tout de suite :
`python omnis_generation.py --essai "a small round chrome robot on a desk, vertical 9:16"`.

- **Un autre workflow** (Flux, SD 3.5…) : dans ComfyUI, « Export (API) », puis mets les repères `%PROMPT%`, `%NEGATIF%`,
  `%SEED%`, `%LARGEUR%`, `%HAUTEUR%` dans les champs voulus, et lance avec `--workflow-image ton_workflow.json`.
- **Des clips** : un workflow vidéo (Wan, LTX-Video…) avec en plus `%DUREE%` et `%IMAGES%`, via `--workflow-video`.
  Sans lui, une demande de clip devient une image (le montage la fait bouger avec un zoom lent). Sur 16 Go, un clip de
  quelques secondes peut prendre plusieurs minutes.

## Comment ça s'enchaîne
OMNIS écrit les prompts → ton feu vert « visuels » (sur le PC ou le téléphone) → Omnis Diffusion dépose les demandes dans
`<pont>/generation/demandes` → ce programme les fait → `<pont>/generation/rendus` → montage. Il écrit
`<pont>/generation/etat.json` toutes les 30 s : sans lui, OMNIS ne prévoit pas d'images, et Omnis Diffusion passe par
Gemini si c'est réglé (avec ton feu vert et le coût), sinon monte sans visuels générés. Une vidéo n'attend pas ses images
plus de 3 h. Arrêt : ferme la fenêtre, ou crée `<pont>/generation/STOP`.

Test : `python -I tools/generation/test/test_generation.py` (contre un faux ComfyUI). Le vrai ComfyUI sur ta carte n'a pas
pu être essayé pendant le développement : fais un premier `--essai`.
