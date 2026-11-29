// Habillage de la pièce de la boutique de gestion : socle de maquette, moulures, fenêtres sur la rue,
// affiches encadrées et appliques allumées. Tout est fait de boîtes et de textures dessinées.
import * as THREE from 'three';
import { canvasTex, shopKit } from '../scene/shopKit';
import { glassStreaks } from './decor';

/** Petit tirage pseudo-aléatoire stable (les textures ne changent pas d'une partie à l'autre). */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

let plinthMat: THREE.MeshStandardMaterial | null = null;
/** Côté du socle : rose poudré, plus foncé vers le bas, filet doré en haut. */
function plinth() {
  plinthMat ??= new THREE.MeshStandardMaterial({
    map: canvasTex(64, 64, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, '#e3bfd2');
      g.addColorStop(0.75, '#c99bb8');
      g.addColorStop(1, '#a87a99');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#e6b54a';
      ctx.fillRect(0, 7, 64, 4);
      ctx.fillRect(0, 54, 64, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(0, 11, 64, 1);
    }),
    roughness: 0.8,
  });
  return plinthMat;
}

let pavingMat: THREE.MeshStandardMaterial | null = null;
/** Pavés du trottoir devant la porte. */
function paving() {
  pavingMat ??= new THREE.MeshStandardMaterial({
    map: canvasTex(
      128,
      128,
      (ctx) => {
        const r = seeded(7);
        ctx.fillStyle = '#a99db4';
        ctx.fillRect(0, 0, 128, 128);
        for (let y = 0; y < 4; y++)
          for (let x = -1; x < 4; x++) {
            const off = y % 2 ? 16 : 0;
            const v = 205 + Math.floor(r() * 22);
            ctx.fillStyle = `rgb(${v - 10},${v - 18},${v})`;
            ctx.fillRect(x * 32 + off + 2, y * 32 + 2, 28, 28);
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(x * 32 + off + 2, y * 32 + 2, 28, 2);
          }
      },
      [2, 2.6],
    ),
    roughness: 0.9,
  });
  return pavingMat;
}

/**
 * Socle de maquette sous la boutique (la pièce devient un diorama posé sur une table) : dalle épaisse,
 * liseré de bois au bord du sol, trottoir pavé devant la porte et ombre douce dessous.
 */
export function dioramaBase(w: number, d: number, wallT: number, doorZ: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const H = 0.55;
  const side = plinth();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w + wallT, H, d + wallT), side);
  slab.position.set((w - wallT) / 2, -H / 2 - 0.003, (d - wallT) / 2);
  // Liseré de bois foncé qui borde le sol sur les deux côtés ouverts
  const lipX = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, d + wallT + 0.08), k.woodDeep);
  lipX.position.set(w + 0.01, -0.03, (d - wallT) / 2 + 0.04);
  const lipZ = new THREE.Mesh(new THREE.BoxGeometry(w + wallT + 0.08, 0.07, 0.08), k.woodDeep);
  lipZ.position.set((w - wallT) / 2 + 0.04, -0.03, d + 0.01);
  g.add(slab, lipX, lipZ);
  // Trottoir : une marche plus bas que le sol, devant la porte
  const sh = H - 0.05;
  const sw = new THREE.Mesh(new THREE.BoxGeometry(1.8, sh, 2.6), [side, side, paving(), side, side, side]);
  sw.position.set(-wallT - 0.9, -sh / 2 - 0.04, doorZ + 0.5);
  g.add(sw);
  // Ombre de la maquette sur la table
  const shadow = new THREE.Mesh(
    // Le rectangle flou couvre 62 % de la texture : on l'agrandit pour qu'il dépasse du socle
    new THREE.PlaneGeometry((w + 2.6) / 0.62, (d + 2.6) / 0.62),
    new THREE.MeshBasicMaterial({
      map: canvasTex(128, 128, (ctx) => {
        ctx.filter = 'blur(9px)';
        ctx.fillStyle = 'rgba(95,55,95,0.6)';
        ctx.fillRect(24, 24, 80, 80);
      }),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(w / 2 + 0.7, -H - 0.01, d / 2 + 0.7);
  shadow.renderOrder = -1;
  g.add(shadow);
  return g;
}

/** Moulure en haut d'un mur (bois foncé posé sur un filet doré). */
export function crown(len: number, alongX: boolean) {
  const k = shopKit();
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.25, 0.08, alongX ? 0.25 : len), k.woodDeep);
  cap.position.y = 0.04;
  const line = new THREE.Mesh(new THREE.BoxGeometry(alongX ? len : 0.26, 0.02, alongX ? 0.26 : len), k.gold);
  line.position.y = -0.008;
  g.add(cap, line);
  return g;
}

