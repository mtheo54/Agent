# CompanionAI (héritage OMNIS)

- **Étape 1** : `ResourceGovernor`, `VoiceEngine` + `VoiceFX`, `OverlayWindow` (overlay transparent click-through).
- **Étape 2** : cerveau « local d'abord » — `AgentOrchestrator`, `LocalBrain` (llama.cpp), `MemoryDB` (SQLite),
  `PermissionGate`, `WebResearcher` (wikis en liste blanche), `ClaudeClient` (dernier recours), `GameCoach` (LoL).
- **Étape 3** : studio (`WasapiLoopback` + `OmnisAnalyzer`), vision (capture DXGI, analysée en local puis
  Claude Vision en secours), conseiller de build LoL local, `SystemControl` (volume, musique, applis).
- **Étape 4** : `SelfTrainer` — auto-entraînement pendant l'inactivité du PC, dans un processus isolé ;
  personnage 2D animé (voir ci-dessous).

## Le personnage

Un bonhomme chromé gris, sans visage, **dessiné en 2D dans un style d'animation japonaise** et animé à
**24 images par seconde** (12 en jeu) :

- chrome travaillé : ombre nette bleutée, horizon reflété sur la tête et le torse, liseré de lumière
  dans l'ombre, reflets francs, étincelle ;
- encrage bleu nuit, plus épais côté ombre ; détails en traits fins (plaque de torse, jointures) ;
- articulations aux épaules, coudes et genoux, cou, mains-gants avec pouce, chaussures à semelle ;
- traînée de mouvement sur les gestes rapides, traits d'emphase manga quand il parle, émotes ;
- poses clés franches, dépassement puis stabilisation, regard qui balaie au repos.

- **physique secondaire** : chaque partie du corps suit sa pose comme un ressort amorti — la tête et
  les avant-bras arrivent avec un léger retard et rebondissent, les mouvements dépassent puis se posent ;
- **modelé à l'aérographe** par-dessus les aplats et lumière réfléchie bleutée sous les formes ;
- **accessoires selon le contexte**, dessinés avec le même rendu et apparus avec un petit « pop » :

| Contexte | Accessoire |
|---|---|
| Cyberpunk 2077 | cyber-bras néon (design original) |
| FL Studio | casque de studio |
| League of Legends, CS2, Valorant | casque gaming avec micro |
| auto-entraînement | bandeau de sport |
| recherche web | loupe |
| question à Claude | antenne qui clignote |
| sommeil (PC inactif) | bonnet de nuit |

Accessoires et contextes sont décrits dans `rig.json` (`props`, `contexts`) : on en ajoute sans recompiler.

Il a ses animations selon ce qu'il fait :

| Animation | Quand |
|---|---|
| `idle` | au repos (respiration) |
| `wave` | au démarrage et quand tu dis « salut » |
| `talk` | quand il parle (il rebondit aussi sur sa voix) |
| `listen` | quand tu parles : main à l'oreille, ondes sonores |
| `think` | recherche / Claude : main au menton, « … » |
| `train` | auto-entraînement : footing sur place, goutte de sueur |
| `studio` | dans FL Studio : la tête suit le rythme, notes de musique |
| `happy`, `laugh`, `surprised`, `shrug`, `nod`, `shake`, `clap`, `point` | réactions ponctuelles (à ton émotion, ou au début de sa propre phrase : « Ouais » → hoche la tête, « J'sais pas » → hausse les épaules) |
| `sad`, `empathy`, `soothe`, `dance`, `sleep` | postures d'humeur : empathique si tu es triste, apaisant si tu es énervé, somnolent quand le PC est inactif |
| `talk2` | variante de gestes quand il parle (tirée au hasard, pour ne pas répéter) |

## Façon de parler et émotions

- **Réponses quasi instantanées** : si sa réponse n'est pas prête en 650 ms, une courte relance
  pré-synthétisée part tout de suite (« Hmm… », « Attends… », « Oh… » selon ton humeur), puis il démarre
  dès la première proposition de sa phrase.
- **Style oral** : français parlé, contractions, réactions avant la réponse, hésitations naturelles et rares.
- **Émotions dans ta voix**, 100 % locales : hauteur (YIN), étendue mélodique, intonation finale,
  énergie et débit, comparés à **ta voix habituelle** (apprise au fil des conversations, mémorisée).
  La voix donne l'agitation, les mots tranchent entre joie et colère. Il adapte alors sa réponse, sa
  diction (plus vive, plus douce ou plus posée) et sa posture.
- **Il comprend ta phrase dans son contexte** (`src/audio/Comprehension.hpp`) :
  - la reconnaissance vocale reçoit la fin de sa dernière réplique et ta phrase d'avant : « oui », « non », un prénom
    ou un mot technique qui répond à sa question sont mieux entendus ;
  - ta voix qui monte à la fin (intonation de question) remet le « ? » que la transcription oublie souvent ;
  - quand ta voix et tes mots ne disent pas la même chose (« génial… » d'une voix tendue, « je vais tout casser » en
    riant), il ne prend plus ça au premier degré : on lui signale une possible ironie ou une vanne ;
  - on lui rappelle que ta phrase vient de l'oral : un mot qui n'a pas de sens a peut-être été mal entendu, et s'il
    ne comprend vraiment pas, il te demande en une phrase courte au lieu d'inventer.
- **Tu peux lui couper la parole** en écoute continue : il se tait et t'écoute (le décodeur s'arrête net).
- **Voix neuronale** : Qwen3-TTS 0.6B (Apache 2.0) via qwentts.cpp, sur le GPU (Vulkan), en streaming.
  Sa voix part d'un **francophone natif** (corpus CML-TTS, CC-BY 4.0, voir `assets/voice/omnis/SOURCES.md`) :
  la première voix, inventée par description, avait un accent anglais (le clonage copie l'accent de la
  référence). Une prise par émotion dans `assets/voice/omnis/` (`normal`, `bright`, `soft`, `calm`, `amused`,
  `surprised` + transcription) ; l'empreinte vocale vient toujours de `normal` (identité stable),
  l'intonation de la prise qui correspond à l'humeur. Les nombres et unités sont écrits en toutes lettres
  avant lecture (« -4.1 LUFS » → « moins quatre virgule un LUFS »).
  Pour lui donner une autre voix : remplace ces fichiers (WAV 24 kHz mono + texte exact).
- **Réactions humaines… et bugs de robot** (réglage `TICS & BUGS`, clé `voiceQuirks`) :
  - **vrais** rires, petits rires, toux, raclements de gorge et soupirs humains (corpus VocalSound, CC BY-SA),
    plus « hmm » et « oh ! » dans sa voix (`assets/voice/omnis/vocal/`) ; le modèle peut les placer avec
    `(rire)`, `(soupir)`, `(tousse)`, `(se racle la gorge)`, `(bug)`…, jamais prononcés ;
  - **émotions exagérées** comme chez un humain (réglage EXPRESSIVITÉ) : excité, il parle plus vite, plus
    haut et plus fort ; doux ou calme, plus lentement, plus bas ; 7 intonations (dont *agacé*) ;
  - spontanéité : une réponse drôle se dit en riant à moitié (prise `amused`), une surprise avec la voix qui
    monte (`surprised`), parfois précédée d'un petit rire ou d'un « oh ! » ;
  - **bugs de robot**, plusieurs par phrase, 9 types : syllabe qui accroche (« je s-s-suis »), bande qui
    ralentit, syllabe rejouée en accéléré, coupure de buffer, saut, éclat numérique (4-6 bits), voix qui
    ondule, bout de syllabe à l'envers, flash « voix de robot ». Réglage par défaut : ~1 phrase sur 4 (1 sur
    3 quand il est excité), une sur deux au maximum ; gros bugs au plus un toutes les 20 s ; il bugge plus
    quand ton PC est chargé ; **jamais** quand il console ou calme quelqu'un. Coût mesuré : 0,045 % d'un
    cœur au pire cas (émotions + bugs + grain 8-bit), aucune allocation mémoire dans la boucle audio.
  - l'intonation varie d'une phrase à l'autre, et il ne recommence pas deux réponses par la même interjection.
- **En jeu**, la voix passe sur Piper (CPU) pour ne pas prendre de GPU au jeu ; les relances (« hmm… ») et
  répliques courtes restent celles de la voix neuronale, pré-calculées. `neuralVoiceInGame: true` pour la garder.
  Le grain 8-bit est discret par défaut (`fxIntensity` 0,15).
- **Trois tons** (réglage `TON`, clé `tone`) : *poli*, *pote*, *sans filtre*. Sans filtre (par défaut), il
  parle comme un pote en vocal à 2 h du mat', pas comme un héros de série : ton plat, pince-sans-rire,
  gros mots normaux, il te chambre et t'insulte gentiment (bouffon, gros naze, « -1000 aura »), jamais sur
  tes origines, ta religion, ta sexualité, ton physique ou un handicap. Humour un peu sombre, jamais sur le
  suicide ni quand tu vas vraiment mal (là, pas de vannes).
