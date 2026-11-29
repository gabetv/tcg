import * as THREE from 'three';
import gsap from 'gsap';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTex, glassBox, makeCrate, marbleTexture, rbox, shopKit, woodTexture } from './shopKit';
import { CONFIG } from '../config';
import { CardMesh } from '../card/CardMesh';
import { cardByNum } from '../game/catalog';
import type { Collection } from '../game/collection';
import type { Stage } from './stage';
import { Pack } from './Pack';
import { ShopFurniture } from './ShopFurniture';
import type { MiniFace } from './Binder';
import { FLOORS, WALLS, type ShopLayout } from '../game/economy';

/** Ce qu'on peut toucher dans la boutique. */
export type Station = 'jar' | 'booster' | 'box' | 'counter' | 'showcase' | 'vault' | 'supplier' | 'resale';
/** Ce que renvoie un toucher : une station, ou un emplacement de meuble (`spot:w1`…). */
export type ShopPick = Station | `spot:${string}`;

const JAR_R = 0.34;
const JAR_H = 0.95;
const JAR_COINS = 150; // pièces visibles quand la caisse est pleine
const FLY_COINS = 36;
const COIN_R = 0.075;

// La pièce, en unités locales : sol à −2,2, plafond à 2,4, largeur −5,2 … 5,2
const FLOOR = -2.2;
const CEIL = 2.4;
const ROOM_HALF = 8.6; // avec les deux ailes d'aménagement
const COUNTER_TOP = -0.7;
const WALL_Z = -1.5;

/** Positions des pièces dans le bocal : tas irrégulier, couche par couche. */
function jarLayout() {
  const out: THREE.Matrix4[] = [];
  const e = new THREE.Euler();
  for (let i = 0; i < JAR_COINS; i++) {
    const layer = Math.floor(i / 9);
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (JAR_R - COIN_R - 0.02);
    e.set(Math.PI / 2 + (Math.random() - 0.5) * 0.9, Math.random() * Math.PI, (Math.random() - 0.5) * 0.9);
    out.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * r, 0.03 + layer * 0.034 + Math.random() * 0.01, Math.sin(a) * r),
        new THREE.Quaternion().setFromEuler(e),
        new THREE.Vector3(1, 1, 1),
      ),
    );
  }
  return out;
}

/** Étiquette 3D (prix, niveau) redessinée à la demande. */
class Tag extends THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private last = '';
  constructor(w = 0.95, h = 0.42) {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = Math.round((320 * h) / w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    super(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.ctx = c.getContext('2d')!;
    this.tex = tex;
    this.renderOrder = 6;
  }
  set(title: string, line: string, accent = '#4d3c52') {
    const key = title + line + accent;
    if (key === this.last) return;
    this.last = key;
    const { ctx } = this;
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 22);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Le texte rétrécit pour toujours tenir dans l'étiquette
    const fit = (text: string, weight: number, size: number) => {
      let px = size;
      do ctx.font = `${weight} ${px}px Fredoka, sans-serif`;
      while (ctx.measureText(text).width > W - 28 && --px > 12);
    };
    ctx.fillStyle = '#4d3c52';
    fit(title, 700, 34);
    ctx.fillText(title, W / 2, H * 0.35);
    ctx.fillStyle = accent;
    fit(line, 600, 30);
    ctx.fillText(line, W / 2, H * 0.72);
    this.tex.needsUpdate = true;
  }
}

/**
 * La boutique, une vraie pièce en 3D qu'on parcourt en glissant :
 * au centre le comptoir (bocal + caisse enregistreuse) et l'étagère (boosters, boîte),
 * à gauche la porte du fournisseur et le coffre, à droite la vitrine et le coin rachat.
 */
export class ShopScene extends THREE.Group {
  /** Ce qui défile quand on glisse. */
  private readonly room = new THREE.Group();
  private panX = 0;
  private panTarget = 0;
  private panMin = -3;
  private panMax = 3;
  private roomScale = 1;

  private readonly coins: THREE.InstancedMesh;
  private readonly fly: THREE.InstancedMesh;
  private readonly layout = jarLayout();
  private shown = 0;
  private readonly drops: { i: number; t: number }[] = [];
  private readonly flights: { t: number; delay: number; p0: THREE.Vector3; p1: THREE.Vector3; spin: number }[] = [];
  private readonly jar = new THREE.Group();
  private readonly packs: Pack[] = [];
  private box!: THREE.Group;
  private readonly register = new THREE.Group();
  private readonly registerScreen: Tag;
  private readonly safe = new THREE.Group();
  private readonly crates = new THREE.Group();
  private caseLight!: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly showcase: CardMesh[] = [];
  private showcaseKey = '';
  private readonly bulbs: THREE.Mesh[] = [];
  readonly tags = {} as Record<Station, Tag>;
  private readonly pickables: THREE.Object3D[] = [];
  readonly furniture = new ShopFurniture();
  private wallMat!: THREE.MeshStandardMaterial;
  private floorMat!: THREE.MeshStandardMaterial;
  private theme = '';

  private readonly ray = new THREE.Raycaster();
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private hudPulse: () => void = () => {};

