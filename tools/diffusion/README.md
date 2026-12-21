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

## Brancher TikTok (compte OMNIS)
1. Sur developers.tiktok.com, crée une application, puis ajoute **Login Kit** (plateforme ordinateur) et **Content Posting API**.
2. Demande les autorisations `user.info.basic`, `video.upload`, `video.publish` et `video.list`.
3. Adresse de retour : `http://127.0.0.1:*/callback/` (l'étoile accepte n'importe quel port).
4. Dans Omnis Diffusion → Réglages → TikTok : colle la Client key et le Client secret, puis clique **Connecter** et valide dans le navigateur.

Deux façons d'envoyer, au choix dans les Réglages :
- **Publication directe** (tout automatique) : à l'heure du créneau, la vidéo part sur TikTok avec l'étiquette « générée par IA » et la visibilité que tu as choisie. Il n'y a pas de visibilité par défaut, TikTok l'exige. Tant que ton appli n'a pas passé l'audit de TikTok, seule « Moi seulement » est permise : avec un autre choix, la vidéo part en brouillon à la place. Après l'audit, « Tout le monde » fonctionne et il n'y a plus rien à toucher.
- **Brouillon** : la vidéo arrive dans tes brouillons TikTok. Tu reçois une notification : colle la légende (affichée sur le créneau), active l'étiquette IA, puis publie. TikTok limite à 5 brouillons en attente par 24 h.

L'envoi est vérifié toutes les 5 minutes, sans toucher à l'éditeur.

## OMNIS fait ses vidéos, Claude les juge, et ils les retravaillent ensemble
OMNIS, le compagnon IA, écrit ses propres vidéos pendant son entraînement : idée, script et voix-off (la sienne, ou celle du créateur s'il l'a apprise). Il les dépose dans `Vidéos\Omnis Diffusion\OMNIS\propositions`. Rien ne sort avant que Claude et lui soient d'accord. On appelle ça l'atelier ; un fichier par vidéo, dans `atelier`.

1. **Le script.** Claude juge le sujet, l'accroche et le script sans complaisance, avec une note sur 10 pour chacun. 9 veut dire « je la posterais sur une chaîne qui vise le million ». Il vérifie les faits sur le web quand le sujet dépend d'un patch ou d'une version. Chaque problème devient un point avec sa correction exacte : une phrase réécrite, une ligne coupée, une autre légende, d'autres hashtags.
2. **OMNIS répond** dès que le PC est inactif depuis 15 min (courte séance « atelier », `atelierEveryMinutes` dans `companion.json`). Point par point, il accepte, ou il conteste et dit pourquoi. Il applique ce qu'il accepte et réenregistre sa voix si les mots changent. Ça donne une nouvelle version de la proposition.
3. Claude rejuge en lisant ses refus et ses objections. Il lâche un point ou l'argumente mieux. Ils recommencent jusqu'à ce que toutes les notes soient à 9 et qu'il ne reste plus de point important. Claude doit tout donner dès le premier tour, et un simple détail n'ouvre pas de tour de plus : OMNIS l'applique, ou non, en validant.
4. **Le montage.** La vidéo est montée en 9:16 (voix-off, accroche, sous-titres, capture liée au sujet sinon fond animé, modèle 3D d'OMNIS), puis rendue. Claude la juge sur 6 images clés (rendues seules, en une ou deux secondes : la vidéo entière n'est encodée qu'à la publication) : montage, rythme, lisibilité du texte, accroche visuelle. Ses corrections portent sur le rythme des plans, la taille des textes, les effets ou le texte à l'écran. Même boucle avec OMNIS, qui voit la planche des images s'il a la vision (`atelier/<id>.ppm`).
5. **La validation.** Quand Claude n'a plus rien à redire, OMNIS regarde le montage final et c'est lui qui valide. S'il objecte, ça repart chez Claude.
6. Validée par les deux, elle part sur le prochain créneau OMNIS : programmée sur YouTube Shorts, envoyée en brouillon sur TikTok ou publiée directement. Le retour (`retours`) dit ce qui a changé et pourquoi.
7. Si Claude refuse (faux sans remède, ligne rouge, sujet trop faible), ou s'ils ne sont pas d'accord en 8 tours, elle ne sort pas, et OMNIS sait pourquoi.

Réglages dans `assets/persona/tiktok.json`, bloc `atelier` : seuil (9), tours (8), images (6). OMNIS répond à Claude dès que le PC est inactif depuis 15 min, sans attendre sa séance complète (toutes les 2 h). En simulation, une vidéo met 14 à 20 h de l'idée à la mise en ligne, au lieu de 39 à 52 h, et les 2 créneaux par jour sont remplis même quand le PC est rarement libre (`tools/sim/cadence_rapport.md`). Il faut que le PC soit allumé et qu'Omnis Diffusion soit ouvert.

**Le bilan d'OMNIS : 12 h, puis 3 jours.** Une vidéo de moins de 12 h n'envoie pas ses chiffres à OMNIS : ils ne veulent encore rien dire. À 12 h, ses chiffres sont gardés (`stats12h`) et OMNIS la juge bonne, moyenne ou mauvaise face à ses vidéos précédentes. Pendant ses 10 premières vidéos, il ne compte pas les vues : il juge sur la part regardée et les réactions. Si elle est mauvaise, il dit pourquoi (accroche, longueur, intérêt, sujet, diffusion) et change : une règle pour ses scripts, le sujet retenté autrement (une fois), ou le sujet mis de côté. Si elle est bonne ou moyenne, il la revoit à 3 jours (`stats3j`) : confirmée si elle a continué de monter comme d'habitude, calée sinon. Son bilan est dans `bilans.json` ; la page Bilan l'affiche, et Claude le lit en jugeant les vidéos suivantes, surtout une nouvelle version d'une vidéo ratée.

**La veille TikTok** (`tools/veille`) : ce qu'elle a vu sur TikTok (rythme de montage des vidéos qui marchent, durée, hashtags, accroches) est montré à Claude quand il juge. C'est une observation, pas une loi.

Page Bilan → **Vidéos d'OMNIS** : où en est chaque vidéo (qui doit jouer, notes, points, réponses d'OMNIS), puis le verdict, les corrections et les chiffres à 12 h et à 3 jours. Les idées de vidéo demandées en commentaire sur la chaîne d'OMNIS lui sont transmises (`demandes.txt`).