let skyTex: THREE.Texture | null = null;
/** Dehors vu par la fenêtre : ciel pastel, nuages, façades de la rue d'en face et arbres. */
function sky() {
  skyTex ??= canvasTex(256, 160, (ctx) => {
    const r = seeded(11);
    const g = ctx.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, '#9fd4f7');
    g.addColorStop(0.65, '#d9ecfb');
    g.addColorStop(1, '#fde3ee');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [x, y, s] of [
      [50, 34, 1],
      [170, 22, 0.8],
      [215, 58, 0.6],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, 14 * s, 0, Math.PI * 2);
      ctx.arc(x + 16 * s, y - 6 * s, 17 * s, 0, Math.PI * 2);
      ctx.arc(x + 34 * s, y, 13 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    let x = -10;
    const cols = ['#f7c7d4', '#cde8dc', '#fbe1b8', '#d9cdf3', '#f9d3c0'];
    while (x < 256) {
      const bw = 40 + r() * 30;
      const bh = 50 + r() * 40;
      ctx.fillStyle = cols[Math.floor(r() * cols.length)];
      ctx.fillRect(x, 160 - bh, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let wy = 160 - bh + 10; wy < 148; wy += 18) for (let wx = x + 7; wx < x + bw - 10; wx += 14) ctx.fillRect(wx, wy, 7, 9);
      x += bw + 2;
    }
    for (let t = 0; t < 4; t++) {
      const tx = 20 + t * 66 + r() * 20;
      ctx.fillStyle = '#9a7356';
      ctx.fillRect(tx - 2, 135, 4, 25);
      ctx.fillStyle = t % 2 ? '#8fd0a8' : '#a6dcb5';
      ctx.beginPath();
      ctx.arc(tx, 128, 15, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  return skyTex;
}

/**
 * Fenêtre sur le mur de gauche (face vers +x) : vue sur la rue, croisillons, appui fleuri, rideaux roses
 * et reflet sur la vitre. `len` = largeur le long du mur, `h` = hauteur du vitrage.
 */
export function makeWindow(len: number, h: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0xfff8f1, roughness: 0.6 });
  const view = new THREE.Mesh(new THREE.PlaneGeometry(len, h), new THREE.MeshBasicMaterial({ map: sky() }));
  view.rotation.y = Math.PI / 2;
  view.position.x = 0.004;
  const shine = new THREE.Mesh(
    new THREE.PlaneGeometry(len, h),
    new THREE.MeshBasicMaterial({ map: glassStreaks(), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  shine.rotation.y = Math.PI / 2;
  shine.position.x = 0.03;
  g.add(view, shine);
  const bar = (dz: number, dy: number, sz: number, sy: number, t = 0.05) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(t, sy, sz), frame);
    m.position.set(t / 2, dy, dz);
    g.add(m);
  };
  bar(0, h / 2 + 0.04, len + 0.16, 0.08);
  bar(0, -h / 2 - 0.04, len + 0.16, 0.08);
  bar(-len / 2 - 0.04, 0, 0.08, h);
  bar(len / 2 + 0.04, 0, 0.08, h);
  bar(0, 0, 0.035, h, 0.035);
  bar(0, h * 0.12, len, 0.035, 0.035);
  // Appui de fenêtre avec un pot de fleurs
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, len + 0.3), k.woodLight);
  sill.position.set(0.08, -h / 2 - 0.1, 0);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xe99a7c, roughness: 0.7 }));
  pot.position.set(0.08, -h / 2 - 0.04, len * 0.28);
  const flower = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf59ab8, roughness: 0.6 }));
  flower.position.set(0.08, -h / 2 + 0.04, len * 0.28);
  g.add(sill, pot, flower);
  // Rideaux noués sur les côtés, tringle dorée
  const curtain = new THREE.MeshStandardMaterial({ color: 0xf6b9cb, roughness: 0.85 });
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, h + 0.16, 10), curtain);
    c.name = 'curtain';
    c.scale.set(0.6, 1, 1);
    c.position.set(0.09, 0.02, s * (len / 2 + 0.06));
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 14), k.gold);
    tie.rotation.x = Math.PI / 2;
    tie.position.set(0.09, -h * 0.15, s * (len / 2 + 0.06));
    g.add(c, tie);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len + 0.5, 8), k.gold);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(0.1, h / 2 + 0.13, 0);
  g.add(rod);
  g.userData.poke = 'window';
  return g;
}