  constructor(
    private stage: Stage,
    private images: Map<string, HTMLImageElement>,
    packArt: HTMLImageElement | null,
  ) {
    super();
    this.add(this.room);
    const wood = new THREE.MeshStandardMaterial({ color: 0xe9c9b0, roughness: 0.7 });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0xb98b72, roughness: 0.75 });
    this.buildRoom(wood, woodDark);
    this.buildCounter(wood, woodDark);
    this.buildShelf(woodDark, packArt);
    this.buildSupplier();
    this.buildSafe();
    this.buildShowcase(woodDark);
    this.buildResale(wood);
    this.room.add(this.furniture);

    // Pièces en vol : coordonnées monde converties dans le repère du groupe à chaque image
    const coinGeo = new THREE.CylinderGeometry(COIN_R, COIN_R, 0.02, 24);
    const gold = new THREE.MeshStandardMaterial({ color: 0xe8b43c, metalness: 0.75, roughness: 0.35, envMapIntensity: 0.8 });
    this.coins = new THREE.InstancedMesh(coinGeo, gold, JAR_COINS);
    this.coins.count = 0;
    this.layout.forEach((mat, i) => this.coins.setMatrixAt(i, mat));
    this.jar.add(this.coins);
    this.fly = new THREE.InstancedMesh(coinGeo, gold, FLY_COINS);
    this.fly.count = 0;
    this.fly.frustumCulled = false;
    this.fly.matrixAutoUpdate = false;
    this.add(this.fly);

    this.registerScreen = new Tag(0.5, 0.2);
    this.registerScreen.position.set(0, 0.36, 0.2);
    this.registerScreen.rotation.x = -0.35;
    this.register.add(this.registerScreen);
    this.visible = false;
  }

  // ---------- Construction ----------
  private station(o: THREE.Object3D, kind: Station) {
    o.userData.station = kind;
    this.pickables.push(o);
  }

  private tag(kind: Station, x: number, y: number, z = 0.3) {
    const t = new Tag();
    t.position.set(x, y, z);
    this.tags[kind] = t;
    this.room.add(t);
    return t;
  }

  private buildRoom(wood: THREE.Material, woodDark: THREE.Material) {
    const W = ROOM_HALF * 2 + 4;
    this.wallMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, CEIL - FLOOR + 0.6), this.wallMat);
    wall.position.set(0, (CEIL + FLOOR) / 2, WALL_Z);
    // Lambris bas
    const wains = new THREE.Mesh(new THREE.BoxGeometry(W, 1.1, 0.06), wood);
    wains.position.set(0, FLOOR + 0.55, WALL_Z + 0.03);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, 0.1), woodDark);
    rail.position.set(0, FLOOR + 1.12, WALL_Z + 0.05);
    // Parquet
    this.floorMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, 5), this.floorMat);
    this.setTheme(0, 0);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR, WALL_Z + 2.5);
    this.room.add(wall, wains, rail, floor);

    // Enseigne suspendue
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.55, 0.08),
      [woodDark, woodDark, woodDark, woodDark, new THREE.MeshStandardMaterial({
        map: canvasTex(600, 110, (ctx) => {
          ctx.fillStyle = '#7a5a8f';
          ctx.fillRect(0, 0, 600, 110);
          ctx.strokeStyle = '#f2c24a';
          ctx.lineWidth = 6;
          ctx.strokeRect(8, 8, 584, 94);
          ctx.fillStyle = '#fff6e8';
          ctx.font = '700 54px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('POCHE DOUCE', 300, 58);
        }),
        roughness: 0.6,
      }), woodDark] as THREE.Material[],
    );
    sign.position.set(0, 2.15, WALL_Z + 0.35);
    for (const x of [-1.2, 1.2]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5), new THREE.MeshStandardMaterial({ color: 0x9a8aa6, metalness: 0.8, roughness: 0.3 }));
      chain.position.set(x, 2.6, WALL_Z + 0.35);
      this.room.add(chain);
    }
    this.room.add(sign);

    // Lampes suspendues : l'ampoule dépasse 1 en intensité → le bloom la fait rayonner
    for (const x of [-6.8, -3.4, 0, 3.4, 6.8]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6), new THREE.MeshStandardMaterial({ color: 0x4d3c52 }));
      cord.position.set(x, CEIL - 0.3 + 0.5, -0.4);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.24, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6c7a8, side: THREE.DoubleSide, roughness: 0.5 }));
      shade.position.set(x, CEIL - 0.12, -0.4);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(2.4), toneMapped: false }));
      bulb.position.set(x, CEIL - 0.24, -0.4);
      this.bulbs.push(bulb);
      if (x !== 0) this.room.add(cord, shade, bulb); // au centre, l'enseigne prend la place
    }
  }

  private buildCounter(wood: THREE.Material, woodDark: THREE.Material) {
    const h = COUNTER_TOP - FLOOR;
    void wood;
    void woodDark;
    // Corps en bois veiné, coins arrondis, plinthe et plateau en marbre bordé d'or
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture('#ecccb4', '#a9805f'), roughness: 0.62 });
    const woodDeep = new THREE.MeshStandardMaterial({ map: woodTexture('#c99a80', '#7f5a45'), roughness: 0.6 });
    const goldTrim = new THREE.MeshStandardMaterial({ color: 0xe6b54a, metalness: 0.9, roughness: 0.28 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(3.4, h, 0.9, 4, 0.05), woodMat);
    body.position.set(0, FLOOR + h / 2, 0);
    const plinth = new THREE.Mesh(new RoundedBoxGeometry(3.52, 0.16, 0.98, 3, 0.04), woodDeep);
    plinth.position.set(0, FLOOR + 0.08, 0);
    const top = new THREE.Mesh(
      new RoundedBoxGeometry(3.72, 0.11, 1.08, 4, 0.045),
      new THREE.MeshPhysicalMaterial({ map: marbleTexture(), roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
    );
    top.position.set(0, COUNTER_TOP + 0.05, 0);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.028, 0.03), goldTrim);
    trim.position.set(0, COUNTER_TOP - 0.025, 0.5);
    // Panneaux moulurés : cadre foncé + panneau clair en retrait + petite rosace dorée
    for (const x of [-1.1, 0, 1.1]) {
      const frame = new THREE.Mesh(new RoundedBoxGeometry(0.94, h * 0.66, 0.05, 3, 0.022), woodDeep);
      frame.position.set(x, FLOOR + h * 0.5, 0.46);
      const inset = new THREE.Mesh(new RoundedBoxGeometry(0.78, h * 0.54, 0.04, 3, 0.018), woodMat);
      inset.position.set(x, FLOOR + h * 0.5, 0.475);
      const rose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), goldTrim);
      rose.position.set(x, FLOOR + h * 0.5 + h * 0.2, 0.5);
      this.room.add(frame, inset, rose);
    }
    this.room.add(body, plinth, top, trim);

    // Bocal de la caisse
    this.jar.position.set(-0.85, COUNTER_TOP + 0.08, 0.1);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(JAR_R, JAR_R, JAR_H, 40, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
    );
    glass.position.y = JAR_H / 2;
    glass.renderOrder = 4;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(JAR_R, JAR_R, 0.03, 40), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
    const lid = new THREE.Mesh(new THREE.TorusGeometry(JAR_R, 0.035, 10, 40), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.3 }));
    lid.rotation.x = Math.PI / 2;
    lid.position.y = JAR_H;
    this.jar.add(base, glass, lid);
    this.room.add(this.jar);
    this.station(this.jar, 'jar');
    this.tag('jar', -0.85, COUNTER_TOP - 0.45, 0.5);

    // Caisse enregistreuse (amélioration « Comptoir »)
    const pink = new THREE.MeshStandardMaterial({ color: 0xf3a6b8, roughness: 0.45, metalness: 0.15 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfff3e6, roughness: 0.5 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xe6b54a, metalness: 0.9, roughness: 0.3 });
    const body2 = new THREE.Mesh(new RoundedBoxGeometry(0.78, 0.32, 0.6, 4, 0.06), pink);
    body2.position.y = 0.17;
    const keys = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.06, 0.28, 3, 0.025), cream);
    keys.position.set(0, 0.35, 0.12);
    keys.rotation.x = 0.35;
    // Touches rondes
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 4; c++) {
        const key = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 14), r ? gold : cream);
        key.position.set(-0.21 + c * 0.14, 0.39 - r * 0.035, 0.08 + r * 0.1);
        key.rotation.x = 0.35;
        this.register.add(key);
      }
    const head = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.3, 0.2, 4, 0.06), pink);
    head.position.set(0, 0.5, -0.12);
    const drawer = new THREE.Mesh(new RoundedBoxGeometry(0.82, 0.1, 0.64, 3, 0.03), gold);
    drawer.position.set(0, 0.04, 0.02);
    const crank = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 8, 20, Math.PI * 1.5), gold);
    crank.position.set(0.43, 0.25, 0);
    crank.rotation.y = Math.PI / 2;
    this.register.add(drawer, body2, keys, head, crank);
    this.register.position.set(0.75, COUNTER_TOP + 0.08, 0.05);
    this.room.add(this.register);
    this.station(this.register, 'counter');
    this.tag('counter', 0.85, COUNTER_TOP - 0.45, 0.5);
  }

  private buildShelf(woodDark: THREE.Material, packArt: HTMLImageElement | null) {
    const shelfY = 0.55;
    void woodDark;
    const shelfWood = new THREE.MeshStandardMaterial({ map: woodTexture('#c99a80', '#7f5a45'), roughness: 0.6 });
    const shelf = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.09, 0.45, 3, 0.035), shelfWood);
    shelf.position.set(0, shelfY, WALL_Z + 0.25);
    for (const x of [-1.6, 1.6]) {
      // Équerre en quart de cercle
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(0.34, 0);
      shape.quadraticCurveTo(0.06, -0.06, 0, -0.32);
      shape.lineTo(0, 0);
      const bracket = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), shelfWood);
      bracket.rotation.y = -Math.PI / 2;
      bracket.position.set(x + 0.025, shelfY - 0.045, WALL_Z + 0.02);
      this.room.add(bracket);
    }
    this.room.add(shelf);
    const packsGroup = new THREE.Group();
    for (const [i, x] of [-1.15, -0.62].entries()) {
      const p = new Pack(packArt);
      p.scale.setScalar(0.27);
      p.position.set(x, shelfY + 0.04 + 0.53, WALL_Z + 0.28);
      p.rotation.set(-0.05, 0.25 - i * 0.2, (i ? -1 : 1) * 0.05);
      this.packs.push(p);
      packsGroup.add(p);
    }
    this.room.add(packsGroup);
    this.station(packsGroup, 'booster');
    this.tag('booster', -0.88, shelfY + 1.18, WALL_Z + 0.4);

    // Boîte cadeau : base et couvercle arrondis, papier vernis, ruban satiné en relief et nœud
    const paper = (a: string, b: string) =>
      new THREE.MeshPhysicalMaterial({
        map: canvasTex(256, 256, (ctx) => {
          const g = ctx.createLinearGradient(0, 0, 256, 256);
          g.addColorStop(0, a);
          g.addColorStop(1, b);
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 256, 256);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          for (let y = 16; y < 256; y += 40) for (let x = (y / 40) % 2 ? 16 : 36; x < 256; x += 40) {
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }),
        roughness: 0.35,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
      });
    const satin = new THREE.MeshPhysicalMaterial({ color: 0xf2c24a, metalness: 0.35, roughness: 0.3, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color(0xfff1c0) });
    const BW = 0.95;
    const BH = 0.56;
    const BD = 0.42;
    this.box = new THREE.Group();
    const base = new THREE.Mesh(new RoundedBoxGeometry(BW, BH, BD, 4, 0.035), paper('#8fd6bb', '#b9c8f0'));
    base.position.y = BH / 2;
    const lid = new THREE.Mesh(new RoundedBoxGeometry(BW + 0.05, 0.16, BD + 0.05, 4, 0.04), paper('#a9e3cd', '#cdd6f6'));
    lid.position.y = BH + 0.05;
    const bandV = new THREE.Mesh(new THREE.BoxGeometry(0.11, BH + 0.2, BD + 0.07), satin);
    bandV.position.y = (BH + 0.2) / 2;
    const bandH = new THREE.Mesh(new THREE.BoxGeometry(BW + 0.07, 0.1, BD + 0.07), satin);
    bandH.position.y = BH * 0.42;
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.032, 10, 24), satin);
      loop.position.set(side * 0.1, BH + 0.24, 0);
      loop.rotation.set(0, 0, side * 0.5);
      loop.scale.set(1, 0.7, 0.6);
      this.box.add(loop);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), satin);
    knot.position.y = BH + 0.2;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.14),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTex(300, 140, (ctx) => {
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.beginPath();
          ctx.roundRect(4, 4, 292, 132, 22);
          ctx.fill();
          ctx.fillStyle = '#4d3c52';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '700 46px Fredoka, sans-serif';
          ctx.fillText('×10', 150, 56);
          ctx.font = '600 26px Fredoka, sans-serif';
          ctx.fillText('dont 1 premium ✦', 150, 104);
        }),
      }),
    );
    label.position.set(-0.27, BH * 0.72, BD / 2 + 0.004);
    this.box.add(base, lid, bandV, bandH, knot, label);
    this.box.position.set(0.55, shelfY + 0.045, WALL_Z + 0.28);
    this.box.rotation.y = -0.12;
    this.room.add(this.box);
    this.station(this.box, 'box');
    this.tag('box', 0.7, shelfY + 1.18, WALL_Z + 0.4);
  }

  private buildSupplier() {
    const k = shopKit();
    // Porte de livraison : peinture menthe, panneaux moulurés, hublot, poignée dorée
    const paint = new THREE.MeshStandardMaterial({ color: 0xa7c9b8, roughness: 0.55 });
    const paintDark = new THREE.MeshStandardMaterial({ color: 0x8fb5a3, roughness: 0.55 });
    const X = -4.1;
    const door = new THREE.Mesh(rbox(1.22, 2.5, 0.06, 0.03), paint);
    door.position.set(X, FLOOR + 1.27, WALL_Z + 0.04);
    for (const y of [0.55, 1.25]) {
      const panel = new THREE.Mesh(rbox(0.9, 0.55, 0.03, 0.02), paintDark);
      panel.position.set(X, FLOOR + y, WALL_Z + 0.08);
      this.room.add(panel);
    }
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.25, 40), new THREE.MeshPhysicalMaterial({ color: 0xd7eef4, roughness: 0.05, clearcoat: 1, metalness: 0.1 }));
    win.position.set(X, FLOOR + 2.0, WALL_Z + 0.075);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 10, 40), k.gold);
    ring.position.copy(win.position).setZ(WALL_Z + 0.08);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), k.gold);
    knob.position.set(X + 0.45, FLOOR + 1.2, WALL_Z + 0.12);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.15),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTex(310, 76, (ctx) => {
          ctx.fillStyle = '#fff6e8';
          ctx.beginPath();
          ctx.roundRect(3, 3, 304, 70, 16);
          ctx.fill();
          ctx.strokeStyle = '#e6b54a';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.fillStyle = '#4d3c52';
          ctx.font = '700 32px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('LIVRAISONS', 155, 40);
        }),
      }),
    );
    plaque.position.set(X, FLOOR + 1.62, WALL_Z + 0.08);
    // Chambranle arrondi
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x8c6a8f, roughness: 0.5 });
    const top = new THREE.Mesh(rbox(1.5, 0.14, 0.14, 0.04), frameMat);
    top.position.set(X, FLOOR + 2.6, WALL_Z + 0.06);
    for (const dx of [-0.7, 0.7]) {
      const side = new THREE.Mesh(rbox(0.11, 2.6, 0.13, 0.035), frameMat);
      side.position.set(X + dx, FLOOR + 1.3, WALL_Z + 0.06);
      this.room.add(side);
    }
    // Paillasson
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.5),
      new THREE.MeshStandardMaterial({
        roughness: 1,
        map: canvasTex(330, 150, (ctx) => {
          ctx.fillStyle = '#c99a6b';
          ctx.beginPath();
          ctx.roundRect(0, 0, 330, 150, 26);
          ctx.fill();
          ctx.fillStyle = 'rgba(90,55,30,0.25)';
          for (let x = 8; x < 330; x += 6) ctx.fillRect(x, 8, 2, 134);
          ctx.fillStyle = '#6b4a5f';
          ctx.font = '700 40px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('BIENVENUE', 165, 78);
        }),
        transparent: true,
      }),
    );
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(X, FLOOR + 0.006, WALL_Z + 0.5);
    this.room.add(door, win, ring, knob, plaque, top, mat);

    this.crates.position.set(-3.6, FLOOR, 0.1);
    this.room.add(this.crates);
    this.station(this.crates, 'supplier');
    this.tag('supplier', -3.6, FLOOR + 2.05, 0.4);
  }

  private buildSafe() {
    const k = shopKit();
    const body = new THREE.Mesh(rbox(0.86, 1.0, 0.7, 0.07, 4), k.metal);
    body.position.y = 0.54;
    const door = new THREE.Mesh(rbox(0.7, 0.82, 0.05, 0.035), k.metalLight);
    door.position.set(0, 0.54, 0.36);
    // Charnières
    for (const y of [0.3, 0.78]) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 14), k.gold);
      hinge.position.set(-0.37, y, 0.38);
      this.safe.add(hinge);
    }
    // Rivets
    for (const [x, y] of [
      [-0.29, 0.2],
      [0.29, 0.2],
      [-0.29, 0.88],
      [0.29, 0.88],
    ]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), k.gold);
      rivet.position.set(x, y, 0.39);
      this.safe.add(rivet);
    }
    // Molette graduée
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 32), k.gold);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 0.64, 0.41);
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 32),
      new THREE.MeshStandardMaterial({
        metalness: 0.6,
        roughness: 0.35,
        map: canvasTex(128, 128, (ctx) => {
          ctx.fillStyle = '#f3e1a6';
          ctx.beginPath();
          ctx.arc(64, 64, 64, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#6d5a2a';
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const r0 = i % 6 ? 50 : 42;
            ctx.lineWidth = i % 6 ? 2 : 4;
            ctx.beginPath();
            ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
            ctx.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
            ctx.stroke();
          }
          ctx.fillStyle = '#6d5a2a';
          ctx.beginPath();
          ctx.arc(64, 64, 10, 0, Math.PI * 2);
          ctx.fill();
        }),
      }),
    );
    face.position.set(0, 0.64, 0.437);
    // Volant à trois branches
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 16), k.gold);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.34, 0.42);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 8), k.gold);
      spoke.position.set(Math.cos(a) * 0.09, 0.34 + Math.sin(a) * 0.09, 0.44);
      spoke.rotation.z = a - Math.PI / 2;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), k.gold);
      ball.position.set(Math.cos(a) * 0.18, 0.34 + Math.sin(a) * 0.18, 0.44);
      this.safe.add(spoke, ball);
    }
    // Pieds
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.05, 12), k.crateDark);
        foot.position.set(sx * 0.33, 0.025, sz * 0.26);
        this.safe.add(foot);
      }
    this.safe.add(body, door, dial, face, hub);
    this.safe.position.set(-2.15, FLOOR, 0.2);
    this.room.add(this.safe);
    this.station(this.safe, 'vault');
    this.tag('vault', -2.15, FLOOR + 1.55, 0.6);
  }

  private buildShowcase(woodDark: THREE.Material) {
    void woodDark;
    const k = shopKit();
    const g = new THREE.Group();
    const base = new THREE.Mesh(rbox(1.7, 1.1, 0.75, 0.05, 4), k.woodDeep);
    base.position.y = 0.55;
    for (const x of [-0.42, 0.42]) {
      const panel = new THREE.Mesh(rbox(0.7, 0.7, 0.03, 0.02), k.woodLight);
      panel.position.set(x, 0.55, 0.38);
      g.add(panel);
    }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.03, 0.03), k.gold);
    trim.position.set(0, 1.08, 0.38);
    const cage = glassBox(1.64, 0.92, 0.71);
    cage.position.y = 1.1;
    const lid = new THREE.Mesh(rbox(1.82, 0.09, 0.85, 0.04), k.woodDeep);
    lid.position.y = 2.07;
    // Bandeau lumineux : plus la vitrine est améliorée, plus il brille
    this.caseLight = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.025, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    this.caseLight.position.set(0, 2.0, 0.28);
    g.add(base, trim, cage, lid, this.caseLight);
    for (let i = 0; i < 3; i++) {
      const c = new CardMesh(this.stage.renderer);
      c.flipper.rotation.y = 0;
      c.faceUp = true;
      c.scale.setScalar(0.25);
      c.position.set((i - 1) * 0.52, 1.58, -0.05 + i * 0.01);
      c.rotation.z = -(i - 1) * 0.06;
      c.visible = false;
      this.showcase.push(c);
      g.add(c);
    }
    g.position.set(2.45, FLOOR, 0.05);
    this.room.add(g);
    this.station(g, 'showcase');
    this.tag('showcase', 2.45, FLOOR + 2.55, 0.5);
  }

  private buildResale(wood: THREE.Material) {
    void wood;
    const k = shopKit();
    const g = new THREE.Group();
    // Guéridon : plateau en marbre, ceinture en bois, pieds tournés
    const top = new THREE.Mesh(rbox(1.25, 0.07, 0.75, 0.03), k.marble);
    top.position.y = 1.02;
    const apron = new THREE.Mesh(rbox(1.12, 0.12, 0.62, 0.02), k.woodDeep);
    apron.position.y = 0.93;
    for (const [x, z] of [
      [-0.5, -0.26],
      [0.5, -0.26],
      [-0.5, 0.26],
      [0.5, 0.26],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.92, 14), k.woodDeep);
      leg.position.set(x, 0.46, z);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), k.gold);
      ball.position.set(x, 0.03, z);
      g.add(leg, ball);
    }
    // Balance à deux plateaux, légèrement penchée du côté des cartes
    const scale = new THREE.Group();
    scale.position.y = 1.055;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.05, 28), k.gold);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.56, 14), k.gold);
    post.position.y = 0.3;
    const beam = new THREE.Group();
    beam.position.y = 0.58;
    beam.rotation.z = 0.08;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.9, 10), k.gold);
    bar.rotation.z = Math.PI / 2;
    beam.add(bar);
    const cardMats = [0xffffff, 0xffe4ec, 0xe4f4ee].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }));
    for (const side of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), k.gold);
      knob.position.x = side * 0.45;
      const pan = new THREE.Group();
      pan.position.set(side * 0.42, -0.3, 0);
      pan.rotation.z = -0.08; // les plateaux restent horizontaux
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.03, 28), k.gold);
      pan.add(dish);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.32, 4), k.gold);
        chain.position.set(Math.cos(a) * 0.07, 0.16, Math.sin(a) * 0.07);
        chain.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
        pan.add(chain);
      }
      if (side < 0) {
        // Pile de cartes à racheter
        for (let i = 0; i < 4; i++) {
          const card = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.22), cardMats[i % 3]);
          card.position.y = 0.024 + i * 0.013;
          card.rotation.y = (i - 1.5) * 0.25;
          pan.add(card);
        }
      } else {
        // Pièces données en échange
        for (let i = 0; i < 5; i++) {
          const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 18), k.gold);
          coin.position.set((i % 2) * 0.03 - 0.015, 0.022 + i * 0.015, (i % 3) * 0.01);
          pan.add(coin);
        }
      }
      beam.add(knob, pan);
    }
    scale.add(foot, post, beam);
    g.add(top, apron, scale);

    // Enseigne suspendue : planche bordée d'or
    const sign = new THREE.Group();
    const board = new THREE.Mesh(rbox(0.96, 0.36, 0.05, 0.03), k.woodDeep);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.29),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTex(352, 116, (ctx) => {
          ctx.fillStyle = '#4d3c52';
          ctx.beginPath();
          ctx.roundRect(2, 2, 348, 112, 18);
          ctx.fill();
          ctx.strokeStyle = '#e6b54a';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.fillStyle = '#ffe9a8';
          ctx.font = '700 52px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('RACHAT', 176, 60);
        }),
      }),
    );
    face.position.z = 0.028;
    for (const x of [-0.36, 0.36]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), k.gold);
      chain.position.set(x, 0.33, -0.02);
      sign.add(chain);
    }
    sign.add(board, face);
    sign.position.set(4.15, 1.55, WALL_Z + 0.12);
    g.position.set(4.15, FLOOR, 0.1);
    this.room.add(g, sign);
    this.station(g, 'resale');
    this.tag('resale', 4.15, FLOOR + 1.95, 0.5);
  }

  // ---------- Décor et aménagement ----------
  /** Papier peint et parquet (index dans WALLS / FLOORS). */
  setTheme(wall: number, floor: number) {
    const key = `${wall},${floor}`;
    if (key === this.theme) return;
    this.theme = key;
    const W = ROOM_HALF * 2 + 4;
    const [bg, stripe] = WALLS[wall % WALLS.length].colors;
    this.wallMat.map?.dispose();
    this.wallMat.map = canvasTex(
      256,
      256,
      (ctx) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = stripe;
        for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 26, 256);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        for (let y = 32; y < 256; y += 64) for (let x = 45; x < 256; x += 64) ctx.fillRect(x, y, 4, 4);
      },
      [W / 1.4, (CEIL - FLOOR) / 1.4],
    );
    this.wallMat.needsUpdate = true;
    const [a, b] = FLOORS[floor % FLOORS.length].colors;
    const checker = !!FLOORS[floor % FLOORS.length].checker;
    this.floorMat.map?.dispose();
    this.floorMat.map = canvasTex(
      256,
      256,
      (ctx) => {
        if (checker) {
          for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) {
            ctx.fillStyle = (x + y) / 64 % 2 ? a : b;
            ctx.fillRect(x, y, 64, 64);
          }
          return;
        }
        for (let y = 0; y < 256; y += 32) {
          ctx.fillStyle = (y / 32) % 2 ? a : b;
          ctx.fillRect(0, y, 256, 32);
          ctx.fillStyle = 'rgba(80,50,30,0.25)';
          ctx.fillRect(0, y, 256, 2);
          ctx.fillRect(((y * 37) % 200) + 20, y, 2, 32);
        }
      },
      [W / 1.6, 3],
    );
    this.floorMat.needsUpdate = true;
  }

  /** Meubles et cartes exposées. */
  setLayout(layout: ShopLayout, miniFace: (num: number) => MiniFace) {
    this.setTheme(layout.wall, layout.floor);
    this.furniture.setLayout(layout, miniFace);
  }

  /** Centre la vue sur un emplacement (après la pose d'un meuble, par exemple). */
  focusX(x: number) {
    this.panTarget = THREE.MathUtils.clamp(x, this.panMin, this.panMax);
  }

  // ---------- Mise en page et déplacement ----------
  /** La pièce occupe tout l'écran entre le HUD du haut et la barre de caisse du bas. */
  layoutFor() {
    const { h, w } = this.stage.view;
    const top = -0.35 + h / 2 - 0.35; // sous le HUD
    const bottom = -0.35 - h / 2 + 1.25; // au-dessus de la barre de caisse et des onglets
    const s = (top - bottom) / (CEIL - FLOOR);
    this.roomScale = s;
    this.scale.setScalar(s);
    this.position.set(0, bottom - FLOOR * s, 0);
    const visHalf = w / 2 / s;
    this.panMax = Math.max(0, ROOM_HALF - visHalf);
    this.panMin = -this.panMax;
    this.panTarget = THREE.MathUtils.clamp(this.panTarget, this.panMin, this.panMax);
  }

  show(on: boolean) {
    this.visible = on;
    if (on) this.layoutFor();
  }

  /** Glisser : déplace la vue dans la pièce (en pixels écran). */
  panBy(dxPx: number) {
    this.panTarget = THREE.MathUtils.clamp(this.panTarget - dxPx / (this.stage.view.pxPerUnit * this.roomScale), this.panMin, this.panMax);
  }

  /** Se placer devant une zone (−1 gauche, 0 centre, 1 droite). */
  panTo(side: -1 | 0 | 1) {
    this.panTarget = side < 0 ? this.panMin : side > 0 ? this.panMax : 0;
  }

  get panRatio() {
    return this.panMax > 0 ? this.panX / this.panMax : 0;
  }

  // ---------- État du jeu → visuels ----------
  /** Met à jour les étiquettes et les objets qui reflètent les améliorations. */
  setInfo(info: {
    boosterPrice: string;
    boxPrice: string;
    register: string;
    counter: { level: number; line: string };
    showcase: { level: number; line: string };
    vault: { level: number; line: string };
    supplier: { level: number; line: string };
    resale: string;
  }) {
    const t = this.tags;
    t.booster.set('Booster', info.boosterPrice);
    t.box.set('Boîte de 10', info.boxPrice, '#c98a12');
    t.jar.set('Caisse', info.register, '#c98a12');
    t.counter.set(`Comptoir · niv. ${info.counter.level}`, info.counter.line, '#d8708a');
    t.showcase.set(`Vitrine · niv. ${info.showcase.level}`, info.showcase.line, '#7d6bd6');
    t.vault.set(`Coffre · niv. ${info.vault.level}`, info.vault.line, '#6d6480');
    t.supplier.set(`Fournisseur · niv. ${info.supplier.level}`, info.supplier.line, '#5aa47c');
    t.resale.set('Rachat', info.resale, '#c98a12');
    this.registerScreen.set(`niv. ${info.counter.level}`, info.counter.line.split(' · ')[0], '#d8708a');

    // Le coffre grandit, les caisses du fournisseur s'empilent, la vitrine s'illumine
    this.safe.scale.setScalar(1 + 0.15 * info.vault.level);
    const n = Math.min(6, info.supplier.level + 1);
    if (this.crates.children.length !== n) {
      this.crates.clear();
      const spots = [
        [-0.38, 0, 0],
        [0.38, 0, 0.05],
        [0, 1, 0.02],
        [-0.38, 0, 0.62],
        [0.38, 0, 0.6],
        [0, 1, 0.6],
      ];
      for (let i = 0; i < n; i++) {
        const [x, row, z] = spots[i];
        const crate = makeCrate(i);
        crate.position.set(x, row * 0.58, z - 0.3);
        crate.rotation.y = (i % 2 ? -1 : 1) * 0.06;
        this.crates.add(crate);
      }
    }
    this.caseLight.material.color.setScalar(0.8 + info.showcase.level * 0.35);
    this.register.scale.setScalar(1 + Math.min(0.3, info.counter.level * 0.02));
  }

  /** Vitrine : tes 3 cartes les plus rares. */
  refreshShowcase(c: Collection) {
    const best = c
      .nums()
      .sort((a, b) => cardByNum(b).rarity - cardByNum(a).rarity || b - a)
      .slice(0, 3);
    const key = best.join(',');
    if (key === this.showcaseKey) return;
    this.showcaseKey = key;
    this.showcase.forEach((card, i) => {
      const num = best[i];
      card.visible = num !== undefined;
      if (num === undefined) return;
      const def = cardByNum(num);
      card.setFace(def, def.rarity, def.art ? (this.images.get(def.art) ?? null) : null);
    });
  }

  /** Remplissage du bocal (0..1). Chaque nouvelle pièce tombe dedans. */
  setFill(f: number) {
    // Racine carrée : les premières pièces se voient tout de suite, le bocal plein reste un objectif
    const want = Math.round(Math.sqrt(THREE.MathUtils.clamp(f, 0, 1)) * JAR_COINS);
    const have = Math.round(this.shown); // le vidage animé peut laisser une valeur non entière
    if (want > have) {
      for (let i = have; i < want && this.drops.length < 12; i++) this.drops.push({ i, t: 0 });
      this.shown = want;
    } else if (want < have) {
      this.shown = want;
    }
    this.coins.count = this.shown;
  }

  /** Encaissement : des pièces jaillissent du bocal et volent jusqu'au compteur. */
  playCollect(amount: number, onArrive: () => void) {
    this.hudPulse = onArrive;
    const n = Math.min(FLY_COINS, 8 + Math.ceil(Math.log10(amount + 1) * 6));
    this.jar.updateMatrixWorld(true);
    for (let k = 0; k < n; k++) {
      const p0 = new THREE.Vector3((Math.random() - 0.5) * 0.3, JAR_H * 0.6, (Math.random() - 0.5) * 0.3);
      this.jar.localToWorld(p0);
      const p1 = p0.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.2 + Math.random() * 0.8, 0.6 + Math.random() * 0.4));
      this.flights.push({ t: 0, delay: k * 0.025, p0, p1, spin: 6 + Math.random() * 10 });
    }
    gsap.fromTo(this.jar.scale, { x: 1.08, y: 0.9, z: 1.08 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' });
    this.drops.length = 0;
    gsap.to(this, { shown: 0, duration: 0.35, ease: 'power2.in', onUpdate: () => (this.coins.count = Math.round(this.shown)), onComplete: () => (this.shown = 0) });
  }

  /** Cible des pièces : le compteur du HUD, projeté dans la scène. */
  private hudTarget(out: THREE.Vector3) {
    const r = document.getElementById('coins')!.getBoundingClientRect();
    const ndc = new THREE.Vector3(((r.left + r.width / 2) / innerWidth) * 2 - 1, -(((r.top + r.height / 2) / innerHeight) * 2 - 1), 0.5);
    ndc.unproject(this.stage.camera);
    const cam = this.stage.camera.position;
    return out.copy(ndc).sub(cam).normalize().multiplyScalar(4).add(cam);
  }

  /** Touché à l'écran : quelle station ou quel emplacement ? */
  pick(clientX: number, clientY: number): ShopPick | null {
    if (!this.visible) return null;
    this.ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1), this.stage.camera);
    const hits = this.ray.intersectObjects([...this.furniture.pickables(), ...this.pickables, ...Object.values(this.tags)], true);
    const shown = (o: THREE.Object3D | null) => {
      for (; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    for (const h of hits) {
      if (!shown(h.object)) continue;
      let o: THREE.Object3D | null = h.object;
      // Une étiquette compte pour sa station
      const tagKind = (Object.keys(this.tags) as Station[]).find((k) => this.tags[k] === o);
      if (tagKind) return tagKind;
      while (o && !o.userData.station) o = o.parent;
      if (o) return o.userData.station as ShopPick;
    }
    return null;
  }

  /** Petit saut de ce qu'on vient d'acheter ou d'améliorer. */
  bump(kind: Station) {
    const objs: THREE.Object3D[] =
      kind === 'box' ? [this.box] : kind === 'booster' ? this.packs : kind === 'counter' ? [this.register] : kind === 'vault' ? [this.safe] : kind === 'supplier' ? [this.crates] : [];
    for (const o of objs) gsap.fromTo(o.position, { y: o.position.y + 0.14 }, { y: o.position.y, duration: 0.5, ease: 'bounce.out' });
    const t = this.tags[kind];
    if (t) gsap.fromTo(t.scale, { x: 1.15, y: 1.15 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
  }

  update(dt: number, time: number, tiltX: number, tiltY: number) {
    if (!this.visible) return;
    this.panX += (this.panTarget - this.panX) * (1 - Math.exp(-dt * 10));
    this.room.position.x = -this.panX;
    this.room.rotation.set(-tiltY * 0.03, tiltX * 0.05, 0);
    for (const p of this.packs) p.updateSheen(tiltX, tiltY, time);
    for (const c of this.showcase) {
      c.update(tiltX, tiltY, time);
      c.rotation.y = tiltX * CONFIG.tiltMax * 0.5;
    }
    this.bulbs.forEach((b, i) => b.scale.setScalar(1 + Math.sin(time * 2 + i) * 0.03));
    this.furniture.update(dt, time, tiltX, tiltY);

    // Pièces qui tombent dans le bocal
    for (let k = this.drops.length - 1; k >= 0; k--) {
      const d = this.drops[k];
      if (!this.layout[d.i]) {
        this.drops.splice(k, 1);
        continue;
      }
      d.t = Math.min(1, d.t + dt * 2.5);
      this.m.copy(this.layout[d.i]);
      this.v.setFromMatrixPosition(this.m);
      const fall = (1 - d.t) * (1 - d.t) * 0.9;
      this.m.setPosition(this.v.x, this.v.y + fall, this.v.z);
      this.coins.setMatrixAt(d.i, this.m);
      if (d.t >= 1) this.drops.splice(k, 1);
    }
    this.coins.instanceMatrix.needsUpdate = true;

    // Pièces qui volent vers le compteur (courbe de Bézier, en coordonnées monde)
    if (this.flights.length) {
      this.hudTarget(this.target);
      this.updateMatrixWorld();
      const inv = new THREE.Matrix4().copy(this.matrixWorld).invert();
      let n = 0;
      const q = new THREE.Quaternion();
      for (let k = this.flights.length - 1; k >= 0; k--) {
        const f = this.flights[k];
        if (f.delay > 0) {
          f.delay -= dt;
          continue;
        }
        f.t += dt * 1.6;
        if (f.t >= 1) {
          this.flights.splice(k, 1);
          this.hudPulse();
          continue;
        }
        const t = f.t * f.t * (3 - 2 * f.t);
        const a = (1 - t) * (1 - t);
        const b = 2 * (1 - t) * t;
        const c = t * t;
        this.v.set(a * f.p0.x + b * f.p1.x + c * this.target.x, a * f.p0.y + b * f.p1.y + c * this.target.y, a * f.p0.z + b * f.p1.z + c * this.target.z);
        q.setFromEuler(new THREE.Euler(time * f.spin, time * f.spin * 0.7, 0));
        const s = 1 - 0.5 * t; // échelle monde ; l'inverse du groupe la ramène en local
        this.m.compose(this.v, q, new THREE.Vector3(s, s, s)).premultiply(inv);
        this.fly.setMatrixAt(n++, this.m);
      }
      this.fly.count = n;
      this.fly.instanceMatrix.needsUpdate = true;
    } else if (this.fly.count) {
      this.fly.count = 0;
    }
  }
}
