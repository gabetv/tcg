# STATUS — v1 : 60 % · v2 (idle, boutique, combat) : 100 % des phases prévues

## Phase 0 — Tests visuels ✅
- Poche douce (C) verrouillée ; illustrations du tour 2 dans `refs/tour2-C/`
- Défaut connu, reporté : la légendaire perd la pousse de feuille (à refaire en img2img depuis la commune)
- Outils ComfyUI dans `comfy/` (ComfyUI est actuellement arrêté)

## Phase 1 — Carte holo ✅
- Banc d'essai : http://localhost:5173/carte.html (`src/demo.ts`)

## Phase 2 — Boîtes grises de bout en bout ✅
Jeu : `npm run dev` → http://localhost:5173 (`?seed=N` pour des boosters reproductibles)
- **Booster gris** : déchirure au geste (glisser le long du haut ; relâché avant 60 %, la bande revient), le paquet tombe, les 5 cartes sortent
- **Révélation** : touche pour retourner, touche pour passer ; la meilleure en dernier ; tremblement avant une rare+, hitstop + flash + zoom sur épique/légendaire
- **Récap** : éventail des 5, badges NOUVELLE / ×N, compteur de collection
- **Classeur gris** : pages 3×3 avec silhouettes numérotées, les cartes volent dans leur pochette (page de la meilleure carte), miniatures avec ×N, navigation ◀ ▶, « Ouvrir un booster » reboucle
- **Logique** (`src/game/`) : catalogue 60 cartes (30/15/9/4/2), tirage par emplacement, environ 8 % de légendaires par booster, sauvegarde locale
- **Tests** : 11 tests Vitest (`npx vitest run`). Parcours vérifié dans le navigateur : 2 boosters complets (un à la main, un automatisé via `__game.advance()`), sauvegarde relue après rechargement, aucune erreur console, `npm run build` OK
- Captures : `refs/captures/phase2-*.jpg`

### Défauts connus (pour la phase 3)
- Récap trop serré sur téléphone : les cartes et les badges se chevauchent
- Cartes rangées sur une autre page que celle affichée : elles s'envolent hors champ sans montrer où elles vont
- 56 cartes sur 60 n'ont pas encore d'illustration (silhouette « ? »)
- Non mesuré : fps sur un vrai téléphone, gyroscope

## Phase 3 — L'ouverture (héros) — 5 tours sur 5, plafond atteint, verdict « non » (6/10)
Plan : `PHASE3.md`. Planches : `refs/planches/phase3-tour1..4.png`
- Booster foil : forme coussin, soudures dentelées, emballage dessiné, matériau physique + reflet arc-en-ciel qui suit l'inclinaison
- Déchirure en 24 segments, bord blanc, éclats de papier, trait de lumière + halo de la couleur de la meilleure rareté, le paquet frémit au toucher selon la rareté cachée
- Moment rare : hitstop, rayons qui explosent derrière la carte, gerbe d'étincelles, secousse caméra et fond assombri (légendaire)
- Dos de carte holographique
- `?hit=0..4` force la rareté de la 5e carte ; `__game.debugTear(p)` simule la déchirure

| Tour | Défaut corrigé | Résultat au tour suivant |
|---|---|---|
| 1 | — | non : lueur invisible pendant la déchirure |
| 2 | lueur de rareté dès 20-40 % | partiellement : visible mais jaune pâle |
| 3 | matière du paquet/dos + flash | partiellement : dos OK, paquet encore plat ; flash délave encore |
| 4 | éclair derrière la carte | **flash réglé** ; note globale **5/10**, verdict **non** |
| 5 | fond profond mauve-indigo pendant l'ouverture (`deepStage`) | foil 18 % → ~55 %, lueur bien dorée ; **6/10**, verdict **non** |

**Défauts encore ouverts (tour 5)** :
1. [bloquant] rayons de la légendaire plats, « effet template », sans profondeur
2. [bloquant] au climax, le centre du fond retombe en taupe gris (dim + halo jaune)
3. [bloquant] le paquet reste une face frontale sans volume ni ombre portée
4. [mineur] le halo de l'ouverture noie le logo du paquet
5. [mineur] « LÉGENDAIRE » et les étoiles trop petits pour se lire en moins d'une seconde

**Les critiques n'ont jamais dit oui.** Planche finale : `refs/planches/phase3-tour5.png`

## Phase 4 — Shaders des 5 raretés — 1 tour, correction non vérifiée
Banc d'essai : http://localhost:5173/carte.html (touche B : fond profond ; `__card.setTilt(x, y)` fige l'inclinaison)
- Commune : papier mat + grain, bordure blanche
- Peu commune : bordure argent brossé, reflet qui court avec l'inclinaison
- Rare : holo à stries réactives sur base assombrie, bordure lilas métal, parallaxe légère de l'illustration
- Épique : foil en losanges biseautés, bordure cuivre doré, parallaxe plus forte, paillettes
- Légendaire : bordure or, holo intense, paillettes, holo sur les zones claires de l'illustration, parallaxe maximale
- Masque de carte : R = cadre holo, G = illustration, B = métal ; l'illustration est relue depuis sa propre texture pour la parallaxe

| Tour | Résultat |
|---|---|
| 1 (agent 9) | **4/10, non** : holo R/É = dégradé pastel qui ne bouge pas ; paliers C→PC et R→É faibles ; losanges invisibles |
| correction | holo contrasté à stries + teinte qui tourne fort avec l'angle ; losanges plus grands avec arête brillante — **pas encore revue par un critique** (`refs/planches/phase4-avant-apres.png`) |

Défauts encore ouverts : C→PC peu lisible (argent trop discret) ; parallaxe peu perceptible en capture fixe ; paillettes de la légendaire trop fines à taille téléphone.