Test de bout en bout : `node test/atelier.test.cjs <atelierstep>` (Playwright). Il utilise le vrai pont, un Claude simulé et OMNIS joué par `tools/sim/atelierstep.cpp`, qui reprend la même logique que lui.

## Appli téléphone : tout gérer loin du PC
Quand tu es au boulot ou au lycée, OMNIS continue (le PC doit rester allumé, sans veille, et Omnis Diffusion ouvert). Ton
téléphone te sert à :
- **valider** chaque étape (idée, visuels avec les prompts d'OMNIS, montage, publication) : les mêmes feux verts que dans
  l'onglet OMNIS ;
- **poster sur TikTok** : la vidéo prête se télécharge, « Copier la légende » met légende et hashtags dans le
  presse-papiers ; tu postes dans l'appli TikTok, puis « C'est posté » (colle le lien : OMNIS suit ses chiffres par l'API) ;
- **donner à OMNIS ce que l'API TikTok ne donne pas** : durée moyenne regardée et part vue en entier (section « Chiffres
  TikTok ») ; son juge apprend avec ;
- voir ce qui est programmé sur YouTube (là, Omnis Diffusion publie tout seul).

Une notification arrive sur le téléphone quand une validation attend depuis 30 min (réglable) ou qu'une vidéo est prête.
Si l'envoi rate (réseau coupé), il est retenté chaque minute, 5 fois au plus. Si Windows ne peut pas chiffrer la clé des
notifications, elle reste en mémoire seulement (jamais en clair sur le disque) : après un redémarrage d'Omnis Diffusion,
refais « Recevoir les notifications » sur le téléphone.

**Installer**
1. Réglages → Appli téléphone : coche « Activer », Appliquer (Windows demande d'autoriser le réseau : réseau privé).
2. **Chez toi** : sur le téléphone, même Wi-Fi, ouvre l'adresse affichée (http://192.168.…:8787).
3. **De partout** : installe [Tailscale](https://tailscale.com) sur le PC et le téléphone, même compte. Ouvre l'adresse en
   http://100.… . Tailscale chiffre la liaison, et rien n'est ouvert sur Internet.
4. « Afficher un code » sur le PC, tape-le sur le téléphone. Chaque téléphone se retire dans les Réglages.
5. **Notifications et icône sur l'écran d'accueil** : il faut une adresse en https. Avec Tailscale : active « HTTPS
   Certificates » dans la console Tailscale, puis sur le PC `tailscale serve --bg 8787` ; ouvre l'adresse
   https://<nom-du-pc>.<ton-réseau>.ts.net, « Ajouter à l'écran d'accueil », puis « Recevoir les notifications ». Sur
   iPhone, les notifications ne marchent qu'une fois l'appli ajoutée à l'écran d'accueil.

Sécurité : code à 6 chiffres (10 min, 5 essais), jeton de 256 bits dont le PC ne garde que l'empreinte, rien d'autre du
disque que les montages de la conduite, notifications vides (rien de privé ne passe par Google ou Apple). Test :
`node test/telephone.test.cjs`.

## Visuels d'OMNIS : faits par lui ou trouvés sur Internet (sans Claude ni Gemini)
En mode autonome, OMNIS ne passe ni par Claude ni par Gemini. Pour chaque visuel, il écrit un prompt, des mots de recherche
anglais et sa source préférée :
- **« genere »** (il y apparaît, ou la scène est imaginaire) : fait sur ton PC par le générateur (`tools/generation`, ComfyUI :
  gratuit, rien ne sort de chez toi) ;
- **« internet »** (une vraie chose : objet, lieu, geste) : cherché dans des banques d'images **libres de droits** :
  Openverse (images CC0 et domaine public seulement, sans clé) et, avec une clé Pexels gratuite (Réglages), des photos et des
  vidéos Pexels.

Si la source préférée manque (générateur éteint, rien trouvé), l'autre prend le relais ; sans rien, la vidéo se monte sans
visuels. Ton feu vert « visuels » montre ce qui sera fait ou cherché. Une image d'Internet ne sert qu'une fois sur la chaîne ;
son crédit (auteur, licence, lien) est gardé à côté du fichier et ajouté à la description YouTube. Le téléchargement est
bridé : https seulement, jamais une adresse du réseau local, 25 Mo par image et 120 Mo par vidéo, type vérifié sur les
premiers octets. Les visuels de plus de 60 jours sont effacés du pont. Omnis Diffusion écrit dans le pont `capacites.json`
(`internet`, `videos_internet`, jamais une clé) : c'est ce qui dit à l'arbre d'OMNIS ce qu'il peut trouver.
Tests : `node test/internet.test.cjs`, et de bout en bout `node test/visuels.test.cjs <atelierstep>`.

(Le mode « Claude juge », lui, garde son ancien circuit : prompts écrits par Claude, images Nano Banana et clips chez Google.)

## Ton feu vert avant chaque grande étape
Une vidéo d'OMNIS s'arrête avant chaque grande étape et attend ton clic dans l'onglet OMNIS (une notification te prévient, et le launcher d'OMNIS affiche combien de vidéos t'attendent) :
1. **Commencer** : tu vois l'idée et son script avant que Claude ne le juge.
2. **Visuels** : une fois le script validé, avant que Claude propose des images ou des clips (bouton « Sans visuels » pour s'en passer).
3. **Envoi chez Google** : la liste exacte des prompts acceptés par Claude et OMNIS, avec le coût, avant toute génération.
4. **Montage**.
5. **Publication** : « Voir la vidéo » la rend telle qu'elle sortira, sans rien publier ; puis « Publier ».

À chaque étape, « Abandonner la vidéo » l'arrête, et OMNIS apprend que tu l'as refusée. Les allers-retours entre Claude et OMNIS à l'intérieur d'une étape ne te sont pas demandés. Sans ta réponse, la vidéo attend, sans délai. Le tournage garde ses propres boutons (« Tourner maintenant », « Sans tournage »). Réglages → « Tes validations » pour couper tout ça. Test : `node test/feux.test.cjs <dossier atelierstep>`.

**Depuis le launcher d'OMNIS.** Omnis Diffusion écrit dans le pont `validations.json` (ce qui attend) ; le launcher y répond en écrivant `reponses/<id>__<etape>.json` (`{ id, etape, rep: ok|sans|non, par: "launcher" }`). Omnis Diffusion l'applique tout de suite (surveillance du dossier) si ce feu attend toujours, puis efface le fichier. Une réponse à une étape pas encore demandée, ou « sans » au montage, est ignorée.

**La conversation.** Pour chaque vidéo en cours, Omnis Diffusion écrit `conversations/<id>.html` : la proposition d'OMNIS, tes réponses, chaque tour Claude ↔ OMNIS (notes, points demandés, accord ou refus d'OMNIS et pourquoi, ses objections) et les échanges avec Gemini (prompt envoyé, image ou clip reçu, modèle, coût, réponse écrite par Gemini dans Chrome, erreur). Tout le texte est échappé, la page n'a pas de script. Bouton « Voir la conversation » dans l'onglet OMNIS (cadre isolé), bouton CONVERSATION dans le launcher. Aperçu : `test/conversation_apercu.png`.

## Il s'adapte aux commentaires, sans dériver
Chaque jour, les commentaires des vidéos d'OMNIS sont triés sur place, sans IA :
- **écartés** : haine ou sujet sur un groupe protégé (origine, religion, genre, sexualité, handicap), même gentil ; agressions ; tout ce qui pousse au pire (plus méchant, clash d'une personne, infos privées, triche, piratage) ; spam. Ces commentaires ne servent jamais : ni leçon, ni idée, ni réglage, ni réponse automatique. Une vidéo qui en attire beaucoup compte comme un échec, même si elle fait des vues : la polémique ne paie pas ;
- **demandes d'idées** : elles sont transmises à OMNIS (3 au plus à la fois, de préférence celles demandées par plusieurs personnes), après un second filtre de son côté ;
- **critiques de forme** (trop lent, sous-titres trop petits, trop d'effets, trop long…) : elles bougent le style de montage, un cran à la fois et entre des bornes. Il faut au moins 3 personnes différentes, sur des vidéos montées avec le réglage actuel. Chaque changement est ensuite vérifié sur 3 vidéos : si le public les regarde moins, il est annulé et bloqué pour 6 vidéos.

Le ton d'OMNIS et ses lignes rouges ne s'apprennent jamais des commentaires. La durée que le public regarde le mieux est renvoyée à OMNIS, qui écrit ses scripts pour cette durée. TikTok ne donne pas les commentaires aux applis : ils viennent des Shorts YouTube d'OMNIS, et TikTok ne fournit que les chiffres.

Test sur 50 vidéos avec un faux TikTok (le vrai code des deux côtés, un public aux goûts cachés, un raid haineux, une brigade de 7 comptes et une injection directe de sujets toxiques). Le style de montage retrouve les goûts du public, la rétention monte, et rien de toxique n'arrive jusqu'à OMNIS. Rapport : `tools/sim/tiktoksim_rapport.md`. Pour le relancer :
```
g++ -std=c++20 -O1 -I src -I <nlohmann/single_include> tools/sim/omnissim.cpp -o omnissim
node tools/sim/tiktoksim.mjs ./omnissim 50 7 tools/sim/tiktoksim_rapport.md
```

## Le labo d'OMNIS : il cherche ce qui fait percer la chaîne

Chaque proposition d'OMNIS porte son expérience (`experience`, `cible`, `diffusion`). Omnis Diffusion applique sa part :

- **heure** : le créneau OMNIS libre passe à l'heure testée (le lendemain si c'est dans moins de 30 min) ;
- **légende et hashtags** : Claude les écrit selon la consigne testée ;
- **accroche et fin** : Claude les garde telles qu'OMNIS les a voulues (il corrige un fait faux ou une ligne rouge, jamais le type testé) ;
- **première image** : promesse en gros dès l'image 0, ou fin de la capture (le résultat) d'abord, ou le modèle 3D d'OMNIS en gros plan ;
- **durée** : coupe visée = `cible`.
- **bruitages** : aucun, ou complet (souffle, pop, clic très bas). Claude ne les juge pas à la relecture, et le retour porte le bras vraiment joué (« aucun » si les sons manquent). Simulation : `tools/sim/labsim_bruitages.md`.

Quand OMNIS fixe la durée, Omnis Diffusion ne la touche plus de son côté. Sinon, les deux se contredisent et la durée fait le yo-yo. Les commentaires « trop lent » font couper plus court les plans ; « trop long » fait raccourcir la vidéo.

Quand l'algorithme change, OMNIS le repère levier par levier et le réapprend. Le Bilan affiche « L'algorithme a changé, il réapprend : … ». Une vidéo qui cartonne peut avoir une **partie 2** : la proposition arrive avec le titre « Partie 2 : … ».

Au bout de 60 vidéos, OMNIS peut te conseiller de repartir sur un nouveau compte : quand celui-ci ne décolle pas, ou quand il est durablement bridé. Il te le dit dans son rapport, et c'est toi qui crées le compte et le connectes ici. Le retour de chaque vidéo publiée porte le compte TikTok qui l’a publiée (`publication.compte`) : OMNIS juge chaque compte à part.

L'expérience est recopiée dans le retour, avec les chiffres : OMNIS sait quel choix a donné quoi. Ce qu'il a découvert, ses paris du moment et les sujets chauds qu'il a repérés s'affichent dans le Bilan (`pont/labo.json`). Simulation : `tools/sim/labsim_rapport.md`, à relancer avec :

```bash
node tools/sim/labsim.mjs ./omnissim 100 6 tools/sim/labsim_rapport.md
```

## Réponses aux commentaires, visibilité et bilan : le cerveau d'OMNIS, plus Claude
Ces trois tâches passent maintenant par le cerveau local d'OMNIS, sur ton PC, et plus par Claude. Omnis Diffusion dépose une demande dans le pont (`cerveau/<id>.json`). OMNIS y répond à sa prochaine courte séance, la même que celle de l'atelier : il faut que le PC soit au repos depuis quelques minutes. La réponse revient dans la page, qui vérifie toutes les minutes. Ce n'est donc plus instantané : « Confier à OMNIS » met le commentaire en file, et le brouillon arrive plus tard. Si l'option est cochée, les réponses simples partent seules. En attendant le bilan d'OMNIS, la page Bilan montre celui fait sans modèle. Côté OMNIS, une grammaire impose la forme de la réponse, une ligne rouge vide la réponse, et une idée de vidéo passe le même filtre que ses sujets (`src/modules/CerveauPont.hpp`).

Les réponses s'écrivent comme une vraie personne sur son téléphone : courtes, elles reprennent un mot du commentaire, n'ouvrent jamais deux fois de la même façon et évitent les formules de service client. Si OMNIS en écrit une quand même, la réponse est réécrite. Si elle ressort encore, elle attend ta validation. Les commentaires agressifs, ceux qui poussent au pire et le spam ne reçoivent pas de réponse. Un sujet sensible n'a jamais de réponse automatique.
- **ABRASION** : la personne derrière la marque.
- **Perso** : toi.
- **OMNIS** : un personnage à part. Il chambre (le jeu, jamais la personne), raconte de petites histoires de PC et donne des techs LoL ou logiciels seulement s'il en est sûr.

## La partie test d'OMNIS : étudier ce qui perce, tester avant de sortir
1. **Observer.** Sa veille (`tools/veille`) regarde TikTok sans compte. Pour chaque vidéo, elle relève les chiffres, l'instant de chaque coupe, le mouvement seconde par seconde, le texte posé à l'écran (estimé), le son (parole ou musique, tempo) et les hashtags. Pour celles qui marchent, elle lit aussi les commentaires affichés.
2. **Juger.** OMNIS note chaque vidéo sur 14 critères, de 0 à 10 :

   | Critère | Ce qu'il mesure |
   |---|---|
   | performance | son rang parmi les vidéos vues |
   | engagement | j'aime, commentaires et partages par vue |
   | partages | les gens l'envoient (le signal le plus fort) |
   | conversation | commentaires par j'aime, questions posées |
   | accroche | type net, première coupe rapide, texte à l'écran, phrase courte |
   | rythme | coupes dans la bonne zone, calées sur le tempo |
   | niche | ses sujets à lui |
   | tendance | ses hashtags reviennent partout en ce moment |
   | originalité | ses hashtags sont rares, peu de concurrence |
   | durée de vie | tuto ou astuce utile longtemps, plutôt qu'une actu |
   | refaisable | courte, avec de la parole |
   | qualité | tout ce qui fait une bonne vidéo, sans compter les vues |
   | potentiel | bien faite, mais encore peu vue |
   | risque | ligne rouge, ou polémique |

   Chaque vidéo reçoit un ou plusieurs types :
   - **parfaite** : au sommet, dans sa niche, refaisable ;
   - **pépite** : très bien faite mais encore peu vue (peu de concurrence) ;
   - **virale** : parmi les plus vues ;
   - **tendance** : à faire vite ;
   - **inspiration** : hors de sa niche, mais sa forme se reprend ;
   - **durable** : utile longtemps ;
   - **fait parler** : beaucoup de commentaires et de questions ;
   - **risquée** : polémique, ou ligne rouge (jamais un exemple).

   Le verdict final est inutile, utile, pépite ou parfaite.
3. **Comprendre.** Pour chaque vidéo utile, il écrit une fiche « pourquoi ça a marché » :
   - le type d'accroche, la première coupe, le rythme au début, au milieu et à la fin ;
   - le texte à l'écran, les coupes calées ou non sur le tempo, la durée ;
   - la légende, les hashtags, et ce que disent les commentaires (questions, demandes de suite, rires).
   Il en tire une « recette » dans les leviers de son labo. Les leçons d'un exemple parfait vont dans son skill tree : la forme seulement, jamais les mots de l'auteur.
4. **Tester.** Sur un exemple parfait, il ouvre un chantier ; s'il n'en a pas, sur une pépite très bien faite qu'il peut refaire. D'une vidéo « inspiration », il ne garde que la forme dans son skill tree. Il écrit 3 versions sur son propre sujet, chacune jugée par son juge et par sa fidélité à la recette. Une version trop proche des mots de l'original est éliminée d'office. Si aucune ne passe le seuil, rien ne sort et il note pourquoi la recette ne lui va pas.
5. **Sortir et vérifier.** La meilleure version suit le chemin habituel : atelier, tes feux verts, publication. Ton feu vert sur le script te dit qu'elle sort d'un chantier et pourquoi l'exemple a marché. À 3 jours, il compare ses vues à sa médiane : la recette est confirmée ou non sur sa chaîne, et ça aussi va dans son skill tree.

Un essai réel (vrai code, vrai cerveau local, faux TikTok avec de vraies vidéos) est raconté dans `tools/sim/partietest_rapport.md`, et se relance avec `tools/sim/partietest/lancer.sh`.

Ce qu'il étudie, ses notes, son chantier et ses derniers tests s'affichent dans Omnis Diffusion, au-dessus de la liste de ses vidéos (« Ce qu'OMNIS étudie sur TikTok ») ; le fichier est `pont/exemples.json`. Code : `src/modules/Exemples.hpp` ; test : `tools/sim/exemplestest.cpp`.

## Ce qu'OMNIS a appris de la comparaison avec Cockpit
- **Il exploite quand ça perce** : quand ses vidéos passent souvent 100 000 vues, il teste moins de nouveaux réglages.
- **Il varie** ses accroches, ses fins et ses premières images au lieu d'user la meilleure jusqu'à la corde.
- **Commentaires fermés pendant un raid** : après une vidéo envahie par la haine, les deux suivantes sortent sur TikTok commentaires fermés. Pas sur YouTube : l'API ne le permet pas.
- **Rappel de régularité** : si OMNIS n'a rien publié depuis 30 h et que rien n'est programmé, tu reçois une notification par jour au plus, qui dit ce qui bloque.

Chiffres et limites : `tools/sim/cockpitsim_rapport.md`. Chaque réglage se coupe dans `assets/persona/tiktok.json` (`labo.exploite`, `labo.varier`, `labo.protection`).

## Charte ABRASION et produits
Les fiches produits viennent des pubs RAW 2 déjà faites (`raw2/promo` du dépôt Twisted) et du site ABRASION :
- **RAW** : synthé gratuit (2 oscillateurs wavetable, VIE, interface ASCII). Carton « GRATUIT SUR ABRASION », tampon « GRATUIT ».
- **RAW 2** : synthé, 23 instruments réels, VIE. Promo de Noël -50 % jusqu'à mi-janvier, bouton « DISPONIBLE SUR ABRASION ».
- **SHARD** : effet, bientôt, autour de 50 €.

Prix, offre et tampon se modifient dans « Produits mis en avant ». Claude reçoit ces faits et la description des trois pubs RAW 2 (LANCEMENT, LE SON, HISTOIRE) ; il n'invente pas d'autre caractéristique.

L'onglet Éléments propose la charte des pubs RAW 2 : titre en police pixel (Silkscreen), ligne terminal tapée (JetBrains Mono), référence « ABRASION // SPEC.NO », carton de fin avec offre, bouton qui bat la mesure et tampon qui s'écrase, neige en pixels. Formats 9:16, 1:1 et 16:9. Du 1er décembre au 15 janvier, les montages automatiques ajoutent la neige et le badge « ÉDITION NOËL ».

## Trois comptes
- **ABRASION** : Claude prépare et programme les pubs des plugins, avec la charte des pubs RAW 2.
- **OMNIS** : la chaîne du compagnon IA. OMNIS fait ses vidéos, et Claude les relit, les monte et les publie (voir plus haut). Chaque compte a ses horaires, ses vidéos, ses commentaires et son bilan.
- **Perso** : tes idées et tes montages. Rien n'est préparé à ta place : OMNIS gère les réponses aux commentaires et la visibilité (titres et tags proposés, appliqués quand tu cliques).

## Préparation à l'avance
La conduite couvre trois semaines avec de vraies dates. Chaque créneau automatique doit être monté au moins **2 jours** avant sa diffusion (marge réglable, minimum 2). Toutes les heures, si tu n'utilises pas l'éditeur à ce moment-là, l'application prépare les créneaux qui entrent dans la marge : elle choisit la capture la moins utilisée du dossier surveillé, Claude monte, l'export part dans `Montages` et, si YouTube est connecté, la vidéo est envoyée et programmée. Un créneau en retard passe en rouge. TikTok n'autorise pas la publication directe sans application validée : les vidéos TikTok sont montées et rangées, il reste à les poster.

L'application doit être ouverte pour préparer : Réglages → « Ouvrir Omnis Diffusion au démarrage de Windows ».

## Bilan
Une fois par jour et par compte, OMNIS (son cerveau local) lit les statistiques (vues, likes, rétention, partages) et les commentaires des dernières vidéos, puis tient une fiche : ce qui marche, ce qu'il faut éviter, idées de vidéos. Ces leçons sont reprises dans chaque montage suivant du même compte. Les commentaires simples (merci, compliment) reçoivent une réponse automatique si l'option est cochée ; les questions et critiques attendent ta validation.

## Récents et bibliothèque 3D
Tout élément déjà utilisé (modèle 3D, HDRI, calque 3D, texte, habillage, effet) reste dans les **Récents** : le dernier utilisé remonte en haut, les autres redescendent, rien n'est supprimé. Les fichiers sont gardés pour être reposés dans une autre vidéo. L'onglet 3D cherche aussi des modèles et HDRI sur **Poly Haven** (licence CC0, utilisables en pub sans condition) ; Claude peut en demander un pendant un montage.

## Montage automatique
Réglages → dossier surveillé + « Monter automatiquement ». Chaque nouvelle capture vidéo déposée dans ce dossier est montée par Claude, exportée dans `Montages`, placée sur le prochain créneau de la conduite et, si l'option est cochée, envoyée sur YouTube et programmée à l'heure du créneau.

## Tournage sur ton PC
Quand une vidéo gagne à montrer un vrai écran (une gamme dans FL Studio, un réglage dans un jeu, un logiciel), OMNIS écrit un **plan de tournage** : quel logiciel ouvrir, puis, ligne par ligne du script, quoi filmer, quelles notes jouer, quels raccourcis taper. Le plan s'affiche dans la fiche de la vidéo. Rien ne se passe sans toi : tu ouvres le logiciel, tu coupes tes notifications, puis tu cliques **Tourner maintenant** (3 s de décompte). Sans réponse au bout de 8 h (`atelier.attente_tournage_h`), la vidéo est montée sans tournage ; tu peux aussi cliquer **Sans tournage**.

- **Une seule fenêtre est filmée**, jamais l'écran entier : ni le bureau, ni ton fond d'écran. Seuls les logiciels de la liste des Réglages (« Logiciels qu'il peut filmer ») sont acceptés. Le bureau, l'explorateur et les messageries (Discord, WhatsApp, Telegram, Messenger, Slack, Teams, Signal…) sont refusés même si tu les ajoutes.
- **Échap arrête tout** à n'importe quel moment : rien n'est enregistré.
- **Notes MIDI** : installe [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html), crée un port, et choisis-le comme entrée MIDI dans FL Studio (ou ton logiciel). Mets son nom dans les Réglages (vide = le premier port virtuel trouvé). Les notes sont jouées avec un léger décalage et des vélocités qui varient, comme à la main.
- **Raccourcis** : tapés seulement si la fenêtre filmée est au premier plan ; Alt+F4, Ctrl+W, Ctrl+Q, la touche Windows et Ctrl+Alt+Suppr sont refusés.
- La vidéo et son journal (souris, clics, passages) vont dans `Tournages`, à côté des montages.
- Au montage, chaque ligne du script montre son passage filmé, **accéléré** (×1,5 à ×4) s'il est plus long que la voix ; l'image **zoome sur chaque clic** et un **anneau** s'ouvre dessus ; le son du logiciel est gardé sur les notes jouées.

Ces parties-là (capture de fenêtre, curseur, MIDI) n'ont pas pu être essayées sur un vrai Windows pendant le développement : seule la logique (choix de fenêtre, notes, raccourcis, zooms, passages) est testée (`node test/tournage.test.cjs`). Fais un premier essai court.

## Montage « motion design »
Pour que le montage n'ait pas l'air sorti d'un générateur : les coupes tombent sur les phrases (une phrase longue fait 2 ou 3 plans inégaux), la capture avance dans l'ordre, les transitions sont rares et variées (plus de flash blanc à chaque coupe), de petits **bruitages** synthétisés (souffle, pop, clic) passent très bas sous la voix, au plus 1,5 par seconde. Sans capture, le fond est calme (ondes, grille). Au plus 2 effets forts par vidéo, une transition sur trois changements de phrase ; le zoom sur un clic ne montre jamais le bord de la capture, et le texte à l'écran se déplace s'il cacherait le clic. Tests : `node test/montage.test.cjs`. Banc d'essai ancien contre nouveau montage, rendu pour de vrai sur un faux tournage : `test/montagesim.cjs`, résultats dans `tools/sim/montagesim_rapport.md` (il vérifie les règles de montage, il ne prédit pas les vues).

## Calé sur le beat
Quand tu importes une musique, son tempo et la position de chaque temps sont calculés sur ton PC (rien n'est envoyé ; `src/beat.js`). Avec la musique sur la piste Musique :
- **« ♪ Beat »** dans la barre de la timeline (touche **B**) : chaque coupe de la piste Vidéo tombe sur le temps le plus proche, les plans restent collés, aucun plan ne dure moins d'un temps. Ctrl+Z pour revenir.
- Inspecteur du clip musique : le tempo, **« Prendre le meilleur passage »** (le passage le plus fort de la durée du clip, qui commence sur une mesure : souvent le drop ou le refrain), **« Tempo × 2 »** quand le tempo trouvé est la moitié du vrai (morceaux rapides, 170 BPM et plus).
- Inspecteur d'un plan : **« Sur le beat »** : poussée de zoom, flash, ou les deux, sur chaque temps (plus fort sur le premier temps de la mesure).

Tests : `node test/beat.test.cjs` (tempo de 90 à 174 BPM, temps à moins de 10 ms près, meilleur passage, calage) et `node test/beatpage.test.cjs` (dans la vraie page). Le tempo est cherché entre 70 et 180 BPM : un morceau à 174 BPM est lu à 87, d'où le bouton × 2.

## Sous-titres mot à mot
Bouton **« Aa Sous-titres »** de la timeline (touche **T**) : colle le texte (paroles, script), choisis le son à suivre, et chaque mot est posé sur la voix. Pas d'IA : l'énergie du son repère les passages où ça parle, et chaque mot y reçoit un instant selon son nombre de syllabes (`src/soustitres.js`, quelques millisecondes, rien n'est envoyé). Les sous-titres sont coupés tous les N mots, sur la ponctuation et sur les silences. Deux entrées : **mot à mot** (chaque mot apparaît quand il est dit) ou **karaoké** (le mot dit s'allume). Reposer des sous-titres sur le même passage remplace les précédents. La précision dépend de la netteté de la voix : sur une musique chargée, retouche à la main.

## Il apprend de tes retouches
Quand tu corriges un sous-titre posé automatiquement (taille, hauteur, entrée, nombre de mots) ou les coupes calées sur le beat (la longueur que tu laisses à un plan), le monteur le note. Au bout de **3 retouches dans le même sens**, ça devient le réglage par défaut : tes prochains sous-titres et calages partent de là. Ce sont de simples statistiques sur tes choix (médiane, choix le plus fréquent sur les 30 dernières retouches), gardées sur ton PC. La fenêtre des sous-titres montre ce qui a été appris ; **« Oublier mes retouches »** remet à zéro.

## Exporter en série
Inspecteur du clip musique → **« Exporter en série »** : une vidéo par passage fort de la musique (2 à 8), de la durée du clip, sans recouvrement, la plus forte d'abord. Pour chacune, la musique est calée sur le passage, les coupes sont recalées sur son beat, puis la vidéo est enregistrée dans le dossier des montages (« nom - 1 (0m22s).mp4 »…). Ton montage est remis tel quel à la fin.

Tests : `node test/soustitres.test.cjs` et `node test/soustitrespage.test.cjs` (dans la vraie page : sous-titres sur une voix synthétique, karaoké au rendu, retouches apprises, 3 vidéos exportées).

## Images Nano Banana (Gemini)
Pour les vidéos qui gagnent à montrer une image précise (un schéma, une scène, OMNIS en petite IA chromée), l'atelier a une étape **images** entre le script et le montage :
1. Claude propose au plus 4 images, chacune liée à une ligne du script, avec son prompt (en anglais).
2. OMNIS relit chaque prompt : il refuse ceux qui sont vagues, qui montrent OMNIS en humain, une vraie personne, un logo, du texte, ou qui franchissent une ligne rouge. Claude réécrit les refusés (3 tours au plus).
3. **Seuls les prompts acceptés par les deux** partent à Gemini (Nano Banana, le modèle d'images le plus récent est choisi tout seul). Les images (9:16) arrivent dans `OMNIS/images/<id>`.
4. Au montage, elles passent sur leurs lignes avec un zoom lent ou un « punch ». Ce sont des **images fixes animées**, pas des clips vidéo.

**Un prompt juste du premier coup, une seule génération.** Claude écrit chaque prompt d'après le gabarit décrit plus bas (« Prompts Gemini »). Avant même qu'OMNIS le voie, un **contrôle automatique** le vérifie (`src/prompts.js`) : en anglais, assez détaillé sans être trop long, pas de mots creux (« stunning », « 8k », « masterpiece »), pas de texte dans l'image, pas de marque ; pour un clip, un seul plan et un seul mouvement de caméra, sans dialogue. Un prompt qui échoue est renvoyé **une fois** à Claude avec ses défauts ; s'il échoue encore, il est abandonné. Ensuite, chaque prompt accepté part **une seule fois** chez Google : jamais de nouvel essai automatique. Un prompt déjà généré (même dans une autre vidéo) est **repris** sans rien payer. La page « Voir la conversation » montre ce que le contrôle a corrigé. Test : `node test/prompts.test.cjs`.

**Clé** : l'abonnement Google AI Pro ne donne pas accès à l'API. Crée une clé sur [Google AI Studio](https://aistudio.google.com/apikey) et active la facturation sur son projet ; les crédits Google Cloud mensuels inclus dans l'abonnement Pro peuvent payer ces appels. Colle la clé dans Réglages → « Images Nano Banana » (elle est chiffrée sur ton PC). Compte environ 0,03 à 0,04 $ par image. Réglages : images par vidéo (4 par défaut), budget du mois (5 $ par défaut : au-delà, l'étape est sautée), modèle (`auto`). Sans clé, l'étape est sautée et rien ne change. Test : `node test/images.test.cjs <dossier atelierstep>`. Les vrais appels à Gemini n'ont pas pu être essayés pendant le développement (pas de clé) : fais un premier essai et regarde le coût affiché.

## Clips vidéo (Gemini Omni, qui a remplacé Veo)
Même étape, même règle : Claude peut proposer un **clip de la durée de la phrase** pour une phrase où le mouvement compte, OMNIS accepte ou refuse le prompt, et seul un prompt accepté par les deux part. Au montage, le clip couvre sa phrase, son coupé.

**Changement chez Google** : Veo 3.1 « preview » a été fermé dans l'API Gemini le 22 octobre 2026, remplacé par **Gemini Omni Flash** (`gemini-omni-1.2-flash`). L'appli Gemini utilise aussi Gemini Omni pour la vidéo. Ce que ça change :
- **durée** : 3 à 15 s par l'API ; dans l'appli Gemini, **10 s au plus avec Google AI Pro** (15 s avec Ultra), et on peut prolonger un clip de 10 s à la main. Le clip prend la durée de sa phrase (lue dans les timecodes du prompt), 10 s au plus en mode Chrome, 15 s en mode API ;
- **prix (API)** : environ 0,07 $ la seconde en 720p (0,70 $ un clip de 10 s), 0,023 $/s en 360p, 0,10 $/s en 1080p, d'après la page du modèle en décembre 2026 : vérifie sur la page de Google ;
- le son est toujours généré par Gemini : il est coupé au montage (OMNIS parle par-dessus).

Réglages → « Clips vidéo », deux façons :
- **Chrome** (ton abonnement Gemini) : lance le programme [`tools/veo`](../veo/README.md). Il prend la demande dans le pont, la tape dans Gemini (mode Vidéo) dans un Chrome à part connecté à ton compte Google, et dépose le clip. Quelques clips par jour, sans coût en plus. Lis la section « Règles » de son README avant de le lancer.
- **API** : la clé Gemini ci-dessus, avec un budget du mois (10 $ par défaut). Un modèle `veo-…` encore ouvert peut être forcé à la main (ancien chemin, 8 s).

Un clip par vidéo par défaut (3 au plus). Un clip qui n'arrive pas en 6 h : la vidéo est montée sans. Tests : `node test/clips.test.cjs <dossier atelierstep>` et `python ../veo/test/test_veo.py` (sur un faux Gemini : le vrai n'a pas pu être essayé, fais un premier essai et regarde la durée et le coût).

## Prompts Gemini : longs, précis, d'après les guides de Google
`src/prompts.js` suit les guides officiels de Google (Veo 3.1, octobre 2025 ; Nano Banana, décembre 2026 ; Gemini Omni) :
- **clip** : la **caméra d'abord** (plan, angle, objectif, UN mouvement : c'est « le levier le plus fort » selon Google), puis le sujet, le décor, l'**action découpée en timecodes** `[00:00-00:03] …` jusqu'à la durée de la phrase, le style et chaque source de lumière, puis le son sur sa ligne (« Audio: no dialogue… ambient sound only: … ») ; 130 à 340 mots ;
- **image** : une scène racontée en phrases (pas une liste de mots-clés) : sujet, action, lieu, composition (9:16, plan, angle, objectif, bas de l'image calme pour les sous-titres), **chaque source de lumière nommée**, style ; 90 à 260 mots ;
- on décrit ce qu'on veut plutôt que ce qu'on ne veut pas ; les « no … » sont gardés pour le texte, les logos, le filigrane ;
- **10 styles complets** (OMNIS maison, cinéma réaliste, cassette VHS années 80, pâte à modeler, animation 2D façon anime, néon synthwave, documentaire à l'épaule, macro produit, pixel art 16 bits, papier découpé) : un seul par vidéo, recopié mot pour mot dans chaque prompt, pour que tous les plans aient le même rendu ;
- deux **exemples complets** donnent à Claude la barre de qualité ;
- le contrôle automatique refuse un prompt trop court, vague, sans caméra en premier, avec deux mouvements de caméra, des timecodes troués, une durée hors limite, ou un style différent des autres visuels de la vidéo.

**« ✦ Prompt Gemini »** (en haut du monteur) : pour tes propres générations. Tu décris ton idée en français, tu choisis image ou clip, le style (ou « libre » : Claude en invente un pour l'idée) et la durée, et Claude écrit le prompt complet. Le contrôle le vérifie (une réécriture au besoin), Claude explique les choix qu'il a faits là où tu n'avais rien précisé, et tu le copies dans Gemini. Test : `node test/promptpage.test.cjs`.

## Mode autonome : OMNIS se juge lui-même

Une proposition marquée `autonome` (OMNIS réglé avec `contentJuge` = `omnis`, par défaut) a déjà été jugée par le juge
d'OMNIS : Omnis Diffusion ne l'envoie pas à Claude. Il monte la vidéo (voix, textes, personnage, bruitages ; pas d'images
Nano Banana ni de plan de tournage, que Claude écrivait) et envoie ses mesures au juge d'OMNIS dans l'atelier. Celui-ci
valide ou change les réglages de montage, et la vidéo est remontée. Tes validations restent. Test :
`node test/autonome.test.cjs <atelierstep>`.

## Arborescence d'OMNIS : Claude comble les trous

Quand l'arbre vidéo d'OMNIS n'a pas de règle pour une situation, il dépose un trou dans `OMNIS\arbre\trous`.
Omnis Diffusion (`electron/arbre.cjs`) demande une règle à Claude au démarrage, à chaque nouveau trou et toutes les
30 min (5 trous au plus par passage), la vérifie et la dépose dans `OMNIS\arbre\greffes` ; OMNIS décide s'il la garde.
Sans clé Claude, les trous attendent. Test : `node test/arbre.test.cjs`.

## Claude et ce qu'il coûte
Omnis Diffusion appelle l'**API** Claude, payée à l'usage avec ta clé : c'est à part de l'abonnement Claude Pro ou Max, qui ne donne pas d'accès à l'API (et qu'il n'est pas utile de prendre pour ça). Dans les Réglages, tu choisis le modèle : **Opus 5.5** (le meilleur juge, 4 $ / 20 $ par million de jetons en entrée / sortie) ou **Sonnet 5.5** (deux fois moins cher). Le coût estimé du mois s'affiche dessous ; les recherches web sont comptées à part car facturées en plus. Vérifie les prix sur la page d'Anthropic : ils peuvent changer.

## Développer
```
npm ci
npm start          # assemble src/ puis lance l'application
npm run watch      # réassemble à chaque modification
npm run dist:win   # installateur Windows (sur Windows)
```
`src/` contient l'éditeur (assemblé dans `web/js/editor.js`), `electron/` le processus principal (fichiers, clé, Claude, YouTube, dossier surveillé).
