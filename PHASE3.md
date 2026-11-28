# PHASE 3 — L'ouverture, au niveau final

**La seule chose qui doit marcher** : les 10 secondes entre « je touche le paquet » et « la rare claque ».

## Temps forts (valeurs de départ)
| # | Moment | Durée | Ce qu'on voit / ressent |
|---|---|---|---|
| 1 | Le paquet arrive | 0,6 s | tombe avec rebond, foil qui accroche la lumière, il suit l'inclinaison |
| 2 | Je pose le doigt | 0,25 s | le paquet frémit : **plus fort si la carte cachée est rare** |
| 3 | Je déchire | suit le doigt | la bande se décolle morceau par morceau, bord blanc déchiré, paillettes de papier ; **une lueur sort de l'ouverture, couleur de la meilleure rareté** |
| 4 | Ça cède | 0,5 s | la bande s'envole, la lueur flambe, gerbe d'étincelles si rare+ |
| 5 | Les cartes sortent | 0,9 s | montent en éventail serré, le paquet tombe |
| 6 | Révélations 1 à 4 | ≈ 0,6 s chacune | retournement avec rebond |
| 7 | La dernière | 0,4 à 0,9 s d'attente | tremble selon la rareté |
| 8 | Le moment rare | 0,07 s figé, puis 1,5 s | hitstop, flash, rayons derrière la carte, gerbe d'étincelles, secousse caméra (légendaire), fond assombri (légendaire) |

## Systèmes
- `Pack.ts` : géométrie « coussin » avec sertissage dentelé, emballage dessiné (canvas), matériau physique (métal, iridescence, vernis), relief froissé, carte d'environnement
- Déchirure en 12 segments qui se décollent l'un après l'autre + bord blanc + éclats
- `fx/Sparks.ts` : particules (papier, étincelles HDR pour le bloom)
- `fx/Rays.ts` : rayons tournants derrière la carte
- Lueur de rareté : plan additif dans l'ouverture
- Tout est interrupteur dans `config.ts`

## Coupé pour l'instant
Son, haptique, pliure réelle du papier (simulation), ombres projetées.

## Critiques
Planche de captures (8 moments, booster légendaire forcé via `?hit=4`), un critique Haiku neuf par tour, un seul défaut corrigé par tour, 4 tours maximum (agents 4 à 7).