- **Rage bait** (sans filtre) : de temps en temps (au plus une fois toutes les 10 min), il te provoque avec
  une mauvaise foi parfaitement sérieuse (« FL Studio c'est un logiciel pour enfants », « la jungle c'est
  le rôle des gens qui savent pas laner », « la pizza ananas c'est la meilleure »). Si tu mords, il avoue en
  se marrant et te chambre de t'être fait avoir. Jamais si tu vas mal, jamais pendant un avis de mixage.
- **Voix « dans un vrai micro »** (`micEffect`, 0,7 par défaut) : coupe-bas, effet de proximité, présence vers
  5 kHz, compresseur, préampli qui chauffe un peu, petite pièce, souffle seulement pendant qu'il parle.
  **Hauteur vivante** (`pitchLife`) : sa voix dérive doucement (± 20 cents), attaque parfois par en dessous,
  fait des « boing » et des plongées. **Bizarreries** ponctuelles (TICS & BUGS) : voix dédoublée, flanger,
  résonance métallique, talkie-walkie. Le tout : 0,14 % d'un cœur, aucune allocation dans la boucle audio.
- **Soundboard (myinstants.com)** : « installe les sons » (pack de départ : vine boom, bruh, c'est vrai,
  fahhh…), « ajoute le son X », « joue le son X », « quels sons t'as ». Téléchargés **à ta demande** et
  gardés **sur ton PC** (`%LOCALAPPDATA%\CompanionAI\soundboard`), jamais livrés avec le programme (beaucoup
  sont des extraits protégés). Il en place parfois un dans ses répliques avec `(son: vine boom)`. Décodage
  MP3 : dr_mp3 (domaine public), niveau ramené à celui de sa voix.
  **Sons aux moments clés** (`soundEvents`, à ton goût) : démarrage « anime wow », mix qui clippe « fahhh »,
  rage bait mordu : rire de Cyril Hanouna, mort ou défaite en LoL « oh no », kill / victoire « c'est vrai »
  (au plus un toutes les 45 s, toujours pour un multi-kill), erreur « windows error », fin d'entraînement
  « suspense », retour après une absence : Frank Lebœuf (« salut c'est Frank Leboeuf »), « bonne nuit » /
  « à plus » : « windows shutdown », début d'une partie de LoL : « emotional damage ». En partie : sons
  seulement, il ne te parle pas en plein combat. Un son peut être un nom (recherche) ou un **lien
  myinstants** exact (`https://www.myinstants.com/fr/instant/…`).
  **Sons d'émotion** (ta voix + tes mots) : tu rigoles → rire de Cyril Hanouna (aussi quand il avoue son
  rage bait) ; tu es hypé → Hava Nagila ; tu rages **en jeu seulement** → « fahhh » ; tu l'insultes →
  « sad violin » (il joue la victime) ; tu as l'air triste → « soft piano » puis voix douce, jamais de vanne ;
  fatigué entre 1 h et 6 h → « yawn ». Un seul son par phrase, chacun avec son délai minimum (1 à 30 min).
- **Memes TikTok du moment** (`assets/persona/memes.json`, français surtout, anglais aussi, quelques-uns
  sombres) : de temps en temps, 2-3 lui sont proposés et il en place un si ça colle. Mis à jour en
  novembre 2026 ; les memes meurent vite, édite le fichier pour en ajouter ou en retirer. Toutes ses répliques toutes faites (alertes, confirmations, relances)
  sont dans `assets/persona/phrases.json` : modifiables sans recompiler.
- **Avis sur ton son, dans le langage d'OMNIS** (dépôt `mtheo54/Mix-master`) :
  - il comprend le jargon de beatmaker grâce au **lexique d'OMNIS** (`assets/omnis/lexique_fr.txt`) :
    « la basse elle bave », « mon kick tape pas », « ça pique les oreilles » déclenchent l'écoute du mix ;
  - le diagnostic reprend celui d'OMNIS (`MixDiagnosis`) : 0 dBFS touché, mix écrasé, **grave pas mono sous
    120 Hz**, **perte en mono**, bas-médium boueux, médiums nasaux, aigus durs… avec l'action concrète dans FL ;
  - partage des rôles : le modèle local fait **une phrase de réaction** (sa vanne), puis le **conseil exact**
    est dit mot pour mot. Un 3B à qui on confie le conseil technique le déforme.
  Simulation reproductible : `tools/sim/beat.py` (beat raté exprès) + `tools/sim/studiosim.cpp`.

## En jeu : 0 FPS perdu (rapport §2)

Dès qu'un jeu est détecté (processus connu ou appli plein écran) :

| Ressource | Ce que fait le compagnon |
|---|---|
| **VRAM** | Le cerveau (≈ 5,7 Go) et la voix neuronale (≈ 1,5 Go) **quittent la carte graphique** immédiatement. Rien n'est rechargé tant que tu ne lui parles pas. |
| **Cerveau** | Si tu lui parles en jeu, Omnis regarde **ce que le jeu sature** (charge 3D de la carte, hors lui, moyenne sur ~8 s) : **jeu limité par la carte** (AAA, carte ≥ 85 %) → petit modèle **sur le processeur**, cœur isolé ; **jeu limité par le processeur** (LoL, Valorant, CS2 à haut FPS : la carte attend) → modèle du quart de VRAM **sur la carte**, en **priorité GPU basse** et en micro-lots de 64 tokens (des calculs de quelques ms, jamais une image du jeu bloquée longtemps). Sur le processeur, il volerait justement la bande passante mémoire dont un jeu à 240 fps a besoin. Verdict gardé au moins 60 s (pas de rechargement en boucle). Dans les deux cas, **débit plafonné** à 12 tokens/s (`llmGamingTokensPerSecond`) : la voix en lit ~5 par seconde, le cerveau travaille donc par courtes salves au lieu d'occuper la carte ou la mémoire en continu (mesuré : occupation divisée d'autant que le débit). Une **photo de l'état** après sa personnalité est gardée sur disque (`%LOCALAPPDATA%\CompanionAI\brain-cache`, ~30 Mo) : 1er mot en **0,8 s au lieu de 15 s**, dès la 1re question de la partie (mesuré sur 2 threads). Après la partie, le gros modèle revient sur GPU à la première question. |
| **GPU** | Classe d'ordonnancement GPU du processus « sous la normale » (`D3DKMTSetProcessSchedulingPriorityClass`) : quand le jeu et lui veulent la carte au même moment, Windows sert le jeu d'abord. |
| **CPU** | Processus **confiné au dernier cœur physique** (ses 2 threads SMT) : le jeu garde les 5 autres cœurs pour lui seul. Priorité « inférieure à la normale », EcoQoS (Windows 11). Le fil audio garde MMCSS : pas de craquements. |
| **RAM** | Priorité mémoire basse et working set rogné à l'entrée en jeu : sous pression, ce sont ses pages qui partent, pas celles du jeu. |
| **Affichage** | L'avatar est **caché** (une fenêtre posée sur le jeu peut le sortir du *flip indépendant* : latence, FPS) ; il n'apparaît que quand il parle ou t'écoute (`avatarInGame`). Caché, rien n'est dessiné et la boucle ne se réveille que 10 fois par seconde. |
| **Voix** | Piper sur CPU (relances pré-calculées avec la voix neuronale) ; bugs, émotions et grain 8-bit : 0,045 % d'un cœur, aucune allocation dans la boucle audio. Sortie audio arrêtée quand il ne parle pas (zéro réveil). |
| **Fond** | Pas d'auto-entraînement, pas d'écoute du mix ; écoute micro seulement en push-to-talk ou VAD (2 threads Whisper). |

Tout se rétablit automatiquement à la sortie du jeu. `gameIsolation: false` pour désactiver le confinement.

## Pendant le montage : petit cerveau, la carte est à toi

Dès qu'un logiciel de montage est ouvert (Omnis Diffusion, Premiere Pro, After Effects, DaVinci Resolve, CapCut, Vegas), Omnis passe en **mode montage** (infobulle « Omnis — mode montage (petit cerveau) ») au lieu de rester en plein régime :
- le gros cerveau quitte la mémoire et un **petit modèle** prend le relais : Qwen 2B par défaut (≈ 1,5 Go), sur le **processeur**, avec la moitié des threads. Il suffit pour discuter, trouver des sujets de vidéos, ouvrir une appli ou piloter le PC vite fait. Le mode expert (35B) est coupé ;
- la voix neuronale est déchargée (comme en jeu) et l'auto-entraînement, s'il tourne, passe en version légère sur le processeur ;
- un jeu reste prioritaire : jeu > musique (DAW) > inactif > montage.

Avant, tout chargé pendant un montage, on approchait les 15 Go ; en mode montage, Omnis garde environ 2 Go (estimation, à vérifier dans le moniteur de perfs : ça dépend du modèle téléchargé). Tu n'as plus besoin de le fermer pour monter. « Ouvre Omnis Diffusion » marche à la voix.

Réglages dans `companion.json` :
- `montageCerveau` : `"0.8b"` (le plus léger), `"2b"` (par défaut), `"4b"` (plus malin, ≈ 2,7 Go) ou `"off"` (pas de mode montage) ;
- `montageCarte` : `true` pour mettre ce petit modèle sur la carte graphique (plus rapide, mais prend un peu de VRAM au monteur) ; `false` par défaut.

Si le modèle demandé n'est pas téléchargé, Omnis prend le plus gros déjà présent qui ne le dépasse pas.

### Moniteur de perfs et presets

Pendant chaque partie, Omnis mesure **ce qu'il coûte vraiment à ton jeu** :

- **FPS et 1 % low** du jeu, lus comme PresentMon / CapFrameX (événements `Present` de DXGI via ETW, jeux
  D3D11 / D3D12). Aucune injection, aucune lecture de la mémoire du jeu : compatible Vanguard et VAC.
- Chaque image est classée **« Omnis au repos »** ou **« Omnis travaille »** (cerveau qui génère, voix qui
  parle). L'écart entre les deux, c'est son impact sur *ta* partie, pas sur un benchmark.
- Processeur et carte graphique du jeu et d'Omnis, chaque seconde.
- Fichiers dans `%LOCALAPPDATA%\CompanionAI\perf` : `perf-<jeu>-<date>.csv` (une ligne par seconde, à ouvrir
  dans Excel) et `perf-<jeu>-<date>.txt`, le résumé de la partie (« Impact d'Omnis : -1,2 % de FPS → OK »
  ou « ÇA BOUFFE TROP »).

**Lire les FPS demande un droit Windows** (sinon tout le reste est mesuré, sans les FPS). Une seule fois,
dans PowerShell **en administrateur**, puis déconnecte-toi / reconnecte-toi :

```powershell
Add-LocalGroupMember -SID S-1-5-32-559 -Member $env:USERNAME
```

(groupe « Utilisateurs du journal de performances » ; lancer Omnis en administrateur marche aussi.)

**Presets** (`gamingPreset` pour tous les jeux, `gamePresets` par jeu dans `companion.json`, ou à la voix) :

| Preset | Où | Modèle (ta config) |
|---|---|---|
| `auto` | carte ou processeur selon ce que le jeu sature, + ce qu'Omnis a appris sur ce jeu | 4B ou 2B |
| `carte` | carte graphique, priorité basse, micro-lots | modèle du quart de VRAM (4B) |
| `carte-leger` | carte graphique | 0.8B (~0,9 Go) |
| `processeur` | cœur isolé | 2B |
| `processeur-leger` | cœur isolé | 0.8B |

À la voix, en partie :

- **« teste les perfs »** : calibrage d'une minute pendant que tu joues (repos / carte / repos / processeur, et
  la version légère si les deux coûtent trop). Il retient pour ce jeu le mode qui coûte le moins de FPS
  (à 1,5 point près, le plus intelligent) et te dit les chiffres.
- **« ça bouffe combien ? »** : FPS au calme et quand il bosse, sa part de processeur et de carte.
- **« passe sur le processeur »**, **« mets-toi sur la carte »**, **« mode léger »**, **« mode auto »** : retenu
  pour ce jeu (`game_presets.json`).

**Garde-fou** (`perfAutoAdjust`) : en `auto`, si sur au moins 15 s de travail il fait perdre plus de 5 % de
FPS ou 10 % de 1 % low, il passe un cran plus léger pour ce jeu et te le dit. Il ne touche jamais à un preset
que tu as choisi.

## Lanceur : plus besoin de retenir les raccourcis

Une icône d'Omnis reste **près de l'horloge** (zone de notification ; si elle est cachée, la petite flèche ^).