## Phase 5 — Vrai classeur ✅ (sans critique : dernier agent gardé pour la vérification finale)
- Couverture en cuir surpiqué, anneaux métalliques, une page à la fois (format téléphone)
- Pochettes plastique avec reflet qui suit l'inclinaison ; cartes rangées en miniature **avec leur holo** (même shader)
- Pages qui tournent en 3D sur la reliure : boutons ◀ ▶, flèches du clavier, ou glisser à gauche/droite
- Rangement page par page, la page de la meilleure carte en dernier ; chaque carte vole au-dessus de sa pochette puis glisse dedans
- Compteur « Page n · x/9 » ; page complétée = vague de lumière, liseré doré, étincelles
- Vérifié dans le navigateur : rangement sur 3 pages, glisser pour tourner, aucune erreur console
- **Non vérifié** : la célébration de page complète (aucun booster de test n'a complété de page)

## V2-1 — Logique pure idle, boutique, combat ✅ (34 tests au vert)
Rien n'est encore visible dans le jeu : c'est le moteur, branché en V2-2.
- `src/game/economy.ts` : caisse qui se remplit (pièces/s = 1 + comptoir, × bonus de collection), plafond 4 h (+4 h par coffre), encaisser, achat booster/boîte (9 + 1 premium), 4 améliorations, revente à l'unité et « tous les doublons », relecture de sauvegarde tolérante (horloge qui recule = 0 gain)
- `src/game/packs.ts` : booster premium = 5e carte épique (75 %) ou légendaire (25 %)
- `src/game/battle.ts` : stats déterministes par carte (PV/ATQ selon rareté, VIT 1-10), éléments Braise > Feuille > Marée > Braise (×1,5 / ×0,75), doublons +5 % (max +25 %), combat 3v3 auto sur la plus faible cible, journal des coups ; arène de 30 paliers, récompenses
- `src/game/storage.ts` : sauvegarde v2 (collection + économie) avec **migration automatique de la collection v1**
- Tests (`src/game/v2.test.ts`) : caisse, plafond, achats refusés sans débit, remises, coûts d'amélioration, ventes, premium garanti (1 000 tirages), combat déterministe et toujours terminé, journal cohérent, légendaires ≥ 95 % de victoires contre communes, palier 1 gagnable avec des communes (≥ 30 %), migration v1 → v2

## V2-2 — Hub en boîtes grises ✅ (boucle complète jouable)
- **4 onglets** en bas (`src/hub/App.ts`) : 🏪 Boutique (accueil) · ✨ Ouvrir (pastille = boosters en stock) · 📒 Classeur · ⚔️ Arène ; changement d'onglet bloqué pendant une ouverture ou un combat
- **HUD** : 📒 collection · 🎴 boosters (✦ premium) · 🪙 pièces
- **Boutique** (`ShopPanel.ts`) : caisse qui monte en direct + barre de remplissage + temps avant plein, **Encaisser** (pièces qui volent jusqu'au compteur), rayon booster/boîte, 4 améliorations, revente des doublons
- **Ouvrir** : consomme un booster du sac (premium d'abord) ; sac vide → écran « Plus de boosters » + bouton boutique
- **Arène** (`ArenaPanel.ts`) : adversaires du palier, choix de 3 cartes (ou « Meilleure équipe »), combat rejoué depuis le journal (bonds, dégâts, critiques, efficacité, K.O., vitesse ×2, passer), récompenses
- **Hors ligne** : au retour, fenêtre « Pendant ton absence (durée), la caisse a gagné X »
- Sauvegarde v2 toutes les 15 s, en quittant la page, et après chaque action ; ta collection v1 a été migrée (19 cartes)
- `?save=test` : partie séparée pour les tests ; `?tab=open|binder|arena` : arriver sur un onglet
- **Vérifié** sur une partie de test, en format téléphone : achat (300 → 200), 4 boosters ouverts, sac vide, revente des doublons (+15), combat gagné au palier 1 (+120, palier 2 débloqué), aucune erreur console ; 34 tests et build OK
- **Non vérifié** : la fenêtre « pendant ton absence » (il faut fermer le jeu plus d'une minute)

## V2-3 — Boutique en 3D ✅
`src/scene/ShopScene.ts` (moitié haute de l'écran, le panneau passe dessous)
- Mur rayé, étagère avec **2 boosters foil** (reflet qui suit l'inclinaison) et la **boîte** à ruban doré, **vitrine** de tes 3 cartes les plus rares (holo)
- Comptoir + **bocal de caisse** en verre : les pièces d'or 3D s'y empilent au fil des gains (une pièce qui tombe à chaque nouvelle), remplissage en racine carrée pour voir les premières pièces tout de suite
- **Encaisser** (bouton ou toucher le bocal) : le bocal sautille, se vide, et jusqu'à 36 pièces 3D tournoient en courbe jusqu'au compteur du HUD, qui pulse à chaque arrivée
- **Toucher un booster ou la boîte** sur l'étagère = l'acheter (petit saut de l'objet) ; « Pas assez de pièces » sinon
- Shaders de la boutique précompilés au démarrage
- Vérifié (partie de test, format téléphone) : bocal qui se remplit, encaissement + vol des pièces, achat en touchant un booster, aucune erreur ; un bug trouvé et corrigé (index de pièce non entier pendant le vidage → animation figée)
- Capture : `refs/captures/v2-3-boutique-encaisser.jpg`

## V2-4/5 — Arène en 3D ✅ (sans critique : dernier agent toujours gardé)
`src/scene/ArenaScene.ts` — le panneau sert à choisir l'équipe ; « Combattre » bascule sur la scène 3D, fond profond
- 6 vraies cartes holo (3 adversaires en haut, ton équipe en bas), barres de PV qui virent au jaune puis au rouge
- Entrée : ton équipe monte, l'adversaire descend face cachée puis se retourne
- Chaque coup rejoué depuis le journal : la carte se soulève et charge sa cible, impact (recul élastique, éclat de lumière, étincelles **de la couleur de l'élément** de l'attaquant : 🔥 orange, 💧 bleu, 🍃 vert), chiffres de dégâts qui jaillissent, « Super efficace / Peu efficace », critique = gros chiffre doré + secousse caméra
- K.O. : la carte se retourne face cachée, recule et rapetisse
- Fin : les gagnants sautillent dans une gerbe dorée ; récompense dans la barre du bas, puis « Continuer »
- Vitesse ×2 (horloge GSAP accélérée, pauses comprises) et « Passer » (tout le reste du combat appliqué d'un coup)
- Vérifié (partie de test, format téléphone) : combat complet jusqu'au résultat, impacts, K.O., aucune erreur ; disposition corrigée (cartes qui se touchaient) ; **la fenêtre « Pendant ton absence » est vérifiée** (2 min → +154)
- Capture : `refs/captures/v2-5-arene-impact.jpg`

## V2-6 — Équilibrage ✅ (41 tests au vert, rapport : `npm run balance` → `refs/equilibrage.txt`)
- `src/game/sim.ts` : simule des joueurs « assidu » (6 sessions/jour) et « occasionnel » (2/jour) sur 14 jours avec les vraies règles (caisse, achats, améliorations, ouvertures, revente, arène)
- Mesure de départ : **l'économie d'origine faisait finir la collection le jour 1** (3 000+ boosters) et l'arène bloquait au palier 18 → 6 passes de réglage
- **Nouveau mécanisme** : tickets d'arène (5 max, +1 toutes les 2 h), affichés dans l'arène
- Correctif : au sommet de l'arène, il fallait 3 légendaires alors qu'il n'en existe que 2 (risque de plantage) → repli sur la rareté inférieure, testé sur les 30 paliers
- Résultat (moyenne de 5 parties simulées, cibles figées dans `balance.test.ts`) :
  - assidu : ~11 boosters le jour 1, ~9/jour ensuite ; 36 cartes à J1, ~58 à J3, complet vers J5-J7 ; arène ~palier 11 à J1, 23 à J7, fin vers J10-J14
  - occasionnel : ~5 boosters/jour ; 27 cartes à J1, 50 à J7, 59 à J14 ; arène ~22 à J14
  - aucune session « vide »
- Ta sauvegarde est convertie automatiquement à la nouvelle échelle des prix (×120)
- ⚠ **Limite de fond** : avec 60 cartes, la collection se complète en 30-40 boosters quel que soit le prix. Pour une durée de vie plus longue, il faut plus de cartes (2e extension) plutôt que des prix plus durs

## Boutique — pièce 3D complète ✅
`src/scene/ShopScene.ts` + `src/hub/ShopPanel.ts` — le grand panneau HTML est remplacé par la pièce elle-même
- **Une vraie pièce** : papier peint rayé, lambris, parquet, enseigne « POCHE DOUCE » suspendue, lampes dont l'ampoule rayonne (bloom)
- **On la parcourt en glissant** (ou boutons « ◀ Fournisseur · Coffre » / « Vitrine · Rachat ▶ ») ; légère inclinaison selon le téléphone
- **6 stations qu'on touche**, chacune avec son étiquette 3D (prix, niveau, effet) :
  - centre : **bocal de caisse** (toucher = encaisser) et **caisse enregistreuse** (amélioration Comptoir, grossit avec le niveau) ; étagère avec **boosters** et **boîte**
  - gauche : **porte de livraison + caisses du fournisseur** (une caisse de plus par niveau) et **coffre-fort** (grandit avec le niveau)
  - droite : **vitrine** en verre avec tes 3 meilleures cartes holo (bandeau lumineux plus fort par niveau) et **coin rachat** (balance dorée)
- Toucher une station ouvre une **fiche** (niveau actuel → suivant, prix, bouton) ; toucher ailleurs la ferme ; les achats se font dans la fiche (plus d'achat par erreur)
- Barre de caisse compacte en bas : montant, remplissage, revenu, temps avant plein, « Encaisser »
- Vérifié (partie de test, format téléphone) : les 3 zones, déplacement au glisser, fiche du comptoir, amélioration achetée (−4 000, niveau 1, revenu +0,5/s), étiquettes sans débordement, aucune erreur ; corrigés en route : étiquettes qui se chevauchaient, textes qui débordaient, pièces trop éblouissantes, panneau « RACHAT » caché derrière le mur
- Captures : `refs/captures/boutique3d-*.jpg`

## Aménagement de la boutique ✅ (46 tests au vert)
**Gameplay** : exposer ses cartes rapporte des pièces en continu → les cartes rares ont une valeur de plus (boutique, en plus du classeur et de l'arène), et la boutique devient un objectif de décoration.
- **Meubles** (`FURNITURE` dans `economy.ts`) : étagère murale (3 cartes, ×1, 30 000), présentoir (1 carte qui tourne sous un projecteur, ×2, 45 000), meuble vitré (4 cartes sous verre, ×1,5, 120 000) ; retirer un meuble rembourse 50 %
- **Revenu d'exposition** par carte : commune 0,01/s · peu commune 0,025 · rare 0,05 · épique 0,12 · légendaire 0,3 (× le meuble) ; une carte n'est exposée qu'à un endroit et reste dans le classeur
- **9 emplacements** dans deux nouvelles ailes de la pièce (5 au mur, 4 au sol) ; bouton **🛠️ Aménager** → les emplacements libres apparaissent en pointillés, toucher = choisir un meuble ; toucher un meuble = sa fiche (cartes exposées, gain par heure, changer, retirer)
- **🎨 Décor** (gratuit) : 5 papiers peints (rose, menthe, lavande, pêche, nuit) et 3 sols (chêne, noyer, damier)
- Cartes exposées en miniature holo (même shader que le classeur) ; sauvegarde de l'aménagement, avec rejet de tout ce qui est incohérent
- **Équilibrage** : un joueur assidu qui décore passe de 1,5 à 3,2 pièces/s en fin de partie ; toutes les cibles de `balance.test.ts` tiennent
- Vérifié (partie de test, format téléphone) : mode Aménager, pose d'un présentoir, d'une étagère et d'un meuble vitré, 8 cartes exposées, décor menthe + damier, revenu 0,5 → 1,1/s, aucune erreur
- Captures : `refs/captures/amenagement-*.jpg`

## Les 60 cartes illustrées ✅
- `src/game/creatures.json` : 55 nouvelles créatures originales (nom, élément, texte, description pour l'IA) + les 5 d'origine ; c'est la source unique du catalogue et des éléments de combat
- Génération ComfyUI (SDXL base, style « Poche douce ») : `comfy/make_set1.py` → 110 images (2 variantes par créature) → planches `refs/planches/set1-*.png` → choix `comfy/choix-set1.json` → `comfy/set_sheets.py apply` installe `public/cards/NNN.jpg` (640×823, 3,7 Mo au total)
- Éléments répartis : 20 braise / 20 marée / 20 feuille (environ) ; épiques et légendaire avec aura et pose dynamique
- Effet de bord trouvé par les tests : avec les vrais éléments, le palier 1 de l'arène devenait quasi imbattable (6 %) → adversaires à 85 % de force au départ, +2,7 % par palier ; toutes les cibles d'équilibrage tiennent

## Vérification finale à l'aveugle (agent Haiku 10/10) — « presque », 6,5/10
- Écran le plus réussi : la légendaire révélée (rayons, étincelles)
- Deux remarques venaient de la planche, pas du jeu : soldes différents (captures prises à des moments différents de la partie de test) et une carte « épique » qui était une rare (erreur de légende dans la consigne)
- Corrigé : texte plus grand sur téléphone (petits textes 12 → 13,5 px, onglets 13 px) ; numéro de page du classeur mis à jour dès le début du geste ; barres de vie de l'arène plus épaisses
- **Reste ouvert** : boutique 3D en volumes simples (boîte, comptoir) qui « font CG » à côté des cartes ; pas de PV chiffrés dans l'arène ; défauts connus de l'ouverture (phase 3) et des raretés (phase 4)
- fps : non mesurable de façon fiable ici (le panneau du navigateur était caché pendant la dernière mesure) — à mesurer sur un vrai téléphone

## Boutique : objets travaillés ✅ (sans critique : les 10 agents Haiku sont utilisés)
- **Comptoir** : bois à veinures (texture procédurale), coins arrondis, plinthe foncée, plateau en marbre pastel verni bordé d'un liseré doré, 3 panneaux moulurés avec rosace dorée
- **Boîte** : boîte cadeau (base + couvercle arrondis, papier à pois vernis), ruban satiné doré en relief dans les deux sens, nœud à deux boucles, étiquette « ×10 dont 1 premium ✦ »
- **Caisse enregistreuse** : formes arrondies, 8 touches rondes (crème et or), manivelle dorée
- **Étagère** : planche arrondie veinée, équerres galbées
- Bouton « Aménager » remonté entre les deux boutons de navigation (il masquait l'enseigne)
- Vérifié (partie de test, format téléphone) : rendu correct, aucune erreur ; 47 tests et build OK
- Captures : `refs/captures/boutique-objets-avant.jpg` / `-apres.jpg`

## Ailes : objets travaillés ✅ (sans critique : les 10 agents Haiku sont utilisés)
- Matériaux et formes partagés dans `src/scene/shopKit.ts` (bois clair/foncé veinés, bois de caisse, or, marbre, verre à arêtes dorées, boîtes arrondies)
- **Fournisseur** : porte peinte arrondie à panneaux, hublot cerclé d'or, poignée, plaque « LIVRAISONS », paillasson « BIENVENUE » ; **caisses à lattes** avec 3 boosters qui dépassent et pochoir « BOOSTERS »
- **Coffre** : corps et porte arrondis, charnières, rivets, cadran gradué, volant à 3 branches, pieds
- **Vitrine** : meuble en bois foncé à panneaux clairs, liseré doré, cage de verre aux arêtes dorées, lampe
- **Coin rachat** : table à plateau de marbre, pieds fuselés à boules dorées, balance dorée à deux plateaux (cartes d'un côté, pièces de l'autre), enseigne « RACHAT » suspendue
- **Meubles d'aménagement** : étagère (planche + lèvre dorée + équerres galbées), présentoir (socle, colonne de marbre cannelée d'or, anneau et plateau dorés), meuble vitré (bas à panneaux + boutons dorés, cage de verre, couvercle arrondi)
- Vérifié (partie de test, format téléphone, fournisseur niv. 3) : rendu correct, 60 fps dans le panneau, aucune erreur ; 47 tests, types et build OK
- Captures : `refs/captures/boutique-ailes-fournisseur.jpg`, `-meubles.jpg`, `-vitrine.jpg`, `-rachat.jpg`

## Arène : PV chiffrés ✅
- Chaque barre de vie, un peu plus haute (0,22), porte le chiffre « PV / max » en blanc cerné de violet ; le chiffre descend en même temps que la barre à chaque coup (et d'un coup quand on passe le combat)
- Vérifié (partie de test, format téléphone, combat palier 5) : lisible sur le vert comme sur le fond sombre, aucune erreur ; 47 tests et build OK
- Capture : `refs/captures/arene-pv-chiffres.jpg`

## Ouverture : 4 défauts du tour 5 corrigés (sans critique : les 10 agents Haiku sont utilisés)
- **Paquet plat** → bombé presque doublé (0,14 → 0,24), volume peint dans l'emballage (bords et soudures assombris, bosse éclairée en haut à gauche), couleurs un peu plus franches, paquet posé de trois quarts au repos, ombre portée plus sombre et décalée ; éclats du foil moins nombreux (on lisait de la poussière)
- **Logo délavé** → encre plus foncée, contour blanc épais, ombre portée ; le halo de rareté s'arrête désormais sur la ligne de déchirure et ne couvre plus le logo
- **Rayons « template »** → nouveau shader à trois couches : cœur blanc chaud, grands rayons de longueurs et de forces inégales séparés par de vrais vides, rayons fins à contre-sens parcourus de traînées qui filent vers l'extérieur
- **Centre taupe au climax** → l'assombrissement du fond épargne le centre (les bords plongent, le centre garde son violet) ; plus de voile jaune uniforme derrière la carte
- Vérifié (partie de test, booster légendaire forcé `?hit=4`, format téléphone) : aucune erreur ; 47 tests, types et build OK
- Planche : `refs/planches/ouverture-avant-apres.jpg` (captures `refs/captures/ouverture-*-avant/apres.jpg`)
- **Rareté illisible en moins d'une seconde** → bandeau sous la carte révélée : étoiles qui arrivent une à une puis le nom en capitales. Taille et couleur selon la rareté (commune 18-20 px sobre → légendaire 34-36 px, dégradé doré et lueur ; épique cuivre-rose ; rare lilas). Il entre en « pop » au moment du flash pour épique/légendaire et disparaît quand la carte part.
- Les 5 défauts ouverts du tour 5 sont traités. Captures : `refs/captures/revelation-bandeau-legendaire.jpg`, `-commune.jpg`

## V3 — Boutique de gestion avec clients (plan : `PLAN-V3.md`) — phase 1/5 ✅ · avancement V3 ≈ 15 %
Prototype en boîtes grises, derrière l'interrupteur `?tycoon=1` (l'ancienne boutique reste celle du jeu tant que ce n'est pas validé)
- Vue de dessus à 50°, pièce de 8 × 10 cases, murs du fond, porte au cadre vert, 3 étagères, vitrine, comptoir rose avec caisse
- Clients (capsules colorées, ~0,9 case, dandinement, ombre au sol) : porte → étagère (2,5–4,5 s) → file au comptoir → paie (« 🛍️ +1 ») → sortie ; 25 % repartent sans acheter, 30 % regardent un 2e meuble
- Glisser = se déplacer (la case attrapée reste sous le doigt), pincer ou molette = zoomer (0,8–2,6)
- Logique pure et testée : `src/tycoon/grid.ts` (A* 8 directions), `src/tycoon/sim.ts` (6 tests : aucun client coincé sur 15 min, file servie dans l'ordre, jamais dans un meuble) ; rendu `src/tycoon/TycoonScene.ts`
- 60 fps dans le panneau (format téléphone), aucune erreur ; 53 tests et build OK

| Tour | Critique | Défaut corrigé | Résultat |
|---|---|---|---|
| 1 | H1 : **non** | pièce à 50 % de la hauteur, caisse confondue avec les étagères, entrée peu visible, clients petits | élévation 45→50°, zoom 1,15→1,45 (≈ 68 % de la hauteur), comptoir rose + caisse, cadre de porte vert, têtes plus grosses, tenues plus franches |
| 2 | H2 : **oui** | — | restent mineurs : comptoir touché par le bord droit, moitié basse de la pièce vide, 5–6 clients seulement, porte près du bord gauche, clients minuscules en vue dézoomée |

Planches : `refs/planches/v3-proto-tour1.jpg`, `-tour2.jpg`.

### Phase 2/5 — l'argent vient des ventes ✅ (avancement V3 ≈ 35 %)
- **Ventes** (`src/tycoon/sales.ts`, pur) : chaque client qui paie apporte ses pièces directement (« +🪙 6,0 » au-dessus de la caisse) ; plus de caisse à encaisser en mode gestion (l'ancien contenu est versé une fois)
- **Réserve** : ~4 h de ventes (+4 h par niveau de coffre) ; **Réassort** = payer le fournisseur (40 % du prix, −5 % par niveau de fournisseur) ; les sachets sur les étagères suivent la réserve ; rayons vides → clients déçus (📦), bouton Réassort rouge qui pulse
- **Prix** en 4 crans (−20 %, normal, +25 %, +50 %) ; **réputation** 1–5 ★ = moyenne glissante de la satisfaction ; affluence 0,4 + 0,15 × ★
- **Bulles de pensée** (≈ 40 px) : 😊 😍 ✨ / pièce + flèche rouge (trop cher), 📦 (rupture), ⏳ (file pleine) ; les plaintes passent aussi en message en haut
- **Absence** : ventes au rythme attendu jusqu'à épuisement de la réserve, réputation qui glisse (vers 1,8 ★ si les rayons restent vides) ; message « tes clients ont acheté N articles »
- **Menu ☰** : boosters, boîte, améliorations (textes adaptés : comptoir = articles plus chers, coffre = réserve), revente des doublons
- 4e étagère devant (la moitié basse n'est plus vide), plus de clients (1 toutes les 2,6 s, 20 max), cadrage recalculé selon la place libre au-dessus du panneau
- **Bug corrigé** (présent depuis la phase 1) : un client qui décidait de partir disparaissait sur place au lieu de marcher jusqu'à la porte
- **Équilibrage** (`npm run balance` → `refs/equilibrage.txt`, 14 jours) : assidu −15 % de revenus boutique par rapport à la caisse (collection complète J10 au lieu de J7), occasionnel −4 % ; constantes calées sur 4 h simulées et verrouillées par un test (±10 %)
- 63 tests (dont 10 sur les ventes, 1 sur la sortie par la porte), types et build OK ; 60 fps dans le panneau, aucune erreur

| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | H3 : **non** | bulles ~20 px et icône « trop cher » (💸) méconnaissable ; réserve vide peu signalée ; montants jaunes peu contrastés ; petits textes | bulles ×1,35 et plus haut, pièce + flèche rouge, bouton Réassort rouge + texte rouge, montants blancs cernés, textes ≥ 13 px |
| 2 | H4 : **non** | le temps de vente restant (l'info clé) en gris ~11 px ; bouton rouge 3,5:1 ; boutons de prix 28 px | encre à 14 px, rouge plus foncé (#c0392b, ≈ 5,4:1), boutons de prix 40 px — **corrigé et vérifié par capture, pas revu par un critique** (budget de la phase atteint) |

H4 a confirmé que les défauts du tour 1 étaient réglés (bulles ~45 px, alerte de réserve vide nette, étoiles 3,9 → 3,2). Planches : `refs/planches/v3-phase2-tour1.jpg`, `-tour2.jpg` ; panneau final : `refs/captures/v3-p2c-panneau-vide.png`. Critiques V3 utilisés : **4 / 10**

### Phase 3/5 — construction ✅ (avancement V3 ≈ 55 %)
- **Plan sur la grille** (`src/tycoon/layout.ts`, pur, 13 tests) : comptoir, file et porte fixes ; on pose où l'on veut tant que la caisse et chaque meuble restent accessibles depuis la porte (raison du refus affichée)
- **Meubles** : rayon (+8 % de clients au-delà de 4 ; les 4 premiers offerts, puis 20 000 × 1,5ⁿ), plante (+3 %, 5 max, 8 000), vitrine (4 cartes ×1,5), présentoir (1 carte ×2, qui tourne), étagère murale (3 cartes, contre un mur du fond) — mêmes prix et revenus que la boutique classique
- **Bouton 🛠️ Aménager** : quadrillage, catalogue 3 × 2 (nom, effet en vert, prix), aperçu vert/rouge qui suit le doigt, Tourner / Annuler / Poser ; toucher un meuble → Déplacer (gratuit), Tourner, Cartes, Retirer (moitié remboursée, toujours au moins un rayon) ; le meuble posé s'illumine et reste sélectionné
- **Agrandir** : 8×10 → 8×12 → 10×12 → 10×14 → 12×14 (50 000 × 2,2ⁿ), les rangées gagnées s'illuminent, la vue se recentre
- **Cartes exposées** : toucher une vitrine/un présentoir/une étagère → fiche case par case (cartes les plus rentables proposées en premier) ; les vraies cartes apparaissent sur les meubles
- **Reprise automatique** des meubles de la boutique classique (et de leurs cartes) au premier passage ; plan validé au chargement (un meuble devenu impossible est remboursé)
- Les clients recalculent leur chemin quand le plan change (test : 15 min avec pose, agrandissement et retrait en route, personne ne traverse un meuble ni ne reste coincé)
- 76 tests, types et build OK ; 60 fps dans le panneau, aucune erreur

| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | H5 : **non** | catalogue sans effet (prix seul) ; Plante et Agrandir coupés au bord ; rien ne signalait le meuble posé ni l'agrandissement | effet en vert sur chaque meuble, catalogue en 3 × 2, cases qui s'illuminent, meuble posé sélectionné |
| 2 | H6 : **non** (confirme les corrections du tour 1) | pas de bouton Tourner sur un meuble posé ; boutique agrandie qui touche le bord droit ; boutons ~36 px ; bouton désactivé peu contrasté | Tourner sur place, marge autour de la pièce, boutons 44 px, bouton désactivé lisible, montants jamais coupés — **corrigé et vérifié par capture, pas revu par un critique** (budget de la phase atteint) |

Planches : `refs/planches/v3-phase3-tour1.jpg`, `-tour2.jpg` ; vérification finale : `refs/captures/v3-p3c-selection-tourner.jpg`. Critiques V3 utilisés : **6 / 10**

### Phase 4/5 — personnel et événements ✅ (avancement V3 ≈ 75 %)
- **Personnel** (`src/tycoon/staff.ts`, ☰ › Personnel, payé une fois) : vendeur derrière le comptoir (3 niveaux : encaisse 1,5× / 2× / 2,7× plus vite, 60 000 → 400 000), magasinier qui va de rayon en rayon et refait le réassort sous 25 % — **aussi pendant l'absence** (200 000), agent d'entretien qui ramasse les papiers (80 000) ; casquette et tablier de couleur pour chacun
- **Papiers** : ~12 % des clients en jettent un en partant (14 au plus) ; −0,6 de satisfaction près d'un meuble (bulle 🗑️) ; on les ramasse d'un toucher ; hors ligne sans agent, la réputation tend 0,3 ★ plus bas
- **Conseils** : chaque plainte affichée en haut dit quoi faire (Réassort, former un vendeur, ramasser / embaucher un agent)
- **Collectionneur** (toutes les 4–7 min en ligne, s'il y a un doublon) : tenue dorée, couronne, cercle doré qui pulse, bulle 🃏 ; on le touche → il achète ton doublon le plus rare 6× le rachat + une demi-heure de revenu ; tu en gardes toujours un
- **Affluence** (toutes les 5–8 min en ligne) : ×2 clients pendant 45 s, compte à rebours en haut
- **Bilan du jour** (☰ › Bilan) : visiteurs, ventes (dont pendant l'absence), chiffre d'affaires, satisfaction moyenne, plaintes par sorte ; la veille en une ligne
- Message d'absence : « ton magasinier a commandé N articles »
- 88 tests (12 nouveaux : personnel, absence avec magasinier, bilan, collectionneur, papiers/ménage, vendeur, collectionneur dans la boutique), types et build OK ; 60 fps dans le panneau, aucune erreur

| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | H7 : **non** | papiers à peine visibles ; file pleine et papiers ne disent pas quoi faire ; collectionneur difficile à repérer (~20 px, doré pâle) | papiers 2× plus gros et colorés, conseil d'action dans chaque plainte, collectionneur 1,3× plus grand avec cercle doré pulsant — **corrigé et vérifié par capture, pas revu par un critique** (1 critique prévu pour cette phase) |

Planches : `refs/planches/v3-phase4-tour1.jpg`, `v3-phase4-corrige.jpg`. Critiques V3 utilisés : **7 / 10** (il en reste 3 pour la phase 5)

### Mise en ligne ✅ — https://gabetv.github.io/tcg/ (dépôt https://github.com/gabetv/tcg)
- Dépôt git local (sans `refs/` ni `comfy/`), `README.md`, publication automatique sur GitHub Pages (`.github/workflows/pages.yml` : tests, build, déploiement)
- En ligne, la boutique de gestion s'ouvre par défaut (`?classic=1` pour l'ancienne) ; chemins relatifs vérifiés en servant le build depuis `/poche-douce/`
- Chaque envoi sur `main` republie le site (tests compris) ; identité des commits = adresse anonyme GitHub (`gabetv@users.noreply.github.com`) ; Pages activé en « GitHub Actions »

### Phase 5/5 — rendu final ✅ livré, critiques jamais à « oui » (avancement V3 ≈ 95 %)
- Habillage dans le style du jeu (`src/tycoon/decor.ts` + kit `shopKit`) : gondoles en bois double face garnies de sachets (ils suivent la réserve), vitrines verre et or avec les vraies cartes (reflets en diagonale, dessus vitré), présentoir marbre cannelé d'or, étagère murale à cartes encadrées, plantes en pot, comptoir bois + marbre veiné + panneaux roses + caisse ; ombres douces au sol
- Pièce : papier peint rayé, lambris en bois clair, cimaise dorée, enseigne « POCHE DOUCE », porte menthe à poignée dorée ; sol parquet en quinconce ou damier à joints ; ombre au pied des murs
- **Décor au choix** (Aménager › 🎨 Décor, gratuit) : 5 papiers peints × 3 sols, partagés avec la boutique classique
- Clients : cheveux de 7 couleurs (parfois une houppe), joues roses
- Cadrage par défaut : la pièce remplit la hauteur libre (zoom auto jusqu'à 2×)
- 88 tests, types et build OK ; 60 fps dans le panneau (format téléphone), aucune erreur

| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | H8 : **non** | marbre et verre en aplat, pas d'ombres | marbre à veines larges vernis, reflets peints sur le verre, ombres de contact, damier à joints |
| 2 | H9 : **non** | la pièce ne couvre que ~36 % de la surface jouable | cadrage plein écran en hauteur (zoom auto jusqu'à 2×), ombres rondes sous les petits objets |
| 3 | H10 : **non** (confirme les ombres) | matériaux et personnages encore « jouet » : veinage du marbre trop discret, bois sans grain visible, clients en capsules, boosters en aplats | **non corrigé** — plus de critique disponible ; à juger sur téléphone |

**Les critiques n'ont jamais dit oui sur le rendu final.** Ce qui reste : formes simples (boîtes arrondies, capsules) qui lisent « jouet » ; une vraie passe d'art passerait par des modèles faits à part (Blender, GLB) pour les clients et les meubles héros.
Planches : `refs/planches/v3-phase5-tour1.jpg` → `-tour3.jpg`. Critiques V3 utilisés : **10 / 10**

### Interface et finitions ✅ (sans critique : les 10 + 10 agents Haiku sont utilisés)
- **Thème commun** (`src/theme.css`, chargé après les styles de base) : crème + prune + or, cartes à liseré blanc et ombre douce, boutons en relief (prune pour l'action principale, appui qui s'enfonce), barres de progression creusées
- **Barre du haut** : pastilles à icône ronde colorée (collection menthe, boosters rose, pièces dorées)
- **Onglets** : barre arrondie, onglet actif sur fond lavande, pastille de nombre bordée de blanc
- **Boutique** : réputation dans un bloc doré, réserve en jauge épaisse, **Réassort doré** (rouge quand la réserve est basse), prix en **sélecteur à curseur**, boutons ronds 🛠️ et ☰, menu ☰ en liste, messages en bulle prune, catalogue d'aménagement en cartes blanches à icône
- **3D** : bois au grain plus fin et plus visible, visages des personnages (grands yeux à reflet, sourire), lumière chaude venue d'en haut à gauche (seulement dans la boutique)
- Vérifié au format téléphone : boutique, Aménager, menu, retour d'absence, ouverture, classeur, arène ; 60 fps, aucune erreur ; 88 tests et build OK
- Planche : `refs/planches/ui-theme.jpg`

### Vue rapprochée ✅ (sans critique)
- **Zoom** (pincer, molette) jusqu'à 4,2× : au-delà de 2,1× la caméra s'abaisse de 50° à 22° et vise la hauteur des têtes ; le zoom se fait vers le doigt ; en gros plan on peut glisser jusqu'à chaque coin
- **Double toucher** : gros plan sur l'endroit touché, puis retour à la vue d'ensemble
- **Toucher un client** : la caméra le suit en gros plan, avec une étiquette (prénom, satisfaction en étoiles, ce qu'il fait) ; toucher l'étiquette ou glisser arrête ; s'il sort, retour à la vue d'ensemble
- **Intro** : à la première ouverture de la boutique, gros plan devant le comptoir, puis la caméra recule sur toute la pièce (2,2 s) ; un toucher l'interrompt
- Vérifié au format téléphone : intro, zoom, double toucher, suivi ; aucune erreur
- **Incident en ligne réglé** : la source de Pages était restée sur « Deploy from a branch », donc une 2e publication servait le `index.html` source (écran vide, `/src/main.ts` 404). Source passée à « GitHub Actions », publication relancée, site vérifié

### Ouverture automatique et finitions 3D ✅ (sans critique)
- **Ouvrir** : bouton « ⏩ Ouverture auto » (déchire, révèle, s'attarde sur les rares, enchaîne ; un toucher l'arrête ; réglage mémorisé), « ⚡ Tout révéler », et au récap « Booster suivant (N) » sans repasser par le classeur. ~12 s par booster en auto
- **Personnages** : jambes (pantalon + chaussures), bras et mains, marche bras/jambes en opposition, gestes au travail, sac rose après un achat
- **Sachets** sur les gondoles : vraie face de booster (dégradé, bords sertis, médaillon mascotte, reflet)
- **Ombres portées** peintes au sol (une couche, un seul tracé) : chaque meuble projette sa silhouette vers l'avant. Les ombres temps réel de three.js ne s'affichaient pas : abandonnées
- **Sol légèrement sous le blanc** (0xe4dedb) : la lumière saturait le sol à plus que le blanc, ce qui effaçait toutes les ombres au sol (contact, personnages)

## V4 — Gestion par rayon (plan : `PLAN-V4.md`) ✅ livré (sans critique)
- **Chaque rayon a son produit, son prix et son stock** (`src/tycoon/sales.ts`). Toucher un rayon ouvre sa fiche : 🎴 Boosters / 🎁 Coffrets (×3 le prix, ~26 % d'acheteurs, rayon qui tient plus longtemps) / 🛡️ Protège-cartes (petit prix, ~94 % d'acheteurs, clients ravis) ; prix − / + par pas de 10 % (60 %–200 % du conseillé) avec la tête des clients (😍 😊 😐 😠) et la part qui achète ; jauge du rayon ; **📦 Ouvrir un carton** (on paie ce qui manque)
- **Barre du bas simplifiée** : réputation, remplissage des rayons (« 1 rayon vide ! »), **📦 Tout remplir**, aménager, menu ; plus de sélecteur de prix global
- **3D** : chaque produit a son allure (sachets, coffrets violet et or, paquets d'étuis) ; chaque rayon se vide à son rythme ; panneau **⚠️ VIDE** qui flotte au-dessus d'un rayon vide ; étiquette de prix en vue rapprochée ; **carton qui tombe, s'ouvre, et les articles se rangent un à un** (aussi quand le magasinier le fait)
- **À la main** : toucher le comptoir quand quelqu'un paie l'encaisse tout de suite (+15 % de pourboire)
- **Onglet Ouvrir** : « 🛒 Booster » à côté du paquet, et quand il n'y en a plus « Booster / Boîte ×10 » sur la table (aussi depuis le classeur)
- Calibrage gardé : au prix conseillé, des rayons de boosters rapportent net l'ancienne caisse (test) ; 4 rayons pleins = ~4 h de ventes ; anciennes sauvegardes : réserve et prix globaux répartis dans les rayons (test)
- 89 tests, types et build OK ; vérifié au format téléphone : fiche rayon, changement de produit, carton, VIDE, achat dans Ouvrir, encaissement au comptoir

### Missions du jour ✅ (sans critique)
- `src/tycoon/missions.ts` : 3 missions par jour (« Vendre N articles » toujours, plus 2 tirées selon la date) : encaisser à la main, ouvrir des cartons, ramasser des papiers, clients ravis, ouvrir des boosters, vendre des coffrets / protège-cartes (seulement si un rayon en vend), atteindre une réputation
- Récompense à récupérer : 12 à 20 min de revenu (au moins le prix d'un booster) ou un booster ; seules les actions en jeu comptent (pas l'absence)
- Bouton 🎯 dans la barre, pastille dorée + nombre quand une récompense attend, annonce prioritaire « Mission accomplie »
- 5 tests (tirage stable par jour, pas de mission impossible, accomplie/récupérée une fois, palier de réputation, sauvegarde) ; 94 tests en tout

### Ton personnage dans la boutique ✅ (sans critique)
- Un personnage à toi (tenue prune, casquette dorée, étoile, anneau prune au sol, étiquette « ⭐ Toi ») fait **toutes les actions à la main**, l'une après l'autre (file de 8 tâches, dans `ShopSim.player`) :
  - toucher un **papier** → il y va et le ramasse (accroupi)
  - **📦 Ouvrir un carton** (fiche rayon) ou **Tout remplir** (une tournée) → il porte le carton dans ses bras jusqu'au rayon, le range ; on paie à l'arrivée ; le bouton dit « Carton en route… »
  - toucher le **comptoir** → il passe derrière la caisse et encaisse le client qui paie (+15 % de pourboire) ; il y reste, les touchers suivants sont immédiats
  - toucher le **sol** → il y va
- L'étiquette montre la tâche en cours et ce qui attend (🧹 📦 🪙 👣 +N) ; les missions comptent ses actions
- 2 tests (enchaînement papier puis carton, retour à la caisse) ; 96 tests en tout

### Modèles faits dans Blender ✅ (sans critique)
- `tools/blender/kit.py` fabrique le kit par script (Blender 5.2, sans interface) et l'exporte en `public/models/kit.glb` (640 Ko). Reconstruction :
  `"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup --python tools/blender/kit.py -- public/models/kit.glb [aperçu.png]`
- **Personnages** : torse en haricot, 5 coiffures (carré à frange, chignon, épis, queue de cheval, boucles), casquette à visière (personnel, toi), baskets à semelle claire, couronne à pointes et gemme (collectionneur). Chaque pièce a son origine au point d'ancrage du jeu : l'animation ne change pas
- **Boutique** : 2 plantes (grandes feuilles ; buisson fleuri), caisse enregistreuse (socle, tiroir, clavier, écran, rouleau de ticket)
- `src/scene/models.ts` charge le kit au démarrage (8 s au plus) ; interrupteur `CONFIG.models` ; sans le fichier, les formes simples reviennent
- Planche d'aperçu rendue par Blender (Eevee) pour vérifier les formes avant intégration ; 3 tours de corrections (visière disparue, frange, feuilles)
- **Meubles** (`tools/blender/furniture.py` → `public/models/furniture.glb`, 470 Ko) : gondole (montants cintrés, dos à lames, fronton à liseré doré, rails de prix dorés), vitrine (panneaux en relief, moulures dorées), présentoir (colonne cannelée, bagues dorées), étagère murale (banc à portes, équerres), comptoir 2 cases (panneaux roses encadrés, plateau de marbre veiné). Arêtes adoucies (biseau) ; coordonnées de texture en boîte : le jeu y pose son bois veiné, son or et son marbre (matières nommées par rôle). Les articles, le verre et les cartes restent faits par le jeu. Planche : `refs/planches/meubles-blender.png`

### Animations de la boutique ✅ (sans critique)
- **Personnages** : tête sur un pivot au cou ; respiration à l'arrêt ; clignement des yeux (toutes les 2–5 s) ; ils regardent autour d'eux en rayon, dans la file et en attendant
- **Réactions** (avec la bulle) : petit saut bras en l'air (content, bon plan), non de la tête (trop cher, sale), épaules qui tombent (rupture, attente), penché vers la vitrine (émerveillé) ; **ton personnage saute et tourne** quand une mission est accomplie
- **Article en main** : le client porte ce qu'il a pris (couleur du produit) jusqu'à la caisse, puis le sac rose
- **Décor** : porte à deux battants vitrés qui s'ouvrent quand quelqu'un approche ; à chaque vente le tiroir-caisse sort et une pièce d'or saute en tournant ; les feuillages des plantes ondulent

## Suite
- **Rendu** : clients et meubles héros modélisés à part (Blender → GLB), grain du bois et veinage plus marqués
- Performances sur un vrai téléphone (nombre de meubles et de clients au maximum)
- Mesurer les fps et tester le gyroscope sur un vrai téléphone
- 2e extension de cartes (le pipeline d'illustration est prêt)
- 56 illustrations manquantes (pipeline ComfyUI prêt, légendaire à refaire en img2img)
- Défauts connus de l'ouverture (phase 3) et des raretés (phase 4) dans les sections ci-dessus

Agents Haiku utilisés : 10 / 10

## Graphismes de la pièce (socle de maquette, fenêtres, affiches, appliques)
- La boutique est posée sur un socle de maquette rose poudré (filets dorés, liseré de bois au bord du sol) avec son ombre douce sur la table ; trottoir pavé devant la porte.
- Moulures en bois foncé et filet doré en haut des murs.
- `src/tycoon/dressing.ts` : fenêtres sur la rue (ciel pastel, façades, arbres, croisillons, rideaux noués, pot de fleurs) avec une tache de soleil au sol dans le sens des ombres peintes ; affiches encadrées (Nouveau, Tournoi, Échange, Légendaire) ; appliques allumées de part et d'autre de l'enseigne (halo chaud sur le mur).
- Placement automatique (`dressWalls`) sur les cases de mur sans meuble adossé, refait à chaque changement de plan.
- Sol : carreaux nuancés un à un, mouchetés, reflet en diagonale ; parquet à lames de teintes différentes, veinures et nœuds ; textures à 96 px par case.
- Vérifié dans le navigateur (vue mobile, zoom large et rapproché, thèmes Damier et Nuit + Chêne). Pas mesuré sur un vrai téléphone ; aucun critique neuf (plafond atteint).

## Déchets lisibles
- `src/tycoon/litter.ts` : trois déchets reconnaissables (sachet de booster déchiré + papier froissé, deux boules de papier, gobelet couché avec flaque de café) sur une tache au sol, 1,6× la taille réelle pour se voir en vue d'ensemble.
- Bulle 🧹 orange qui flotte au-dessus de chaque déchet (toujours visible, plus petite en vue rapprochée) ; toucher la bulle ou la case envoie ton personnage ramasser.
- Les deux premiers papiers de la session affichent une explication : quoi faire et pourquoi (sol sale = clients moins contents).

## Petites interactions (toucher pour le plaisir)
- Enseigne : elle se balance, des étincelles ✨💜 en sortent.
- Affiches : elles basculent et reviennent, une petite étoile ou un trophée monte.
- Appliques : on les éteint (🌙) et on les rallume (💡) une à une.
- Fenêtres : les rideaux s'agitent, un oiseau 🐦 ou un soleil ☀️ passe.
- Porte : elle s'ouvre un moment, 🔔.
- Plantes : elles frétillent, 💚🍃.
- Ton personnage (le toucher, ou sa case quand il est arrêté) : saut, tour sur lui-même, 👋.
- Un client touché (on le suit déjà en vue rapprochée) : il sautille ou secoue la tête et montre son humeur (😍 😊 😐 😠).
- Emojis en 3D (`emote`), plus petits en vue rapprochée.

## Bruitages
- `src/audio/sfx.ts` : sons synthétisés en direct (Web Audio), aucun fichier. Démarrent au premier toucher, s'arrêtent quand l'onglet est caché.
- Boutique : enseigne (scintillement), affiches et rideaux (froissement), oiseau (pépiement), appliques (clic), porte (clochette), plantes (bruissement), ton personnage (boing), client (petit air content, neutre ou grognon), vente (pièce), papier qui tombe (discret), papier ramassé (balai + note), collectionneur (fanfare), meubles et papiers touchés (petit « pop »), boutons (clic léger).
- Un même son ne se répète pas plus vite que 0,14 s (ventes en rafale).
- Menu ☰ : « 🔊 Son : activé / 🔇 Son : coupé » (gardé dans le navigateur, clé `pd-sound`).
- Vérifié en déclenchant chaque son dans le navigateur ; pas encore écouté sur un vrai téléphone.

## Caisse tenue à la main
- Sans vendeur, un client ne paie que si ton personnage est arrêté derrière le comptoir (`ShopSim.tillManned`). Sinon il attend : bulle 🛎️ « Il n'y a personne à la caisse ! » à 2,5 s, −0,7 de satisfaction à 10 s et à 22 s.
- Sonnette 🛎️ au-dessus de la caisse tant qu'un client attend ; la toucher (ou le comptoir) renvoie ton personnage à la caisse.
- Vendeur embauché (niveau 1 et plus) : il tient la caisse à ta place. Les ventes en ton absence ne changent pas.

## Ouverture des boosters : son et vibration
- Bruitages : paquet touché, déchirure qui suit le doigt, bande arrachée, paquet qui tombe, cartes qui sortent, retournement, note selon la rareté, montée de suspense avant une rare, accord épique, fanfare légendaire, nouvelle carte.
- Vibrations (Android) sur le paquet qui cache une rare, la déchirure, le suspense, l'épique et la légendaire. Elles suivent le réglage du son.

## Rang de la boutique (`tycoon/rank.ts`)
- Six rangs : Petite échoppe → Boutique de quartier (120 ★) → Boutique réputée (450) → Repaire des joueurs (1 200) → Temple des collectionneurs (3 000) → Légende de la ville (7 000).
- Prestige : +1 par vente, +2 par client ravi, +15 par mission récupérée ; ventes en ton absence pour un quart.
- Chaque rang : boosters premium + pièces, +6 % de clients et +3 % sur les prix par rang, un décor débloqué (papiers peints Citron, Or royal, Ciel étoilé ; sols Marbre, Damier menthe).
- Pastille des étoiles : icône du rang et petite barre ; la toucher ouvre la liste des rangs. Passage de rang fêté (son, flash, cadeau), y compris au retour d'une absence.

## Musique (`audio/music.ts`)
- Boucle douce composée en direct (boîte à musique, basse, nappe ; fa majeur, 76 bpm). Menu ☰ : « 🎵 Musique ». Coupée aussi avec le son.

## Premier lancement guidé
- Nouveaux joueurs seulement (`economy.tuto`) : 1) toucher un rayon, 2) ouvrir un carton, 3) la caisse et une vente, 4) ramasser un papier (un papier tombe exprès), puis où aller ensuite. Chaque étape se valide toute seule ; bouton « Passer ».
- Vérifié dans le navigateur sur une sauvegarde neuve ; pas encore essayé sur un vrai téléphone, sons non écoutés.

### Agrandir la boutique (travaux)
- **7 niveaux** (`LEVELS`, `src/tycoon/layout.ts`) : Petite boutique 8×10 → Boutique 8×12 → Belle boutique 10×12 → Grande boutique 10×14 → Magasin 12×14 → Grand magasin 12×16 → Palais des cartes 14×16 ; prix 50 000 × 2,2ⁿ (jusqu'à 2,6 M)
- **Rang demandé** : aucun pour le 1er, puis rang 1 à 5 de la boutique ; **+5 % de clients** par niveau (aussi pendant l'absence)
- **Travaux en temps réel** : 30 s, 2, 5, 10, 20, 30 min ; la boutique reste ouverte et les travaux avancent en ton absence ; **⚡ Finir maintenant** = 30 % du prix × ce qu'il reste
- **Chantier en 3D** (`src/tycoon/site.ts`) : la pièce prend sa nouvelle taille, les cases gagnées sont couvertes de planches, fermées par une rubalise, avec plots, briques, escabeau, sable, un ouvrier (casque jaune, gilet orange) qui va et vient et tape du marteau, et une pancarte « 🚧 Travaux 42 % · encore 1 min 20 » ; la caméra va voir le chantier au lancement
- **Où** : ☰ › 📐 Agrandir la boutique, la tuile Agrandir du mode 🛠️ Aménager, ou toucher le chantier. Fin des travaux : cases qui s'illuminent, fanfare, message
- Corrigé au passage : la barre d'avancée de la fiche des rangs ne s'affichait pas
- 102 tests (2 nouveaux : travaux, rang, finir plus tôt, sauvegarde ; bonus de clients)

### Personnages plus soignés
- **Casquettes** du joueur et des employés remontées au-dessus des sourcils, avec une visière : leur visage se voit enfin (avant, la calotte descendait sous les yeux)
- **Visages** : yeux 20 % plus grands avec un reflet net, sourcils doux (air aimable), petit nez, joues roses pour tous
- **Fini de figurine en vinyle** (matières des personnages seulement) : reflet satiné, lumière de contour douce, teinte plus sombre et saturée vers les pieds, plus chaude vers la tête
- Bras un peu plus épais, boutons sur la chemise des clients, baskets de couleur (blanc, rose, menthe, moutarde, bleu)

| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | Sonnet : **non** (après un peu meilleur qu'avant) | matières plates « CG » ; petits yeux, collectionneur renfrogné ; mains et pieds peu lisibles ; cheveux lisses | lumière de contour, yeux + reflets, sourcils doux, baskets de couleur |
| 2 | Sonnet : **non** (yeux corrigés, matières encore plates) | pas de reflet ni de dégradé | fini satiné + dégradé de hauteur — **vérifié par capture, pas revu par un critique** (plafond de 2 tours) |

Suite : mains plus grosses (rayon 0,056) ; anneau de lumière satiné sur les cheveux des clients (shader des personnages).

### Coiffures à mèches (Blender, `tools/blender/kit.py`)
- Stries qui partent de l'épi et tournent un peu, pointes arrondies au bord, frange en mèches effilées
- Silhouettes exagérées pour se lire sur téléphone : carré large aux oreilles, chignon torsadé haut, queue de cheval en trois mèches qui dépasse, pics plus nombreux, boucles de tailles variées (aucune devant le visage)
- Critique : calottes lisses **corrigé** ; restait « carré, chignon et queue se confondent » → volumes exagérés, **vérifié sur la planche et en jeu, pas revu par un critique** (plafond de 2 tours). Reste mineur : teinte unie des cheveux

### Boosters en rayon, bundles et goodies
- **Sachets de boosters bombés** en rayon, plus grands : gonflés au milieu, sertis crantés en zigzag en haut et en bas, grande étoile blanche sur la face
- **3 nouveaux produits** pour les rayons (`PRODUCTS`, `src/tycoon/sales.ts`), revenu par visite du même ordre qu'un booster (test) :
  - 📒 **Classeurs** (dès le début) : 1,5× le prix d'un booster, ils partent bien
  - 📦 **Bundles** (rang « Boutique de quartier ») : boîte rose et violette, fenêtre sur 5 sachets en éventail, pastille dorée « +1 promo » ; 6× le prix, peu d'acheteurs, le rayon dure des heures
  - 🧸 **Peluches de la mascotte** (rang « Boutique réputée ») : assise, grosse tête au visage brodé, bras, petons, pousse à deux feuilles, en rose, menthe, lilas ou pêche ; clients ravis (+0,7 de satisfaction)
- Produit verrouillé : 🔒 grisé dans la fiche du rayon, avec le rang demandé ; les rangs annoncent « bundles 📦 » et « peluches 🧸 »
- 103 tests (1 nouveau : verrouillage par rang, équilibre des revenus, sauvegarde)
| Tour | Critique | Défaut | Correction |
|---|---|---|---|
| 1 | Sonnet : **non** | peluches lues comme des œufs ; sachets confondus avec des livres ; classeurs façon livres ; fenêtre du bundle peu lisible | mascotte assise en 4 couleurs ; sachets plus grands, sertis crantés, étoile ; liseré clair sur les bundles — **vérifié par capture, pas revu par un critique** (plafond de 2 tours). Suite : classeurs posés de biais avec dos sombre, trois anneaux argentés et une carte vedette dans une pochette ; fenêtre des bundles agrandie, sachets cernés |

### Commandes spéciales, cadeau du jour, publicité
- **📋 Commandes spéciales** (`src/tycoon/orders.ts`) : un client cherche une carte précise (surtout des communes, parfois une légendaire) et la paie 8× le rachat + 10 min de revenu ; une nouvelle toutes les 2 h, 3 au plus, chacune attend 24 h ; on livre un doublon (on garde toujours un exemplaire), +10 ★ de prestige ; on peut refuser. ☰ › Commandes ; la ligne d'aide en bas et la pastille du ☰ préviennent quand une commande peut être livrée
- **🎁 Cadeau du jour** (`src/tycoon/daily.ts`) : un par jour du calendrier, série de 7 (pièces, 1 puis 2 puis 3 boosters, jour 7 : booster premium + 1 h de revenu) ; un jour manqué, retour au jour 1 ; la fiche s'ouvre toute seule à l'arrivée (après le guide)
- **📣 Publicité** (`src/tycoon/ads.ts`) : affiches ×1,3 clients 20 min, radio ×1,6 30 min (rang 1), télé ×2 45 min (rang 3) ; prix en minutes de revenu (au moins 2 000 / 8 000 / 30 000) ; une à la fois ; compte aussi pendant l'absence, au prorata
- Tout est dans la sauvegarde (relu prudemment) ; 110 tests (7 nouveaux)

### Objets de collection (`src/game/goodies.ts`, modèles `src/tycoon/goodieModels.ts`)
- **17 objets en 3 familles**, de Commun à Légendaire : 🐉 figurines des créatures (Mochilapin, Poussibraise, Baleinuage, Brasaurus, Léviathou, Mochilapin couronné en or), 📦 boîtes de boosters scellées (Braise, Marée, Feuille, Arc-en-ciel holo, Première édition), 🎀 goodies (pin's, porte-clés, mug, dé à 20 faces doré, tapis de jeu roulé, carte géante encadrée)
- **Où les trouver** : en ouvrant un booster (6 %, 18 % dans un premium ; « 🎁 Bonus : … » dans le récap) ; 🎰 capsule mystère (6 min de revenu, au moins 1 500)
- **💎 Vitrine aux trésors** (🛠️ Aménager, 25 000 × 1,6ⁿ) : socle bois et or, cloche de verre, 3 objets en 3D ; chaque objet exposé fait venir +2 / 3,5 / 6 / 10 % de clients selon sa rareté ; on touche la vitrine pour choisir
- **🏆 Mes objets** (☰) : familles avec les objets manquants en « ??? », revente des doubles (on garde un exemplaire et ceux exposés), **famille complète : +5 % de clients pour toujours** (aussi pendant l'absence)
- 114 tests (4 nouveaux : tirage par rareté, chance en booster, capsule/doubles/famille, vitrine + sauvegarde)

### Vue à la première personne (👁️ dans la barre de la boutique)
- On voit la boutique par les yeux de ton personnage (à 1 m du sol, champ de vision 62°) : la caméra du jeu ne bouge pas, c'est la boutique qui est placée autour d'elle ; ton personnage est caché, la pièce se ferme (murs de devant, plafond crème avec plafonniers)
- **Glisser** : tourner la tête (gauche/droite, haut/bas, bornés) ; **toucher le sol** : marcher ; en marchant, le regard suit la direction (sauf si tu viens de regarder ailleurs) ; léger balancement des pas
- **Toucher un meuble** : ton personnage va devant (sur un grand côté pour les rayons, côté face pour la vitrine aux trésors), regarde l'objet, recule d'un demi-pas et baisse les yeux : gros plan sur les sachets, les objets de collection, les cartes ; la fiche du meuble s'ouvre comme d'habitude
- **Toucher un client** : il sautille et fait coucou 👋
- 🗺️ pour revenir à la vue d'ensemble (cadrage et champ de vision rétablis) ; passer en mode Aménager ressort de la vue
- Vérifié dans le navigateur (gros plans rayon et vitrine, glisser, retour) ; pas sur un vrai téléphone

### Audit des menus et gains de pièces
Constats (téléphone 375 px) : menu ☰ de 15 lignes de texte qui sortait de l'écran par le haut, sans titre ni ✕ (fermeture seulement par ☰) ; ✕ des fiches qui défilait avec le contenu ; impossible de fermer en touchant à côté, et toucher la boutique derrière une fiche faisait agir ; fiche Comptoir incompréhensible (« +0,3/s de base ») ; gains : 0,25 pièce/s au départ, soit ~13 h pour un booster.
- **Menu ☰ en tuiles illustrées** (3 par ligne, grosse icône), rangées par thème : Chaque jour (cadeau, commandes, missions), Ma boutique (agrandir, personnel, pub, aménager, décor, bilan), Collection (mes objets, boosters, boîte ×10, revendre), Améliorations (comptoir, coffre, fournisseur), Réglages (son, musique) ; titre « Menu » et ✕ toujours visibles, hauteur limitée avec défilement ; pastilles sur Cadeau et Commandes
- **Fermer facilement** : fond voilé derrière le menu et toutes les fiches (aussi celles d'achat) — le toucher ferme, et la boutique ne reçoit pas ce toucher ; touche Échap ; ✕ plus grand (40 px) qui reste en haut quand on fait défiler
- **Fiche Comptoir** en boutique de gestion : « ≈ 5 400 pièces/h de ventes » au lieu de « +0,3/s de base »
- **Gains ×6 dans la boutique de gestion** (`SALES.boost`) : prix des articles ×6, donc ventes ×6 (au départ ~5 400 pièces/h au lieu de 900 : un booster en ~2 h ; améliorations, agrandissements et personnel 6× plus vite). La caisse de la boutique classique ne change pas (équilibrage sur 14 jours inchangé) ; ce qui est compté en minutes de revenu (pub, capsule, commandes) suit tout seul
- 114 tests (le test « ventes = ancienne caisse » attend maintenant ×6)

