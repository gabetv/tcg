import { CONFIG } from '../config';
import * as THREE from 'three';
import gsap from 'gsap';
import { mulberry32 } from '../game/rng';
import type { Stage } from '../scene/stage';
import type { GridItem, GridLayout } from '../game/economy';
import type { Cell } from './grid';
import { COUNTER, DOOR, defaultGrid, footprint, mapFromGrid, SIZES, newCells } from './layout';
import { craftItem, floorTexture as decorFloor, makeCounter, makeSign, wallpaper } from './decor';
import { makeSite, type Site } from './site';
import { crown, dioramaBase, freeRuns, makePoster, makeSconce, makeWindow, sunPatch } from './dressing';
import { bubbleMat, makeLitter } from './litter';
import { sfx } from '../audio/sfx';
import { shopKit } from '../scene/shopKit';
import { kitGeo, kitPart, paint } from '../scene/models';
import { ShopSim, type FixtureKind, type SimHooks, type Task, type Thought } from './sim';

/** Ce qu'on a touché dans la boutique : un meuble (id) ou une case du sol. */
export interface TapHit {
  cell: Cell | null;
  itemId: string | null;
  kind: FixtureKind | null;
  /** Un client touché (le collectionneur) */
  customerId?: number;
  /** Un papier touché (ramassé) */
  litter?: Cell;
  /** Le chantier d'agrandissement touché */
  site?: boolean;
}

/** Ce que la scène demande à la boutique (économie, interface). */
export interface TycoonHooks extends SimHooks {
  /** Un client paie l'article de ce rayon : renvoie le montant encaissé. */
  sell(item?: string): number;
  /** Un client sort avec sa satisfaction (1–5). */
  visit(sat: number): void;
  /** Un rayon : remplissage (0–1) et étiquette de prix. */
  rayonInfo(itemId: string): { fill: number; tag: string } | null;
  /** Un client pense quelque chose (pour le fil de l'interface). */
  thought(kind: Thought): void;
  /** Toucher un meuble ou le sol. */
  tap(hit: TapHit): void;
  /** Face d'une carte exposée (texture), ou null. */
  cardFace(num: number): THREE.Texture | null;
  /** Niveau du vendeur (0 = personne derrière le comptoir) */
  cashierLevel?(): number;
  /** Le collectionneur attend qu'on le touche */
  vipArrived?(id: number): void;
  /** Un papier vient d'être ramassé (à la main ou par l'agent d'entretien) */
  cleaned?(byHand: boolean): void;
  /** Un client vient de jeter un papier par terre */
  littered?(): void;
  /** Couleur de l'article d'un rayon (pour le voir en main) */
  productColor?(itemId: string): number;
  /** Le personnage du joueur a fini une tâche (ok = elle a servi à quelque chose) */
  taskDone?(task: Task, ok: boolean): void;
}

/** Bulles de pensée : une icône, lisible en moins d'une seconde. */
export const THOUGHTS: Record<Thought, { icon: string; text: string; ring: string }> = {
  rupture: { icon: '📦', text: 'Plus rien en rayon !', ring: '#e2574c' },
  cher: { icon: '🪙', text: 'C’est trop cher…', ring: '#e2574c' },
  file: { icon: '⏳', text: 'Trop d’attente à la caisse', ring: '#e2574c' },
  content: { icon: '😊', text: 'Super boutique !', ring: '#4fb37b' },
  bonplan: { icon: '😍', text: 'Quelle bonne affaire !', ring: '#4fb37b' },
  vitrine: { icon: '✨', text: 'Cette vitrine est superbe', ring: '#7d6bd6' },
  sale: { icon: '🗑️', text: 'C’est sale par terre…', ring: '#e2574c' },
  collection: { icon: '🃏', text: 'Un collectionneur veut te parler !', ring: '#e6a700' },
  caisse: { icon: '🛎️', text: 'Il n’y a personne à la caisse !', ring: '#e2574c' },
};