- **Clic gauche** : la fenêtre « Omnis » (le lanceur), au style abrasion. On y voit son état (cerveau, oreilles,
  voix, Claude, mode d'écoute, vidéos TikTok proposées / à l'atelier / publiées) et six gros boutons :
  **PARLER** (ou **ENVOYER** pendant qu'il écoute), **MASQUER / AFFICHER** le personnage, **RÉGLAGES**,
  **OMNIS DIFFUSION**, **AIDE**, **QUITTER**. Case **LANCER AVEC WINDOWS** en bas.
- **Clic droit** : les mêmes actions dans un menu.
- **Relancer le raccourci du bureau** alors qu'Omnis tourne déjà rouvre simplement le lanceur.
- Lancé à la main, Omnis ouvre le lanceur ; lancé avec Windows (`--demarrage`), il ne montre que l'icône.
- Fermer le lanceur (×, Échap) **ne quitte pas** Omnis. Pour quitter : QUITTER, le menu, ou `Ctrl+Alt+Q`.
- Le bouton OMNIS DIFFUSION trouve l'appli tout seul (dossier choisi à son installation) ; sinon mets son
  chemin dans `diffusionExe` (companion.json).

Aperçu sans Windows : `tools/sim/launcherdemo.cpp` rend la fenêtre dans un PNG ; `tools/sim/launchertest.cpp`
clique chaque bouton d'une vraie fenêtre et teste la 2e instance (MinGW + Wine). L'icône : `tools/icon/make_icon.py`.

## Réglages

Bouton **RÉGLAGES** du lanceur, `Ctrl+Alt+O` ou « ouvre les réglages » : fenêtre au style du site abrasion — nom, taille, opacité et coin
de l'écran du personnage, grain 8-bit, débit, mode d'écoute, relances, interruption, lecture des émotions,
expressivité, auto-entraînement, Claude. Aperçu animé avec boutons d'expressions, état du cerveau et de la
voix, jauge d'émotion en direct. Tout s'applique immédiatement et s'enregistre dans `companion.json`.
Polices Space Grotesk et Space Mono fournies dans `assets/fonts` (licence SIL OFL, voir `OFL.txt`).

Tout est dans `assets/avatar/rig.json` (squelette, formes, palette, images clés). Pour régler une
animation sans recompiler, rends-la en vidéo avec le même algorithme de dessin :

```bash
pip install pycairo
```

```bash
python tools/avatar_preview.py --sequence idle,wave,talk --contexts ",,cyberpunk" --out apercu.mp4
```

## Auto-entraînement (étape 4)

Après 5 minutes sans clavier ni souris (charge CPU/GPU < 25 %), ou quand tu dis « entraîne-toi » :

1. il relit les sujets qui ont provoqué un `[ESCALATE]` ;
2. il collecte des sources sur les wikis de la liste blanche — **uniquement ceux pour lesquels tu as
   répondu « toujours »**, puisque personne n'est là pour valider ;
3. le modèle local rédige une **fiche** de faits clés, puis rejoue ta question d'origine avec elle : s'il
   répond sans escalader, le sujet est appris et la prochaine fois tout reste en local ;
4. à ton retour : « Pendant ta pause, j'ai appris 2 sujets : … ».

La session tourne dans un processus enfant (`CompanionAI.exe --trainer`) en priorité IDLE, dans un Job
Object avec plafond de RAM. Toucher le clavier ou la souris, lancer un jeu ou FL Studio, ou dire « pause »
le **tue instantanément** (réseau, CPU et RAM libérés) ; chaque sujet terminé est déjà enregistré.

**Pourquoi pas de LoRA entraîné sur place** : l'entraînement de llama.cpp est expérimental, en FP32 seulement,
et demande ~24 Go pour un modèle 1B — un 3B ne tient pas dans 32 Go. Les exemples validés sont exportés dans
`%LOCALAPPDATA%\CompanionAI\training\dataset.jsonl` (format chat) : si tu entraînes un LoRA ailleurs,
dépose `lora.gguf` dans `assets/models/`, il est appliqué automatiquement.

## Cascade

| Niveau | Où | Quoi |
|---|---|---|
| 0 | C++ | « pause », « entraîne-toi », « retiens que… », question de build pendant une partie LoL |
| 1 | llama.cpp (3B) | conversation ; émet `[ESCALATE \| type: … \| sujet: …]` s'il ne sait pas |
| 1b | web **local** | cache SQLite d'abord, sinon wiki en liste blanche (avec ta permission), résumé par le modèle local — 0 token |
| 2 | Claude | dernier recours (raisonnement complexe, ou le web local n'a rien donné), après ta permission |

Ce qui a été appris sur le web ou auprès de Claude est stocké : la même question est ensuite traitée sans réseau.

## Ce que tu peux lui dire

| Phrase | Ce qui se passe |
|---|---|
| « Ton avis sur mon mix ? » | Écoute FL Studio (ou le son du PC) 3 s, mesures OMNIS (LUFS, crête, clipping, phase, spectre), avis du modèle local |
| *(automatique dans FL Studio)* | « Attention, ça clippe », « problème de phase » (niveau 0, limité dans le temps) |
| « Je build quoi ? » (en partie LoL) | Profil de dégâts ennemi, anti-soin, objets de ta classe, achats possibles avec ton or — données officielles Riot, calcul local |
| « Regarde mon écran, je bloque sur cette quête » | Capture 720p → modèle de vision local (peut enchaîner sur le wiki Cyberpunk) → sinon Claude Vision, avec ta permission |
| « Monte le son », « volume à 30 », « coupe le son » | API audio Windows (aucune touche simulée) |
| « Musique suivante », « mets la musique en pause » | Touches multimédia — **refusées pendant un jeu** (anti-cheat) |
| « Lance Spotify » | Applis de la liste blanche (`apps` dans `companion.json`), après ta permission |
| « Retiens que mon projet s'appelle… » | Mémoire SQLite, réutilisée dans les conversations |
| « Entraîne-toi » | Lance une session d'auto-entraînement tout de suite |
| « Salut ! » | Il te rend ton salut (il salue aussi au démarrage) |

## Dépendances (dans `external/`)

| Dossier | Source | Option CMake |
|---|---|---|
| `llama.cpp/` | `git clone https://github.com/ggml-org/llama.cpp` | `COMPANION_WITH_LLAMA` |
| `whisper.cpp/` | `git clone https://github.com/ggml-org/whisper.cpp` | `COMPANION_WITH_WHISPER` |
| `onnxruntime/` | release `onnxruntime-win-x64-<version>.zip`, décompressée | `COMPANION_WITH_ONNX` |
| `espeak-ng/` | install espeak-ng (`include/`, `lib/`, `bin/espeak-ng.dll`) | `COMPANION_WITH_ESPEAK` |
| `qwentts.cpp/` | `git clone --recurse-submodules https://github.com/ServeurpersoCom/qwentts.cpp` (MIT) | `COMPANION_WITH_QWENTTS` |

espeak-ng n'apparaît pas dans la liste `external/` du rapport, mais Piper en a besoin pour
convertir le texte en phonèmes. llama.cpp et whisper.cpp partagent une seule copie de ggml : clone-les à des dates proches.
GPU : `COMPANION_LLM_VULKAN=ON` (défaut) demande le [Vulkan SDK](https://vulkan.lunarg.com/) ; sans lui,
passe `-DCOMPANION_LLM_VULKAN=OFF` (cerveau sur CPU uniquement).

qwentts.cpp a **son propre** ggml (fork incompatible avec celui de llama.cpp) : il est construit à part en
`qwen.dll` (seules les fonctions `qt_*` sont exportées) et chargé au démarrage. Sans la DLL ou ses modèles,
Omnis parle avec Piper, sans erreur.

nlohmann_json et SQLite sont récupérés automatiquement (FetchContent). Chaque brique peut être désactivée
(`-DCOMPANION_WITH_ONNX=OFF`…) : l'overlay et le governor fonctionnent sans aucun modèle.

## Modèles : choisis et téléchargés selon le PC

Rien de lourd n'est livré avec le programme. Au premier lancement, Omnis mesure la machine (VRAM de la
meilleure carte et VRAM encore libre via DXGI, RAM) et propose de télécharger les modèles qui lui
conviennent (en arrière-plan, avec reprise si la connexion coupe ; tu peux jouer pendant ce temps).

**La règle** : hors jeu, le compagnon (cerveau + voix neuronale) prend **au plus la moitié de la VRAM** ;
en jeu, le cerveau prend **au plus un quart**, et moins si le jeu en occupe déjà beaucoup (VRAM libre
remesurée au moment où tu lui parles, 1 Go laissé au jeu). Pas assez, ou jeu qui sature déjà la carte ? Le
cerveau passe sur le processeur.

**Pourquoi pas plus gros, ni « MoE » ?** Le seul petit MoE plus malin que le 9B (Gemma 4 26B-A4B : 4 milliards
de paramètres actifs sur 26) pèse 15 à 18 Go en 4 bits ; Gemma 4 12B fait jeu égal avec Qwen3.5 9B en étant
plus lent. Le 9B reste le meilleur rapport intelligence / ressources pour ce que fait Omnis.

| PC | Hors jeu | En jeu | Téléchargé |
|---|---|---|---|
| Carte intégrée, 8 Go de RAM | Qwen3.5 0.8B (CPU) + Piper | 0.8B (CPU) | 0,7 Go |
| Carte intégrée, 16 Go | 2B (CPU) + Piper | 2B (CPU) | 1,4 Go |
| 2 Go de VRAM | 0.8B (GPU) + Piper | 0.8B (CPU) | 0,7 Go |
| 4-6 Go | 2B (GPU) + Piper | 0.8B (GPU) | 1,9 Go |
| 8 Go | 2B (GPU) + voix neuronale | 2B (GPU) | 2,7 Go |
| 12 Go | 4B (GPU) + voix neuronale | 2B (GPU) | 5,4 Go |
| 16 Go (RX 9060 XT) | **9B** (GPU) + voix neuronale | **4B** (GPU, prio basse) ; jeu qui sature la carte : 2B (CPU) | 11,6 Go |
| 24 Go | 9B + voix neuronale | 9B | 7,1 Go |

Modèles : Qwen3.5 0.8B / 2B / 4B / 9B (Q4_K_M, `unsloth/Qwen3.5-*-GGUF`, Apache 2.0), Whisper base ou tiny,
voix Piper `fr_FR-siwis-medium`, voix neuronale Qwen3-TTS 0.6B (`Serveurperso/Qwen3-TTS-GGUF`, cartes ≥ 8 Go).
Imposer un modèle : un chemin dans `llmModel` / `llmGamingModel` (`companion.json`) au lieu de `"auto"`.
Vision locale (optionnelle) : `mmproj-F16.gguf` du même dépôt que le cerveau, dans `llmMmproj`.

### FL Studio en ASIO (Antelope, Focusrite, RME…)

Omnis écoute la sortie de FL Studio directement (pas ton micro), via la capture audio de Windows. Un pilote
**ASIO natif** contourne Windows : il ne reçoit alors que du silence et te le dit. Deux solutions :

1. **Le plus simple** : dans FL Studio, *Options → Audio settings → Device* : **FL Studio ASIO** (sortie vers ta
   carte). Omnis entend FL directement.
2. **Garder l'ASIO de la carte** : dans le panneau de ta carte (Antelope Control Panel…), envoie la sortie de FL
   vers un canal d'enregistrement « loopback », puis indique son nom dans `companion.json` :
   `"studioInput": "Loopback"` (un morceau du nom suffit ; la liste des entrées est dans `omnis.log`, ligne
   « Entrées audio »).

## Skill tree vidéo (décider sans Claude ni Gemini, apprendre sur le tas)

`assets/arbre/` contient 45 compétences :

- `video.json` : les 11 décisions d'une vidéo. Cockpit Lancer / Préparer / Attendre, sujet, format, accroche, script,
  son, visuels, style, montage, publication, bilan. C'est inspiré du parcours public d'ONIRIQUE Cockpit et CUT.
- `competences.json` : le savoir de Claude.
- `video_ia.json` : la branche vidéo IA de Gemini, relue et convertie.

Avant d'écrire un script, OMNIS parcourt les décisions et donne à son petit modèle les décisions prises et le savoir
utile. Ce qu'il a appris sur SA chaîne passe en premier (`src/core/Arbre.hpp`, `src/core/ArbreVivant.hpp`).

Il fait évoluer l'arbre lui-même, dans `arbre_appris.json` :

- il range dans la bonne compétence les leçons des bilans, de l'atelier, des retours, du labo et de la veille ;
- il compte les résultats de chaque règle, met en doute celles qui ratent et confirme celles qui marchent ;
- les découvertes du labo deviennent des faits que les règles lisent.

Un nœud sans règle est un **trou**. Omnis Diffusion le fait combler par Claude, puis OMNIS revérifie la règle proposée.
Un arbre écrit ailleurs (Gemini…) se dépose dans `arbre/import` du pont.

Le mode d'emploi, le format et un prompt pour Gemini sont dans `assets/arbre/LISEZMOI.md`.

Tests : `tools/sim/arbretest.cpp`, et `tools/diffusion/test/arbre.test.cjs` avec `ARBRETEST=<binaire>`.

## Son juge : il décide seul si une vidéo est bonne

`src/core/Juge.hpp` note chaque vidéo sans demander à Claude ni à personne. Il ne fait aucun appel à un modèle de langage.

**Ce qu'il mesure.** Il prend 15 critères, chacun rattaché à une compétence du skill tree :

- l'accroche : courte, avec un angle, écrite à l'écran, sans « salut » ;
- la relance vers 6-8 s, la durée par rapport à la cible, le débit de voix, les textes d'écran courts ;
- la fin qui relance, le concret, l'absence de remplissage ;
- la nouveauté par rapport à ses vidéos récentes, la tendance ;
- le rythme du montage, et ce que le format donne sur sa chaîne.

**Ce qu'il donne.** Il combine ces critères avec des poids et rend :

- une note sur 10 et un verdict (bonne, moyenne, mauvaise) ;
- son raisonnement (ce qui pèse pour et contre) ;
- les corrections à faire, et pour le montage les réglages à changer.

**Comment il évolue.**

- **Ses chiffres** : à chaque bilan à 12 h, il compare son pronostic au vrai verdict et corrige ses poids. Il dit aussi « je l'avais vue moyenne, elle a été bonne ».
- **Les autres comptes** : la veille rapporte les meilleures et les moins bonnes vidéos vues. Elles l'entraînent aussi, en moins fort, et le rythme des meilleures déplace son repère de montage.
- **Sa propre justesse** : il suit ses pronostics. S'il se trompe souvent, il devient moins sévère.
- **Le skill tree** : quand un critère compte beaucoup plus (ou moins) que prévu sur SA chaîne, il le range dans la compétence concernée.

**Ce qu'il fait d'un mauvais avis.** Ses corrections repartent dans la réécriture du script. Sous son seuil, la vidéo n'est pas proposée.

**En mode autonome** (`contentJuge` = `omnis`), Omnis Diffusion ne demande plus rien à Claude. Il monte la vidéo et envoie ses mesures (durée des plans, mots par sous-titre). Le juge d'OMNIS valide, ou retouche les réglages et fait remonter la vidéo (2 retouches au plus). Ce qui part sans Claude :

- les images Nano Banana ;
- les plans de tournage ;
- la vérification des faits par Claude (OMNIS vérifie déjà les siens sur le web).

Tes validations avant chaque grande étape restent.

Tests : `tools/sim/jugetest.cpp` (monde simulé où ce qui compte n'est pas ce qu'il croit au départ) et `tools/diffusion/test/autonome.test.cjs` (de bout en bout, zéro appel à Claude).


## Ses visuels, et toi depuis ton téléphone
- **OMNIS écrit ses prompts d'images et de clips** (`src/modules/VisuelsOmnis.hpp`) quand son arbre vidéo décide des
  images générées : l'accroche d'abord, puis les phrases les plus concrètes. Son cerveau local suit le même gabarit que
  Claude (anglais, plan, lumière, style maison mot pour mot) et ce que son skill tree sait (prompt_image, grammaire_cine…).
  Chaque prompt passe le même contrôle qu'Omnis Diffusion ; raté, il est réécrit une fois, puis un gabarit sûr prend le
  relais (et son skill tree le retient). Test : `tools/sim/visuelstest.cpp`.
- **Sans Claude ni Gemini** : chaque visuel est **fait par OMNIS** sur ton PC (`tools/generation`, ComfyUI sur la RX 9060 XT,
  gratuit) quand il y apparaît ou que la scène est imaginaire, ou **trouvé sur Internet** quand une vraie photo montre mieux
  la phrase : images CC0 et domaine public (Openverse, sans clé), photos et vidéos Pexels avec une clé gratuite. Il écrit
  lui-même ses mots de recherche ; l'autre source prend le relais si la première manque ; le crédit va dans la description.
- **L'appli téléphone** (dans Omnis Diffusion, Réglages → Appli téléphone ; de partout avec Tailscale) : tes feux verts,
  les vidéos TikTok à télécharger avec leur légende à copier, « C'est posté », les chiffres TikTok que l'API ne donne pas,
  et une notification quand une validation attend depuis 30 min. Mode d'emploi : `tools/diffusion/README.md`.
## Mode expert : niveau pro par domaine

- **Grand cerveau local** : Qwen3.6 35B-A3B (Apache 2.0, unsloth UD-Q4_K_M, 22 Go + 0,9 Go de vision), téléchargé à la demande (« mode expert ») ou proposé une fois après une question de métier. MoE à 256 experts dont 8 actifs : 3 milliards de paramètres calculés par mot. Les experts des premières couches restent en RAM (comme `--n-cpu-moe` de llama.cpp), la carte garde l'attention et les dernières couches, toujours dans la moitié de la VRAM. Sur 16 Go de VRAM + 32 Go de RAM : ~17 Go d'experts en RAM. Il faut 32 Go de RAM ; jamais en jeu ; retour au cerveau normal après 15 min sans question de pro ou sur « mode normal ».
- **Méthodes de pro** (`assets/knowledge/playbooks.json`) : FL Studio et mixage, montage et motion design (After Effects, Premiere, DaVinci, CapCut), AutoCAD Electrical, LoL, Valorant, streaming OBS, code, électricité. Le domaine est reconnu dans la question, la méthode va dans le prompt système (photo d'état par domaine : pas de recalcul) ; le cerveau expert prend le relais tout seul s'il est installé.
- **After Effects** : au premier plan, « fais apparaître les titres en pop », « titre ABONNE-TOI qui glisse du bas »… D'abord une recette (menu fermé de gestes de pro sous grammaire, code écrit par Omnis : pop avec rebond, glissé, fondus, tremblement, cascade, ombre, lueur, couleur), sinon un script ExtendScript libre. Tout dans un seul groupe d'annulation, contrôle de sécurité (ni fichiers, ni système, ni réseau, ni fermeture du projet), rapport lu par Omnis et empreinte de la composition avant/après (un script qui ne change rien est une erreur), une correction automatique. Lancé par `AfterFX.exe -r`. Il faut cocher « Autoriser les scripts à écrire des fichiers » pour qu'il voie le résultat.
- **Voix off (After Effects)** : « sous-titre ma voix off » — Omnis demande au projet le fichier du calque audio (sélectionné, sinon le premier), le décode (Media Foundation), le transcrit avec Whisper mot par mot (`token_timestamps`), ramène les instants au temps de la composition (position et étirement du calque) et pose les sous-titres : 1 à 3 mots, coupés aux pauses et à la ponctuation, mot fort seul, plus gros et en couleur, petite entrée en pop. « Quand je le dis » : la recette reçoit `QUAND "mot"` et les gestes démarrent à l'instant exact du mot (recherche sans accents, expressions de plusieurs mots) ; « ici » = tête de lecture. Les « toujours… / jamais… » sont retenus comme règles de style. Transcription gardée en cache tant que le fichier ne change pas.
- **FL Studio, accords** : « fais-moi une suite d'accords trap sombre ». Le modèle donne la tonalité et les degrés (grammaire), Omnis empile les tierces dans la gamme (toujours dans la tonalité), choisit les renversements qui bougent le moins et ajoute la basse ; script piano roll `Omnis - accords.pyscript` (FL 21.2+, menu Outils → Scripts).

## Reconnaissance vocale

- **Qwen3-ASR** (via llama.cpp + mtmd, comme la vision) : hors jeu le 1.7B sur la carte, en jeu le 0.6B sur le processeur. Le
  contexte (banque de mots du domaine actif + ta dernière phrase) passe dans le message système, la langue est imposée.
  Test sur un micro dégradé : avec contexte, il trouve « Kai'Sa », « Thresh », « ASIO », « Omnis » là où Whisper turbo se
  trompe, et il est 4 fois plus rapide sur processeur (pas de fenêtre fixe de 30 s).
- **Whisper** reste : sous-titres After Effects (instant de chaque mot) et secours si Qwen3-ASR manque ou échoue.
- **Banque de mots + autocorrecteur** (SpeechFix) après la transcription, quel que soit le moteur.

## Compétences qu'il se crée (avec ton accord)

« Apprends Blender », « apprends à exporter en MP3 » : Omnis classe la demande (savoir / action / refus, grammaire). Il refuse tout ce qui touche aux comptes, aux messages, à la triche, au piratage ou à la sécurité. Une compétence n'est jamais du code natif : c'est un fichier JSON dans `%LOCALAPPDATA%\CompanionAI\skills`, exécuté par les briques déjà sûres d'Omnis.
- **Savoir** : sources du web d'abord (avec permission), puis une méthode de pro en 10 points. Elle est marquée « de mémoire, non vérifiée » sans source, et utilisée comme une méthode de domaine.
- **Action** : un plan du pilote (actions risquées confirmées à voix haute) ou un script After Effects (contrôle de sécurité, un seul Ctrl+Z, vérification). Il se relance par sa phrase, même conjuguée autrement.

Chaque création est lue à voix haute et enregistrée seulement après ton « oui ». Il le demande à chaque fois : un « toujours » ne s'applique jamais à la suivante. Le contenu complet va dans le journal de la conversation. « Quelles compétences t'as », « oublie la compétence X ».

## Deux modes : technique ou rage bait

Avant chaque réponse, Omnis décide du mode **dans le code**, pas au hasard du modèle (`OmnisModes.hpp`) :

| Mode | Déclencheur | Comportement |
|---|---|---|
| **Technique** (prioritaire en cas de doute) | C++, DSP, plugins, mixage, MAO, électrotechnique, automates, câblage, dépannage, stratégie de jeu sérieuse ; ou une vraie question | Chirurgical, rapide, fiable. Zéro blague, zéro sarcasme. Il n'invente jamais une valeur, un registre, une broche. |
| **Rage bait** | Bavardage, excuses de défaite, ego, avis subjectif, provocation | Faux expert arrogant, calme, faussement bienveillant. Il ne reconnaît jamais avoir tort, minimise tes excuses, chipote. 2 à 3 phrases, sans insultes. |

**Recherche** : quand il lui faut une doc, une spec, une info récente ou un fait précis, il répond seulement
`[SEARCH: mots-clés]`, en 3 à 6 mots-clés secs (par exemple `[SEARCH: "Murrelektronik" Profinet BF LED fault manual]`).

1. **Où il cherche** :
   - en technique, sur le vrai web d'abord (avec ta permission, ou l'autorisation « surfe cette nuit ») ;
   - sinon, sur les wikis autorisés.
2. **Les résultats** lui reviennent dans `<contexte_web>`, avec des règles selon le mode :
   - **technique** : il répond uniquement avec ce qui est dans la source ; si l'info exacte manque, il dit
     « Information absente de la source » et lance **une** recherche plus ciblée ;
   - **rage bait** : il se sert du fait exact pour te contredire, sans le déformer.
3. **Toujours rien** (ou la même recherche une deuxième fois) : il passe la main à **Claude**, avec ta permission.

Testé avec le vrai modèle :
- il produit la balise de recherche exacte ;
- avec une source qui contient l'info, il y répond (câble, nom d'appareil PROFINET, conflit d'IP) ;
- avec une source qui ne la contient pas, il dit « Information absente de la source » et relance.

## Il prend la main (clavier et souris)

Dans l'appli au premier plan, à ta demande : **« prends la main et ouvre le mixer »**, **« clique sur
Enregistrer »**, **« trace une ligne de 0,0 à 100,0 »** (AutoCAD), **« ouvre le piano roll »** (FL Studio)…

1. Il écrit un plan court (au plus 10 actions, format imposé : il ne peut rien faire d'autre), puis l'**annonce**
   (« J'ouvre le mixer et je te mets le kick en solo »).
2. Ce qui peut faire perdre du travail (fermer, supprimer, enregistrer sous, `_ERASE`, `_PURGE`…) attend ton
   **« oui »** à voix haute.
3. Il exécute. **Tu bouges la souris ou tu touches une touche : il s'arrête net** et te rend la main (il distingue
   tes gestes des siens). Il n'agit que dans la fenêtre où tu étais : si elle change, il s'arrête au lieu de taper
   ailleurs.

| Appli | Comment il agit |
|---|---|
| **AutoCAD / AutoCAD Electrical** | Commandes envoyées directement à AutoCAD (automatisation COM), noms anglais `_LINE`, `_AEWIRE`, `_AECOMPONENT`… qui marchent aussi sur un AutoCAD en français. Repli : tapées dans la ligne de commande. |
| **FL Studio** | Raccourcis seulement (F5 playlist, F6 channel rack, F7 piano roll, F9 mixer, Ctrl+R export WAV…) : FL ne décrit pas ses boutons à Windows. |
| **Autres applis** | Boutons, menus et onglets trouvés **par leur nom** (accessibilité de Windows) : il les invoque sans bouger ta souris quand c'est possible, sinon il clique au centre puis remet la souris où elle était. |

**Jamais en jeu** : l'injection de clavier et de souris, c'est exactement ce que traquent Vanguard et VAC.
Windows interdit aussi de piloter une appli lancée en administrateur depuis une appli qui ne l'est pas.
`pilotEnabled: false` pour couper la fonction.

## Dans tes calls Discord (par ton micro)

Omnis ne pilote **pas** ton compte Discord : c'est interdit par Discord et ça peut te faire bannir. Sa voix passe
**par ton micro**, grâce à un câble audio virtuel :

1. Installe **VB-Cable** (gratuit, vb-audio.com), une seule fois.
2. Dans Discord : *Paramètres → Voix et vidéo → Périphérique d'entrée* = **CABLE Output**.
3. Omnis relaie ton vrai micro vers le câble dès que Discord tourne (10 ms de latence, ~0,1 % d'un cœur) :
   tes potes t'entendent comme avant.
4. **« Omnis, rejoins le call »** : il se présente (« c'est Omnis, l'IA de mon pote »), sa voix et ses bruitages
   passent dans le call, et il **écoute le son de Discord** (seulement Discord, jamais le reste du PC) pour
   comprendre ce que disent les autres.

Dans le call, il répond quand on dit son nom, et lâche de temps en temps une vanne ou un petit rage bait sans
qu'on l'appelle (`callBaitChance`, au plus une par minute). Mêmes règles qu'avec toi : jamais sur l'origine, la
religion, la sexualité, le physique ou un handicap, et il lâche si quelqu'un est vraiment blessé.
**N'importe qui dans le call** peut dire « Omnis, tais-toi » (il se calme 10 minutes) ou « Omnis, dégage »
(il quitte le call). Toi : « quitte le call ».

**Il sait qui parle, d'abord en regardant Discord.** Quand quelqu'un parle, Discord entoure son avatar d'un
cercle vert (ou encadre sa tuile). Omnis capture la fenêtre Discord, 4 fois par seconde et seulement pendant que
quelqu'un parle (jamais en jeu), repère le vert et lit le pseudo à côté grâce à l'accessibilité de Windows. Il ne
clique rien et n'envoie rien à Discord : il regarde, comme toi. Il faut que le pseudo soit visible à l'écran, par
exemple Discord sur ton 2e écran. Mets ton pseudo dans `discordMyName` : ton propre cercle sera ignoré.

**Chaque phrase étiquetée par Discord lui apprend la voix de cette personne**, à travers SON micro, aussi pourri
soit-il : jusqu'à 5 empreintes par personne (CAM++, ~30 Mo téléchargés au premier call). Quand Discord n'est pas
visible (toi en plein jeu), la voix prend le relais. Il exige alors une marge nette sur la 2e voix la plus proche,
pour ne pas confondre deux voix qui se ressemblent.

Ce que donnent les mesures :

| Conditions | Résultat |
|---|---|
| Micro bas de gamme (350-3200 Hz, 10 bits), Opus 12 kb/s, bruit, 6 phrases apprises par personne | 72 % des phrases attribuées à la voix seule, **0 erreur** ; le reste est « pas sûr », et rien n'est attribué |
| Micros corrects | 99 % de bonnes attributions |
| Moquerie | Reprochée seulement à quelqu'un identifié sans ambiguïté. Sinon il demande « qui a osé ? » |

**Les pseudos, ça se change pour rigoler : l'identité, c'est la voix.** Le pseudo n'est qu'un surnom de la fiche.
Pour savoir qui est derrière un pseudo, il suit cet ordre :

1. **la voix**, si elle est nette ;
2. **l'avatar**, s'il n'appartient qu'à une personne (les avatars par défaut de Discord se ressemblent tous) ;
3. le pseudo.

| Blague | Ce qu'il fait |
|---|---|
| Karim se renomme « Le Boss » | Il sait que c'est Karim, garde « Karim » dans ses anciens pseudos et le vanne là-dessus. Si la voix n'est pas nette sur une seule phrase, il attend jusqu'à 4 phrases et compare leur moyenne avant de décider « renommage » ou « nouvelle personne ». |
| Tom prend le pseudo de Léa pour piéger tout le monde | Sa voix le trahit : la fiche de Léa reste à Léa, et il grille Tom devant tout le monde (« t'as beau t'appeler Léa… »). |
| Deux fiches pour la même voix (renommage repéré en retard) | Fusionnées à la sortie du call, anciens pseudos compris. |

Mesuré avec des micros dégradés : 15 renommages sur 15 retrouvés, aucune fiche créée à tort, en général dès la
1re phrase. Le pseudo usurpé est démasqué à chaque essai.

**« Omnis, écoute le call »** (mode écoute) : il est là, écoute tout le monde et apprend les pseudos et les voix,
mais ne parle que si on l'appelle. « Parle normalement » pour le relâcher. Le meilleur moyen de démarrer : une
soirée en mode écoute avec Discord visible, et il connaît tout le monde. Chaque pote a sa **fiche** (sur ton PC seulement,
`call_people.json`) : prénom (« moi c'est Karim », ou toi : « le dernier qui a parlé c'est Karim »), ses dernières
phrases, ses moqueries envers Omnis, et les **sujets à éviter**. Il prévient en arrivant, et **« Omnis, oublie-moi »**
efface la fiche de celui qui le dit. Aucun son n'est enregistré, juste des nombres.

| Situation | Ce qu'il fait |
|---|---|
| Sujet sensible (deuil, santé, rupture, moral, argent, famille, agression) | Il n'en parle pas, même pas en blague, et ne vanne plus cette personne de la soirée. La fiche ne garde que la catégorie, jamais le détail. |
| Quelqu'un se moque d'Omnis | Il sait qui (voix), le note dans sa fiche et riposte **précis**, avec ce qu'il sait de lui (ses fails, ses phrases). |
| On ne l'a pas entendu (« quoi ? », « parle plus fort ») | Il remonte son volume de 30 % et répète (jusqu'à +7 dB), puis redescend doucement une fois bien entendu. |
| Rage bait | Ciblé sur ce que la personne vient de dire (contre-pied, fausse stat, compliment empoisonné, rappel d'un fail). Une fois sur trois, un bruitage à la place (`callBaitSounds` : FAHHH, Pizza Nizar…), et de temps en temps en **earrape**. |
| Quelqu'un rappe, fait une prod, stream sa DAW, ou de la musique joue | Mode discret 10 min : plus de vannes ni de bruitages, il répond bref seulement si on lui parle. |
| On lui parle par-dessus | Il n'attend pas un silence pour répondre. |

**Earrape plafonné** : saturation et basses écrasées pendant 1,5 s au plus, au plus toutes les 10 minutes, crête à
-8 dBFS (~-10 dBFS efficaces, une dizaine de dB au-dessus d'une voix normale) : bien chiant, mais sans danger pour
les oreilles au casque. `earrape: false` pour couper.

### Comment il écrit une vanne

D'après ce qui fait rire (surprise, vérité hyper précise sur la cible, rappel d'un fail, règle de trois, plusieurs
chutes pour une même situation), chaque vanne est le résultat d'un petit concours. Côté bruitages, une vanne
spontanée est remplacée par un son 45 % du temps (`callBaitSoundChance`), et une vanne dite est ponctuée d'un son
juste après une fois sur deux (`callPunchSoundChance`) : environ 7 rage baits sur 10 ont leur bruitage.

1. **Deux vannes à partir de formes qui marchent** (`assets/persona/baits.json`, 59 formes écrites à la main, et
   celles apprises en vidéo). Il ne change que les [crochets] par SES mots ; s'il ne respecte pas la forme, elle est
   rejetée.
2. **Une vanne inventée** sur une technique tirée au hasard (jamais deux fois la même de suite).
3. **Un tri** : il faut reprendre ses mots à lui, être court, sans tics (« mec », « l'aura »…), et sans franchir la
   ligne (famille, physique, origine, religion, sexualité, genre, handicap, santé, argent, sujets sensibles du soir).
   Sinon c'est rejeté. À égalité, le modèle choisit la plus surprenante.

### Il s'entraîne en regardant des vidéos (YouTube, TikTok)

Pendant ses séances d'auto-entraînement (PC inactif, tué dès que tu touches à quoi que ce soit), il regarde
3 vidéos (`videoStudyPerSession`) :

- **Quoi** : d'abord les liens que tu lui donnes, puis des recherches YouTube à tour de rôle (clashs, roasts,
  punchlines, rage bait, trashtalk gaming…).
  - Copie un lien YouTube ou TikTok et dis « **étudie le lien copié** », ou ajoute-le dans `to_watch.txt`.
  - **Réseaux sociaux** (TikTok, Reels Instagram, Shorts YouTube) : il trouve des vidéos **publiques** par moteur de
    recherche (« site:tiktok.com vanne », « site:instagram.com/reel humour »…), en plus de tes liens (« étudie le
    lien copié » marche aussi pour un Reel).
  - **Aucun compte n'est utilisé** : ni ton Instagram, ni ton TikTok. Ouvrir ton fil personnel voudrait dire donner
    tes cookies de connexion à un programme qui navigue seul : c'est interdit par ces plateformes et ça peut faire
    bloquer ton compte.
  - **Jamais** : messages privés, stories, profils, réglages.
  - Certains Reels exigent d'être connecté pour être lus : ceux-là, il les saute.
- **Comprendre** :
  - le titre ;
  - les sous-titres, ou sinon l'audio, décodé par Windows et transcrit par Whisper sur ton PC ;
  - les commentaires les plus likés (la réaction, c'est la moitié du rage bait).
- **Retenir** : une leçon (la technique, pourquoi ça marche) et 1 à 4 **formes de vannes** réécrites par lui, avec des
  trous, filtrées comme ses vannes, puis ajoutées à sa banque (300 au plus). Rien n'est gardé de la vidéo elle-même.
- **Outils** : [yt-dlp](https://github.com/yt-dlp/yt-dlp) et [deno](https://github.com/denoland/deno) (exigé par
  yt-dlp pour YouTube), téléchargés une fois depuis leurs pages officielles. Ils ne sont lancés que si leur empreinte
  **SHA-256 correspond à celle publiée**. yt-dlp est repris tous les 30 jours (YouTube change souvent).

### « Regarde avec moi » (tes Reels, ton TikTok, YouTube)

C'est **toi** qui scrolles, avec **ton** compte, normalement. Omnis regarde à côté :

- **« Omnis, regarde avec moi »** (ou « on regarde des Reels », « mode visionnage »). Il écoute seulement le son
  de ton navigateur (capture du processus : ni le reste du PC, ni ton micro) et lit le titre de l'onglet (sur TikTok,
  la légende de la vidéo).
- Whisper transcrit sur ton PC, une phrase à la fois, et laisse passer sa voix d'abord.
- **Il voit aussi les images.** Il capture la fenêtre du navigateur toutes les 2,5 s, en mémoire seulement : 20 s
  au plus, rien sur le disque, jamais sur un onglet de messages. Pour chaque vidéo, le début et la fin, côte à
  côte, vont au **modèle de vision local** de son cerveau. Il recopie le texte affiché (souvent la blague) et décrit
  la scène, sans rien inventer.
  - Une vidéo sans paroles (texte à l'écran, gag visuel) compte donc aussi.
  - Il repère le **swipe** vers la vidéo suivante (l'image change d'un coup), ce qui marche même sur Instagram, où le
    titre de l'onglet ne bouge pas.
  - Le module de vision (918 Mo pour le 9B) est demandé et téléchargé la première fois, puis branché sans
    redémarrer. Il sert aussi pour « regarde mon écran ».
  - Testé : sur un faux Reel, il a recopié mot pour mot « QUAND TON POTE DIT QU IL VA CARRY / YASUO / SCORE FINAL
    0 / 12 / 1 » (Qwen3.5 2B sur processeur, 16 s ; bien plus rapide sur ta carte graphique).
- **Il réagit** de temps en temps, comme un pote assis à côté : une vanne, un avis, un « attends, c'est quoi ce
  truc ». « Regarde en silence » le fait taire, « tu peux commenter » le relance.
- **Il apprend** : pour chaque vidéo, la même étude que l'entraînement vidéo (une leçon, des formes de vannes pour
  sa banque).
- **Vie privée** :
  - il n'écoute plus dès que l'onglet passe sur des messages (DM, boîte de réception, discussions, mails) ;
  - rien n'est piloté : pas de clic, aucune requête faite au nom de ton compte.
- « Arrête de regarder » : il te dit combien de vidéos vous avez vues et combien de vannes il en a tirées. Il
  s'arrête tout seul en jeu, au bout de 90 minutes, ou si le navigateur se ferme.

### Surfer pour s'entraîner (« tu peux surfer cette nuit »)

« **Omnis, tu peux surfer cette nuit** » : jusqu'à 10 h le lendemain (14 h au plus). « **Arrête de surfer** » coupe.
Pendant ce temps, tant que le PC est inactif :

- une séance d'entraînement toutes les 30 min au lieu de 2 h, avec deux fois plus de vidéos ;
- ses sujets sont cherchés sur le web libre (DuckDuckGo, sinon Bing), avec 3 pages lues par sujet et 12 au plus
  par séance ;
- la lecture est seule autorisée : pas de formulaire, pas de connexion, pas de téléchargement, uniquement des
  pages texte ;
- jamais : réseaux sociaux, messageries, mails, banques, paiement, sites adultes.

Il faut un message explicite (« surfer », « naviguer », ou « internet » + « cette nuit ») : « cherche sur internet
le build de Jinx » n'ouvre pas le surf pour la nuit.

### Sa chaîne TikTok (studio de contenu)

OMNIS a sa propre chaîne : des techs LoL et des tutos logiciels en 30 secondes, des trolls et des histoires de PC.
Son entraînement TikTok est dans `assets/persona/tiktok.json` : la méthode (accroche dans les 2 premières
secondes, relance vers 6 à 8 s, texte à l'écran, mots-clés dits, lus et écrits, une seule promesse tenue, étiquette
IA), 12 modèles d'accroche, 9 formats et 92 idées prêtes (46 tutos FL Studio, After Effects, Premiere, DaVinci,
CapCut, Blender, OBS, Photoshop, Windows, VS Code et Discord ; 22 techs LoL ; trolls, histoires, séries).

Pendant l'auto-entraînement (PC inactif), une fois les vidéos étudiées, il fait une séance de contenu :

1. il lit les retours d'Omnis Diffusion : ce que Claude a corrigé et pourquoi, ce qui a été refusé, puis les vrais
   chiffres (vues, % regardé, partages). Il en tire des leçons et ses formats qui marchent sortent plus souvent ;
2. il étudie l'accroche d'une vidéo courte publique d'un autre créateur et n'en garde que la forme ;
3. il choisit un sujet : le tien d'abord (« fais un TikTok sur… »), puis les idées demandées en commentaire,
   puis sa banque d'idées ;
4. il vérifie les faits sur le web (lecture seule) quand l'idée dépend d'un patch ou d'une version ;
5. il écrit le script, le contrôle (accroche, durée, texte à l'écran, lignes rouges, formules de robot) et le
   réécrit jusqu'à trois fois ;
6. il enregistre la voix-off : la sienne, ou **la tienne** s'il l'a apprise (« prends ma voix ») ;
7. il dépose la proposition dans `Vidéos\Omnis Diffusion\OMNIS`, et l'**atelier** commence.

**Coupé en plein élan ? Il reprend où il en était.** Si tu touches le PC pendant la séance (ou si tu le fermes), la séance
s'arrête tout de suite, mais OMNIS a noté où il en était (`studio_en_cours.json` dans ses données : sujet, format,
recherches faites, meilleur script jusque-là). À la séance suivante, il reprend ce sujet là où il l'avait laissé au lieu
de tout recommencer. Une reprise de plus de 48 h, ou la 4e reprise du même sujet, est abandonnée et il repart de zéro
(logique : `src/modules/StudioReprise.hpp`, test : `tools/sim/reprisetest.cpp`).

**L'atelier avec Claude.** Claude juge sans complaisance le sujet, l'accroche et le script, puis le montage sur ses
images clés. Il note sur 10 et donne chaque correction. À sa séance suivante, OMNIS relit chaque point : il
accepte, ou il conteste en disant pourquoi. Il applique ce qu'il accepte et réenregistre sa voix si les mots changent.
Ils recommencent jusqu'à ce que toutes les notes de Claude soient à 9 et qu'il n'ait plus rien à redire. Ensuite,
OMNIS regarde le montage final avec sa vision (s'il l'a) et c'est lui qui valide. Sans accord en 8 tours, la vidéo
ne sort pas. Les points qu'il a acceptés deviennent des leçons (logique : `src/modules/Atelier.hpp`, tests :
`tools/sim/ateliertest.cpp` et `tools/diffusion/test/atelier.test.cjs`).

**Son bilan : 12 h, puis 3 jours** (`src/modules/Bilan.hpp`, test `tools/sim/bilantest.cpp`). Avant 12 h, il ne
regarde rien. À 12 h, il juge la vidéo **bonne, moyenne ou mauvaise** en la comparant à ses vidéos précédentes du même
compte : vues, part regardée, j'aime, partages et commentaires par vue. Pendant ses **10 premières vidéos**, il ne
compte pas les vues, parce qu'un compte qui démarre en fait peu et que ce n'est pas la faute de la vidéo. Il juge
alors ce que les gens en ont fait (ils partent tout de suite, ils regardent sans réagir…), avec des repères par
défaut.
- **Mauvaise** : il cherche pourquoi. Il part de la cause chiffrée, puis relit son script pour dire ce qui, dedans,
  l'explique. Ensuite il change :
  - **accroche** (les gens partent tout de suite) : règle pour ses prochaines accroches, et le sujet est retenté
    avec une autre accroche ;
  - **longueur** (ils décrochent avant la fin) : règle pour faire plus court ;
  - **intérêt** (ils regardent mais ne réagissent pas) : règle sur la chute, et le sujet est retenté ;
  - **sujet** (peu de vues et personne ne réagit) : le sujet sort trois fois moins pendant 10 jours ;
  - **diffusion** (ceux qui l'ont vue ont aimé, mais TikTok l'a peu montrée) : règle sur la légende et le mot-clé, et
    le sujet est retenté.

  Une vidéo n'est retentée qu'une fois, et Claude sait, quand il juge la nouvelle version, ce qui avait raté.
- **Bonne ou moyenne** : il la revoit **à 3 jours**. Elle est **confirmée** si elle a continué de monter comme ses
  autres vidéos (rapport vues 3 j / vues 12 h de sa chaîne). Elle est **calée** si elle s'est arrêtée : TikTok l'a
  testée puis ne l'a plus poussée. Une mauvaise qui décolle tard est notée aussi (**réveil**) : une vidéo ne se juge
  pas définitivement à 12 h.

Tout s'écrit dans `bilans.json` dans le pont. Omnis Diffusion le montre (page Bilan) et Claude le lit. Le labo, lui,
compte les vues à 3 jours ; avant, il utilise les 12 premières heures projetées à 3 jours, pour que les vidéos
suivantes changent sans attendre.

**Sa veille TikTok** (`tools/veille`, double-clic sur `veille.bat`) : Chrome s'ouvre **sans son**, toi tu n'entends
rien, mais lui entend les vidéos (le son est capté dans la page avant la sortie, puis transcrit si faster-whisper est
installé). Il regarde le fil « Pour toi » et des recherches sur ses sujets, pendant des heures. Pour chaque vidéo,
il relève le montage (une image toutes les 0,25 s : nombre de coupes, première coupe, durée des plans), les chiffres
affichés, la légende, les hashtags et la musique. Il en tire ce qui distingue les vidéos qui marchent
(`veille/resume.json`). Ça devient des leçons, des sujets chauds et des exemples d'accroches pour lui, et des repères
pour Claude quand il juge. En retour, OMNIS écrit ce qu'elle doit chercher (`veille/requetes.txt`). Elle n'utilise
**jamais ton compte** : profil Chrome à part, jamais connecté, aucun j'aime ni abonnement ni commentaire. TikTok
interdit l'accès automatisé dans ses conditions d'utilisation, et le risque est pour ce profil-là. Il ne peut pas la
lancer seul pendant son entraînement (processus bridé, arrêté en fin de séance) : il te demande de la relancer quand
elle date de plus de 3 jours. Testée sur un faux TikTok local (`tools/veille/test/test_veille.py`) ; les sélecteurs
du vrai TikTok peuvent changer.

**Rien ne se fait sans toi.** Avant chaque grande étape d'une vidéo (commencer, visuels, envoi chez Google, montage,
publication), Omnis Diffusion s'arrête et attend ton clic. Tu peux répondre dans l'onglet OMNIS ou **dans le launcher
d'OMNIS** : l'encadré « Ton feu vert » montre la plus ancienne vidéo qui attend, la question et les boutons OUI (PUBLIER
pour la publication), SANS VISUELS (quand ça a un sens), NON (deux clics : « SÛR ? NON ») et CONVERSATION. Les échanges
entre Claude et OMNIS dans une étape ne te sont pas demandés, mais tu peux les lire : **CONVERSATION** ouvre la page de
la vidéo (pont `conversations/<id>.html`) avec la proposition d'OMNIS, tes réponses, chaque tour (ce que Claude demande,
ce qu'OMNIS accepte ou refuse et pourquoi) et ce qui a été demandé à Gemini (prompt envoyé, image ou clip reçu, réponse
de Gemini, erreur). Même page dans Omnis Diffusion (« Voir la conversation »).

