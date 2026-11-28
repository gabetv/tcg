# Poche douce

Jeu d'ouverture de boosters et de boutique de cartes à collectionner, en three.js : ouvrir des boosters (déchirure, holo, révélation), remplir son classeur, faire combattre ses cartes à l'arène, et tenir une boutique vue de dessus où des clients viennent acheter.

**Jouer en ligne** : https://gabetv.github.io/tcg/ — sur téléphone, en mode portrait.
- La boutique de gestion s'ouvre par défaut ; `?classic=1` rend l'ancienne boutique.
- La partie est sauvegardée dans le navigateur ; `?save=test` utilise une sauvegarde à part.

## Développer

```
npm install
npm run dev      # http://localhost:5173 (?tycoon=1 pour la boutique de gestion)
npm test         # tests Vitest
npm run build    # version publiable dans dist/
npm run balance  # rapport d'équilibrage (14 jours simulés)
```

Chaque envoi sur `main` publie le jeu sur GitHub Pages (`.github/workflows/pages.yml`).

Suivi du projet : `STATUS.md` (où on en est), `DECISIONS.md` (pourquoi), `PLAN-V3.md` (la boutique de gestion).
