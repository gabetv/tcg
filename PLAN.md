# PLAN — Jeu d'ouverture de boosters (three.js)

## En trois lignes
- **À la fin tu as** : une page web (PC + mobile) où l'on ouvre un booster en 3D, révèle 5 cartes et les range dans un classeur qui se remplit.
- **La seule chose qui doit absolument marcher** : les 10 secondes d'ouverture (déchirer → révéler → la rare qui claque). Si ça ne procure pas de plaisir, le reste ne compte pas.
- **Laissé de côté au début** : comptes en ligne, échanges, paiements, PvP. Uniquement en local.

---

## 1. Brief (⚠ = à décider ensemble)

| Élément | Proposition | Statut |
|---|---|---|
| Quoi | Jeu web « ouvre, révèle, collectionne » | ok |
| Périmètre v1 | 1 extension de 60 cartes, 1 type de booster, 1 classeur | proposition |
| Univers / thème | 4 pistes testées en images (voir `PROMPTS-VISUELS.md`) | ⚠ |
| Plateforme | Navigateur, **mobile en premier** (geste de déchirure au doigt), PC en plus | ⚠ |
| La barre | Le *ressenti* des meilleures ouvertures de boosters numériques actuelles : on mesure leurs **timings**, on ne copie ni leur look ni leurs assets. Univers 100 % original | ok |
| Générateur d'images | Midjourney / Flux / GPT-image / autre ? | ⚠ |
| Budget | ⚠ | ⚠ |

## 2. Stack technique

| Rôle | Outil | Pourquoi |
|---|---|---|
| Rendu 3D | **three.js** (dernière r1xx stable, version figée) | demandé |
| Build | **Vite + TypeScript** | rechargement instantané, typage |
| Post-traitement | `postprocessing` (pmndrs) : bloom, vignette, aberration chromatique légère | les éclats holo ont besoin de bloom sélectif |
| Animation | **GSAP** (timelines) | contrôle précis des courbes, chaînage, timeScale pour le hitstop |
| Son | **Howler.js** | superposition de sons, pitch aléatoire |
| Gestes | Pointer Events natifs | une seule API pour souris et doigt |
| Haptique | `navigator.vibrate` (Android) | petit plus sur mobile |
| Sauvegarde | IndexedDB (via `idb-keyval`) | collection locale |
| Shaders | GLSL maison : holo / foil, dissolve, rim light | le cœur du rendu |
| Tests | Vitest (logique : tirage, raretés) + Playwright (parcours + captures pour les critiques) | les captures alimentent la boucle de critique |
| Config | `src/config.ts` : **chaque effet est un interrupteur** | on éteint, on ne supprime jamais |

## 3. Les 3 systèmes

### A. Le booster (le héros)
1. **Arrivée** : le paquet tombe sur la table, petit rebond, reflet qui balaie le foil.
2. **Anticipation** : le paquet **tremble plus ou moins** selon la meilleure carte qu'il contient. La couleur de la lueur sur les bords annonce la rareté (le joueur le devine, il ne le lit pas).
3. **Déchirure** : on fait glisser le doigt le long du haut du paquet. La bande se déchire *sous le doigt* (shader de découpe + géométrie qui se plie), avec un son de papier qui suit la vitesse du geste. Si l'on relâche à mi-chemin, ça reste à moitié ouvert.
4. **Sortie** : les cartes sortent en pile, face cachée.
5. **Révélation** : on glisse ou on tape pour retourner chaque carte. La rare est **toujours la dernière**.
6. **Le moment rare** : hitstop (le temps se fige environ 70 ms), flash, petit tremblement de caméra, bloom qui monte, particules, son grave puis brillant, vibration. Une légendaire a droit à 1,5 à 2,5 s de mise en scène et peut être passée d'un tap.
7. **Récap** : les 5 cartes en éventail, badge « NOUVELLE » sur celles qu'on n'avait pas encore, puis bouton « Ranger dans le classeur ».

### B. Les cartes
- Recto : illustration + cadre selon la rareté. Verso : un dos commun.
- **Shader holo selon la rareté** :
  - commune : mate ;
  - peu commune : reflet léger ;
  - rare : holo arc-en-ciel avec parallaxe ;
  - épique : foil texturé (motif en relief) ;
  - légendaire : illustration qui déborde du cadre, paillettes, effet profondeur.