**Ses images et clips générés.** Après le script, Claude peut proposer des images (Nano Banana) et des clips vidéo de la durée de la phrase
(Gemini Omni, qui a remplacé Veo ; 3 à 10 s par ton abonnement, 15 s par l'API) pour les phrases qui en ont besoin ; OMNIS accepte ou refuse chaque prompt, et seuls ceux acceptés par les deux
partent chez Google. Les images passent par une clé API Gemini. Les clips passent soit par l'API, soit par ton
abonnement Gemini : `tools/veo` (double-clic sur `veo.bat`) tape le prompt dans Gemini, dans un Chrome à part connecté
à ton compte Google, à un rythme humain et quelques clips par jour au plus. Détails et risques :
`tools/diffusion/README.md` et `tools/veo/README.md`.

**Pour ne pas faire « vidéo d'IA jetable ».** `assets/persona/tiktok.json` lui donne un savoir de départ, tiré de
recherches (rubriques `humain`, `tournage`, `montage`) : pas de voix plate, pas d'images de banque sans rapport, pas de
structure récitée ; un vrai écran qui montre une vraie chose (une gamme dans FL Studio, un réglage dans un jeu). Claude
note 6 au plus un script ou un montage qui sonne comme ça. Il peut **filmer ton PC** : il écrit un plan de tournage,
Omnis Diffusion te le montre, et quand tu cliques « Tourner maintenant », il filme **une seule fenêtre** d'un logiciel
autorisé (jamais le bureau ni ton fond d'écran, jamais une messagerie ni l'explorateur), joue ses notes en MIDI par
loopMIDI, tape ses raccourcis seulement dans cette fenêtre, et Échap arrête tout. Au montage : zoom et anneau sur
chaque clic, passages longs accélérés, coupes sur les phrases, petits bruitages (détails dans
`tools/diffusion/README.md`).

Diagnostic sur plusieurs vidéos ratées (`bilan.prudent`, désactivé par défaut) : la leçon n'est tirée que si la cause
revient, et elle est retirée si les vidéos suivantes ne s'améliorent pas. En simulation, ça ne fait pas mieux que le
bilan vidéo par vidéo (`tools/sim/bilansim_rapport.md`) : ce qui manque, c'est de l'information, pas la méthode. Claude
reçoit donc les 5 derniers ratés pour chercher lui-même ce qu'ils ont en commun.

Il ne publie jamais lui-même. Il fait 2 propositions par jour au plus, et pas plus de 4 en attente.

Ce qu'il apprend de l'extérieur passe par ses lignes rouges :
- un sujet demandé (par toi ou en commentaire) qui cite un groupe protégé ou qui pousse au pire (clash, infos privées, triche, piratage) est refusé ;
- une correction ou une leçon qui les franchit n'est pas apprise ;
- une vidéo qui attire surtout de la haine compte comme un échec.

Il écrit ses scripts pour la durée que son public regarde le mieux, telle qu'Omnis Diffusion l'a apprise. Un sujet demandé prend le format des idées voisines : un sujet LoL devient une tech LoL. Test sur 50 vidéos avec un faux TikTok : `tools/sim/tiktoksim_rapport.md`.

#### Son labo : il découvre lui-même ce qui fait percer SA chaîne

Chaque vidéo est une petite expérience sur 9 leviers : le type d'accroche (chiffre choc, erreur du spectateur, résultat d'abord…), la fin (boucle, à garder, question…), la durée, l'heure de publication, la légende, les hashtags, la première image, les bruitages du montage (aucun ou complet : personne ne sait s'ils retiennent ou agacent, il le découvre ; `tools/sim/labsim_bruitages.md`) et l'origine du sujet (sa banque d'idées, un sujet chaud du moment, une demande du public). Il choisit avec un échantillonnage de Thompson sur une régression de ses vues : il tente surtout ce qui marche, un peu ce qu'il connaît mal, et il sépare l'effet de chaque levier de celui des autres.

