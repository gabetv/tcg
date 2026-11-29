// Un seul fichier d'interrupteurs. On éteint, on ne supprime jamais.

export const CONFIG = {
  bloom: true,
  holo: true,
  sparkles: true,
  glare: true,
  shadow: true,
  gyro: true,
  idleSway: true,
  showFps: true,
  maxPixelRatio: 2,
  tiltMax: 0.38,          // radians, inclinaison max sous la souris
  tiltSpring: 9,          // plus haut = suit plus vite
  cardFill: 0.74,         // part de la plus petite dimension de l'écran occupée par la carte
  flipDuration: 0.55,     // s
  // Phase 3 — ouverture
  packFoil: true,         // matériau foil + carte d'environnement
  envIntensity: 0.35,     // force des reflets d'environnement (sans tone mapping : au-delà, ça brûle)
  tearFlakes: true,       // éclats de papier pendant la déchirure
  rarityGlow: true,       // lueur de la meilleure rareté dans l'ouverture
  packShake: true,        // le paquet frémit au toucher selon la rareté cachée
  rays: true,             // rayons derrière une épique / légendaire
  burst: true,            // gerbe d'étincelles
  cameraShake: true,      // secousse sur légendaire
  dimBackground: true,    // fond assombri sur légendaire
  deepStage: true,        // fond profond pendant l'ouverture (l'or et le foil ressortent), fond clair au classeur
  // Phase 4 — cartes
  parallax: true,         // l'illustration glisse au fond de sa fenêtre selon l'inclinaison
  models: true,           // modèles faits dans Blender (public/models/kit.glb) ; sinon formes simples
  tycoonShadows: true,    // boutique de gestion : ombres portées des meubles, peintes au sol
  // V3 — boutique de gestion avec clients : ?tycoon=1 l'allume ; la version en ligne l'allume par défaut
  // (VITE_TYCOON_DEFAULT=1 au build), ?classic=1 y rend l'ancienne boutique
  tycoon: (() => {
    const q = new URLSearchParams(globalThis.location?.search ?? '');
    return q.has('tycoon') || (import.meta.env.VITE_TYCOON_DEFAULT === '1' && !q.has('classic'));
  })(),
};

/** Chemin d'un fichier de public/ : le jeu peut être servi depuis un sous-dossier (GitHub Pages). */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

/** Fonds : clair (interface, classeur) et profond (ouverture). [haut, bas] */
export const BACKDROPS = {
  light: ['#fde8f0', '#dff2ea'] as [string, string],
  deep: ['#2f2550', '#6e4a72'] as [string, string],
};

/** Couleur et intensité (HDR, > 1 = bloom) de la lueur par rareté */
export const RARITY_GLOW: { color: string; k: number }[] = [
  { color: '#ffffff', k: 0.35 },
  { color: '#bff5dd', k: 0.55 },
  { color: '#b9a8ff', k: 1.0 },
  { color: '#ffb36b', k: 1.5 },
  { color: '#ffd54a', k: 2.2 },
];

export interface Rarity {
  id: string;
  label: string;
  stars: number;
  frame: [string, string];   // dégradé du cadre
  accent: string;
  glare: number;
  holoFrame: number;
  holoArt: number;
  foil: number;
  sparkle: number;
  sat: number;               // saturation de l'arc-en-ciel
  metal: number;             // force du métal brossé sur les bordures (0 = bordure blanche)
  metalTint: string;         // teinte du métal
  border: number;            // épaisseur de la bordure de l'illustration (px du canvas)
  parallax: number;          // profondeur de l'illustration
  paper: number;             // grain papier
}

export const RARITIES: Rarity[] = [
  { id: 'commune',     label: 'Commune',     stars: 1, frame: ['#fffaf4', '#f1e9e1'], accent: '#a89a92', glare: 0.18, holoFrame: 0,    holoArt: 0,    foil: 0,   sparkle: 0,    sat: 0.0,  metal: 0,    metalTint: '#ffffff', border: 10, parallax: 0,     paper: 1 },
  { id: 'peucommune',  label: 'Peu commune', stars: 2, frame: ['#eef7f3', '#d5e6df'], accent: '#6fa58f', glare: 0.30, holoFrame: 0.30, holoArt: 0,    foil: 0,   sparkle: 0,    sat: 0.18, metal: 0.9,  metalTint: '#d3dae2', border: 16, parallax: 0,     paper: 0 },
  { id: 'rare',        label: 'Rare',        stars: 3, frame: ['#ece6ff', '#d6e8ff'], accent: '#7d6bd6', glare: 0.35, holoFrame: 0.75, holoArt: 0,    foil: 0,   sparkle: 0.25, sat: 0.55, metal: 0.85, metalTint: '#dcd4f5', border: 18, parallax: 0.008, paper: 0 },
  { id: 'epique',      label: 'Épique',      stars: 4, frame: ['#ffe9d6', '#ffd6e4'], accent: '#e0795a', glare: 0.40, holoFrame: 0.80, holoArt: 0.12, foil: 1.0, sparkle: 0.45, sat: 0.6,  metal: 1,    metalTint: '#f0b77a', border: 22, parallax: 0.014, paper: 0 },
  { id: 'legendaire',  label: 'Légendaire',  stars: 5, frame: ['#fff1b8', '#ffc9a8'], accent: '#d79a1e', glare: 0.50, holoFrame: 0.95, holoArt: 0.45, foil: 0.7, sparkle: 1.0,  sat: 0.7,  metal: 1,    metalTint: '#ffcf5c', border: 26, parallax: 0.02,  paper: 0 },
];

export interface Creature {
  id: string;
  name: string;
  num: number;
  art: string;
  text: string;
}

// Univers original « Poche douce ». Les textes sont des exemples de travail.
export const CREATURES: Creature[] = [
  { id: 'mochilapin',  name: 'Mochilapin',  num: 1, art: '/cards/mochilapin.jpg',  text: 'Il dort dans les bols de riz tièdes. Sa feuille pousse quand il est content.' },
  { id: 'baleinuage',  name: 'Baleinuage',  num: 2, art: '/cards/baleinuage.jpg',  text: 'Elle souffle de petits arcs-en-ciel quand il pleut ailleurs.' },
  { id: 'glandhisson', name: 'Glandhisson', num: 3, art: '/cards/glandhisson.jpg', text: 'Ne quitte jamais son chapeau. Même pour dormir.' },
  { id: 'poussibraise', name: 'Poussibraise', num: 4, art: '/cards/poussibraise.jpg', text: 'Sa flamme ne brûle pas : elle réchauffe les mains froides.' },
  { id: 'mochilapin-l', name: 'Mochilapin', num: 1, art: '/cards/mochilapin-legendaire.jpg', text: 'Les nuits de pleine lune, sa couronne fleurit pour tout le jardin.' },
];

export const SET_NAME = 'Poche douce';
export const SET_SIZE = 60;
