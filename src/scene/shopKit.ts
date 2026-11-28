// Matériaux et petits objets partagés par la boutique et les meubles du joueur :
// un seul style (bois veiné, marbre pastel, or, verre) partout dans la pièce.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** Bois à veinures verticales. */
export function woodTexture(base: string, grain: string) {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = grain;
      ctx.globalAlpha = 0.12 + Math.random() * 0.24;
      ctx.lineWidth = 1 + Math.random() * 2.5;
      ctx.beginPath();
      let x = Math.random() * 256;
      ctx.moveTo(x, 0);
      for (let y = 0; y <= 256; y += 32) {
        x += (Math.random() - 0.5) * 6;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

/** Marbre pastel à veines douces. */
export function marbleTexture() {
  return canvasTex(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, '#fbf5f3');
    g.addColorStop(1, '#f1e6ee');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = i % 3 ? 'rgba(200,170,190,0.35)' : 'rgba(215,180,120,0.4)';
      ctx.lineWidth = 0.8 + Math.random() * 1.8;
      ctx.beginPath();
      let x = Math.random() * 512;
      let y = Math.random() * 256;
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += 40 + Math.random() * 60;
        y += (Math.random() - 0.5) * 60;
        ctx.quadraticCurveTo(x - 30, y + (Math.random() - 0.5) * 40, x, y);
      }
      ctx.stroke();
    }
  });
}

/** Bois : la texture se répète (grain plus fin, lisible même sur les grandes planches). */
function wood(base: string, grain: string, roughness: number) {
  const map = woodTexture(base, grain);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  return new THREE.MeshStandardMaterial({ map, roughness });
}

function makeKit() {
  return {
    woodLight: wood('#ecccb4', '#9c7150', 0.62),
    woodDeep: wood('#c99a80', '#6f4c38', 0.6),
    crateWood: new THREE.MeshStandardMaterial({ map: woodTexture('#dcb68e', '#9c7350'), roughness: 0.82 }),
    crateDark: new THREE.MeshStandardMaterial({ map: woodTexture('#b48a62', '#6f4f36'), roughness: 0.8 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe6b54a, metalness: 0.9, roughness: 0.28 }),
    marble: new THREE.MeshPhysicalMaterial({ map: marbleTexture(), roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.14, clearcoat: 1, depthWrite: false }),
    metal: new THREE.MeshPhysicalMaterial({ color: 0x7b7194, metalness: 0.7, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    metalLight: new THREE.MeshPhysicalMaterial({ color: 0x938aac, metalness: 0.75, roughness: 0.28, clearcoat: 0.6 }),
  };
}
let kit: ReturnType<typeof makeKit> | null = null;
/** Matériaux partagés (créés une seule fois). */
export const shopKit = () => (kit ??= makeKit());

/** Boîte aux coins arrondis. */
export const rbox = (w: number, h: number, d: number, r = 0.03, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));

/** Cage de verre aux arêtes dorées (centrée en x/z, posée sur y = 0). */
export function glassBox(w: number, h: number, d: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), k.glass);
  glass.position.y = h / 2;
  glass.renderOrder = 4;
  g.add(glass);
  const t = 0.022;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(t, h, t), k.gold);
      post.position.set((sx * w) / 2, h / 2, (sz * d) / 2);
      g.add(post);
    }
  for (const y of [0, h]) {
    for (const sz of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, t, t), k.gold);
      bar.position.set(0, y, (sz * d) / 2);
      g.add(bar);
    }
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(t, t, d), k.gold);
      bar.position.set((sx * w) / 2, y, 0);
      g.add(bar);
    }
  }
  return g;
}

const slatGeo = new THREE.BoxGeometry(0.72, 0.13, 0.025);
const sideSlatGeo = new THREE.BoxGeometry(0.025, 0.13, 0.56);
const postGeo = new THREE.BoxGeometry(0.06, 0.56, 0.06);
const packGeo = new THREE.BoxGeometry(0.16, 0.24, 0.025);
const PACK_COLORS = [0x9fdcc4, 0xffbfae, 0xcdbff0, 0xffe08a];
let stencil: THREE.Texture | null = null;

/** Caisse à lattes, avec des boosters qui dépassent (0,72 × 0,56 × 0,56, posée sur y = 0). */
export function makeCrate(seed: number) {
  const k = shopKit();
  const g = new THREE.Group();
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, k.crateDark);
      post.position.set(sx * 0.33, 0.28, sz * 0.25);
      g.add(post);
    }
  for (const y of [0.09, 0.28, 0.47]) {
    for (const sz of [-1, 1]) {
      const s = new THREE.Mesh(slatGeo, k.crateWood);
      s.position.set(0, y, sz * 0.27);
      g.add(s);
    }
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(sideSlatGeo, k.crateWood);
      s.position.set(sx * 0.35, y, 0);
      g.add(s);
    }
  }
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.54), k.crateDark);
  bottom.position.y = 0.015;
  g.add(bottom);
  // Boosters qui dépassent du haut
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(packGeo, new THREE.MeshStandardMaterial({ color: PACK_COLORS[(seed + i) % 4], metalness: 0.3, roughness: 0.35 }));
    m.position.set(-0.18 + i * 0.18, 0.56, -0.05 + ((seed + i) % 3) * 0.05);
    m.rotation.set(0.1 * (((seed + i) % 3) - 1), 0, 0.12 * (((seed * 7 + i) % 3) - 1));
    g.add(m);
  }
  stencil ??= canvasTex(256, 64, (ctx) => {
    ctx.fillStyle = 'rgba(77,60,82,0.6)';
    ctx.font = '700 40px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BOOSTERS', 128, 34);
  });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1), new THREE.MeshBasicMaterial({ map: stencil, transparent: true, depthWrite: false }));
  label.position.set(0, 0.28, 0.284);
  g.add(label);
  return g;
}