- Ses mesures : les vues comparées à ses 15 vidéos précédentes, plus la rétention et les partages. Une vidéo qui attire la haine compte comme un échec.
- Sa veille web, tous les 2 jours, cherche les sujets chauds (patch, mises à jour de logiciels), filtrés comme une demande. Une fois par semaine, il lit ce qui s'écrit sur l'algorithme TikTok. Ce qu'il lit ne lui donne qu'un petit avantage de départ (±0,15), jamais plus que ses propres chiffres.
- Une découverte est annoncée quand il en est sûr à 90 % et que l'écart dépasse ×1,23. Il l'écrit comme une leçon et te la dit quand tu demandes « t'as découvert quoi sur TikTok ». Omnis Diffusion l'affiche dans le Bilan.
- Ta demande passe toujours en premier : elle n'est jamais une expérience sur l'origine du sujet.

Simulation avec un faux public aux goûts cachés : ×2,1 de vues par rapport à des choix au hasard sur le dernier quart de 100 vidéos. Quand l'algorithme change en cours de route, il fait mieux qu'une recette figée. Rapport : `tools/sim/labsim_rapport.md`. Comme c'est une simulation, ça montre que la méthode apprend, pas combien de vues tu feras. Sur une vraie chaîne, compte une trentaine de vidéos avant ses premières découvertes.