function bubbleTexture(t: Thought) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = THOUGHTS[t].ring;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(64, 56, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Petite queue vers la tête
  ctx.beginPath();
  ctx.arc(52, 112, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = '64px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(THOUGHTS[t].icon, 64, 60);
  if (t === 'cher') {
    // Flèche rouge qui monte : « le prix est trop haut »
    ctx.fillStyle = '#e2574c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(98, 14);
    ctx.lineTo(118, 40);
    ctx.lineTo(106, 40);
    ctx.lineTo(106, 60);
    ctx.lineTo(90, 60);
    ctx.lineTo(90, 40);
    ctx.lineTo(78, 40);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Couleurs des sachets en rayon. */
const PACK_COLORS = [0x8fd6bb, 0xffad96, 0xb9a8ff, 0xffd36b, 0x8fc1ef];

const NEUTRAL_HOOKS: TycoonHooks = {
  popularity: () => 1,
  price: () => 1,
  buyMult: () => 1,
  takeStock: () => true,
  sell: () => 0,
  visit: () => {},
  rayonInfo: () => null,
  thought: () => {},
  tap: () => {},
  cardFace: () => null,
};

export const fmtCoins = (v: number) => (v < 10 ? v.toFixed(1).replace('.', ',') : Math.floor(v).toLocaleString('fr-FR'));

/** Élévation de la vue (rad) : 50°, dans la plage 35–55° des jeux de gestion (plus haut = la pièce remplit mieux un écran en hauteur). */
const ELEV = THREE.MathUtils.degToRad(50);
const WALL_H = 2.2;
const WALL_T = 0.15;
const ZOOM_MIN = 0.8;
const ZOOM_MAX = 4.2;
/** Vue rapprochée : au-delà de CLOSE_FROM la caméra s'abaisse vers les clients, jusqu'à ELEV_CLOSE à CLOSE_TO. */
const CLOSE_FROM = 2.1;
const CLOSE_TO = 3.8;
const ELEV_CLOSE = THREE.MathUtils.degToRad(22);
const CLOSE_ZOOM = 3.7;
const NAMES = ['Léa', 'Hugo', 'Inès', 'Noé', 'Jade', 'Tom', 'Lina', 'Sacha', 'Zoé', 'Malo', 'Rose', 'Nino', 'Alba', 'Liam', 'Mila', 'Elio'];
const DOING: Record<string, string> = {
  enter: 'entre',
  toShelf: 'va au rayon',
  browse: 'regarde les boosters',
  toQueue: 'va à la caisse',
  queue: 'fait la queue',
  pay: 'paie',
  leave: 'repart',
  wait: 'attend',
};
const CUSTOMER_SCALE = 1.35;


/** Tenues pastel des clients. */
const OUTFITS = [0xe8708c, 0x3fb8a0, 0x8a72ef, 0xff9f45, 0x4f9fe0, 0xf2c230, 0x8cc63e, 0xd26cc0];
const HAIRS = [0x4a3428, 0x7a4b2e, 0xd9a35a, 0x2f2a33, 0xb35a3c, 0xe9d7b0, 0x6a4c8a];
/** Coiffures du kit Blender */
const HAIR_STYLES = ['hair_bob', 'hair_bun', 'hair_spiky', 'hair_pony', 'hair_curly'];
const SKINS = [0xffe0c9, 0xf6c9a6, 0xd9a27b, 0xa8724f, 0xffd6c2];

interface Body {
  root: THREE.Group;
  bob: THREE.Group;
  phase: number;
  /** Pivots des hanches et des épaules (gauche, droite) */
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  /** Sac rose dans la main droite après un achat */
  bag: THREE.Object3D | null;
  /** Tête (pivot au cou) : elle regarde autour, hoche, dit non */
  head: THREE.Group;
  /** Yeux et reflets (clignement) */
  eyes: THREE.Object3D[];
  /** Prochain clignement (s) */
  blink: number;
  /** Réaction en cours (saut de joie, non de la tête, déception, émerveillement) */
  react: { kind: Reaction; t: number } | null;
  /** Article tenu en main en allant à la caisse */
  held: THREE.Mesh | null;
  heldItem: string | undefined;
}

type Reaction = 'hop' | 'no' | 'sad' | 'wow' | 'cheer';
/** Réaction d'un client selon ce qu'il pense */
const REACT: Partial<Record<Thought, Reaction>> = { content: 'hop', bonplan: 'hop', cher: 'no', rupture: 'sad', file: 'sad', sale: 'no', vitrine: 'wow', collection: 'wow', caisse: 'sad' };
const REACT_TIME: Record<Reaction, number> = { hop: 0.75, no: 0.8, sad: 1.4, wow: 1.1, cheer: 1.2 };

/** Pantalons (clients) */
const PANTS = [0x3d4f7a, 0x5b6f9e, 0x6b5243, 0x4a4a55, 0x7d6f8f];

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(40,25,55,0.55)');
  g.addColorStop(1, 'rgba(40,25,55,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function gridTexture(w: number, d: number) {
  const px = 32;
  const c = document.createElement('canvas');
  c.width = w * px;
  c.height = d * px;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = 'rgba(77,60,82,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  for (let x = 0; x <= w; x++) {
    ctx.beginPath();
    ctx.moveTo(x * px, 0);
    ctx.lineTo(x * px, d * px);
    ctx.stroke();
  }
  for (let z = 0; z <= d; z++) {
    ctx.beginPath();
    ctx.moveTo(0, z * px);
    ctx.lineTo(w * px, z * px);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** La boutique de gestion vue de dessus : le monde est incliné, la caméra du jeu ne bouge pas. */
export class TycoonScene extends THREE.Group {
  readonly sim: ShopSim;
  private readonly yaw = new THREE.Group();
  /**
   * Vue à la première personne : la caméra du jeu ne bouge pas, c'est la boutique qu'on place pour que
   * les yeux de ton personnage tombent dessus. `look` : direction du regard (comme `heading`), `pitch` :
   * regard vers le bas (> 0) ou le haut ; `face` : ce qu'on va regarder de près une fois arrivé.
   */
  private fp: {
    look: number;
    pitch: number;
    eyeX: number;
    eyeZ: number;
    /** Recul des yeux quand on regarde un objet (on le voit en entier) */
    back: number;
    userAt: number;
    face: { x: number; z: number } | null;
    drag: { x: number; y: number; look: number; pitch: number } | null;
  } | null = null;
  /** Murs de devant et plafond : seulement en vue à la première personne (la pièce se ferme autour de toi) */
  private fpShell = new THREE.Group();
  /** Le dernier plan reçu (pour aller devant un meuble) */
  private lastGrid: GridLayout | null = null;
  private readonly world = new THREE.Group();
  private readonly bodies = new Map<number, Body>();
  private readonly bodyGeo = new THREE.CapsuleGeometry(0.15, 0.14, 4, 12);
  private readonly legGeo = new THREE.CapsuleGeometry(0.052, 0.1, 3, 8);
  private readonly shoeGeo = new THREE.SphereGeometry(0.06, 10, 8);
  private readonly armGeo = new THREE.CapsuleGeometry(0.042, 0.13, 3, 8);
  private readonly handGeo = new THREE.SphereGeometry(0.056, 12, 10);
  private readonly bagGeo = new THREE.BoxGeometry(0.15, 0.16, 0.07);
  private readonly bagHandleGeo = new THREE.TorusGeometry(0.04, 0.008, 6, 12, Math.PI);
  private readonly shoeMat = new THREE.MeshStandardMaterial({ color: 0x3a2d3f, roughness: 0.5 });
  /** Baskets de couleur : les pieds se détachent du sol */
  private readonly shoeMats = [0xfaf6f0, 0xf29bb4, 0x6fc2a6, 0xf6c84a, 0x7fa8e0, 0x3a2d3f].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
  private readonly bagMat = new THREE.MeshStandardMaterial({ color: 0xf08fb0, roughness: 0.55 });
  private readonly heldGeo = new THREE.BoxGeometry(0.09, 0.12, 0.025);
  private readonly coinGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.018, 20);
  private readonly heldMats = new Map<number, THREE.MeshStandardMaterial>();
  private heldMat(color: number) {
    let m = this.heldMats.get(color);
    if (!m) this.heldMats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25 })));
    return m;
  }
  private readonly headGeo = new THREE.SphereGeometry(0.18, 16, 12);
  private readonly eyeGeo = new THREE.SphereGeometry(0.022, 8, 6);
  private readonly eyeMat = new THREE.MeshBasicMaterial({ color: 0x3a2947 });
  private readonly blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false });
  private readonly blobGeo = new THREE.PlaneGeometry(0.6, 0.6);
  private readonly floaters: HTMLElement;
  private fit = 1;
  // Zoom par défaut : la pièce remplit ~70 % de la hauteur jouable ; les coins gauche/droite débordent (on glisse pour les voir)
  private zoom = 1.45;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly inv = new THREE.Matrix4();
  private grab: { a: THREE.Vector3; w: THREE.Vector3 } | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; z: number } | null = null;
  private readonly bubbleMats = new Map<Thought, THREE.SpriteMaterial>();
  private readonly bubbles: { sprite: THREE.Sprite; id: number; t: number }[] = [];
  private packItems: THREE.Mesh[] = [];
  /** Par rayon : ses sachets, son panneau « VIDE », son étiquette de prix, ce qui est affiché */
  private readonly rayonViews = new Map<string, { packs: THREE.Mesh[]; shown: number; empty: THREE.Sprite; tag: THREE.Sprite; tagText: string; lockUntil: number; top: number }>();
  private pickables: THREE.Object3D[] = [];
  /** La pièce (sol, murs, porte, comptoir) et les meubles du plan : reconstruits quand le plan change. */
  private readonly room = new THREE.Group();
  private readonly furn = new THREE.Group();
  private readonly overlay: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly ghost = new THREE.Group();
  private readonly selection = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.55, depthWrite: false }));
  private readonly spinners: THREE.Object3D[] = [];
  private readonly litterMeshes = new Map<string, THREE.Object3D>();
  private readonly workerBodies = new Map<string, Body>();
  private cashierBody: Body | null = null;
  /** Le personnage du joueur, son carton dans les bras, son étiquette (« Toi » ou la tâche en cours) */
  private playerBody: Body | null = null;
  private playerCarton: THREE.Object3D | null = null;
  private playerTag: THREE.Sprite | null = null;
  private playerTagText = '';
  private readonly hatGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16);
  private readonly brimGeo = new THREE.BoxGeometry(0.2, 0.025, 0.14);
  private readonly crownGeo = new THREE.CylinderGeometry(0.15, 0.12, 0.16, 5, 1, true);
  private readonly apronGeo = new THREE.BoxGeometry(0.24, 0.26, 0.04);
  /** Calotte de cheveux (demi-sphère un peu plus large que la tête) et houppe */
  private readonly hairGeo = new THREE.SphereGeometry(0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  private readonly tuftGeo = new THREE.ConeGeometry(0.05, 0.12, 8);
  private readonly cheekMat = new THREE.MeshBasicMaterial({ color: 0xff9fb0 });
  /** Sourcils (petites capsules sombres), nez, boutons de chemise */
  private readonly browGeo = new THREE.CapsuleGeometry(0.009, 0.042, 3, 6);
  private readonly noseGeo = new THREE.SphereGeometry(0.024, 10, 8);
  private readonly buttonGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.01, 10);
  private readonly buttonMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.4 });
  private readonly eyeBigGeo = new THREE.SphereGeometry(0.036, 12, 10);
  private readonly glintGeo = new THREE.SphereGeometry(0.012, 8, 6);
  private readonly glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly emptyMat = new THREE.SpriteMaterial({ map: labelTexture('⚠️ VIDE', '#e2574c', '#fff'), depthWrite: false, transparent: true });
  private readonly smileGeo = new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI);
  private roomSize = '';
  /** Cases où l'on marche et où l'on pose (la pièce peut être plus grande pendant les travaux) */
  private usable = { w: 8, d: 10 };
  /** Chantier d'agrandissement en cours */
  private site: Site | null = null;
  private siteKey = '';
  private siteBuild: { start: number; end: number } | null = null;
  private builder: { b: Body; x: number; z: number; to: number; heading: number; moving: boolean; wait: number; knock: number } | null = null;
  private readonly mats = new Map<number, THREE.MeshStandardMaterial>();
  /** Matières des personnages avec lumière de contour (une copie par matière d'origine) */
  private readonly rimMats = new Map<THREE.Material, THREE.Material>();
  /** Repère du sol de la boutique (hauteur dans le dégradé des personnages) */
  private readonly worldInv = { value: new THREE.Matrix4() };

  /** Une lumière douce sur le bord des formes : les personnages se détachent, moins « plastique mat ». */
  private rimOf(m: THREE.Material) {
    let r = this.rimMats.get(m);
    if (r) return r;
    if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
    const c = (m as THREE.MeshStandardMaterial).clone();
    // Fini satiné de jouet en vinyle : un vrai reflet doux, sans devenir métallique
    if (c.metalness < 0.2) c.roughness = Math.min(c.roughness, 0.42);
    c.onBeforeCompile = (sh) => {
      sh.uniforms.uWorldInv = this.worldInv;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vRimH;\nuniform mat4 uWorldInv;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRimH = (uWorldInv * modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRimH;').replace(
        '#include <dithering_fragment>',
        `float rimK = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.6);
        gl_FragColor.rgb += rimK * 0.3 * vec3(1.0, 0.96, 0.9) * (0.35 + gl_FragColor.rgb);
        // Plus sombre et plus saturé vers les pieds, plus chaud vers la tête (volume de figurine)
        float hK = smoothstep(0.0, 1.15, vRimH);
        vec3 low = gl_FragColor.rgb * gl_FragColor.rgb * 1.15;
        gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, low, 0.35), gl_FragColor.rgb * vec3(1.06, 1.03, 0.98), hK);
        ${hairShine ? 'float ny = geometryNormal.y; float band = smoothstep(0.3, 0.55, ny) * (1.0 - smoothstep(0.62, 0.85, ny)); gl_FragColor.rgb += band * 0.22 * vec3(1.0, 0.95, 0.88) * (0.4 + gl_FragColor.rgb);' : ''}
        #include <dithering_fragment>`,
      );
    };
    // Cheveux : un anneau de lumière satiné sur le haut de la tête (comme les figurines chibi)
    const hairShine = !!m.userData.hair;
    c.customProgramCacheKey = () => (hairShine ? 'rim-hair' : 'rim');
    this.rimMats.set(m, c);
    this.rimMats.set(c, c);
    return c;
  }
  private tapStart: { x: number; y: number } | null = null;


  private hooks: TycoonHooks = NEUTRAL_HOOKS;
  private readonly key: THREE.DirectionalLight;
  /** Battants de la porte (charnières) et leur ouverture (rad) */
  private doorLeaves: THREE.Object3D[] = [];
  private doorOpen = 0;
  /** La porte reste ouverte un moment après qu'on l'a touchée (s) */
  private doorKick = 0;
  /** Ce qu'on peut toucher pour le plaisir : enseigne, affiches, appliques, fenêtres, porte */
  private pokeables: THREE.Object3D[] = [];
  private readonly emoteTex = new Map<string, THREE.Texture>();
  /** Bulle 🛎️ au-dessus de la caisse quand un client attend et que personne n'encaisse */
  private tillBell: THREE.Sprite | null = null;
  /** Feuillages qui ondulent */
  private readonly swayers: THREE.Object3D[] = [];
  /** Fenêtres, affiches et appliques : placées sur les murs là où aucun meuble n'est adossé */
  private readonly dress = new THREE.Group();
  private readonly shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  /** Zoom calculé pour remplir l'écran (celui où l'on revient). */
  private autoZoom = 1.45;
  /** Un mouvement de caméra animé est en cours (intro, double toucher, suivi). */
  private anim: gsap.core.Tween | null = null;
  private introDone = false;
  /** Client suivi en vue rapprochée */
  private follow: number | null = null;
  private readonly followTag: HTMLElement;
  private lastTap = { t: 0, x: 0, y: 0 };
  /** Vrai dès que le joueur a zoomé lui-même : on ne recadre plus automatiquement. */
  private userZoomed = false;

  constructor(private stage: Stage) {
    super();
    const grid = defaultGrid();
    this.sim = new ShopSim(mapFromGrid(grid), mulberry32(Date.now() >>> 0));
    this.rotation.x = ELEV;
    this.yaw.rotation.y = -Math.PI / 4;
    this.add(this.yaw);
    this.yaw.add(this.world);
    this.world.position.set(-grid.w / 2, 0, -grid.d / 2);
    this.overlay = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.overlay.rotation.x = -Math.PI / 2;
    this.overlay.position.y = 0.01;
    this.overlay.visible = false;
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.position.y = 0.015;
    this.selection.visible = false;
    this.ghost.visible = false;
    this.world.add(this.room, this.dress, this.furn, this.overlay, this.selection, this.ghost);
    // Lumière chaude venue d'en haut à gauche (seulement quand la boutique est affichée : la lumière suit le groupe)
    const key = new THREE.DirectionalLight(0xfff0dc, 0.4);
    key.position.set(-3, 9, 5);
    this.key = key;
    const fill = new THREE.DirectionalLight(0xdfe6ff, 0.18);
    fill.position.set(6, 4, -4);
    this.yaw.add(fill, fill.target);
    // La lumière principale suit la boutique (elle glisse avec elle), réglée dans buildRoom
    this.world.add(key, key.target);
    this.setLayout(grid);
    this.floaters = document.createElement('div');
    this.floaters.className = 'floaters';
    this.followTag = document.createElement('div');
    this.followTag.className = 'tc-follow';
    this.followTag.hidden = true;
    this.followTag.addEventListener('click', () => this.stopFollow(true));
    document.body.append(this.floaters, this.followTag);
    this.visible = false;
    this.listen();
  }

  // ---------- Construction ----------
  private mat(color: number) {
    let m = this.mats.get(color);
    if (!m) this.mats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 })));
    return m;
  }

  /** Le plan change : pièce (si la taille a changé), meubles, et chemins des clients. */
  setLayout(g: GridLayout) {
    this.lastGrid = g;
    this.sim.setMap(mapFromGrid(g));
    // Pendant les travaux, la pièce a déjà sa nouvelle taille : le chantier occupe les cases gagnées
    const [tw, td] = g.build ? SIZES[g.build.to] : [g.w, g.d];
    const size = `${tw}x${td}`;
    const usableChanged = this.usable.w !== g.w || this.usable.d !== g.d;
    this.usable = { w: g.w, d: g.d };
    if (size !== this.roomSize || usableChanged) {
      const grew = size !== this.roomSize;
      this.roomSize = size;
      this.buildRoom(tw, td);
      if (grew) {
        this.world.position.set(-tw / 2, 0, -td / 2); // la vue se recentre sur la boutique agrandie
        this.clampPan();
        if (this.visible) this.layout();
      }
    }
    this.buildSite(g);
    this.buildFurniture(g);
  }

  /** Taille de la pièce affichée (chantier compris). */
  private roomDims() {
    const [w, d] = this.roomSize.split('x').map(Number);
    return w && d ? { w, d } : { w: this.sim.map.w, d: this.sim.map.d };
  }

  /** Le chantier apparaît au début des travaux et s'efface à la fin (avec son ouvrier). */
  private buildSite(g: GridLayout) {
    const key = g.build ? `${g.w}x${g.d}>${g.build.to}` : '';
    this.siteBuild = g.build ?? null;
    if (key === this.siteKey) return;
    this.siteKey = key;
    if (this.site) {
      const old = this.site.group;
      this.site = null;
      gsap.to(old.scale, { y: 0.01, duration: 0.4, ease: 'power2.in', onComplete: () => this.world.remove(old) });
    }
    if (this.builder) {
      const b = this.builder.b.root;
      this.builder = null;
      gsap.to(b.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3, onComplete: () => this.world.remove(b) });
    }
    if (!g.build) return;
    const [tw, td] = SIZES[g.build.to];
    this.site = makeSite(newCells(g, { w: tw, d: td }));
    this.world.add(this.site.group);
    gsap.from(this.site.group.scale, { y: 0.01, duration: 0.5, ease: 'back.out(2)' });
    const { a } = this.site.lane;
    this.builder = { b: this.makeBody({ look: 0.45 }, 'builder'), x: a.x, z: a.z, to: 0.5, heading: 0, moving: false, wait: 1, knock: 0 };
  }

  /** La caméra va voir le chantier (début des travaux). */
  showSite() {
    if (!this.site || !this.visible) return;
    const room = this.roomDims();
    // À mi-chemin entre le centre de la pièce et le chantier : on voit les deux
    this.flyTo(this.autoZoom * 0.85, { x: (room.w / 2 + this.site.center.x) / 2, z: (room.d / 2 + this.site.center.z) / 2 }, 1.1);
  }

  /** L'ouvrier va et vient le long de la rubalise et tape du marteau ; la pancarte suit l'avancée. */
  private updateSite(dt: number) {
    if (!this.site || !this.siteBuild) return;
    const b = this.siteBuild;
    const now = Date.now();
    const p = b.end <= b.start ? 1 : Math.min(1, Math.max(0, (now - b.start) / (b.end - b.start)));
    const s = Math.max(0, Math.ceil((b.end - now) / 1000));
    const k = 3.3 - 1.4 * this.closeness();
    this.site.sign.scale.set(k, k * (136 / 384), 1);
    this.site.label(p, s <= 0 ? 'C’est presque fini…' : s < 60 ? `encore ${s} s` : `encore ${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`);
    const w = this.builder;
    if (!w) return;
    const { a, b: e } = this.site.lane;
    const tx = a.x + (e.x - a.x) * w.to;
    const tz = a.z + (e.z - a.z) * w.to;
    const dx = tx - w.x;
    const dz = tz - w.z;
    const dist = Math.hypot(dx, dz);
    w.moving = dist > 0.05 && w.wait <= 0;
    if (w.moving) {
      const step = Math.min(dist, dt * 1.1);
      w.x += (dx / dist) * step;
      w.z += (dz / dist) * step;
      w.heading = Math.atan2(dx, dz);
    } else {
      // Au travail, tourné vers le fond du chantier
      if (w.wait <= 0) w.wait = 2.5 + Math.random() * 2.5;
      w.wait -= dt;
      w.heading = this.site.lane.a.z === this.site.lane.b.z ? 0 : Math.PI / 2;
      w.knock -= dt;
      if (w.knock <= 0) {
        w.knock = 0.42;
        if (this.visible) sfx('hammer');
        if (Math.random() < 0.18) this.emote(Math.random() < 0.5 ? '🔨' : '💨', w.x, 1.2, w.z + 0.2);
      }
      if (w.wait <= 0) w.to = Math.random();
    }
    this.pose(w.b, { x: w.x, z: w.z, heading: w.heading, moving: w.moving, speed: 1.2 }, dt, !w.moving);
  }

  /** Des cases s'illuminent en jaune puis s'éteignent (meuble posé, rangées gagnées) ; le meuble fait un petit saut. */
  flashCells(cells: Cell[], itemId?: string) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.75, depthWrite: false });
    const g = new THREE.Group();
    for (const c of cells) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), mat);
      t.rotation.x = -Math.PI / 2;
      t.position.set(c.x + 0.5, 0.025, c.z + 0.5);
      g.add(t);
    }
    this.world.add(g);
    gsap.fromTo(mat, { opacity: 0.85 }, { opacity: 0, duration: 1.6, delay: 0.3, ease: 'power2.in', onComplete: () => (this.world.remove(g), mat.dispose()) });
    const o = itemId ? this.furn.children.find((x) => x.userData.itemId === itemId) : undefined;
    if (o) gsap.fromTo(o.scale, { x: 0.6, y: 1.5, z: 0.6 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
  }

  /** Cache un meuble pendant qu'on le déplace (son aperçu le remplace). */
  hideItem(id: string | null) {
    for (const o of this.furn.children) o.visible = o.userData.itemId !== id;
  }

  /** Décor choisi (papier peint, sol) : indices dans WALLS / FLOORS. */
  private theme = { wall: 0, floor: 0 };

  /** Change le papier peint et le sol (reconstruit la pièce). */
  setTheme(wall: number, floor: number) {
    if (wall === this.theme.wall && floor === this.theme.floor && this.roomSize) return;
    this.theme = { wall, floor };
    const [w, d] = this.roomSize.split('x').map(Number);
    if (w && d) {
      this.buildRoom(w, d);
      this.pickables = [...this.room.children.filter((o) => o.userData.kind === 'counter'), ...this.furn.children];
    }
  }

  private buildRoom(w: number, d: number) {
    this.room.clear();
    const k = shopKit();
    const door = DOOR;
    const mat = (c: number) => this.mat(c);
    // Sol un peu en dessous du blanc : sinon la lumière le sature et les ombres au sol disparaissent
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: decorFloor(w, d, this.theme.floor), roughness: 0.75, color: 0xe4dedb }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(w / 2, 0, d / 2);
    this.room.add(floor);
    this.key.position.set(w / 2 - 4.5, 9, d / 2 - 2.25);
    this.key.target.position.set(w / 2, 0, d / 2);
    // Ombres portées des meubles : une seule couche peinte au sol (recalculée quand le plan change)
    this.shade.geometry.dispose();
    const { w: uw, d: ud } = this.usable;
    this.shade.geometry = new THREE.PlaneGeometry(uw, ud);
    this.shade.rotation.x = -Math.PI / 2;
    this.shade.position.set(uw / 2, 0.012, ud / 2);
    this.shade.renderOrder = 1;
    this.room.add(this.shade);
    // Quadrillage du mode Aménager
    this.overlay.material.map?.dispose();
    this.overlay.material.map = gridTexture(uw, ud);
    this.overlay.material.needsUpdate = true;
    this.overlay.scale.set(uw, ud, 1);
    this.overlay.position.set(uw / 2, 0.01, ud / 2);

    // Murs du fond (x = 0 et z = 0) : papier peint, lambris en bois clair, cimaise dorée ; porte dans le mur de gauche
    const paperZ = new THREE.MeshStandardMaterial({ map: wallpaper(w, WALL_H, this.theme.wall), roughness: 0.9 });
    const paperX = new THREE.MeshStandardMaterial({ map: wallpaper(d, WALL_H, this.theme.wall), roughness: 0.9 });
    const wallZ = new THREE.Mesh(new THREE.BoxGeometry(w + WALL_T, WALL_H, WALL_T), paperZ);
    wallZ.position.set(w / 2 - WALL_T / 2, WALL_H / 2, -WALL_T / 2);
    const before = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, door.z), paperX);
    before.position.set(-WALL_T / 2, WALL_H / 2, door.z / 2);
    const afterLen = d - door.z - 1;
    const after = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, afterLen), paperX);
    after.position.set(-WALL_T / 2, WALL_H / 2, door.z + 1 + afterLen / 2);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H - 1.6, 1), paperX);
    lintel.position.set(-WALL_T / 2, 1.6 + (WALL_H - 1.6) / 2, door.z + 0.5);
    this.room.add(wallZ, before, after, lintel);
    // La pièce posée sur un socle de maquette, moulures en haut des murs
    this.room.add(dioramaBase(w, d, WALL_T, door.z));
    const capZ = crown(w + WALL_T, true);
    capZ.position.set(w / 2 - WALL_T / 2, WALL_H, -WALL_T / 2);
    const capX = crown(d + WALL_T, false);
    capX.position.set(-WALL_T / 2, WALL_H, d / 2 - WALL_T / 2);
    this.room.add(capZ, capX);
    const WAINS = 0.7;
    const wains = (len: number, x: number, z: number, alongX: boolean) => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.05, WAINS, alongX ? 0.05 : len), k.woodLight);
      panel.position.set(x, WAINS / 2, z);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.08, 0.05, alongX ? 0.08 : len), k.woodDeep);
      rail.position.set(x, WAINS + 0.02, z);
      const gold = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.02, 0.015, alongX ? 0.02 : len), k.gold);
      gold.position.set(alongX ? x : x + 0.045, WAINS + 0.055, alongX ? z + 0.045 : z);
      this.room.add(panel, rail, gold);
    };
    wains(w, w / 2, 0.02, true);
    wains(door.z, 0.02, door.z / 2, false);
    wains(afterLen, 0.02, door.z + 1 + afterLen / 2, false);
    // Enseigne au mur du fond
    const sign = makeSign();
    sign.userData.poke = 'sign';
    sign.scale.setScalar(Math.min(1, (w - 1) / 3.4));
    sign.position.set(Math.min(w / 2 - 0.6, 3), 1.65, 0.06); // entre les rayons du fond et le comptoir
    this.room.add(sign);
    // Paillasson et cadre de porte menthe : on voit où entrent les clients
    const mint = mat(0x6fc2a6);
    const mat2 = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), mint);
    mat2.rotation.x = -Math.PI / 2;
    mat2.position.set(0.45, 0.006, door.z + 0.5);
    for (const z of [door.z - 0.06, door.z + 1.06]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.7, 0.12), mint);
      post.position.set(0.02, 0.85, z);
      this.room.add(post);
    }
    // Deux battants vitrés qui s'ouvrent vers l'intérieur quand quelqu'un arrive
    this.doorLeaves = [];
    for (const side of [1, -1]) {
      const hinge = new THREE.Group();
      hinge.position.set(0.02, 0, side > 0 ? door.z : door.z + 1);
      const z = side * 0.25;
      const low = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 0.46), mint);
      low.position.set(0, 0.33, z);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.86, 0.4), k.glass);
      glass.position.set(0, 1.07, z);
      glass.renderOrder = 4;
      const bars = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.46), mint);
      bars.position.set(0, 1.53, z);
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, 0.04), mint);
      stile.position.set(0, 1.07, side * 0.48);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.025), k.gold);
      handle.position.set(0.04, 0.9, side * 0.42);
      hinge.add(low, glass, bars, stile, handle);
      hinge.userData.side = side;
      hinge.userData.poke = 'door';
      this.room.add(hinge);
      this.doorLeaves.push(hinge);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 1.24), mint);
    top.position.set(0.02, 1.68, door.z + 0.5);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), k.gold);
    knob.position.set(0.12, 1.68, door.z + 0.5);
    this.room.add(mat2, top, knob);

    // En vue à la première personne : murs de devant et plafond (cachés vus de haut)
    this.fpShell = new THREE.Group();
    this.fpShell.visible = !!this.fp;
    const frontX = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, d + WALL_T), paperX);
    frontX.position.set(w + WALL_T / 2, WALL_H / 2, d / 2);
    const frontZ = new THREE.Mesh(new THREE.BoxGeometry(w + WALL_T, WALL_H, WALL_T), paperZ);
    frontZ.position.set(w / 2, WALL_H / 2, d + WALL_T / 2);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.2, d + 0.2), new THREE.MeshBasicMaterial({ color: 0xf6ebe4 }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(w / 2, WALL_H, d / 2);
    this.fpShell.add(frontX, frontZ, ceiling);
    // Plafonniers : des disques lumineux tous les trois mètres
    const lampM = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
    for (let x = 1.5; x < w; x += 3)
      for (let z = 1.5; z < d; z += 3) {
        const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), lampM);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(x, WALL_H - 0.01, z);
        this.fpShell.add(lamp);
      }
    this.room.add(this.fpShell);

    // Comptoir (fixe) : bois, marbre, or et caisse rose
    const counter = makeCounter(COUNTER.length);
    counter.position.set((COUNTER[0].x + COUNTER[COUNTER.length - 1].x) / 2 + 0.5, 0, COUNTER[0].z + 0.5);
    counter.userData.kind = 'counter';
    this.room.add(counter);
  }

  /** Un meuble du plan (boîtes simples, une silhouette par sorte). */
  private makeItem(it: Pick<GridItem, 'kind' | 'x' | 'z' | 'rot'> & { cards?: number[] }, ghost?: THREE.Material): THREE.Group {
    if (!ghost) return craftItem(it, (n) => this.hooks.cardFace(n), { packs: this.packItems, spinners: this.spinners, sway: this.swayers });
    const g = new THREE.Group();
    const cells = footprint(it);
    const minX = Math.min(...cells.map((c) => c.x));
    const minZ = Math.min(...cells.map((c) => c.z));
    const sx = Math.max(...cells.map((c) => c.x)) - minX + 1;
    const sz = Math.max(...cells.map((c) => c.z)) - minZ + 1;
    g.position.set(minX + sx / 2, 0, minZ + sz / 2);
    const m = (c: number) => ghost ?? this.mat(c);
    const box = (w: number, h: number, d: number, color: number, y = h / 2) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(color));
      b.position.y = y;
      g.add(b);
      return b;
    };
    const cardPlane = (num: number, w: number) => {
      const tex = num && !ghost ? this.hooks.cardFace(num) : null;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.4), tex ? new THREE.MeshBasicMaterial({ map: tex }) : m(0xf3eef6));
      return plane;
    };
    const along = sx >= sz; // le grand côté du meuble suit x
    switch (it.kind) {
      case 'rayon': {
        box(sx - 0.08, 1.0, sz - 0.08, 0xb9b3c4);
        if (!ghost) {
          // Sachets : 3 par case, ils disparaissent quand la réserve se vide
          const n = cells.length * 3;
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n - 0.5;
            const pk = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.07), this.mat(PACK_COLORS[(it.x * 3 + it.z * 7 + k) % PACK_COLORS.length]));
            pk.position.set(along ? t * sx : (k % 2 ? 0.06 : -0.06), 1.14, along ? (k % 2 ? 0.06 : -0.06) : t * sz);
            pk.rotation.y = (along ? 0 : Math.PI / 2) + ((k % 3) - 1) * 0.25;
            g.add(pk);
            this.packItems.push(pk);
          }
        }
        break;
      }
      case 'cabinet': {
        box(sx - 0.08, 0.62, sz - 0.08, 0xd8d4e4);
        const glass = box(sx - 0.12, 0.3, sz - 0.12, 0xffffff, 0.78);
        if (!ghost) glass.material = new THREE.MeshStandardMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
        const cards = it.cards ?? [];
        for (let k = 0; k < 4; k++) {
          const t = (k + 0.5) / 4 - 0.5;
          const c = cardPlane(cards[k] ?? 0, 0.32);
          c.rotation.x = -Math.PI / 2 + 0.5;
          if (!along) c.rotation.z = Math.PI / 2;
          c.position.set(along ? t * (sx - 0.2) : 0, 0.7, along ? 0 : t * (sz - 0.2));
          g.add(c);
        }
        break;
      }
      case 'stand': {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.8, 16), m(0xd8d4e4));
        ped.position.y = 0.4;
        g.add(ped);
        const c = cardPlane(it.cards?.[0] ?? 0, 0.42);
        c.position.y = 1.15;
        const spin = new THREE.Group();
        spin.add(c);
        g.add(spin);
        if (!ghost) this.spinners.push(spin);
        break;
      }
      case 'shelf': {
        // Étagère murale : un banc bas, une planche au mur et 3 cartes accrochées
        box(0.92, 0.45, 0.92, 0xc9c2d4);
        const onX0 = it.x === 0; // contre le mur de gauche (x = 0) sinon contre le mur du fond (z = 0)
        const board = new THREE.Mesh(new THREE.BoxGeometry(onX0 ? 0.12 : 0.92, 0.06, onX0 ? 0.92 : 0.12), m(0xa79db6));
        board.position.set(onX0 ? -0.4 : 0, 1.25, onX0 ? 0 : -0.4);
        g.add(board);
        const cards = it.cards ?? [];
        for (let k = 0; k < 3; k++) {
          const t = (k - 1) * 0.28;
          const c = cardPlane(cards[k] ?? 0, 0.24);
          c.position.set(onX0 ? -0.36 : t, 1.47, onX0 ? t : -0.36);
          c.rotation.y = onX0 ? Math.PI / 2 : 0;
          g.add(c);
        }
        break;
      }
      case 'plante': {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.32, 12), m(0xd98c6a));
        pot.position.y = 0.16;
        const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), m(0x6fbf73));
        leaves.position.y = 0.6;
        g.add(pot, leaves);
        break;
      }
    }
    return g;
  }

  private buildFurniture(g: GridLayout) {
    this.furn.clear();
    this.packItems = [];
    this.spinners.length = 0;
    this.swayers.length = 0;
    this.rayonViews.clear();
    this.pickables = [...this.room.children.filter((o) => o.userData.kind === 'counter')];
    for (const it of g.items) {
      const from = this.packItems.length;
      const o = this.makeItem(it);
      o.userData.itemId = it.id;
      if (it.kind === 'rayon') {
        const cells = footprint(it);
        const cx = cells.reduce((a, c) => a + c.x + 0.5, 0) / cells.length;
        const cz = cells.reduce((a, c) => a + c.z + 0.5, 0) / cells.length;
        const empty = new THREE.Sprite(this.emptyMat);
        empty.position.set(cx, 1.75, cz);
        empty.scale.set(1.1, 0.55, 1);
        empty.visible = false;
        empty.renderOrder = 9;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
        tag.position.set(cx, 1.38, cz);
        tag.scale.set(0.9, 0.3, 1);
        tag.visible = false;
        tag.renderOrder = 9;
        this.furn.add(empty, tag);
        this.rayonViews.set(it.id, { packs: this.packItems.slice(from), shown: -1, empty, tag, tagText: '', lockUntil: 0, top: 1.2 });
      }
      o.userData.kind = it.kind === 'rayon' ? 'shelf' : it.kind === 'plante' ? 'deco' : 'showcase';
      this.furn.add(o);
      this.pickables.push(o);
    }
    this.paintShadows(g);
    this.dressWalls(g);
  }

  /**
   * Habille les murs du fond là où rien n'est adossé : fenêtres sur la rue (mur de gauche) avec leur tache
   * de soleil au sol, affiches encadrées et appliques de part et d'autre de l'enseigne (mur du fond).
   */
  private dressWalls(g: GridLayout) {
    this.dress.clear();
    const used = new Set<string>();
    for (const it of g.items) for (const c of footprint(it)) used.add(`${c.x},${c.z}`);
    const signX = Math.min(g.w / 2 - 0.6, 3);
    const half = 1.5 * Math.min(1, (g.w - 1) / 3.4);
    // Mur de gauche (x = 0) : fenêtres de deux cases (deux au plus), affiches sur les cases seules
    const left = Array.from({ length: g.d }, (_, z) => z > 0 && z !== DOOR.z && !used.has(`0,${z}`));
    let windows = 0;
    let posters = 0;
    for (const [s, e] of freeRuns(left)) {
      let z = s;
      while (z <= e) {
        if (z + 1 <= e && windows < 2) {
          const zc = z + 1;
          const win = makeWindow(1.3, 0.8);
          win.position.set(0, 1.5, zc);
          // Le soleil entre en biais (même direction que les ombres peintes : +x, un peu +z)
          this.dress.add(win, sunPatch(0.77, 1.33, zc - 0.65 + 0.38, zc + 0.65 + 0.38, 0.28));
          windows++;
          z += 2;
        } else {
          const p = makePoster(posters++);
          p.rotation.y = Math.PI / 2;
          p.position.set(0, 1.45, z + 0.5);
          this.dress.add(p);
          z += 2;
        }
      }
    }
    // Mur du fond (z = 0) : appliques de part et d'autre de l'enseigne, affiches une case sur deux ailleurs
    for (const sx of [signX - half - 0.32, signX + half + 0.32]) {
      if (sx < 0.3 || sx > g.w - 0.3) continue;
      const l = makeSconce();
      l.position.set(sx, 1.72, 0);
      this.dress.add(l);
    }
    const back = Array.from({ length: g.w }, (_, x) => x > 0 && !used.has(`${x},0`) && (x + 1 < signX - half - 0.5 || x > signX + half + 0.5));
    for (const [s, e] of freeRuns(back))
      for (let x = s; x <= e; x += 2) {
        const p = makePoster(posters++);
        p.position.set(x + 0.5, 1.45, 0);
        this.dress.add(p);
      }
  }

  /**
   * Ombres portées peintes au sol : chaque meuble projette sa silhouette dans la direction de la lumière
   * (venue d'en haut à gauche), plus sombre au pied, qui s'efface vers la pointe.
   */
  private paintShadows(g: GridLayout) {
    const mat = this.shade.material;
    mat.map?.dispose();
    mat.map = null;
    this.shade.visible = CONFIG.tycoonShadows;
    if (!CONFIG.tycoonShadows) return;
    const PX = 48;
    const c = document.createElement('canvas');
    c.width = g.w * PX;
    c.height = g.d * PX;
    const ctx = c.getContext('2d')!;
    ctx.filter = 'blur(5px)';
    // Décalage au sol par unité de hauteur (lumière en (-4,5 ; 9 ; -2,25) par rapport à la cible : côté mur du fond,
    // en haut à gauche de l'écran ; les ombres tombent vers l'avant, là où on les voit)
    const ox = 0.7;
    const oz = 0.35;
    const HEIGHT: Record<string, number> = { rayon: 1.16, cabinet: 1.0, stand: 1.25, plante: 0.75, counter: 1.0 };
    const boxes: { x0: number; z0: number; x1: number; z1: number; h: number; round: boolean }[] = [];
    for (const it of g.items) {
      const h = HEIGHT[it.kind];
      if (!h) continue;
      const cells = footprint(it);
      const x0 = Math.min(...cells.map((q) => q.x));
      const z0 = Math.min(...cells.map((q) => q.z));
      const x1 = Math.max(...cells.map((q) => q.x)) + 1;
      const z1 = Math.max(...cells.map((q) => q.z)) + 1;
      const round = it.kind === 'plante' || it.kind === 'stand';
      boxes.push({ x0: x0 + (round ? 0.3 : 0.06), z0: z0 + (round ? 0.3 : 0.06), x1: x1 - (round ? 0.3 : 0.06), z1: z1 - (round ? 0.3 : 0.06), h, round });
    }
    const cx0 = Math.min(...COUNTER.map((q) => q.x));
    const cx1 = Math.max(...COUNTER.map((q) => q.x)) + 1;
    boxes.push({ x0: cx0 + 0.05, z0: COUNTER[0].z + 0.05, x1: cx1 - 0.05, z1: COUNTER[0].z + 0.95, h: 1.0, round: false });
    for (const b of boxes) {
      const dx = ox * b.h;
      const dz = oz * b.h;
      const pts: [number, number][] = [
        [b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1],
        [b.x0 + dx, b.z0 + dz], [b.x1 + dx, b.z0 + dz], [b.x1 + dx, b.z1 + dz], [b.x0 + dx, b.z1 + dz],
      ];
      const hull = convexHull(pts);
      const mx = (b.x0 + b.x1) / 2;
      const mz = (b.z0 + b.z1) / 2;
      const grad = ctx.createLinearGradient(mx * PX, mz * PX, (mx + dx) * PX, (mz + dz) * PX);
      grad.addColorStop(0, 'rgba(58,32,80,0.42)');
      grad.addColorStop(1, 'rgba(58,32,80,0.08)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      hull.forEach(([x, z], i) => (i ? ctx.lineTo(x * PX, z * PX) : ctx.moveTo(x * PX, z * PX)));
      ctx.closePath();
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    mat.map = t;
    mat.needsUpdate = true;
  }

  // ---------- Aménager ----------
  /** Quadrillage visible pendant l'aménagement. */
  setEditing(on: boolean) {
    this.overlay.visible = on;
    if (!on) {
      this.setGhost(null);
      this.setSelected(null);
    }
  }

  /** Aperçu du meuble à poser : vert si c'est possible, rouge sinon. */
  setGhost(cand: (Pick<GridItem, 'kind' | 'x' | 'z' | 'rot'> & { cards?: number[] }) | null, ok = true) {
    this.ghost.clear();
    this.ghost.visible = !!cand;
    if (!cand) return;
    const mat = new THREE.MeshBasicMaterial({ color: ok ? 0x4fb37b : 0xe2574c, transparent: true, opacity: 0.55, depthWrite: false });
    const o = this.makeItem(cand, mat);
    this.ghost.add(o);
    for (const c of footprint(cand)) {
      const tile = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), mat);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(c.x + 0.5, 0.02, c.z + 0.5);
      this.ghost.add(tile);
    }
  }

  /** Meuble sélectionné : une dalle jaune dessous et un petit saut. */
  setSelected(it: Pick<GridItem, 'kind' | 'x' | 'z' | 'rot'> & { id?: string } | null) {
    this.selection.visible = !!it;
    if (!it) return;
    const cells = footprint(it);
    const minX = Math.min(...cells.map((c) => c.x));
    const minZ = Math.min(...cells.map((c) => c.z));
    const sx = Math.max(...cells.map((c) => c.x)) - minX + 1;
    const sz = Math.max(...cells.map((c) => c.z)) - minZ + 1;
    this.selection.scale.set(sx + 0.1, sz + 0.1, 1);
    this.selection.position.set(minX + sx / 2, 0.015, minZ + sz / 2);
    const o = this.furn.children.find((c) => c.userData.itemId === it.id);
    if (o) gsap.fromTo(o.position, { y: 0.25 }, { y: 0, duration: 0.45, ease: 'bounce.out' });
  }

  /**
   * Un personnage : client (tenue pastel), collectionneur (doré + couronne),
   * employé (casquette + tablier de la couleur de son métier).
   */
  private makeBody(c: { look: number }, kind: 'client' | 'vip' | 'cleaner' | 'stocker' | 'cashier' | 'player' | 'builder' = 'client'): Body {
    const root = new THREE.Group();
    const bob = new THREE.Group();
    const STAFF_COLORS = { cleaner: 0x3aa76d, stocker: 0xd0874a, cashier: 0xd8708a, player: 0x7a52a0, builder: 0xf08a3c };
    const color = kind === 'vip' ? 0xe6b23a : kind === 'player' ? 0x7a52a0 : kind === 'client' ? OUTFITS[Math.floor(c.look * OUTFITS.length)] : 0xf4f0ea;
    const outfit = new THREE.MeshStandardMaterial({ color, roughness: kind === 'vip' ? 0.35 : 0.7, metalness: kind === 'vip' ? 0.4 : 0 });
    const skin = new THREE.MeshStandardMaterial({ color: SKINS[Math.floor(((c.look * 7.31) % 1) * SKINS.length)], roughness: 0.6 });
    const body = new THREE.Mesh(kitGeo('torso') ?? this.bodyGeo, outfit);
    body.position.y = 0.37;
    // Jambes (pantalon + chaussure) : elles restent au sol, le buste rebondit au-dessus
    const pants = this.mat(kind === 'client' ? PANTS[Math.floor(((c.look * 5.17) % 1) * PANTS.length)] : kind === 'vip' ? 0x3a2947 : 0x4a4a55);
    const legs = [-0.07, 0.07].map((x) => {
      const hip = new THREE.Group();
      hip.position.set(x, 0.2, 0);
      const leg = new THREE.Mesh(this.legGeo, pants);
      leg.position.y = -0.1;
      // Basket du kit (dessus sombre + semelle claire), sinon une sphère aplatie
      const model = kitPart('shoe');
      const shoeMat = kind === 'client' ? this.shoeMats[Math.floor(((c.look * 11.3) % 1) * this.shoeMats.length)] : kind === 'vip' ? this.shoeMats[3] : this.shoeMat;
      const shoe = model ? paint(model, (m) => (m.name.includes('upper') ? shoeMat : null)) : new THREE.Mesh(this.shoeGeo, shoeMat);
      shoe.position.set(0, -0.19, 0.03);
      if (!model) shoe.scale.set(1, 0.6, 1.45);
      hip.add(leg, shoe);
      root.add(hip);
      return hip;
    });
    // Bras (manche de la tenue) et mains
    const arms = [-1, 1].map((side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.172, 0.49, 0);
      shoulder.rotation.z = side * 0.14;
      const arm = new THREE.Mesh(this.armGeo, outfit);
      arm.position.y = -0.1;
      arm.scale.set(1.25, 1, 1.25); // des bras moins fluets
      const hand = new THREE.Mesh(this.handGeo, skin);
      hand.position.y = -0.21;
      shoulder.add(arm, hand);
      bob.add(shoulder);
      return shoulder;
    });
    if (kind === 'client' || kind === 'vip') {
      for (const y of [0.45, 0.36, 0.27]) {
        const btn = new THREE.Mesh(this.buttonGeo, this.buttonMat);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(0, y, 0.131 + (0.45 - y) * 0.02);
        bob.add(btn);
      }
    }
    let bag: THREE.Object3D | null = null;
    if (kind === 'client') {
      bag = new THREE.Group();
      const box = new THREE.Mesh(this.bagGeo, this.bagMat);
      box.position.y = -0.1;
      const handle = new THREE.Mesh(this.bagHandleGeo, this.shoeMat);
      handle.position.y = -0.02;
      bag.add(box, handle);
      bag.position.set(0, -0.22, 0.02);
      bag.visible = false;
      arms[1].add(bag);
    }
    const head = new THREE.Mesh(this.headGeo, skin);
    head.position.y = 0.64;
    // Visage : grands yeux avec un reflet, petit sourire
    for (const x of [-0.065, 0.065]) {
      const eye = new THREE.Mesh(this.eyeBigGeo, this.eyeMat);
      eye.position.set(x, 0.67, 0.162);
      eye.scale.set(1, 1.25, 0.6);
      const glint = new THREE.Mesh(this.glintGeo, this.glintMat);
      glint.position.set(x + 0.012, 0.69, 0.185);
      bob.add(eye, glint);
    }
    const smile = new THREE.Mesh(this.smileGeo, this.eyeMat);
    smile.position.set(0, 0.6, 0.165);
    smile.rotation.z = Math.PI;
    smile.rotation.x = -0.35;
    bob.add(smile);
    // Sourcils (un peu de caractère : penchés selon la personne), petit nez, joues roses
    const tilt = (((c.look * 3.71) % 1) - 0.5) * 0.16;
    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(this.browGeo, this.eyeMat);
      brow.rotation.z = Math.PI / 2 - side * (0.12 + tilt);
      brow.rotation.y = side * 0.35;
      brow.position.set(side * 0.07, 0.738, 0.138);
      bob.add(brow);
      const cheek = new THREE.Mesh(this.eyeGeo, this.cheekMat);
      cheek.scale.set(1.5, 0.85, 0.5);
      cheek.position.set(side * 0.112, 0.618, 0.142);
      bob.add(cheek);
    }
    const nose = new THREE.Mesh(this.noseGeo, skin);
    nose.scale.set(1, 0.85, 0.8);
    nose.position.set(0, 0.638, 0.176);
    bob.add(nose);
    bob.add(body, head);
    if (kind === 'client') {
      // Cheveux : une calotte de couleur, parfois une petite houppe
      const hair = new THREE.MeshStandardMaterial({ color: HAIRS[Math.floor(((c.look * 13.7) % 1) * HAIRS.length)], roughness: 0.75 });
      hair.userData.hair = true;
      // Coiffure du kit (carré, chignon, épis, queue de cheval, boucles), sinon une calotte
      const style = kitPart(HAIR_STYLES[Math.floor(((c.look * 7.77) % 1) * HAIR_STYLES.length)]);
      if (style) {
        paint(style, () => hair);
        style.position.y = 0.64;
        bob.add(style);
      } else {
        const cap = new THREE.Mesh(this.hairGeo, hair);
        cap.position.y = 0.655;
        cap.rotation.x = -0.25;
        bob.add(cap);
      }
      if (!style && c.look > 0.55) {
        const tuft = new THREE.Mesh(this.tuftGeo, hair);
        tuft.position.set(0.02, 0.84, -0.02);
        tuft.rotation.z = -0.4;
        bob.add(tuft);
      }
    }
    if (kind === 'vip') {
      const model = kitPart('crown');
      const crown = model ?? new THREE.Mesh(this.crownGeo, new THREE.MeshStandardMaterial({ color: 0xffd54a, metalness: 0.8, roughness: 0.25, side: THREE.DoubleSide }));
      crown.position.y = model ? 0.82 : 0.86;
      bob.add(crown);
      // Cercle doré au sol qui pulse : on le repère d'un coup d'œil
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 32), new THREE.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.9, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      ring.userData.pulse = true;
      root.add(ring);
    } else if (kind === 'player') {
      // Toi : tenue prune, casquette dorée, étoile sur la poitrine
      const gold = new THREE.MeshStandardMaterial({ color: 0xf6c24a, metalness: 0.5, roughness: 0.35 });
      const capModel = kitPart('cap');
      const hat = capModel ? paint(capModel, () => gold) : new THREE.Mesh(this.hatGeo, gold);
      // La calotte commence au-dessus des sourcils : le visage reste visible
      hat.position.y = capModel ? 0.715 : 0.8;
      hat.rotation.x = -0.12;
      const brim = new THREE.Mesh(this.brimGeo, gold);
      brim.position.set(0, 0.775, 0.2);
      brim.rotation.x = 0.18;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), gold);
      star.position.set(0, 0.44, 0.15);
      star.scale.set(1, 1, 0.4);
      bob.add(hat, brim, star);
    } else if (kind === 'builder') {
      // Casque de chantier jaune (calotte + visière) et gilet orange à bandes claires
      const yellow = new THREE.MeshStandardMaterial({ color: 0xf6c84a, roughness: 0.4 });
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), yellow);
      helmet.position.y = 0.68;
      const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.025, 18), yellow);
      peak.position.set(0, 0.685, 0.03);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.36), yellow);
      ridge.position.y = 0.86;
      const vest = new THREE.Mesh(this.apronGeo, new THREE.MeshStandardMaterial({ color: 0xf08a3c, roughness: 0.6 }));
      vest.position.set(0, 0.36, 0.14);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.035, 0.045), new THREE.MeshStandardMaterial({ color: 0xf8f4d8, roughness: 0.3 }));
      band.position.set(0, 0.36, 0.145);
      bob.add(helmet, peak, ridge, vest, band);
    } else if (kind !== 'client') {
      const tint = new THREE.MeshStandardMaterial({ color: STAFF_COLORS[kind], roughness: 0.6 });
      const capModel = kitPart('cap');
      const hat = capModel ? paint(capModel, () => tint) : new THREE.Mesh(this.hatGeo, tint);
      hat.position.y = capModel ? 0.715 : 0.8;
      hat.rotation.x = -0.12;
      const brim = new THREE.Mesh(this.brimGeo, tint);
      brim.position.set(0, 0.775, 0.2);
      brim.rotation.x = 0.18;
      const apron = new THREE.Mesh(this.apronGeo, tint);
      apron.position.set(0, 0.3, 0.14);
      bob.add(hat, brim, apron);
    }
    // Tout ce qui est au-dessus du cou passe dans la tête (pivot au cou) : elle peut tourner, hocher
    const headG = new THREE.Group();
    headG.position.y = 0.52;
    for (const ch of [...bob.children]) {
      if (ch.position.y <= 0.5) continue;
      ch.position.y -= 0.52;
      headG.add(ch);
    }
    bob.add(headG);
    const eyes = headG.children.filter((ch) => (ch as THREE.Mesh).geometry === this.eyeBigGeo || (ch as THREE.Mesh).geometry === this.glintGeo);
    // Article pris en rayon, dans la main gauche jusqu'à la caisse
    let held: THREE.Mesh | null = null;
    if (kind === 'client') {
      held = new THREE.Mesh(this.heldGeo, this.heldMat(0xf29bb4));
      held.position.set(0, -0.24, 0.03);
      held.visible = false;
      arms[0].add(held);
    }
    const blob = new THREE.Mesh(this.blobGeo, this.blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.01;
    root.add(blob, bob);
    // Un peu plus grands que nature (~0,9 case) : lisibles à 375 px de large
    root.scale.setScalar(0.001);
    const size = kind === 'vip' ? CUSTOMER_SCALE * 1.3 : CUSTOMER_SCALE;
    gsap.to(root.scale, { x: size, y: size, z: size, duration: 0.3, ease: 'back.out(2)' });
    this.world.add(root);
    root.userData.kind = kind;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh !== blob && !Array.isArray(mesh.material)) mesh.material = this.rimOf(mesh.material);
    });
    return { root, bob, phase: c.look * 10, legs, arms, bag, head: headG, eyes, blink: 1 + c.look * 4, react: null, held, heldItem: undefined };
  }

  /** Fait marcher / tourner un personnage vers son état. */
  private pose(b: Body, w: { x: number; z: number; heading: number; moving: boolean; speed: number }, dt: number, working = false, carry = false, look = false) {
    b.root.position.set(w.x, 0, w.z);
    for (const o of b.root.children) if (o.userData.pulse) o.scale.setScalar(1 + 0.18 * Math.sin(performance.now() / 220));
    const dy = Math.atan2(Math.sin(w.heading - b.root.rotation.y), Math.cos(w.heading - b.root.rotation.y));
    b.root.rotation.y += dy * (1 - Math.exp(-dt * 12));
    if (w.moving || working) b.phase += dt * w.speed * (working ? 10 : 7);
    const s = Math.sin(b.phase);
    b.bob.position.y = w.moving ? Math.abs(s) * 0.035 : working ? Math.abs(s) * 0.02 : 0;
    b.bob.rotation.z = w.moving ? s * 0.06 : b.bob.rotation.z * 0.9;
    b.bob.rotation.x = working && !w.moving ? 0.25 + s * 0.08 : b.bob.rotation.x * 0.9; // penché sur son travail
    // Marche : jambes et bras en opposition ; au travail, les bras s'activent devant
    const k = 1 - Math.exp(-dt * 10);
    const stride = w.moving ? s * 0.6 : 0;
    b.legs[0].rotation.x += (stride - b.legs[0].rotation.x) * k;
    b.legs[1].rotation.x += (-stride - b.legs[1].rotation.x) * k;
    const busy = working && !w.moving;
    const armL = busy ? -1.0 + Math.sin(b.phase * 1.3) * 0.3 : -stride * 0.8;
    const armR = busy ? -1.0 - Math.sin(b.phase * 1.3) * 0.3 : carry ? -0.15 : stride * 0.8;
    b.arms[0].rotation.x += (armL - b.arms[0].rotation.x) * k;
    b.arms[1].rotation.x += (armR - b.arms[1].rotation.x) * k;
    if (b.bag && b.bag.visible !== carry) {
      b.bag.visible = carry;
      if (carry) gsap.from(b.bag.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.35, ease: 'back.out(2)' });
    }
    this.life(b, w.moving, dt, look);
  }

  /** Ce qui fait vivre un personnage : il respire, cligne des yeux, regarde autour de lui, réagit. */
  private life(b: Body, moving: boolean, dt: number, look = false) {
    const t = performance.now() / 1000 + b.phase;
    // Respiration (à l'arrêt)
    b.bob.scale.y = moving ? 1 : 1 + Math.sin(t * 2.2) * 0.018;
    // Clignement : les yeux se ferment 0,12 s toutes les 2 à 5 s
    b.blink -= dt;
    const shut = b.blink < 0;
    for (const e of b.eyes) e.scale.y = shut ? 0.12 : (e as THREE.Mesh).geometry === this.eyeBigGeo ? 1.25 : 1;
    if (b.blink < -0.12) b.blink = 2 + ((t * 7.3) % 3);
    // Regard : il tourne la tête en regardant les rayons, la redresse en marchant
    const k = 1 - Math.exp(-dt * 6);
    const yaw = look ? Math.sin(t * 0.9) * 0.55 + Math.sin(t * 2.3) * 0.12 : 0;
    const nod = look ? Math.sin(t * 0.7) * 0.12 + 0.05 : 0;
    b.head.rotation.y += (yaw - b.head.rotation.y) * k;
    b.head.rotation.x += (nod - b.head.rotation.x) * k;
    b.root.position.y = 0;
    // Réactions
    const r = b.react;
    if (!r) return;
    r.t += dt;
    const p = r.t / REACT_TIME[r.kind];
    if (p >= 1) {
      b.react = null;
      return;
    }
    const fade = Math.sin(Math.PI * Math.min(1, p * 1.2));
    if (r.kind === 'hop' || r.kind === 'cheer') {
      // Deux petits sauts, les bras en l'air
      b.root.position.y = Math.abs(Math.sin(p * Math.PI * (r.kind === 'cheer' ? 3 : 2))) * 0.22;
      for (const a of b.arms) a.rotation.x = -2.6 * fade;
      b.arms[0].rotation.z = -0.14 - 0.35 * fade;
      b.arms[1].rotation.z = 0.14 + 0.35 * fade;
      if (r.kind === 'cheer') b.root.rotation.y += dt * 9 * fade;
    } else if (r.kind === 'no') {
      b.head.rotation.y = Math.sin(r.t * 22) * 0.45 * fade;
    } else if (r.kind === 'sad') {
      // Épaules qui tombent, tête basse
      b.head.rotation.x = 0.45 * fade;
      b.bob.position.y -= 0.04 * fade;
      for (const a of b.arms) a.rotation.x = 0.15 * fade;
    } else if (r.kind === 'wow') {
      // Penché vers la vitrine, la tête qui hoche
      b.bob.rotation.x = 0.22 * fade;
      b.head.rotation.x = -0.2 * fade + Math.sin(r.t * 12) * 0.08 * fade;
    }
  }

  /** Un personnage réagit (bulle de pensée, mission accomplie…). */
  private reactBody(b: Body | null | undefined, kind: Reaction) {
    if (b) b.react = { kind, t: 0 };
  }

  /** Ton personnage fête quelque chose (mission accomplie) : saut et tour sur lui-même. */
  cheer() {
    this.reactBody(this.playerBody, 'cheer');
  }

  // ---------- Vue ----------
  /** Branche la boutique (économie, interface) sur la scène et la simulation. */
  connect(h: TycoonHooks) {
    this.hooks = h;
    this.sim.hooks = h;
  }

  /** Zone libre à l'écran (px) : sous le HUD, au-dessus du panneau de la boutique. */
  private freeArea() {
    const top = 60;
    const bar = document.querySelector('.tycoon-bar')?.getBoundingClientRect();
    const tabs = document.getElementById('tabs')?.getBoundingClientRect();
    const bottom = bar && bar.height > 0 ? bar.top - 6 : tabs ? tabs.top : innerHeight;
    return { top, bottom: Math.max(top + 100, bottom) };
  }

  /**
   * Cadre : la pièce (sol + murs) occupe ~78 % de la hauteur libre, sans dépasser 1,6× la largeur
   * (les coins gauche/droite débordent, on glisse pour les voir). Le zoom au doigt part de là.
   */
  private layout() {
    if (this.fp) return;
    const { w, d } = this.roomDims();
    const diag = (w + d) / Math.SQRT2;
    const { top, bottom } = this.freeArea();
    const ppu = this.stage.view.pxPerUnit;
    const roomH = diag * Math.sin(ELEV) + WALL_H * Math.cos(ELEV);
    // La pièce entière tient dans la largeur ET dans la hauteur libre (écran d'ordinateur en paysage aussi)
    this.fit = Math.min((this.stage.view.w * 0.98) / diag, (0.95 * (bottom - top)) / (ppu * roomH));
    // Par défaut la pièce remplit toute la hauteur libre (critique H9 : le losange laissait ~64 % de vide) ;
    // les coins gauche/droit débordent, on glisse pour les voir
    this.autoZoom = THREE.MathUtils.clamp((1.0 * (bottom - top)) / (ppu * roomH) / this.fit, 0.9, 2.0);
    if (!this.userZoomed && !this.anim) this.zoom = this.autoZoom;
    const s = this.fit * this.zoom;
    this.scale.setScalar(s);

    // Vue rapprochée : plus on zoome, plus la caméra descend à hauteur des clients
    const t = this.closeness();
    const elev = THREE.MathUtils.lerp(ELEV, ELEV_CLOSE, t);
    this.rotation.x = elev;
    // Centre de la zone libre, en unités du monde (la caméra vise y = −0,35 au centre de l'écran) ;
    // on y place un point à mi-mur (vue d'ensemble) ou à hauteur de tête (vue rapprochée)
    const cy = -0.35 + (innerHeight / 2 - (top + bottom) / 2) / ppu;
    const h = THREE.MathUtils.lerp(WALL_H * 0.3, 0.75, t);
    this.position.set(0, cy - h * Math.cos(elev) * s, 0);
  }

  /** 0 = vue d'ensemble, 1 = vue rapprochée (lissé entre les deux). */
  private closeness() {
    return THREE.MathUtils.smoothstep(this.zoom, CLOSE_FROM, CLOSE_TO);
  }

  show(on: boolean) {
    this.visible = on;
    if (on) {
      this.layout();
      if (!this.introDone) this.intro();
    } else {
      this.floaters.replaceChildren();
      this.stopFollow(false);
    }
  }

  /** Première visite : on part en gros plan sur le comptoir, puis la caméra recule et monte sur toute la boutique. */
  private intro() {
    this.introDone = true;
    if (this.userZoomed) return;
    // Devant le comptoir, là où les clients paient
    const till = COUNTER[0];
    const home = this.world.position.clone();
    const close = new THREE.Vector3(-(till.x + 0.8), 0, -(till.z + 1.6));
    const o = { z: CLOSE_ZOOM, k: 0 };
    this.zoom = o.z;
    this.world.position.copy(close);
    this.anim = gsap.to(o, {
      z: this.autoZoom,
      k: 1,
      delay: 0.7,
      duration: 2.2,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.zoom = o.z;
        this.world.position.lerpVectors(close, home, o.k);
        this.layout();
      },
      onComplete: () => (this.anim = null),
    });
    this.layout();
  }

  /** Arrête l'animation de caméra en cours (le joueur reprend la main). */
  private stopAnim() {
    if (!this.anim) return;
    this.anim.kill();
    this.anim = null;
    this.userZoomed = true;
  }

  /** Va en douceur vers un zoom, en amenant un point du sol (coordonnées de la boutique) au centre. */
  private flyTo(zoom: number, cell: { x: number; z: number } | null, duration = 0.9) {
    if (this.fp) return;
    this.stopAnim();
    this.userZoomed = true;
    const from = this.world.position.clone();
    const room = this.roomDims();
    const to = cell ? new THREE.Vector3(-cell.x, 0, -cell.z) : new THREE.Vector3(-room.w / 2, 0, -room.d / 2);
    const o = { z: this.zoom, k: 0 };
    this.anim = gsap.to(o, {
      z: zoom,
      k: 1,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.zoom = o.z;
        this.layout();
        this.world.position.lerpVectors(from, to, o.k);
        this.clampPan();
      },
      onComplete: () => (this.anim = null),
    });
  }

  /** Suit un client en vue rapprochée (on touche un client). */
  private startFollow(id: number) {
    this.follow = id;
    const c = this.sim.customers.find((x) => x.id === id);
    const b = this.bodies.get(id);
    if (c && b) {
      // Il te fait coucou et montre son humeur
      this.reactBody(b, c.sat >= 3 ? 'hop' : c.sat >= 2 ? 'wow' : 'no');
      this.emote(c.sat >= 4 ? '😍' : c.sat >= 3 ? '😊' : c.sat >= 2 ? '😐' : '😠', c.x, 1.45, c.z);
      sfx(c.sat >= 3 ? 'happy' : c.sat >= 2 ? 'meh' : 'grumble');
    }
    if (this.zoom < CLOSE_ZOOM - 0.3) this.flyTo(CLOSE_ZOOM, c ? { x: c.x, z: c.z } : null, 0.8);
    this.updateFollowTag();
  }

  private stopFollow(zoomOut: boolean) {
    if (this.follow === null) return;
    this.follow = null;
    this.followTag.hidden = true;
    if (zoomOut) {
      this.flyTo(this.autoZoom, null, 0.9);
      this.anim?.eventCallback('onComplete', () => {
        this.anim = null;
        this.userZoomed = false;
      });
    }
  }

  private updateFollowTag() {
    const c = this.follow === null ? undefined : this.sim.customers.find((x) => x.id === this.follow);
    if (!c) {
      this.followTag.hidden = true;
      return;
    }
    const stars = Math.round(THREE.MathUtils.clamp(c.sat, 1, 5));
    const html = `<b>${NAMES[c.id % NAMES.length]}</b><span class="tc-stars">${'★'.repeat(stars)}<i>${'★'.repeat(5 - stars)}</i></span><span class="tc-doing">${DOING[c.state] ?? ''}</span><span class="tc-x">✕</span>`;
    if (this.followTag.innerHTML !== html) this.followTag.innerHTML = html;
    this.followTag.hidden = false;
    this.followTag.style.top = `${this.freeArea().top + 8}px`;
  }

  private floorHit(x: number, y: number, out: THREE.Vector3) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), this.stage.camera);
    this.updateMatrixWorld(true);
    this.inv.copy(this.yaw.matrixWorld).invert();
    const r = this.ray.ray.clone().applyMatrix4(this.inv);
    return r.intersectPlane(this.plane, out);
  }

  private listen() {
    const el = this.stage.renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      this.stopAnim();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.tapStart = this.pointers.size === 1 ? { x: e.clientX, y: e.clientY } : null;
      // Première personne : glisser = tourner la tête
      if (this.fp) {
        this.fp.drag = this.pointers.size === 1 ? { x: e.clientX, y: e.clientY, look: this.fp.look, pitch: this.fp.pitch } : null;
        return;
      }
      if (this.pointers.size === 1) {
        const a = this.floorHit(e.clientX, e.clientY, new THREE.Vector3());
        this.grab = a ? { a, w: this.world.position.clone() } : null;
      } else if (this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), z: this.zoom };
        this.grab = null;
      }
    });
    addEventListener('pointermove', (e) => {
      if (!this.visible || !this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fp) {
        const d = this.fp.drag;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
          this.fp.look = d.look - (e.clientX - d.x) * 0.006;
          this.fp.pitch = THREE.MathUtils.clamp(d.pitch + (e.clientY - d.y) * 0.004, -0.45, 0.75);
          this.fp.userAt = performance.now();
          this.fp.face = null;
        }
        return;
      }
      if (this.pinch && this.pointers.size >= 2) {
        const [p, q] = [...this.pointers.values()];
        this.setZoom(this.pinch.z * (Math.hypot(p.x - q.x, p.y - q.y) / this.pinch.d), { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      } else if (this.grab) {
        // Glisser la vue arrête de suivre le client
        if (this.follow !== null && this.tapStart && Math.hypot(e.clientX - this.tapStart.x, e.clientY - this.tapStart.y) > 10) this.stopFollow(false);
        // La case attrapée reste sous le doigt
        this.world.position.copy(this.grab.w);
        const b = this.floorHit(e.clientX, e.clientY, new THREE.Vector3());
        if (b) this.world.position.copy(this.grab.w).add(b.sub(this.grab.a));
        this.clampPan();
      }
    });
    const up = (e: PointerEvent) => {
      if (this.visible && this.tapStart && e.type === 'pointerup' && Math.hypot(e.clientX - this.tapStart.x, e.clientY - this.tapStart.y) < 10) {
        this.tap(e.clientX, e.clientY);
        if (!this.fp) this.doubleTap(e.clientX, e.clientY);
      }
      this.tapStart = null;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) this.grab = null;
      if (this.fp && this.pointers.size === 0) this.fp.drag = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.visible) return;
        e.preventDefault();
        if (this.fp) return;
        this.stopAnim();
        this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY });
      },
      { passive: false },
    );
  }

  /** Double toucher : gros plan sur l'endroit touché, ou retour à la vue d'ensemble. */
  private doubleTap(x: number, y: number) {
    const now = performance.now();
    const twice = now - this.lastTap.t < 320 && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < 40;
    this.lastTap = twice ? { t: 0, x: 0, y: 0 } : { t: now, x, y };
    if (!twice || this.overlay.visible) return;
    if (this.zoom > CLOSE_FROM + 0.4) {
      this.stopFollow(false);
      this.flyTo(this.autoZoom, null);
      this.anim?.eventCallback('onComplete', () => {
        this.anim = null;
        this.userZoomed = false;
      });
      return;
    }
    const p = this.floorHit(x, y, new THREE.Vector3());
    if (p) this.flyTo(CLOSE_ZOOM, { x: p.x - this.world.position.x, z: p.z - this.world.position.z });
  }

  private tap(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), this.stage.camera);
    const p = this.floorHit(x, y, new THREE.Vector3());
    const cell = p ? { x: Math.floor(p.x - this.world.position.x), z: Math.floor(p.z - this.world.position.z) } : null;
    // Le collectionneur, puis les papiers (petits : on accepte un toucher sur la case)
    const vips = [...this.bodies.entries()].filter(([, b]) => b.root.userData.kind === 'vip');
    const vipHit = this.ray.intersectObjects(vips.map(([, b]) => b.root), true)[0];
    if (vipHit) {
      const isIn = (o: THREE.Object3D | null, root: THREE.Object3D) => {
        for (; o; o = o.parent) if (o === root) return true;
        return false;
      };
      const id = vips.find(([, b]) => isIn(vipHit.object, b.root))?.[0];
      if (id !== undefined) return this.hooks.tap({ cell, itemId: null, kind: null, customerId: id });
    }
    if (!this.overlay.visible) {
      // Toucher la bulle 🧹 au-dessus d'un papier, ou sa case
      const bubbles = [...this.litterMeshes.values()].map((g) => g.userData.icon as THREE.Object3D);
      const b = this.ray.intersectObjects(bubbles, false)[0];
      // Le chantier : la fiche des travaux
      if (this.site && this.ray.intersectObjects(this.site.pickables, false).length) {
        sfx('tap');
        return this.hooks.tap({ cell, itemId: null, kind: null, site: true });
      }
      // La sonnette de la caisse : ton personnage y va
      if (this.tillBell && this.ray.intersectObject(this.tillBell, false).length) {
        sfx('tap');
        return this.hooks.tap({ cell, itemId: null, kind: 'counter' });
      }
      const lit = b ? (b.object.userData.cell as Cell) : cell && this.litterMeshes.has(`${cell.x},${cell.z}`) ? cell : null;
      if (lit) {
        sfx('tap');
        return this.hooks.tap({ cell, itemId: null, kind: null, litter: lit });
      }
    }
    if (!this.overlay.visible) {
      const people = [...this.bodies.entries()].filter(([, b]) => b.root.userData.kind !== 'vip');
      const who = this.ray.intersectObjects(people.map(([, b]) => b.root), true)[0];
      if (who) {
        for (const [id, b] of people) {
          let o: THREE.Object3D | null = who.object;
          while (o && o !== b.root) o = o.parent;
          if (o) {
            if (!this.fp) return this.startFollow(id);
            // De près : le client te fait coucou
            const body = this.bodies.get(id)!;
            this.reactBody(body, 'hop');
            this.emote('👋', body.root.position.x, 1.45, body.root.position.z);
            sfx('tweet');
            return;
          }
        }
      }
    }
    if (!this.overlay.visible) {
      // Ton personnage : il te fait signe
      const pl = this.sim.player;
      const onPlayer = cell && cell.x === Math.floor(pl.x) && cell.z === Math.floor(pl.z) && !pl.moving;
      if (!this.fp && this.playerBody && (onPlayer || this.ray.intersectObject(this.playerBody.root, true).length)) return this.pokePlayer();
      this.pokeables = [...this.room.children.filter((o) => o.userData.poke), ...this.dress.children.filter((o) => o.userData.poke)];
      const ph = this.ray.intersectObjects(this.pokeables, true)[0];
      const furnHit = this.ray.intersectObjects(this.pickables, true)[0];
      if (ph && (!furnHit || ph.distance < furnHit.distance)) {
        let o: THREE.Object3D | null = ph.object;
        while (o && !o.userData.poke) o = o.parent;
        if (o) return this.poke(o, ph.point);
      }
    }
    const hit = this.ray.intersectObjects(this.pickables, true)[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.kind) o = o.parent;
      if (o) {
        if (!this.overlay.visible) {
          gsap.fromTo(o.scale, { y: 1.12 }, { y: 1, duration: 0.35, ease: 'back.out(3)' });
          if (o.userData.kind !== 'deco') sfx('tap');
        }
        if (!this.overlay.visible && o.userData.kind === 'deco') this.pokePlant(o);
        if (this.fp && o.userData.itemId) this.fpApproach(o.userData.itemId as string);
        this.hooks.tap({ cell, itemId: (o.userData.itemId as string) ?? null, kind: o.userData.kind as FixtureKind });
        return;
      }
    }
    if (this.fp) this.fp.face = null;
    this.hooks.tap({ cell, itemId: null, kind: null });
  }

  // ---------- Vue à la première personne ----------
  get firstPerson() {
    return !!this.fp;
  }

  /** Entre (ou sort) de la vue à la première personne : la caméra à hauteur des yeux de ton personnage. */
  setFirstPerson(on: boolean) {
    if (on === !!this.fp) return;
    const cam = this.stage.camera;
    if (on) {
      this.stopAnim();
      this.stopFollow(false);
      const pl = this.sim.player;
      // On regarde d'abord vers le milieu de la boutique (pas le mur)
      const { w, d } = this.roomDims();
      this.fp = { look: Math.atan2(w / 2 - pl.x, d / 2 - pl.z), pitch: 0.12, eyeX: pl.x, eyeZ: pl.z, back: 0, userAt: 0, face: null, drag: null };
      this.grab = null;
      this.pinch = null;
      this.fpShell.visible = true;
      if (this.playerBody) this.playerBody.root.visible = false;
      cam.fov = 62;
      cam.updateProjectionMatrix();
    } else {
      this.fp = null;
      this.fpShell.visible = false;
      if (this.playerBody) this.playerBody.root.visible = true;
      cam.fov = 35;
      cam.updateProjectionMatrix();
      // Retour à la vue d'ensemble, centrée sur la boutique
      this.yaw.rotation.y = -Math.PI / 4;
      const { w, d } = this.roomDims();
      this.world.position.set(-w / 2, 0, -d / 2);
      this.userZoomed = false;
      this.zoom = this.autoZoom;
      dispatchEvent(new Event('resize'));
      this.layout();
    }
  }

  /** On touche un meuble : ton personnage va juste devant et le regarde de près. */
  private fpApproach(itemId: string) {
    const it = this.lastGrid?.items.find((i) => i.id === itemId);
    if (!it || !this.fp) return;
    const cells = footprint(it);
    const pl = this.sim.player;
    // Devant un grand côté (là où sont les articles), pas au bout d'un meuble de deux cases
    const long = cells.length > 1 ? (cells[0].x !== cells[1].x ? 'x' : 'z') : null;
    const spots = cells.flatMap((c) =>
      this.sim.grid
        .freeNeighbours(c)
        .filter((n) => !cells.some((o) => o.x === n.x && o.z === n.z))
        .filter((n) => !long || (long === 'x' ? n.z !== c.z : n.x !== c.x))
        .map((n) => ({ n, c })),
    );
    if (!spots.length) return;
    // La vitrine aux trésors a une face (vers +z) : on passe devant si on peut
    const front = (q: { n: Cell; c: Cell }) => (it.kind === 'trophy' && q.n.z === q.c.z + 1 ? 0 : 1);
    const dist = (q: { n: Cell; c: Cell }) => front(q) * 100 + Math.hypot(q.n.x + 0.5 - pl.x, q.n.z + 0.5 - pl.z);
    const best = spots.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    if (Math.floor(pl.x) !== best.n.x || Math.floor(pl.z) !== best.n.z) this.sim.playerDo({ kind: 'walk', cell: best.n });
    // On regarde la case du meuble juste en face
    this.fp.face = { x: best.c.x + 0.5, z: best.c.z + 0.5 };
  }

  /** Chaque image : les yeux suivent ton personnage ; en marchant on regarde devant soi, arrivé on regarde l'objet. */
  private updateFirstPerson(dt: number) {
    const f = this.fp!;
    const pl = this.sim.player;
    const k = 1 - Math.exp(-dt * 10);
    f.eyeX += (pl.x - f.eyeX) * k;
    f.eyeZ += (pl.z - f.eyeZ) * k;
    const now = performance.now();
    let target: number | null = null;
    if (pl.moving && now - f.userAt > 1200) target = pl.heading;
    else if (!pl.moving && f.face) target = Math.atan2(f.face.x - pl.x, f.face.z - pl.z);
    if (target !== null) f.look += Math.atan2(Math.sin(target - f.look), Math.cos(target - f.look)) * (1 - Math.exp(-dt * 4));
    // Arrivé devant un objet : on se penche un peu et on zoome (on le voit de près)
    const inspect = !!f.face && !pl.moving;
    if (inspect && now - f.userAt > 1200) f.pitch += (0.42 - f.pitch) * (1 - Math.exp(-dt * 3));
    f.back += ((inspect ? 0.45 : 0) - f.back) * (1 - Math.exp(-dt * 4));
    const cam = this.stage.camera;
    const fov = 62;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 4));
      cam.updateProjectionMatrix();
    }
    const eyeH = 1.0 + (pl.moving ? Math.abs(Math.sin((now / 1000) * 9)) * 0.022 : 0);
    this.scale.setScalar(1);
    this.rotation.x = f.pitch;
    this.yaw.rotation.y = Math.PI - f.look;
    this.world.position.set(-(f.eyeX - Math.sin(f.look) * f.back), 0, -(f.eyeZ - Math.cos(f.look) * f.back));
    const cp = cam.position;
    this.position.set(cp.x, cp.y - eyeH * Math.cos(f.pitch), cp.z - eyeH * Math.sin(f.pitch));
  }

  /** Zoom au doigt ou à la molette ; le point du sol sous le doigt reste sous le doigt. */
  setZoom(z: number, at?: { x: number; y: number }) {
    if (this.fp) return;
    this.userZoomed = true;
    const a = at && this.follow === null ? this.floorHit(at.x, at.y, new THREE.Vector3()) : null;
    this.zoom = THREE.MathUtils.clamp(z, ZOOM_MIN, ZOOM_MAX);
    this.layout();
    if (a && at) {
      const b = this.floorHit(at.x, at.y, new THREE.Vector3());
      if (b) this.world.position.add(b.sub(a));
    }
    this.clampPan();
  }

  private clampPan() {
    if (this.fp) return;
    const { w, d } = this.roomDims();
    const p = this.world.position;
    // En vue rapprochée on peut aller voir chaque coin de la boutique
    const m = THREE.MathUtils.lerp(2, Math.max(w, d) / 2, THREE.MathUtils.clamp((this.zoom - 1.4) / (ZOOM_MAX - 1.4), 0, 1));
    p.x = THREE.MathUtils.clamp(p.x, -w / 2 - m, -w / 2 + m);
    p.z = THREE.MathUtils.clamp(p.z, -d / 2 - m, -d / 2 + m);
  }

  // ---------- Boucle ----------
  update(dt: number) {
    if (!this.visible) return;
    this.world.updateMatrixWorld();
    this.worldInv.value.copy(this.world.matrixWorld).invert();
    this.sim.step(dt);
    for (const e of this.sim.events) {
      if (e.t === 'gone') {
        const b = this.bodies.get(e.id);
        if (b) this.world.remove(b.root);
        this.bodies.delete(e.id);
        this.hooks.visit(e.sat);
      } else if (e.t === 'pay') {
        // Le montant sort de la caisse (pas de la tête du client, où s'affiche sa bulle)
        const till = this.sim.map.fixtures.find((f) => f.kind === 'counter')!.cells[0];
        this.sale(till.x + 0.5, till.z + 0.4, this.hooks.sell(e.item));
        this.popTill(till.x + 0.5, till.z + 0.45);
        sfx('coin');
      }
      else if (e.t === 'thought') this.think(e.id, e.kind);
      else if (e.t === 'litter') {
        this.addLitter(e.x, e.z);
        sfx('drop');
        this.hooks.littered?.();
      }
      else if (e.t === 'cleaned') {
        this.removeLitter(e.x, e.z);
        sfx('sweep');
      } else if (e.t === 'vip') {
        sfx('fanfare');
        this.hooks.vipArrived?.(e.id);
      }
      else if (e.t === 'done') this.hooks.taskDone?.(e.task, e.ok);
    }
    this.sim.events.length = 0;
    if (this.follow !== null) {
      const c = this.sim.customers.find((x) => x.id === this.follow);
      if (!c) this.stopFollow(true);
      else if (!this.anim) {
        this.world.position.lerp(new THREE.Vector3(-c.x, 0, -c.z), 1 - Math.exp(-dt * 4));
        this.clampPan();
      }
      this.updateFollowTag();
    }
    this.updateBubbles(dt);
    this.updateStock();
    for (const sp of this.spinners) sp.rotation.y += dt * 0.9;
    // Bulles 🧹 au-dessus des papiers : elles flottent et battent doucement
    const tl = performance.now() / 1000;
    const near = this.closeness(); // plus petites en vue rapprochée
    for (const g of this.litterMeshes.values()) {
      const icon = g.userData.icon as THREE.Sprite;
      const ph = tl * 2.4 + (g.userData.phase as number);
      icon.position.y = 0.95 + Math.sin(ph) * 0.07;
      const s = 0.66 * (1 - 0.45 * near) * (1 + Math.max(0, Math.sin(ph * 0.5)) * 0.12);
      icon.scale.set(s, s * 1.15, 1);
    }
    // Feuillages qui ondulent, chacun à son rythme
    const now = performance.now() / 1000;
    this.swayers.forEach((o, i) => {
      o.rotation.z = Math.sin(now * 1.3 + i * 1.7) * 0.035;
      o.rotation.x = Math.cos(now * 1.1 + i) * 0.025;
    });
    this.updateDoor(dt);
    for (const c of this.sim.customers) {
      let b = this.bodies.get(c.id);
      if (!b) {
        b = this.makeBody(c, c.vip ? 'vip' : 'client');
        this.bodies.set(c.id, b);
      }
      this.pose(b, c, dt, false, c.slot === -2, c.state === 'browse' || c.state === 'wait' || c.state === 'queue');
      // L'article pris en rayon, tenu jusqu'à la caisse (couleur du produit)
      const holding = !!c.item && (c.state === 'toQueue' || c.state === 'queue' || c.state === 'pay');
      if (b.held) {
        if (holding && b.heldItem !== c.item) {
          b.heldItem = c.item;
          b.held.material = this.heldMat(this.hooks.productColor?.(c.item!) ?? 0xf29bb4);
          gsap.fromTo(b.held.scale, { x: 0.01, y: 0.01, z: 0.01 }, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'back.out(2.5)' });
        }
        b.held.visible = holding;
        if (holding) b.arms[0].rotation.x += (-0.7 - b.arms[0].rotation.x) * Math.min(1, dt * 10);
      }
    }
    // Employés qui circulent
    for (const [role, b] of this.workerBodies) {
      if (!this.sim.workers.some((w) => w.role === role)) {
        this.world.remove(b.root);
        this.workerBodies.delete(role);
      }
    }
    for (const w of this.sim.workers) {
      let b = this.workerBodies.get(w.role);
      if (!b) {
        b = this.makeBody({ look: 0.3 }, w.role);
        this.workerBodies.set(w.role, b);
      }
      this.pose(b, w, dt, w.busy);
    }
    this.updatePlayer(dt);
    this.updateTillBell();
    this.updateSite(dt);
    if (this.fp) this.updateFirstPerson(dt);
    // Le vendeur derrière le comptoir, tourné vers les clients ; il s'active quand quelqu'un paie
    const level = this.hooks.cashierLevel?.() ?? 0;
    if (level > 0 && !this.cashierBody) this.cashierBody = this.makeBody({ look: 0.6 }, 'cashier');
    if (level === 0 && this.cashierBody) {
      this.world.remove(this.cashierBody.root);
      this.cashierBody = null;
    }
    if (this.cashierBody) {
      const paying = this.sim.customers.some((c) => c.state === 'pay');
      this.pose(this.cashierBody, { x: COUNTER[0].x + 1, z: COUNTER[0].z - 0.45, heading: 0, moving: false, speed: 1.4 }, dt, paying);
    }
  }

  /** 🛎️ au-dessus de la caisse : un client attend, ton personnage n'est pas derrière le comptoir. */
  private updateTillBell() {
    const want = this.sim.tillWaiting && !this.overlay.visible;
    if (want && !this.tillBell) {
      const s = new THREE.Sprite(bubbleMat('🛎️', '#e2574c'));
      s.renderOrder = 8;
      s.scale.set(0.01, 0.01, 1);
      this.world.add(s);
      this.tillBell = s;
      gsap.to(s.scale, { x: 0.74, y: 0.85, duration: 0.35, ease: 'back.out(2.5)' });
      sfx('bell');
    } else if (!want && this.tillBell) {
      const s = this.tillBell;
      this.tillBell = null;
      gsap.killTweensOf(s.scale);
      gsap.to(s.scale, { x: 0.01, y: 0.01, duration: 0.2, onComplete: () => this.world.remove(s) });
    }
    if (this.tillBell) {
      const till = this.sim.map.fixtures.find((f) => f.kind === 'counter')!.cells[0];
      const t = performance.now() / 1000;
      this.tillBell.position.set(till.x + 0.5, 1.75 + Math.sin(t * 5) * 0.06, till.z + 0.4);
      this.tillBell.material.rotation = Math.sin(t * 9) * 0.12;
    }
  }

  /** Un petit emoji qui monte et s'efface (réaction à un toucher). */
  private emote(char: string, x: number, y: number, z: number, delay = 0) {
    let tex = this.emoteTex.get(char);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.font = '72px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, 48, 54);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.emoteTex.set(char, tex);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.renderOrder = 10;
    s.position.set(x, y, z);
    s.scale.setScalar(0.01);
    this.world.add(s);
    const tl = gsap.timeline({ delay, onComplete: () => (this.world.remove(s), s.material.dispose()) });
    const size = 0.6 - 0.2 * this.closeness();
    tl.to(s.scale, { x: size, y: size, z: size, duration: 0.25, ease: 'back.out(3)' })
      .to(s.position, { y: y + 0.7, x: x + (Math.random() - 0.5) * 0.3, duration: 1.1, ease: 'power1.out' }, 0)
      .to(s.material, { opacity: 0, duration: 0.4 }, 0.75);
  }

  /** Le décor réagit quand on le touche. */
  private poke(o: THREE.Object3D, at: THREE.Vector3) {
    const p = this.world.worldToLocal(at.clone());
    const kind = o.userData.poke as string;
    if (kind === 'sign') {
      // L'enseigne se balance, des étincelles en sortent
      gsap.fromTo(o.rotation, { z: 0.09 }, { z: 0, duration: 1.4, ease: 'elastic.out(1.2, 0.25)' });
      ['✨', '💜', '✨'].forEach((e, i) => this.emote(e, p.x + (i - 1) * 0.5, p.y + 0.2, p.z + 0.2, i * 0.12));
      sfx('sparkle');
    } else if (kind === 'poster') {
      const base = (o.userData.baseRot ??= o.rotation.z) as number;
      gsap.fromTo(o.rotation, { z: base + 0.22 }, { z: base, duration: 1.2, ease: 'elastic.out(1.1, 0.3)' });
      this.emote(['⭐', '🏆', '🔁', '🌟'][Math.floor(Math.random() * 4)], p.x, p.y + 0.2, p.z + 0.15);
      sfx('swish');
    } else if (kind === 'sconce') {
      // On l'éteint ou on la rallume
      const off = !(o.userData.off as boolean);
      o.userData.off = off;
      const halo = o.getObjectByName('halo') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      const shade = o.getObjectByName('shade') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      gsap.to(halo.material, { opacity: off ? 0 : 0.5, duration: 0.25 });
      gsap.to(shade.material, { emissiveIntensity: off ? 0.05 : 0.9, duration: 0.25 });
      this.emote(off ? '🌙' : '💡', p.x, p.y + 0.15, p.z + 0.2);
      sfx('click');
    } else if (kind === 'window') {
      // Les rideaux s'agitent, un oiseau passe
      o.traverse((c) => {
        if (c.name === 'curtain') gsap.fromTo(c.scale, { x: 1.1, z: 1.5 }, { x: 0.6, z: 1, duration: 1.1, ease: 'elastic.out(1, 0.3)' });
      });
      const bird = Math.random() < 0.5;
      this.emote(bird ? '🐦' : '☀️', p.x + 0.2, p.y + 0.1, p.z);
      sfx('swish');
      if (bird) sfx('tweet', 0.25);
    } else if (kind === 'door') {
      this.doorKick = 1.6;
      this.emote('🔔', p.x + 0.3, 1.9, p.z);
      sfx('bell');
    }
  }

  /** La plante frétille : elle se secoue et montre son contentement. */
  private pokePlant(o: THREE.Object3D) {
    gsap.fromTo(o.rotation, { z: 0.18 }, { z: 0, duration: 1.1, ease: 'elastic.out(1.2, 0.25)' });
    const c = new THREE.Vector3();
    new THREE.Box3().setFromObject(o).getCenter(c);
    this.world.worldToLocal(c);
    ['💚', '🍃'].forEach((e, i) => this.emote(e, c.x + (i - 0.5) * 0.3, 1.1, c.z, i * 0.15));
    sfx('rustle');
  }

  /** Ton personnage te fait signe (saut et tour sur lui-même). */
  private pokePlayer() {
    const b = this.playerBody;
    if (!b) return;
    this.reactBody(b, 'cheer');
    const pl = this.sim.player;
    this.emote(['👋', '😄', '⭐'][Math.floor(Math.random() * 3)], pl.x, 1.6, pl.z);
    sfx('boing');
  }

  /** La porte s'ouvre quand quelqu'un est tout près (dedans ou dehors), se referme ensuite. */
  private updateDoor(dt: number) {
    if (!this.doorLeaves.length) return;
    const d = this.sim.map.door;
    const near = (p: { x: number; z: number }) => Math.hypot(p.x - 0.1, p.z - (d.z + 0.5)) < 1.35;
    this.doorKick = Math.max(0, this.doorKick - dt);
    const busy = this.doorKick > 0 || this.sim.customers.some(near) || this.sim.workers.some(near) || near(this.sim.player);
    const want = busy ? 1.3 : 0;
    this.doorOpen += (want - this.doorOpen) * Math.min(1, dt * (busy ? 7 : 3));
    for (const h of this.doorLeaves) h.rotation.y = h.userData.side * this.doorOpen;
  }

  /** Une vente : le tiroir-caisse sort et rentre, une pièce saute en tournant. */
  private popTill(x: number, z: number) {
    const drawer = this.room.getObjectByName('reg_drawer');
    if (drawer) {
      const base = (drawer.userData.baseZ ??= drawer.position.z) as number;
      gsap.killTweensOf(drawer.position);
      gsap.timeline().to(drawer.position, { z: base + 0.12, duration: 0.12, ease: 'power2.out' }).to(drawer.position, { z: base, duration: 0.25, delay: 0.35, ease: 'power2.in' });
    }
    const coin = new THREE.Mesh(this.coinGeo, shopKit().gold);
    coin.rotation.x = Math.PI / 2;
    coin.position.set(x, 1.15, z);
    this.world.add(coin);
    gsap.to(coin.position, { y: 1.9, duration: 0.5, ease: 'power2.out' });
    gsap.to(coin.rotation, { z: Math.PI * 4, duration: 0.7, ease: 'none' });
    gsap.to(coin.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.25, delay: 0.5, ease: 'back.in(2)', onComplete: () => this.world.remove(coin) });
  }

  /** Ton personnage : il marche, ramasse (accroupi), porte un carton, range, encaisse. */
  private updatePlayer(dt: number) {
    const pl = this.sim.player;
    if (!this.playerBody) {
      this.playerBody = this.makeBody({ look: 0.42 }, 'player');
      const carton = makeCarton();
      carton.scale.setScalar(0.5);
      carton.position.set(0, 0.3, 0.2);
      carton.visible = false;
      this.playerBody.bob.add(carton);
      this.playerCarton = carton;
      this.playerTag = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, transparent: true }));
      this.playerTag.position.set(0, 1.3, 0);
      this.playerTag.scale.set(0.9, 0.31, 1);
      // Anneau prune au sol : on te repère d'un coup d'œil
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0x9468bd, transparent: true, opacity: 0.75, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      this.playerBody.root.add(ring);
      this.playerTag.renderOrder = 11;
      this.playerBody.root.add(this.playerTag);
    }
    const b = this.playerBody;
    const kind = pl.current?.kind;
    this.pose(b, pl, dt, pl.busy && kind !== 'clean');
    // Accroupi pour ramasser un papier
    const crouch = pl.busy && kind === 'clean';
    if (crouch) {
      b.bob.position.y = -0.12;
      b.bob.rotation.x = 0.55;
      for (const leg of b.legs) leg.rotation.x = -0.9;
      for (const arm of b.arms) arm.rotation.x = -1.4;
    }
    // Un carton dans les bras en allant au rayon
    if (this.playerCarton) this.playerCarton.visible = pl.carrying;
    if (pl.carrying) for (const arm of b.arms) arm.rotation.x += (-1.25 - arm.rotation.x) * Math.min(1, dt * 12);
    // Étiquette : « Toi », ou ce qu'il est en train de faire (+ ce qui attend)
    const ICON = { clean: '🧹', fill: '📦', serve: '🪙', walk: '👣' } as const;
    const n = this.sim.playerTasks;
    const text = kind ? `${ICON[kind]}${n > 1 ? ` +${n - 1}` : ''}` : '⭐ Toi';
    if (text !== this.playerTagText && this.playerTag) {
      this.playerTagText = text;
      this.playerTag.material.map?.dispose();
      this.playerTag.material.map = labelTexture(text, kind ? '#fff6d8' : '#7a52a0', kind ? '#6b4612' : '#fff');
      this.playerTag.material.needsUpdate = true;
    }
  }

  private addLitter(x: number, z: number) {
    const k = `${x},${z}`;
    if (this.litterMeshes.has(k)) return;
    // Sachet de booster déchiré, papier froissé ou gobelet renversé, sur une tache ; bulle 🧹 au-dessus
    const m = makeLitter(x * 7 + z * 13);
    m.position.set(x + 0.5, 0, z + 0.5);
    m.userData.icon.userData.cell = { x, z };
    m.userData.phase = x * 1.3 + z * 0.7;
    gsap.from(m.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.35, ease: 'back.out(2)' });
    this.world.add(m);
    this.litterMeshes.set(k, m);
  }

  private removeLitter(x: number, z: number) {
    const k = `${x},${z}`;
    const m = this.litterMeshes.get(k);
    if (!m) return;
    this.litterMeshes.delete(k);
    gsap.to(m.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.25, ease: 'back.in(2)', onComplete: () => this.world.remove(m) });
  }

  /** Ramasser un papier à la main. */
  cleanLitter(cell: Cell) {
    if (this.sim.cleanAt(cell)) this.hooks.cleaned?.(true);
  }

  /** Rayons : autant de sachets visibles que de stock ; panneau VIDE ; étiquette de prix en vue rapprochée. */
  private updateStock() {
    const now = performance.now();
    const close = this.closeness() > 0.35;
    for (const [id, v] of this.rayonViews) {
      const info = this.hooks.rayonInfo(id);
      if (!info) continue;
      v.empty.visible = info.fill <= 0.001;
      if (v.empty.visible) v.empty.position.y = 1.75 + Math.sin(now / 260) * 0.06;
      v.tag.visible = close && !v.empty.visible;
      if (v.tag.visible && v.tagText !== info.tag) {
        v.tagText = info.tag;
        v.tag.material.map?.dispose();
        v.tag.material.map = labelTexture(info.tag);
        v.tag.material.needsUpdate = true;
      }
      if (now < v.lockUntil) continue; // un carton est en train de s'ouvrir
      const n = v.packs.length;
      const want = Math.round(THREE.MathUtils.clamp(info.fill, 0, 1) * n);
      if (want === v.shown) continue;
      v.shown = want;
      // Ordre entrelacé : chaque étagère se vide au même rythme
      v.packs.forEach((it, i) => {
        const rank = (i % 4) * Math.ceil(n / 4) + Math.floor(i / 4);
        it.visible = rank < want;
      });
    }
  }

  /** Un carton arrive sur le rayon, s'ouvre, et les articles se rangent un à un. */
  unbox(itemId: string, fill: number) {
    const v = this.rayonViews.get(itemId);
    if (!v) return;
    const n = v.packs.length;
    const want = Math.round(THREE.MathUtils.clamp(fill, 0, 1) * n);
    const fresh: THREE.Mesh[] = [];
    v.packs.forEach((it, i) => {
      const rank = (i % 4) * Math.ceil(n / 4) + Math.floor(i / 4);
      if (rank < want && !it.visible) fresh.push(it);
    });
    v.shown = want;
    v.lockUntil = performance.now() + 1100 + fresh.length * 25;
    // Le carton : boîte kraft avec scotch, rabats qui s'ouvrent
    const box = makeCarton();
    box.position.set(v.empty.position.x, 2.6, v.empty.position.z);
    this.world.add(box);
    const flaps = box.userData.flaps as THREE.Object3D[];
    const tl = gsap.timeline({ onComplete: () => this.world.remove(box) });
    tl.to(box.position, { y: 1.32, duration: 0.35, ease: 'bounce.out' });
    tl.to(flaps[0].rotation, { x: -2.2, duration: 0.25, ease: 'back.out(2)' });
    tl.to(flaps[1].rotation, { x: 2.2, duration: 0.25, ease: 'back.out(2)' }, '<');
    // Les articles sortent du carton et se posent
    fresh.forEach((it, i) => {
      it.visible = true;
      tl.fromTo(it.scale, { x: 0.01, y: 0.01, z: 0.01 }, { x: 1, y: 1, z: 1, duration: 0.25, ease: 'back.out(2.5)' }, 0.55 + i * 0.025);
    });
    tl.to(box.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3, ease: 'back.in(2)' }, `>-0.1`);
  }

  /** Bulle de pensée au-dessus d'un client. */
  private think(id: number, kind: Thought) {
    this.hooks.thought(kind);
    const r = REACT[kind];
    if (r) this.reactBody(this.bodies.get(id), r);
    if (!this.bubbleMats.has(kind)) this.bubbleMats.set(kind, new THREE.SpriteMaterial({ map: bubbleTexture(kind), depthWrite: false }));
    const old = this.bubbles.find((b) => b.id === id);
    if (old) old.t = 99; // une seule bulle à la fois par client
    const sprite = new THREE.Sprite(this.bubbleMats.get(kind)!);
    sprite.renderOrder = 10;
    sprite.scale.setScalar(0.001);
    this.world.add(sprite);
    this.bubbles.push({ sprite, id, t: 0 });
  }

  private updateBubbles(dt: number) {
    const LIFE = 2.2;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.t += dt;
      const c = this.sim.customers.find((x) => x.id === b.id);
      if (b.t > LIFE || !c) {
        this.world.remove(b.sprite);
        this.bubbles.splice(i, 1);
        continue;
      }
      // Arrivée en rebond, petite flottaison, disparition rapide
      const pop = b.t < 0.25 ? 1 + 0.25 * Math.sin((b.t / 0.25) * Math.PI) : b.t > LIFE - 0.2 ? (LIFE - b.t) / 0.2 : 1;
      b.sprite.scale.setScalar(1.55 * Math.min(1, b.t / 0.12) * pop);
      // Au-dessus de la tête, plus haut que le montant d'une vente (qui saute à 1,1)
      b.sprite.position.set(c.x, 2.25 + Math.sin(b.t * 3) * 0.05, c.z);
    }
  }

  /** Vente : le montant saute au-dessus de la caisse. */
  private sale(x: number, z: number, amount: number) {
    const p = new THREE.Vector3(x, 1.1, z);
    this.world.localToWorld(p);
    const s = this.stage.toScreen(p);
    const d = document.createElement('div');
    d.className = 'floater sale';
    d.textContent = `+🪙 ${fmtCoins(amount)}`;
    // Jamais coupé par le bord de l'écran
    d.style.left = `${THREE.MathUtils.clamp(s.x, 48, innerWidth - 56)}px`;
    d.style.top = `${s.y}px`;
    this.floaters.append(d);
    gsap.fromTo(d, { y: 0, opacity: 0, scale: 0.6 }, { y: -36, opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(2)' });
    gsap.to(d, { opacity: 0, y: -60, duration: 0.5, delay: 0.9, onComplete: () => d.remove() });
  }
}


/** Enveloppe convexe (chaîne monotone) de points du sol. */
function convexHull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Étiquette arrondie (prix, VIDE) dessinée sur un canevas. */
function labelTexture(text: string, bg = '#fffaf5', fg = '#4a3552') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 88;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(40,25,55,0.25)';
  ctx.beginPath();
  ctx.roundRect(8, 12, 240, 70, 35);
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, 240, 70, 35);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = '700 40px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 126, 43);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Carton du fournisseur : kraft, bande de scotch, deux rabats. */
function makeCarton() {
  const g = new THREE.Group();
  const kraft = new THREE.MeshStandardMaterial({ color: 0xc9925a, roughness: 0.85 });
  const tape = new THREE.MeshStandardMaterial({ color: 0xf0d9a8, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.42), kraft);
  body.position.y = 0.18;
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.44), tape);
  band.position.y = 0.2;
  g.add(body, band);
  const flaps: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.36, side * 0.21);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.21), kraft);
    flap.position.z = -side * 0.105;
    hinge.add(flap);
    g.add(hinge);
    flaps.push(hinge);
  }
  g.userData.flaps = flaps;
  return g;
}
