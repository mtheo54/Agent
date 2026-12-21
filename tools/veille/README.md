# Veille TikTok d'OMNIS

OMNIS regarde TikTok pendant des heures pour apprendre ce qui marche. Chrome s'ouvre **sans son** : toi, tu
n'entends rien, mais lui entend chaque vidéo. Le son est capté dans la page, avant la sortie (Web Audio), puis
transcrit si faster-whisper est installé.

## Lancer
Double-clic sur `veille.bat` : 3 heures. `veille.bat 6` : 6 heures. Le premier lancement installe playwright,
pillow et numpy. Pour qu'il comprenne ce qui est dit : `pip install faster-whisper`.

Sans le .bat :
```
pip install playwright pillow numpy faster-whisper
python omnis_veille.py --heures 3
python omnis_veille.py --heures 1 --requetes "fl studio,league of legends" --sans-fil
```
Pour l'arrêter : fermer la fenêtre, Ctrl+C, ou créer le fichier `<pont>/veille/STOP`.

## Ce qu'il fait
- Il alterne le fil « Pour toi » et des recherches. Les recherches sont celles qu'OMNIS écrit dans
  `veille/requetes.txt` (les sujets de sa banque, ses sujets chauds), plus `--requetes`.
- Pour chaque vidéo :
  - le **montage** : une image toutes les 0,25 s, en couleur, datée sur l'horloge de la vidéo. Il en tire le nombre
    de coupes, la première coupe, la durée moyenne des plans, le mouvement et la luminosité ;
  - le **son** : volume et dynamique, transcription, accroche dite ;
  - les **chiffres affichés** : j'aime, commentaires, partages, vues quand TikTok les montre ;
  - la **légende**, les **hashtags** et la **musique**.
- Il regarde à un rythme humain et fait des pauses.
- Il écrit `videos.jsonl` (une ligne par vidéo) et `resume.json` : ce qui distingue les 20 % de vidéos qui marchent
  le mieux de la moitié du bas (coupes, première coupe, durée, parole), les hashtags qui marchent, les sujets chauds
  et des accroches.

OMNIS lit `resume.json` à chaque séance : leçons, sujets chauds, exemples d'accroches (la forme, pas les mots).
Omnis Diffusion le montre à Claude quand il juge un montage.

Il ne garde ni la vidéo ni le son, seulement des chiffres et du texte.

## Règles
- **Jamais ton compte.** Le profil Chrome est à part (`veille/profil`) et n'est jamais connecté. Il ne clique jamais
  sur j'aime, s'abonner ou commenter.
- TikTok interdit l'accès automatisé dans ses conditions d'utilisation. Le risque porte sur ce profil-là, jamais
  sur ton compte. À toi de décider si tu le lances.
- Une vidéo protégée par le site arrive en silence : il le note (« protégé par le site ») et n'invente rien.
- Ce que la veille rapporte vient d'inconnus. Côté OMNIS, ça passe par ses lignes rouges : une leçon ou un sujet
  qui les franchit est jeté.

## Limites
Testé sur un faux TikTok local, pas sur le vrai : `python test/test_veille.py [chemin de chrome]`. Ce test vérifie
les coupes, le son capté pendant que Chrome est muet, le silence d'une vidéo sans son, la lecture des « 1,2 M »,
le fil, la recherche et le résumé. Le vrai TikTok change ses pages : si les chiffres reviennent vides, il faudra
mettre à jour les sélecteurs (`data-e2e`) dans `omnis_veille.py`.

## Pour la partie test d'OMNIS
- Pour chaque vidéo, la veille relève aussi l'instant de chaque coupe (`montage.coupes_t`), le mouvement seconde par seconde, la part des images avec du texte à l'écran (estimée), l'énergie du son toutes les 0,5 s, le tempo et si c'est plutôt de la musique.
- Pour les vidéos qui marchent (20 000 j'aime ou plus, réglable avec `--seuil-commentaires`), elle ouvre la page de la vidéo dans un onglet à part et lit les premiers commentaires affichés à un visiteur sans compte. C'est de la lecture seule : rien n'est cliqué, aimé ni écrit. Au plus 40 vidéos par séance (`--commentaires`, 0 pour jamais).
- OMNIS juge ces vidéos, les analyse, et teste les meilleures avant de sortir quoi que ce soit (voir `tools/diffusion/README.md`).
