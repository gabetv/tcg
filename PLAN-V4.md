# V4 — Gestion plus simple, plus visuelle, plus « à la main »

Demande : la gestion est trop compliquée ; un prix par article ; plus de visuel ; acheter des boosters
directement dans l'onglet Ouvrir ; des actions à la main (ouvrir un carton, remplir les rayons).

## Ce qui change pour le joueur
1. **Chaque rayon a son produit, son prix et son stock.** On touche un rayon : une fiche s'ouvre.
   - Produit : 🎴 Boosters (le classique), 🎁 Coffrets (×3 le prix, se vendent moins, le stock dure plus),
     🛡️ Protège-cartes (petits prix, tout le monde en prend, clients ravis).
   - Prix : − / + autour du prix conseillé, avec la tête des clients (😍 bon plan → 😠 trop cher) et
     la part de clients qui achètent.
   - Stock du rayon : jauge + « 1 h 10 de ventes ».
   - **📦 Ouvrir un carton** : on paie ce qui manque, un carton apparaît sur le rayon, s'ouvre, et les
     articles se rangent un à un.
2. **La barre du bas se simplifie** : réputation, état des rayons (le plus vide), « 📦 Tout remplir »,
   aménager, menu. Le sélecteur de prix global disparaît (le prix est par rayon).
3. **Plus de visuel dans la boutique** : chaque produit a son allure sur les étagères ; le rayon se vide
   au fil des ventes ; un panneau ⚠️ « VIDE » flotte au-dessus d'un rayon vide ; étiquette de prix
   visible en vue rapprochée.
4. **À la main** : ouvrir les cartons (ci-dessus), ramasser les papiers (existe), **toucher le comptoir
   pour encaisser plus vite** quand la file s'allonge (petit pourboire).
5. **Onglet Ouvrir** : « 🛒 Acheter 1 booster » et « 🎁 Boîte de 10 » directement sur la table
   (quand il n'en reste plus, et aussi à côté du paquet).

## Ce qui ne change pas
- Calibrage : au prix conseillé, un rayon de boosters rapporte autant que l'ancienne réserve
  (mêmes tables de prix mesurées, interpolées) ; les autres produits rapportent à peu près pareil
  mais autrement (gros tickets rares / petits tickets fréquents + satisfaction).
- Le magasinier ouvre les cartons tout seul (rayon sous 25 %), aussi pendant l'absence.
- Anciennes sauvegardes : la réserve globale est répartie dans les rayons, l'ancien niveau de prix
  devient le prix de chaque rayon.

## Ordre de construction
1. Ouvrir : acheter sur la table
2. Données et calculs par rayon (`sales.ts`), simulation des clients (`sim.ts`), tests
3. Barre du bas et fiche rayon (`TycoonPanel.ts`)
4. 3D : produits sur les étagères, remplissage par rayon, carton qui s'ouvre, panneau VIDE, étiquettes
5. Encaisser à la main au comptoir
6. Vérification au format téléphone, tests, publication