let sunTex: THREE.Texture | null = null;
/**
 * Tache de soleil au sol, barrée par l'ombre du croisillon : parallélogramme de x0 à x1,
 * de zA à zB au pied, glissé de `skew` vers +z au bout (la lumière entre en biais).
 */
export function sunPatch(x0: number, x1: number, zA: number, zB: number, skew: number) {
  sunTex ??= canvasTex(128, 128, (ctx) => {
    ctx.filter = 'blur(5px)';
    ctx.fillStyle = 'rgba(255,214,150,0.95)';
    ctx.fillRect(12, 12, 104, 104);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(61, 0, 6, 128);
    ctx.fillRect(0, 70, 128, 6);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, zA, x0, 0, zB, x1, 0, zB + skew, x1, 0, zA + skew], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  m.position.y = 0.016;
  m.renderOrder = 2;
  return m;
}

const POSTERS: { bg: [string, string]; title: string; sub: string; art: 'pack' | 'cards' | 'star' | 'cup' }[] = [
  { bg: ['#ffd1df', '#f59ab8'], title: 'NOUVEAU', sub: 'Série 1', art: 'pack' },
  { bg: ['#e2d8fb', '#a993e6'], title: 'TOURNOI', sub: 'samedi 14 h', art: 'cup' },
  { bg: ['#d6f3e6', '#7fcca9'], title: 'ÉCHANGE', sub: 'tes doubles', art: 'cards' },
  { bg: ['#fff0c4', '#f2c24a'], title: 'LÉGENDAIRE', sub: 'à trouver !', art: 'star' },
];

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

const posterTex = new Map<number, THREE.Texture>();
function posterArt(i: number) {
  const n = i % POSTERS.length;
  const cached = posterTex.get(n);
  if (cached) return cached;
  const p = POSTERS[n];
  const t = canvasTex(192, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, p.bg[0]);
    g.addColorStop(1, p.bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 192, 256);
    // Rayons derrière le dessin
    ctx.save();
    ctx.translate(96, 124);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let a = 0; a < 12; a++) {
      ctx.rotate(Math.PI / 6);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-12, -150);
      ctx.lineTo(12, -150);
      ctx.fill();
    }
    ctx.restore();
    ctx.lineJoin = 'round';
    const card = (x: number, y: number, rot: number, col: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = '#fffaf4';
      ctx.strokeStyle = '#6b4f7a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-26, -36, 52, 72, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(-19, -28, 38, 32);
      ctx.restore();
    };
    if (p.art === 'pack') {
      ctx.save();
      ctx.translate(96, 124);
      ctx.rotate(-0.12);
      const pg = ctx.createLinearGradient(-36, -56, 36, 56);
      pg.addColorStop(0, '#b693f0');
      pg.addColorStop(0.5, '#ffd1ea');
      pg.addColorStop(1, '#7fc4ff');
      ctx.fillStyle = pg;
      ctx.strokeStyle = '#6b4f7a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-38, -58, 76, 116, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      starPath(ctx, 0, 0, 22);
      ctx.fill();
      ctx.restore();
    } else if (p.art === 'cards') {
      card(72, 128, -0.25, '#f59ab8');
      card(120, 124, 0.22, '#7fc4ff');
    } else if (p.art === 'star') {
      ctx.fillStyle = '#fffbe8';
      ctx.strokeStyle = '#b5852a';
      ctx.lineWidth = 4;
      starPath(ctx, 96, 124, 52);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#f2c24a';
      ctx.strokeStyle = '#8a6420';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(62, 86);
      ctx.lineTo(130, 86);
      ctx.quadraticCurveTo(128, 144, 96, 150);
      ctx.quadraticCurveTo(64, 144, 62, 86);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(88, 150, 16, 14);
      ctx.strokeRect(88, 150, 16, 14);
      ctx.fillRect(74, 164, 44, 10);
      ctx.strokeRect(74, 164, 44, 10);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4a3560';
    ctx.font = '700 30px Fredoka, sans-serif';
    ctx.fillText(p.title, 96, 44, 176);
    ctx.font = '600 20px Fredoka, sans-serif';
    ctx.fillText(p.sub, 96, 226, 176);
  });
  posterTex.set(n, t);
  return t;
}