- L'inclinaison suit la souris ou le gyroscope : on a envie de faire bouger la carte rien que pour regarder.

### C. Le classeur
- Classeur 3D, pages de **9 pochettes (3×3)**, avec la silhouette grisée des cartes manquantes et leur numéro.
- Ranger une carte : elle vole jusqu'à sa pochette, glisse dans la pochette plastique (reflet, « clic » sonore).
- **Page complète** : les 9 cartes s'illuminent en vague et une bordure dorée apparaît. **Set complet** : la couverture change.
- Pages qu'on tourne au geste (courbure de page en vertex shader).
- Les doublons se transforment en « poussière » qui sert à fabriquer une carte manquante : pour que le classeur se termine un jour.

## 4. Valeurs de départ (⚠ à remplacer par les chiffres mesurés sur la référence)
| Moment | Valeur initiale |
|---|---|
| Chute du paquet | 450 ms, easeOutBounce léger |
| Déchirure complète au doigt | 250–600 ms (suit le doigt) |
| Retournement d'une carte | 350 ms, easeOutBack |
| Hitstop sur rare | 60–80 ms |
| Mise en scène légendaire | 1,5–2,5 s, passable |
| Ouverture complète (commune) | < 8 s du tap à la fin du récap |
| Rangement d'une carte | 400 ms vol + 150 ms glissement |
| Perf | 60 fps sur un mobile milieu de gamme, aucune compilation de shader en jeu, < 40 Mo |

## 5. Phases

| # | Phase | Résultat | Critique |
|---|---|---|---|
| **0** | **Tests visuels** (avant le code) | Choix de l'univers et du style à partir des images générées | toi + 1 critique Haiku |
| 1 | Test de 5 s | Une carte holo qui tourne sous la souris : la chaîne Vite → three → capture fonctionne | — |
| 2 | Boîtes grises de bout en bout | Paquet = boîte, cartes = plans gris : ouvrir → révéler → ranger, avec tests | — |
| 3 | **Héros : l'ouverture** | Paquet foil, déchirure, révélation, moment rare au niveau final | ≤ 5 tours |
| 4 | Shaders des cartes | 5 raretés finies | ≤ 2 tours par rareté |
| 5 | Classeur | Pages, pochettes, rangement, page complète | ≤ 2 tours |
| 6 | Son + passe « juice » | Mix, haptique, réglage des timings | toi (les critiques n'entendent pas) |
| 7 | Méta légère | Monnaie, booster gratuit quotidien, poussière | ≤ 2 tours |
| 8 | Perf + mise en ligne | Build, port fixe, rapport final | 1 tour |

Règle : **un héros fini vaut mieux que cinq fonctionnalités commencées.** Si une partie reste faible après ses tours de critique, on la coupe.

## 6. Les 10 agents Haiku 5.5 : répartition proposée
Je reste conseiller et constructeur. Je ne note jamais mon propre travail : chaque critique est un agent **neuf** qui ne voit que les captures, la barre et les règles.

| # | Rôle | Phase |
|---|---|---|
| 1 | Chercheur : relève les timings d'ouvertures de référence (vidéos publiques) en tableau de chiffres | 0 |
| 2 | Critique des tests visuels (lisibilité à 300 px, cohérence, potentiel foil) | 0 |
| 3–6 | Critiques du héros (ouverture), un neuf par tour | 3 |
| 7 | Critique des shaders de rareté | 4 |
| 8 | Critique du classeur | 5 |
| 9 | QA : écrit et lance les tests Playwright du parcours complet | 2 → 8 |
| 10 | Réserve : vérificateur final à l'aveugle | 8 |

Format imposé pour chaque critique :
```
VERDICT: oui | non
1. [bloquant|mineur] <défaut> — <chiffre mesuré>
… (5 max)
```

## 7. Prochaine étape
→ Tu génères les images de `PROMPTS-VISUELS.md` (phase 0), tu les mets dans `refs/tests-visuels/`, puis on choisit ensemble avec un critique à l'aveugle.
