# Clips vidéo d'OMNIS, par ton abonnement Gemini

Pour une phrase où le mouvement compte, Claude peut proposer un **clip vidéo de la durée de la phrase (3 à 10 s)** à l'étape « visuels » de
l'atelier. OMNIS accepte ou refuse le prompt, comme pour les images. **Seul un prompt accepté par les deux** est
écrit dans `<pont>/veo/demandes`. Ce programme le prend et l'envoie à Gemini dans Chrome, avec ton abonnement :
il choisit « Vidéo », tape le prompt, attend le clip et le dépose dans `<pont>/veo/clips/<id>/`. Omnis Diffusion
le monte ensuite sous la voix d'OMNIS, son coupé.

Depuis fin 2026, la vidéo de l'appli Gemini est faite par **Gemini Omni** (qui a remplacé Veo). Avec Google AI Pro,
un clip dure **jusqu'à 10 s** (15 s avec AI Ultra), et l'appli permet de le prolonger de 10 s à la main. Le programme
tape le prompt sur une seule ligne et commence par la durée voulue (« 8-second video. … ») ; si l'appli propose un
réglage de durée, il n'y touche pas : vérifie au premier essai que la longueur suit bien le prompt.

## Lancer
1. Une fois : `veo.bat connexion`. Un Chrome **à part** s'ouvre sur Gemini (son propre profil, `tools/veo/profil`,
   pas ton Chrome de tous les jours). Connecte-toi au compte Google de l'abonnement, vérifie que « Vidéo » apparaît
   dans Gemini, puis ferme ce Chrome.
2. Ensuite : double-clic sur `veo.bat` et laisse la fenêtre ouverte. Quand une demande arrive, ce Chrome s'ouvre,
   fait le clip et se referme.
3. Dans Omnis Diffusion, Réglages → « Clips vidéo Veo » : coche la case et choisis « Chrome ».

Sans le .bat : `pip install playwright`, puis `python omnis_veo.py --connexion` et `python omnis_veo.py`.
Options : `--par-jour 3` (clips par jour au plus), `--attente-min 12` (attente maximale d'un clip).
Pour l'arrêter : fermer la fenêtre, Ctrl+C, ou créer le fichier `<pont>/veo/STOP`.

## Règles
- Il n'envoie **que** les prompts du dossier `veo/demandes`, écrits par Omnis Diffusion après l'accord de Claude et
  d'OMNIS. Il ne fait rien d'autre dans Gemini : ouvrir une conversation, choisir Vidéo, taper, envoyer, télécharger.
- Il va à un rythme humain : frappe lente, une pause de 20 à 60 s entre deux clips, au plus 3 clips par jour par
  défaut. Dès que Gemini dit que la limite du jour est atteinte, il s'arrête jusqu'au lendemain.
- Omnis Diffusion ne demande un clip que si ce programme tourne (il écrit `veo/vivant.json` toutes les 30 s) et s'il
  est connecté. Un clip qui n'arrive pas en 6 h (réglable) : la vidéo est montée sans. Rien n'est jamais bloqué.
- **Ton compte Google** : les conditions de Google n'aiment pas l'usage automatisé de leurs applis. Ce programme
  utilise ton vrai compte (c'est ce qui donne accès à ton abonnement), lentement et peu. Le risque est faible mais il
  existe, et il porte sur ton compte Google : à toi de décider si tu le lances. Sinon, choisis « API » dans les
  réglages (clé Gemini, environ 0,80 $ le clip en qualité « fast », payé à part de l'abonnement).

## Limites
Testé sur un **faux Gemini** local, pas sur le vrai : `python test/test_veo.py [chemin de chrome]` (ffmpeg requis).
Le test vérifie l'envoi du seul prompt accepté, le choix du mode Vidéo, le téléchargement, un profil pas connecté, la
limite du jour. La vraie page de Gemini change souvent : si le programme écrit « bouton Vidéo introuvable » ou
« zone de saisie introuvable », il faudra mettre à jour les sélecteurs en haut de `omnis_veo.py`. Les quotas de
l'abonnement Pro pour Veo ne sont pas publiés clairement : quelques clips par jour d'après des sites tiers.
