# Plan V3 — La boutique devient un jeu de gestion avec clients

Choix validés (2026-11-28) : **vue de dessus en 3/4**, **l'argent vient des ventes** (stock, prix), **10 critiques Haiku neufs au maximum** (numérotés H1 à H10, sans lien avec les 10 premiers).

## Ce que le joueur aura à la fin
Une boutique vue de dessus, qu'on déplace au doigt, où des petits clients ronds entrent, cherchent ce qu'ils veulent, font la queue, paient et repartent, avec une bulle qui dit ce qu'ils pensent. On gère le stock, les prix, l'aménagement sur une grille et le personnel.

**La seule chose qui doit absolument marcher** : regarder les clients circuler donne envie de rester, et c'est fluide sur téléphone.
**Laissé de côté** : l'ouverture, le classeur et l'arène ne changent pas. L'ancienne boutique de face reste derrière un interrupteur (on éteint, on ne supprime pas).

## La barre (chiffres de référence, jeux de gestion à visiteurs)
| Mesure | Cible |
|---|---|
| Caméra | élévation 35–45°, rotation par quarts de tour |
| Vitesse de marche | 1,2–1,6 case/s, dandinement visible |
| Taille d'un client | ~0,6 case de haut au zoom par défaut, lisible à 375 px de large |
| Clients à l'écran | 25–30 maximum, **60 fps** sur téléphone |
| Bulle de pensée | lisible en < 1 s, une icône, ≥ 22 px |
| Une visite | 20–40 s de la porte à la sortie |

## Phases (un critique neuf par tour, un seul défaut corrigé par tour)
| Phase | Contenu | Critiques |
|---|---|---|
| **1. Prototype gris** | vue de dessus, grille 8×10, murs du fond avec porte, 3 étagères, vitrine, comptoir ; clients porte → étagère → file → caisse → sortie ; glisser pour se déplacer, pincer pour zoomer | H1–H2 |
| 2. Économie des ventes | envies des clients, stock des étagères, prix, bulles de pensée, satisfaction → réputation → affluence ; calcul hors ligne au flux moyen ; équilibrage par simulation | H3–H4 |
| 3. Construction | poser/tourner les meubles sur la grille, agrandir la boutique, murs et sols ; reprise des 9 emplacements actuels | H5–H6 |
| 4. Personnel et événements | vendeur, réassort, ménage ; collectionneur, jour d'affluence, tournoi ; bilan de journée | H7 |
| 5. Rendu final | allure des clients, animations, objets travaillés (`shopKit`), lumière ; performances téléphone | H8–H10 |

## Architecture
- `src/tycoon/grid.ts` — grille et recherche de chemin A* (pur, testé)
- `src/tycoon/sim.ts` — clients, files, achats (pur, déterministe, testé)
- `src/tycoon/TycoonScene.ts` — rendu three.js, même caméra que le reste (le monde est incliné, pas la caméra)
- Interrupteur `CONFIG.tycoon` (ou `?tycoon=1`) : la boutique de gestion remplace l'ancienne dans l'onglet Boutique
