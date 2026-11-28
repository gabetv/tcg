# PLAN V2 — Idle TCG : boutique, ventes, boîtes, combats

## En trois lignes
- **À la fin tu as** : un jeu « idle » où ta boutique rapporte des pièces en continu (même hors ligne), avec lesquelles tu achètes boosters et boîtes, tu revends tes doublons, et tu fais combattre tes cartes en 3 contre 3 pour gagner plus.
- **La seule chose qui doit marcher** : la boucle *gagner → acheter → ouvrir → ranger → combattre → gagner plus*, sans temps mort ni mur.
- **Laissé de côté** : argent réel, comptes en ligne, PvP entre joueurs, échanges.

Choix validés : auto-combat 3 contre 3 · revenus passifs + améliorations · 100 % virtuel.

---

## 1. Navigation : 4 zones (barre d'onglets en bas, format téléphone)
| Onglet | Contenu |
|---|---|
| 🏪 **Boutique** (accueil) | Compteur de pièces qui défile, bouton « Encaisser », améliorations, rayon boosters et boîtes, comptoir de revente |
| ✨ **Ouvrir** | L'ouverture actuelle (phase 3), alimentée par l'inventaire de boosters |
| 📒 **Classeur** | Le classeur actuel (phase 5) + vente d'une carte depuis sa pochette |
| ⚔️ **Arène** | Choix d'équipe, échelle d'adversaires, combat |

## 2. Économie — ⚠ valeurs d'origine, remplacées par l'équilibrage V2-6 (voir `src/game/economy.ts` → `ECO` et `DECISIONS.md`)
| Élément | Valeur |
|---|---|
| Monnaie | Pièces (une seule monnaie, virtuelle) |
| Booster | 100 pièces |
| Boîte | 10 boosters pour 850 pièces, **1 épique ou mieux garantie** dans la boîte |
| Revente | commune 5 · peu commune 15 · rare 50 · épique 200 · légendaire 1 000 |
| Revente rapide | « Vendre tous les doublons » (garde toujours 1 exemplaire) |
| Revenu passif | niveau de boutique N → N pièces/s ; + bonus de collection (+1 % par carte différente) |
| Amélioration boutique | coût 200 × 1,6^N |
| Hors ligne | revenus accumulés jusqu'à 4 h (améliorable à 8 h, 12 h) ; écran « Pendant ton absence : +X pièces » |
| Départ | 300 pièces + 3 boosters offerts |

Repère : au niveau 1, un booster toutes les ~100 s d'attente ; un combat gagné vaut ~1 booster.

## 3. Mode idle (boutique)
- Compteur de pièces qui monte en continu avec petit « tic » visuel ; le bouton **Encaisser** fait jaillir les pièces vers le compteur (satisfaction : pièces 3D qui volent, son plus tard)
- Améliorations : *Comptoir* (revenu/s), *Vitrine* (bonus de collection), *Coffre* (plafond hors ligne), *Fournisseur* (−% sur boosters)
- Tout le calcul est une **fonction pure du temps** (`gains(état, secondes)`) → testable, et le hors-ligne est le même calcul

## 4. Combat — auto-combat 3 contre 3
**Stats d'une carte** (déterministes, depuis le catalogue) :
| | Commune | Peu commune | Rare | Épique | Légendaire |
|---|---|---|---|---|---|
| PV | 20–26 | 28–34 | 38–46 | 52–60 | 70–80 |
| ATQ | 4–6 | 6–8 | 8–11 | 11–14 | 15–18 |
| VIT | 1–10 (ordre d'attaque) |||||

+ un **élément** par créature (Braise / Marée / Feuille, cycle d'avantage ×1,5) pour qu'une équipe bien pensée batte une équipe plus rare.
+ les **doublons renforcent** la carte (+5 % par exemplaire, plafonné) → donne une raison de garder des doublons au lieu de tout vendre.

**Déroulé** : choisir 3 cartes → l'adversaire apparaît → les cartes attaquent par ordre de vitesse (bond vers la cible, impact, chiffres de dégâts, secousse) → victoire = pièces + parfois un booster. Vitesse ×1 / ×2, bouton « passer ».
**Moteur** : fonction pure `combat(équipeA, équipeB, graine) → journal des coups` (testable), la scène 3D ne fait que **rejouer le journal**.
**Arène** : échelle de 30 adversaires de difficulté croissante, un par jour rejouable pour les pièces.

## 5. Phases
| # | Phase | Résultat | Critique |
|---|---|---|---|
| V2-1 | Logique pure + tests | `economy.ts`, `idle.ts`, `battle.ts`, sauvegarde v2 (migration de la collection actuelle) | tests Vitest |
| V2-2 | Hub en boîtes grises | barre d'onglets, 4 zones, inventaire de boosters, boucle complète jouable | parcours navigateur |
| V2-3 | Boutique idle finie | compteur, encaisser, améliorations, achat booster/boîte, revente | — |
| V2-4 | Arène en boîtes grises | choix d'équipe, combat rejoué depuis le journal | — |
| V2-5 | Combat mis en scène | bonds, impacts, dégâts, victoire | 1 tour (dernier agent Haiku) |
| V2-6 | Équilibrage | simulation de 7 jours de jeu en test (courbe des pièces, temps pour finir la collection) | chiffres |

⚠ **Agents Haiku** : il en reste **1 sur 10**. Je propose de le garder pour la vérification finale ; les phases V2 sont vérifiées par les tests, le navigateur et toi.

## 6. Prochaine étape
V2-1 : la logique pure (économie, idle, combat) avec ses tests, sans toucher au rendu.