/** Affiche encadrée (face vers +z dans son repère) : nouveautés, tournoi, échanges, légendaire. */
export function makePoster(i: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const W = 0.5;
  const H = 0.66;
  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, H + 0.08, 0.03), k.woodDeep);
  back.position.z = 0.015;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: posterArt(i), roughness: 0.55 }));
  art.position.z = 0.032;
  const shine = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map: glassStreaks(), transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  shine.position.z = 0.036;
  g.add(back, art, shine);
  g.rotation.z = (((i * 37) % 7) - 3) * 0.006; // pas tout à fait droites
  g.userData.poke = 'poster';
  return g;
}

let glowTex: THREE.Texture | null = null;
let shadeMat: THREE.MeshStandardMaterial | null = null;
/** Applique murale (face vers +z) : abat-jour crème allumé, halo chaud sur le mur. */
export function makeSconce() {
  const k = shopKit();
  glowTex ??= canvasTex(128, 128, (ctx) => {
    const gr = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,220,160,0.9)');
    gr.addColorStop(0.35, 'rgba(255,200,140,0.35)');
    gr.addColorStop(1, 'rgba(255,190,130,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
  });
  shadeMat ??= new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc98a, emissiveIntensity: 0.9, roughness: 0.7, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), k.gold);
  plate.rotation.x = Math.PI / 2;
  plate.position.z = 0.01;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), k.gold);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.09;
  // Chaque applique a sa matière : on peut les allumer et les éteindre une à une
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.13, 18, 1, true), shadeMat.clone());
  shade.name = 'shade';
  shade.position.set(0, 0.04, 0.17);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  halo.position.set(0, 0.06, 0.004);
  halo.renderOrder = 2;
  halo.name = 'halo';
  g.add(halo, plate, arm, shade);
  g.userData.poke = 'sconce';
  // Zone de toucher plus large que la lampe (invisible)
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.z = 0.15;
  g.add(hit);
  return g;
}

/** Cases libres le long d'un mur (aucun meuble posé dessus, ni la porte ni l'enseigne). */
export function freeRuns(cells: boolean[]) {
  const runs: [number, number][] = [];
  let s = -1;
  cells.forEach((free, i) => {
    if (free && s < 0) s = i;
    if (!free && s >= 0) (runs.push([s, i - 1]), (s = -1));
  });
  if (s >= 0) runs.push([s, cells.length - 1]);
  return runs;
}
