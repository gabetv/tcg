# DECISIONS

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-11-27 | Stack : three.js + Vite + TS + GSAP + Howler + postprocessing | demandé (three.js) ; timelines précises et bloom sélectif |
| 2026-11-27 | Univers 100 % original, référence utilisée seulement pour mesurer les timings | droits, identité propre |
| 2026-11-27 | Héros = l'ouverture du booster, construit avant le classeur | c'est le cœur de la satisfaction |
| 2026-11-27 | **Direction D « Yokai d'encre »** retenue par l'utilisateur (19/30 au tour 1, je recommandais C ou B) | choix de l'utilisateur |
| 2026-11-27 | Tour 2 D : un seul défaut visé = faux texte (kanji, sceaux) + emprunts à des estampes célèbres. Correctif : retrait de « ukiyo-e » et « wave pattern », négatif anti-texte/anti-Hokusai. Même checkpoint (SDXL base) | une variable à la fois |
| 2026-11-27 | **D abandonnée après 2 tours « non » → direction C « Poche douce »** | règle des 2 tours ; C = illustrations les plus propres et régulières au tour 1 |
| 2026-11-27 | Tour 2 C : un seul défaut visé = légendaire pas assez distincte. 4 communes + la légendaire de la créature n°1 (pour mesurer le saut). SDXL base inchangé | une variable à la fois |
| 2026-11-28 | **Direction C « Poche douce » verrouillée** par l'utilisateur | phase 0 close |
| 2026-11-28 | Face de carte dessinée en Canvas 2D (cadre, nom, texte) + masque R=cadre / G=illustration lu par le shader holo | textes nets, police Fredoka, un seul shader pour les 5 raretés = zéro recompilation |
| 2026-11-28 | Tone mapping : aucun (propriétaire : `src/main.ts`). Mélanges holo en espace gamma ; seules les paillettes dépassent 1 et déclenchent le bloom (seuil 1.0) | l'ajout de lumière en linéaire délavait les illustrations |
| 2026-11-28 | Catalogue : 60 cartes à rareté fixe par numéro (1-30 communes, 31-45 peu communes, 46-54 rares, 55-58 épiques, 59-60 légendaires). Booster : 3 emplacements C/PC, 1 PC/R, 1 « frisson » R 70 % / É 22 % / L 8 % | valeurs de départ, à régler en phase 7 |
| 2026-11-28 | Sauvegarde en localStorage (au lieu d'IndexedDB prévu) | suffisant pour quelques Ko ; tout est entouré de try/catch |
| 2026-11-28 | Pendant la révélation, la pile attend en retrait (z −0,6) derrière la carte active | sinon l'inclinaison fait traverser la carte d'en dessous |
| 2026-11-28 | Tests du parcours : via `window.__game` dans le navigateur (pas de Playwright pour l'instant) | évite de télécharger un navigateur de test ; à revoir avant la mise en ligne |
| 2026-11-28 | Le contenu du booster est tiré dès que le paquet arrive (pas à l'ouverture) | la lueur et le frisson du paquet annoncent la rareté pendant le geste |
| 2026-11-28 | Lueur et éclats de papier en mélange normal (pas additif) ; étincelles et rayons en additif | une lumière additive est invisible sur le fond presque blanc |
| 2026-11-28 | Carte d'environnement RoomEnvironment à 0,35 ; reflet foil du paquet fait en shader (bande arc-en-ciel + éclats) | sans tone mapping, un métal/vernis physique plus fort brûle l'image |
| 2026-11-28 | Éclair de la légendaire derrière la carte (rayons qui explosent) ; voile HTML seulement sur les bords | le flash plein écran délavait la carte (critiques tours 1 à 3) |
| 2026-11-28 | Fond profond mauve-indigo (`#2f2550` → `#6e4a72`, vignette) pendant l'ouverture, fond clair au récap et au classeur. Interrupteur `deepStage` | sur le fond presque blanc, ni l'or ni le foil ne ressortaient (cité 3 tours de suite) ; note 5 → 6/10 |
| 2026-11-28 | Phase 3 arrêtée au plafond de 5 tours, verdict « non » à 6/10 | règle de méthode ; défauts restants consignés dans STATUS |
| 2026-11-28 | Raretés distinguées par 4 leviers cumulés : métal des bordures (canal B du masque), holo du cadre, foil en losanges, parallaxe de l'illustration | une seule couleur de cadre ne suffit pas à lire le palier |
| 2026-11-28 | Holo de l'illustration seulement sur ses zones claires (légendaire) | le holo plein délavait l'illustration |
| 2026-11-28 | Holo du cadre : base assombrie + stries qui ne s'allument que sous la lumière | critique phase 4 : « dégradé pastel peint qui ne change pas avec l'inclinaison » (4/10) |
| 2026-11-28 | Banc d'essai `carte.html` réécrit sur `CardMesh` + `stage` (même rendu que le jeu) | ce qu'on juge est ce qui est livré |
| 2026-11-28 | Classeur : une page à la fois, pages qui tournent sur la reliure, miniatures avec le même shader holo | format téléphone ; « envie de regarder » jusque dans le classeur |
| 2026-11-28 | **V2 demandée** : mode idle TCG, boutique (boosters, boîtes, revente), combats. Choix utilisateur : auto-combat 3v3, revenus passifs + améliorations, 100 % virtuel | voir `PLAN-V2.md` |
| 2026-11-28 | Économie, idle et combat en fonctions pures testées ; la 3D ne fait que rejouer | équilibrage par simulation, hors-ligne = même calcul |
| 2026-11-28 | Idle : une **caisse** qui se remplit (plafonnée) et qu'on encaisse d'un geste, plutôt que des pièces versées directement | le geste « Encaisser » est le moment de satisfaction de l'idle ; le plafond donne une raison de revenir |
| 2026-11-28 | Combat : chaque carte vise l'adversaire le plus affaibli | des K.O. rapides et lisibles en auto-combat |
| 2026-11-28 | Sauvegarde v2 sous une nouvelle clé ; la v1 est migrée, jamais effacée | aucune perte de collection pour qui a déjà joué |
| 2026-11-28 | Boutique et arène en panneaux HTML par-dessus la scène 3D (boîtes grises) ; la 3D garde l'ouverture et le classeur | boucle jouable vite ; la mise en scène 3D viendra en V2-3/V2-5 |
| 2026-11-28 | Les boosters premium s'ouvrent en premier | la garantie d'une boîte se ressent tout de suite |
| 2026-11-28 | Paramètre `?save=nom` = partie séparée | tester sans toucher à la partie du joueur |
| 2026-11-28 | Boutique : 3D en haut (bocal, étagère, vitrine), panneau HTML en bas pour les chiffres et améliorations | le geste d'encaisser et d'acheter se voit en 3D ; les détails restent lisibles |
| 2026-11-28 | Pièces en `InstancedMesh` (bocal 150, vol 36) | des dizaines de pièces pour le prix d'un seul objet |
| 2026-11-28 | Arène : panneau HTML pour choisir l'équipe, scène 3D pour le combat ; la scène ne fait que rejouer le journal de `simulate()` | le combat reste testable et déterministe ; « Passer » = appliquer le journal d'un coup |
| 2026-11-28 | Vitesse ×2 par `gsap.globalTimeline.timeScale` et pauses sur l'horloge GSAP | une seule commande accélère tout, animations et attentes |
| 2026-11-28 | **Équilibrage** : booster 12 000, boîte 100 000, revenu 0,25 pièce/s (+0,15 par niveau de comptoir), revente ~10 % d'un booster, arène 1 200 + 250/palier (20 % en rejouant), adversaires +2 %/palier et une rareté tous les 5 paliers (max épique) | 6 passes de simulation sur 2 profils × 14 jours ; cibles dans `balance.test.ts` |
| 2026-11-28 | Tickets d'arène : 5 max, +1 toutes les 2 h | sans limite, l'arène se grimpait en une journée et rapportait trop |
| 2026-11-28 | Prix gros chiffres (milliers) avec une caisse qui monte lentement | garder un bocal qui se remplit visiblement tout en ralentissant la progression |
| 2026-11-28 | Sauvegardes d'avant l'équilibrage converties ×120 (champ `econ`) | personne ne se retrouve bloqué après la mise à jour |
| 2026-11-28 | Boutique = pièce 3D parcourable (glisser), stations touchables + fiches ; plus de panneau HTML plein écran | demande « boutique complète en 3D » ; chaque amélioration a un objet qui la montre |
| 2026-11-28 | Achats seulement depuis la fiche, pas au premier toucher | éviter les achats par erreur en glissant dans la pièce |
| 2026-11-28 | Étiquettes 3D en canvas, texte qui rétrécit pour tenir | les prix en milliers débordaient sur téléphone |
| 2026-11-28 | Aménagement : emplacements fixes (5 murs, 4 sols) plutôt que placement libre | simple au doigt sur téléphone, pas de collisions à gérer |
| 2026-11-28 | Exposer une carte rapporte un revenu (rareté × meuble) ; la carte reste au classeur | donner un rôle de plus aux cartes rares ; ne jamais punir l'exposition |
| 2026-11-28 | Revenu d'exposition réglé à [0,01 ; 0,025 ; 0,05 ; 0,12 ; 0,3]/s, présentoir ×2 | première version (jusqu'à 0,5/s, ×2,5) triplait le revenu dès le jour 3 |
| 2026-11-28 | Décor gratuit | cosmétique pur, pour le plaisir de personnaliser |
| 2026-11-28 | Les 60 créatures décrites dans `creatures.json` (nom, élément, texte, sujet du prompt) = source unique du catalogue, du combat et de la génération | une seule liste à tenir à jour pour une 2e extension |
| 2026-11-28 | Arène : force des adversaires 85 % au palier 1, puis +2,7 % par palier | avec les vrais éléments, le premier palier devenait quasi imbattable |
| 2026-11-28 | Matériaux et formes de la boutique regroupés dans `shopKit.ts` (instances uniques) | même bois, or et verre partout = boutique cohérente ; moins de matériaux à compiler sur téléphone |
| 2026-11-28 | Volume du paquet peint dans sa texture (pas de nouvelle lumière) | une lumière de plus éclairerait aussi la boutique ; la texture ne coûte rien sur téléphone |
| 2026-11-28 | Assombrissement du climax en vignette (centre épargné) | un assombrissement uniforme + rayons jaunes donnait un centre taupe |
| 2026-11-28 | V3 : boutique de gestion vue de dessus, argent issu des ventes, 10 nouveaux critiques Haiku max (H1–H10) | choix de l'utilisateur (« un magasin complet en 3D avec des clients ») |
| 2026-11-28 | V3 derrière `CONFIG.tycoon` / `?tycoon=1` ; l'ancienne boutique reste | la vraie partie ne change pas tant que le prototype n'est pas validé |
| 2026-11-28 | Le monde est incliné (45°, quart de tour à −45°), la caméra du jeu ne bouge pas | même caméra, même bloom, même secousse que le reste ; rien à recâbler |
| 2026-11-28 | Clients : logique pure (`sim.ts`, A* 8 directions sans couper les coins), rendu séparé | testable sans navigateur, et le calcul hors ligne pourra réutiliser la même logique |
| 2026-11-28 | Clients ×1,35 (~0,9 case) et porte au milieu du mur de gauche | à taille réelle ils faisaient 25 px ; la porte était hors champ au zoom par défaut |
| 2026-11-28 | V3 ventes : au réglage de référence, le net des ventes = l'ancienne caisse (`incomePerSecond`) | tout l'équilibrage V2 (boosters, arène, améliorations) reste valable ; la gestion déplace le revenu autour |
| 2026-11-28 | Réserve = ~4 h de ventes (+4 h par coffre), payée 40 % du prix au fournisseur | remplace la « caisse pleine » : même rythme de retour pour un jeu idle, mais avec une décision (réassort) |
| 2026-11-28 | Prix en 4 crans (−20 %, normal, +25 %, +50 %) ; effets mesurés sur la simulation | +25 % rapporte plus tout de suite mais fait baisser la réputation (→ moins de clients) ; à long terme le prix normal gagne |
| 2026-11-28 | Réputation = moyenne glissante de la satisfaction des clients (~30 visites), affluence 0,4 + 0,15 × étoiles | une conséquence visible et lente à chaque décision ; hors ligne, elle tend vers une valeur mesurée par prix |
| 2026-11-28 | Constantes calées sur 4 h simulées (0,3 vente/s au prix normal) et verrouillées par un test (±10 %) | l'en-ligne (clients à l'écran) et le hors-ligne (formule) donnent le même revenu |
| 2026-11-28 | Construction : comptoir, file et porte fixes ; tout le reste se pose sur la grille, à condition que chaque meuble et la caisse restent accessibles depuis la porte | pas de boutique bloquée ; la file et la porte gardent le même sens pour la simulation |
| 2026-11-28 | Meubles : rayon (+8 % de clients au-delà de 4, prix croissant), plante (+3 %, 5 max), et les 3 meubles à cartes de la boutique classique (mêmes prix, cases, multiplicateurs) | un seul système de cartes exposées ; les 4 premiers rayons sont offerts |
| 2026-11-28 | Déplacer = gratuit, retirer = moitié remboursée, toujours au moins un rayon | on peut essayer des plans sans perdre ; jamais de boutique sans rien à vendre |
| 2026-11-28 | Agrandir vers l'avant par crans (8×10 → 12×14), murs du fond et porte immobiles | rien à reconstruire dans le plan existant |
| 2026-11-28 | Reprise automatique des meubles de la boutique classique sur la grille (avec leurs cartes) ; le revenu des cartes compte le plan de la boutique en service (`mode`) | rien n'est perdu au passage ; l'ancienne boutique reste intacte derrière l'interrupteur |
| 2026-11-28 | Personnel payé une fois (pas de salaire) : vendeur (3 niveaux, encaisse 1,5×/2×/2,7× plus vite), magasinier (réassort auto, même absent), agent d'entretien | un jeu idle ne doit pas punir l'absence avec des salaires ; chaque employé répond à un problème visible (file, rupture, papiers) |
| 2026-11-28 | Papiers jetés par ~12 % des clients en partant ; −0,6 de satisfaction près d'un meuble ; ramassables à la main ; hors ligne sans agent : −0,3 ★ de réputation stable | un petit problème qu'on peut régler soi-même, puis déléguer |
| 2026-11-28 | Collectionneur toutes les 4–7 min en ligne : achète un doublon (le plus rare) 6× le rachat + une demi-heure de revenu ; on garde toujours un exemplaire | une rencontre qui relie la boutique à la collection, et qui compte à tout moment de la partie |
| 2026-11-28 | Affluence toutes les 5–8 min en ligne : ×2 clients pendant 45 s | un pic qui met à l'épreuve la file et les rayons (et donne envie d'embaucher) |
| 2026-11-28 | Bilan du jour (heure locale, la veille gardée), ventes de l'absence comptées à part | voir en 5 s si la journée a été bonne et ce qui a fâché les clients |
| 2026-11-28 | Mise en ligne : GitHub Pages par GitHub Actions, chemins relatifs (`base: './'`), boutique de gestion par défaut seulement dans la version en ligne (`VITE_TYCOON_DEFAULT`) | jouable au téléphone par un lien ; la partie locale ne change pas |
| 2026-11-28 | Rendu final de la boutique de gestion avec le kit partagé (`shopKit`) : gondoles en bois, vitrines verre et or, comptoir marbre + panneaux roses, plantes, enseigne, lambris ; aperçus de pose restés en formes simples | un seul style dans tout le jeu ; l'aperçu doit rester rapide et lisible (vert/rouge) |
| 2026-11-28 | Matière lisible à 100 px : marbre à veines larges et vernis, reflets en diagonale peints sur le verre, ombres de contact sous les meubles | les critiques voyaient des aplats : à cette taille, seuls les contrastes francs se lisent |
| 2026-11-28 | Cadrage par défaut : la pièce remplit toute la hauteur libre (zoom auto jusqu'à 2×) ; coins gauche/droit hors champ | le losange isométrique laissait ~64 % de vide une fois la boutique agrandie |
| 2026-11-28 | Murs et sols au choix (gratuit) dans Aménager › Décor, partagés avec la boutique classique | personnaliser sans payer ; un seul réglage pour les deux boutiques |
| — | ⚠ Mobile en premier ? | en attente |
| 2026-11-27 | Générateur : Stable Diffusion (SDXL) via ComfyUI, seeds fixes 11/222/3333/44444 | choix de l'utilisateur ; seeds identiques = comparaison honnête entre directions |
| 2026-11-27 | L'IA produit seulement les illustrations ; cadres, texte et holo sont rendus par three.js | texte IA illisible ; le holo doit réagir à l'inclinaison |