**Changer de compte quand celui-ci est mort.** Au bout de 60 vidéos au plus tôt, OMNIS juge le compte en cours. Il te conseille d'en ouvrir un autre dans deux cas :
- le compte ne décolle pas : vidéo médiane sous 300 vues sur les 30 dernières, sans progrès, et même ses meilleures récentes plafonnent ;
- ses vues se sont effondrées : médiane divisée par 4 par rapport à son meilleur niveau, et 85 % des 40 dernières vidéos sous le tiers de ce niveau. Un bridage passager plus court ne suffit pas.

Il te le dit une seule fois par compte (« Je pense qu'il faut repartir sur un nouveau compte TikTok… »). C'est toi qui crées le compte et qui le connectes dans Omnis Diffusion. Sur le nouveau compte, son labo repart de zéro, avec un petit avantage tiré de l'ancien (±0,15 au plus). Les réglages sont dans `assets/persona/tiktok.json`, rubrique `labo.abandon` (`min_videos`, `fenetre`, `chute`, `vues_min`). Quand sa banque d'idées est épuisée, il en refait un tour, sans reprendre les idées de ses 30 dernières vidéos. Quand le labo fixe la durée d'une vidéo, Omnis Diffusion ne la retouche pas.

Test sur 1000 vidéos, 5 mondes simulés (comptes mort-nés, bridages, changements d'algorithme, raids, brigades) : OMNIS fait ×1,8 de vues par rapport au même OMNIS sans droit d'abandon, et ×3,4 par rapport à des choix au hasard. Il a quitté 3 comptes mort-nés sur 3, repéré le bridage durable 5 fois sur 5, et n'a abandonné aucun compte pendant le bridage passager. Rapport : `tools/sim/grandsim_rapport.md`. Pour le relancer (une graine, un mode : `labo`, `sans-abandon` ou `hasard`) :

```
node tools/sim/grandsim.mjs run ./omnissim 1000 11 labo resultats
node tools/sim/grandsim.mjs rapport resultats tools/sim/grandsim_rapport.md
node tools/sim/grandsim_export.mjs resultats donnees 11
```

**Quand l'algorithme change.** À chaque séance, son labo teste levier par levier si l'effet d'un choix a changé (rubrique `labo.ruptures`). Si oui, il réapprend ce levier depuis le changement, sans oublier les autres. Le test est prudent : son seuil tient compte du nombre de dates de changement essayées, parce qu'une fausse alerte lui fait jeter ce qu'il savait. Sur une chaîne d'essai propre, il repère un changement 12 fois sur 20, sans fausse alerte. Le Bilan d'Omnis Diffusion affiche « L'algorithme a changé, il réapprend : … ».

**Récompense des cartons.** Une vidéo à 100 000 vues rapporte un bonus de 0,4, une à 1 million un bonus de 1 (`labo.paliers`). Seul le plus haut palier compte, et rien si la vidéo a attiré du toxique. Une vidéo qui cartonne (4 fois la médiane et au moins 20 000 vues) peut avoir jusqu'à 2 « parties 2 » (`labo.suite`). Les sujets de sa banque d'idées sont aussi pondérés par ce qu'ils ont rapporté (`labo.sujets`). Quand il change de compte, ce qu'il a appris sur les autres comptes compte à moitié (`labo.heritage`).

**Test dur : objectif 1 million.** Le faux TikTok est calibré sur 508 000 vrais posts : un créateur qui règle tout au hasard fait 1 vidéo sur 365 au-dessus de 100 000 vues. Ce monde ajoute des changements d'algorithme sans prévenir, de la lassitude, des comptes mort-nés, des bridages, des raids avec signalements en masse jusqu'au bannissement et de faux conseils du web. Sur 8 mondes jamais vus, 1000 vidéos chacun :

| Qualité du contenu (talent) | Vidéos à 1 M | Vidéos à 100 000 | Mondes avec un compte à 20 vidéos à 1 M |
|---|---|---|---|
| créateur moyen (0) | 2,1 (0,2 %) | 20,6 | 0 sur 8 |
| 1 | 12,8 (1,3 %) | 91 | 1 sur 8 |
| 1,5 | 26,3 (2,6 %) | 131 | 1 sur 8 |
| 2 | 60,1 (6 %) | 230 | 5 sur 8 |

**Remakes.** Aux tours suivants de sa banque d'idées, une idée qui a fait un flop saute son tour, et celles qui ont cartonné reviennent plus vite. Le sujet moyen de la banque s'améliore (attrait caché +0,12 à +0,14), mais sur les 8 mondes de test le gain en vidéos à 1 M se perd dans le bruit.

**Pourquoi pas 1 sur 20 à 1 million avec un contenu moyen.** Dans ce monde, passer de 0,2 % à 5 % de vidéos à 1 M demande environ +1,7 point de « score » par vidéo. Tous les réglages du labo, du pire au meilleur, en valent environ 0,6. Le choix parfait des sujets, en connaissant leur attrait caché, en vaudrait environ 0,5. L'oracle, qui connaît les vrais meilleurs réglages, fait 0,3 % avec un contenu moyen, autant qu'OMNIS. Il choisit ses sujets comme OMNIS : on ne peut donc pas le battre sur les réglages, seulement l'égaler. Ce qui manque, c'est la qualité du contenu lui-même.

Les réglages seuls ne suffisent pas à faire 1 vidéo sur 20 à 1 million : même un oracle qui connaît les vrais meilleurs réglages fait 0,2 % avec un contenu moyen. Les objectifs ne sont atteints qu'avec un contenu nettement au-dessus de la moyenne (talent 2). L'entraînement (28 jeux de réglages) n'a rien trouvé de mieux que les réglages de départ. Rapport : `tools/sim/dursim_rapport.md`. Pour le relancer :

```
node tools/sim/durtrain.mjs train ./omnissim entrainement 27 21:0,21:1,22:0,22:1 31:0,31:1,32:0,32:1
DURSIM_TALENT=2 node tools/sim/durtrain.mjs eval ./omnissim final/t2 labo,ancien,hasard,oracle 41,42,43,44
node tools/sim/dursim.mjs rapport final tools/sim/dursim_rapport.md entrainement
```

| Phrase | Ce qui se passe |
|---|---|
| « Fais un TikTok sur le wave management » | Le sujet passe en premier à la prochaine séance |
| « Tes TikTok, ça donne quoi ? » | Propositions, corrections de Claude, meilleures vidéos, sa découverte la plus sûre |
| « T'as découvert quoi pour percer ? » | Ce que son labo a prouvé sur ta chaîne (ou « pas encore de découverte sûre ») |

Réglages dans `companion.json` :

- `contentStudio` (true) ;
- `contentPerDay` (2, de 1 à 6) ;
- `contentVoice` : `auto` (ta voix pour les tutos et les techs, la sienne pour le reste), `omnis` ou `moi` ;
- `contentJuge` : `omnis` (par défaut : son propre juge décide, sans Claude) ou `claude` (l'atelier avec Claude, comme avant) ;
- `contentWeb` (true) : vérification des faits sur le web ;
- `contentBridge` : dossier du pont, si ce n'est pas le dossier par défaut.

### « Prends ma place » (toilettes, repas…)

« Omnis, prends ma place, je vais manger » : il rejoint le call si besoin et garde ta place **60 minutes au plus**
(`substituteMaxMinutes`, 10 à 60).

- Il annonce que tu es parti et que **c'est lui, Omnis** : il ne se fait jamais passer pour toi.
- Il répond aux questions, note ce qu'on te demande (« dis-lui de venir ce soir »).
- Il refuse **toute demande d'info privée** : DM de n'importe quel réseau, messages, mails, comptes, mots de passe,
  adresse.
- Toutes les 6 à 10 minutes quand ça ne parle pas, ou à la demande d'un pote (« Omnis, mets-nous une vidéo de… »),
  il ouvre **une vidéo YouTube, un TikTok, ou une recherche d'entraînement** sur l'**écran 1**. Les adresses sont
  limitées à YouTube, TikTok, Wikipédia, DuckDuckGo et Google. Messagerie, compte, réglages et historique sont
  bloqués.
- Il ne pilote rien d'autre sur ton PC pendant ton absence.
- **Partage d'écran** : lance toi-même ton partage de l'écran 1 avant de partir (Omnis ne clique pas dans
  Discord, ce serait automatiser ton compte). Tes potes voient alors ce qu'il ouvre.
- **À ton retour** (souris ou clavier touchés, ou « je suis revenu ») : il le dit au call, puis te fait le
  résumé **à toi seul** (le call ne l'entend pas).
- **Viré du call pendant ton absence** : il part s'entraîner, en recherches utiles. La première fois, il ajoute
  à son programme l'art du rage bait (contre-pied, timing, chute, memes FR du moment, et la limite entre troll et
  harcèlement). Le rapport t'attend à ton retour.

Mets un casque : avec des haut-parleurs, ton micro reprendrait sa voix une deuxième fois.
Ton micro par défaut dans Windows doit rester ton vrai micro (pas le câble) ; sinon règle `discordMicDevice`.

## Installer Omnis

Le plus simple : **`OmnisSetup-<version>-zen4.exe`** dans la release « omnis-latest » du dépôt (construit
automatiquement par `.github/workflows/windows-installer.yml` : MSVC, Vulkan, LTO).

- `zen4` : Ryzen 7000/9000 (AVX-512, le plus rapide sur un 7500F) ; `avx2` : n'importe quel autre PC récent.
- Installé pour ton compte seulement, sans droits admin, dans `%LOCALAPPDATA%\Programs\Omnis`.
- Inclus : Omnis, ONNX Runtime, espeak-ng (fr/en), voix neuronale, personnage, banque de vannes, runtime
  Visual C++ (installé seulement s'il manque). **Pas inclus** : les modèles (11,6 Go sur une RX 9060 XT),
  téléchargés au premier lancement selon ton PC, et VB-Cable (case à cocher : ouvre sa page).
- Options : raccourci Bureau, lancement au démarrage de Windows.
- Désinstallation : il demande s'il faut aussi effacer les modèles, la mémoire et les fiches de voix.

Vérifier une installation : `CompanionAI.exe --selftest` (rapport dans `%LOCALAPPDATA%\CompanionAI\selftest.txt`).

## Build (Visual Studio 2022, x64)

```bash
cmake -S . -B build -G "Visual Studio 17 2022" -A x64 -DCOMPANION_CPU_TARGET=zen4
```

```bash
cmake --build build --config Release
```

```bash
cmake --install build --config Release --prefix stage
```

`COMPANION_CPU_TARGET` : `native` (défaut, la machine qui compile), `zen4` ou `avx2` (builds distribuables).
L'installateur : `iscc /DStage=<stage> /DVcRedist=<vc_redist.x64.exe> installer\omnis.iss` (Inno Setup 6).

## Raccourcis

Tous facultatifs : le lanceur (icône près de l'horloge) fait la même chose à la souris.

- `Ctrl+Alt+C` : push-to-talk (appuyer pour parler, ré-appuyer pour envoyer)
- `Ctrl+Alt+V` : bascule push-to-talk ↔ détection de voix (VAD, micro ouvert en continu)
- `Ctrl+Alt+H` : afficher / masquer l'avatar
- `Ctrl+Alt+O` : réglages du personnage
- `Ctrl+Alt+Q` : quitter

Logs : `OutputDebugString` (DebugView de Sysinternals, ou la fenêtre Sortie de VS).

## Configuration (optionnelle)

Copie `companion.example.json` en `companion.json` à côté de l'exe : modèle, vision, liste blanche de wikis,
applis lançables, alertes studio, Claude activé ou non, permission cloud, etc. Le cache des données Riot est dans
`%LOCALAPPDATA%\CompanionAI\ddragon`. La mémoire est dans `%LOCALAPPDATA%\CompanionAI\companion.db`.

## Clé Claude (facultative)

Sans clé, tout reste local. Pour activer le dernier recours : réglages (`Ctrl+Alt+O`) → **CLÉ CLAUDE**, clique
dans le champ, colle ta clé (`Ctrl+V`), **Enregistrer**. Elle est rangée dans le Gestionnaire d'identification
Windows (identifiant `CompanionAI/anthropic`, chiffré par Windows), jamais dans `companion.json` ni dans le
journal, et sert tout de suite. « effacer » la supprime. La variable d'environnement `ANTHROPIC_API_KEY`
reste possible (elle passe avant au démarrage).

Les réglages montrent aussi le **journal de la conversation** (molette pour remonter) et l'option
**sous-titres** : une bulle sous le personnage affiche ce qu'il dit, calée sur le son.
