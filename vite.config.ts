import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Deux pages : le jeu (index.html) et le banc d'essai de la carte holo (carte.html)
export default defineConfig({
  // Chemins relatifs : le jeu marche aussi servi depuis un sous-dossier (https://gabetv.github.io/tcg/)
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        carte: resolve(__dirname, 'carte.html'),
      },
    },
  },
});
