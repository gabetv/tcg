// Habillage de la boutique de gestion (V3 phase 5) : sols, murs, enseigne, comptoir et meubles
// dans le style « Poche douce » (bois veiné, marbre pastel, or, verre) du kit partagé.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { goodieById } from '../game/goodies';
import { goodieModel } from './goodieModels';
import { FLOORS, WALLS, type GridItem } from '../game/economy';
import { canvasTex, glassBox, rbox, shopKit } from '../scene/shopKit';
import { footprint } from './layout';
import { kitPart, paint } from '../scene/models';

/** Sol : parquet (lames) ou damier, une case = 96 px ; nuances par carreau ou par lame, ombre le long des murs du fond. */
export function floorTexture(w: number, d: number, floor: number) {
  const px = 96;
  const [a, b] = FLOORS[floor % FLOORS.length].colors;
  const checker = !!FLOORS[floor % FLOORS.length].checker;
  let seed = 1234 + floor * 97;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const tex = canvasTex(w * px, d * px, (ctx) => {
    if (checker) {
      // Carreaux de grès : chaque carreau un peu différent, fin moucheté, joints et léger biseau
      for (let z = 0; z < d; z++)
        for (let x = 0; x < w; x++) {
          const X = x * px;
          const Z = z * px;
          ctx.fillStyle = (x + z) % 2 ? a : b;
          ctx.fillRect(X, Z, px, px);
          const v = rnd();
          ctx.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.18})` : `rgba(70,50,90,${(0.5 - v) * 0.1})`;
          ctx.fillRect(X, Z, px, px);
          // Reflet doux en diagonale sur le carreau
          const gl = ctx.createLinearGradient(X, Z, X + px, Z + px);
          gl.addColorStop(0, 'rgba(255,255,255,0.16)');
          gl.addColorStop(0.5, 'rgba(255,255,255,0)');
          ctx.fillStyle = gl;
          ctx.fillRect(X, Z, px, px);
          for (let i = 0; i < 26; i++) {
            const dark = rnd() < 0.55;
            ctx.fillStyle = dark ? 'rgba(90,70,110,0.16)' : 'rgba(255,255,255,0.4)';
            const r = 0.8 + rnd() * 1.6;
            ctx.fillRect(X + 4 + rnd() * (px - 8), Z + 4 + rnd() * (px - 8), r, r);
          }
          ctx.fillStyle = 'rgba(255,255,255,0.38)';
          ctx.fillRect(X + 3, Z + 3, px - 6, 3);
          ctx.fillRect(X + 3, Z + 3, 3, px - 6);
          ctx.fillStyle = 'rgba(80,60,100,0.16)';
          ctx.fillRect(X + 3, Z + px - 6, px - 6, 3);
          ctx.fillRect(X + px - 6, Z + 3, 3, px - 6);
          ctx.fillStyle = 'rgba(120,100,135,0.5)';
          ctx.fillRect(X, Z, px, 2);
          ctx.fillRect(X, Z, 2, px);
        }
    } else {
      // Lames de parquet en quinconce, 2 par case : teinte propre à chaque lame, veinures, nœuds rares
      const h = px / 2;
      for (let z = 0; z < d * 2; z++) {
        const off = (z % 3) * 32;
        for (let x = -1; x < w + 1; x++) {
          const X = x * px + off;
          const Z = z * h;
          ctx.fillStyle = (x + z) % 2 ? a : b;
          ctx.fillRect(X, Z, px, h);
          const v = rnd();
          ctx.fillStyle = v > 0.5 ? `rgba(255,240,225,${(v - 0.5) * 0.22})` : `rgba(60,35,20,${(0.5 - v) * 0.16})`;
          ctx.fillRect(X, Z, px, h);
          ctx.strokeStyle = 'rgba(70,40,20,0.1)';
          ctx.lineWidth = 1;
          for (let g = 0; g < 4; g++) {
            const y0 = Z + 5 + rnd() * (h - 10);
            ctx.beginPath();
            ctx.moveTo(X, y0);
            ctx.bezierCurveTo(X + px * 0.3, y0 + (rnd() - 0.5) * 6, X + px * 0.7, y0 + (rnd() - 0.5) * 6, X + px, y0 + (rnd() - 0.5) * 4);
            ctx.stroke();
          }
          if (rnd() < 0.08) {
            ctx.fillStyle = 'rgba(70,40,20,0.22)';
            ctx.beginPath();
            ctx.ellipse(X + 20 + rnd() * (px - 40), Z + h / 2, 4, 2.2, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,245,235,0.22)';
          ctx.fillRect(X + 2, Z + 2, px - 4, 1.5);
          ctx.fillStyle = 'rgba(70,40,20,0.26)';
          ctx.fillRect(X, Z, 2, h);
        }
        ctx.fillStyle = 'rgba(70,40,20,0.22)';
        ctx.fillRect(0, z * h, w * px, 2);
      }
    }
    // Ombre douce au pied des murs du fond (x = 0 et z = 0) et dans le coin
    const gx = ctx.createLinearGradient(0, 0, px * 1.3, 0);
    gx.addColorStop(0, 'rgba(60,35,60,0.3)');
    gx.addColorStop(1, 'rgba(60,35,60,0)');
    ctx.fillStyle = gx;
    ctx.fillRect(0, 0, px * 1.3, d * px);
    const gz = ctx.createLinearGradient(0, 0, 0, px * 1.3);
    gz.addColorStop(0, 'rgba(60,35,60,0.3)');
    gz.addColorStop(1, 'rgba(60,35,60,0)');
    ctx.fillStyle = gz;
    ctx.fillRect(0, 0, w * px, px * 1.3);
    // Le sol s'assombrit à peine vers les bords ouverts (la lumière vient du fond de la boutique)
    const far = ctx.createLinearGradient(0, 0, w * px, d * px);
    far.addColorStop(0, 'rgba(255,240,230,0.08)');
    far.addColorStop(1, 'rgba(60,35,70,0.08)');
    ctx.fillStyle = far;
    ctx.fillRect(0, 0, w * px, d * px);
  });
  return tex;
}

/** Papier peint rayé à petits points (répété le long du mur). */
export function wallpaper(len: number, height: number, wall: number) {
  const [bg, stripe] = WALLS[wall % WALLS.length].colors;
  return canvasTex(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = stripe;
      for (let x = 0; x < 128; x += 32) ctx.fillRect(x, 0, 13, 128);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let y = 16; y < 128; y += 32) for (let x = 22; x < 128; x += 32) ctx.fillRect(x, y, 3, 3);
    },
    [len / 0.7, height / 0.7],
  );
}

// ---------- Matière lisible vue de loin (critique H8) ----------
let marbleBold: THREE.MeshPhysicalMaterial | null = null;
/** Marbre du comptoir : veines larges et contrastées (on le voit à ~100 px), vernis brillant. */
function boldMarble() {
  if (marbleBold) return marbleBold;
  const map = canvasTex(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 512, 256);
    g.addColorStop(0, '#fffaf8');
    g.addColorStop(1, '#f3e3ec');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 9; i++) {
      const gold = i % 3 === 0;
      ctx.strokeStyle = gold ? 'rgba(205,160,80,0.75)' : 'rgba(160,120,150,0.55)';
      ctx.lineWidth = gold ? 3 + Math.random() * 2 : 2 + Math.random() * 4;
      ctx.beginPath();
      let x = -20 + Math.random() * 120;
      let y = Math.random() * 256;
      ctx.moveTo(x, y);
      for (let k = 0; k < 7; k++) {
        x += 60 + Math.random() * 50;
        y += (Math.random() - 0.5) * 90;
        ctx.quadraticCurveTo(x - 35, y + (Math.random() - 0.5) * 50, x, y);
      }
      ctx.stroke();
    }
  });
  marbleBold = new THREE.MeshPhysicalMaterial({ map, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  return marbleBold;
}

let streakTex: THREE.Texture | null = null;
/** Reflets du verre : deux bandes blanches en diagonale (le verre « vit » même vu de dessus). */
export function glassStreaks() {
  streakTex ??= canvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    const band = (x: number, w: number, a: number) => {
      ctx.save();
      ctx.translate(x, 0);
      ctx.rotate(0.6);
      const g = ctx.createLinearGradient(-w, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-w, -200, w * 2, 600);
      ctx.restore();
    };
    band(80, 26, 0.75);
    band(150, 10, 0.55);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 250);
  });
  return streakTex;
}

let shadowTex: THREE.Texture | null = null;
let roundTex: THREE.Texture | null = null;
/** Ombre douce au sol sous un meuble : rectangle aux bords fondus, ou ronde pour les petits objets (plante, présentoir). */
export function contactShadow(w: number, d: number, round = false) {
  shadowTex ??= canvasTex(128, 128, (ctx) => {
    ctx.filter = 'blur(10px)';
    ctx.fillStyle = 'rgba(55,30,60,0.38)';
    ctx.fillRect(22, 22, 84, 84);
  });
  roundTex ??= canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(55,30,60,0.42)');
    g.addColorStop(1, 'rgba(55,30,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const size = round ? 0.15 : 0.5;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w + size, d + size), new THREE.MeshBasicMaterial({ map: round ? roundTex : shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  m.renderOrder = 1;
  return m;
}

/** Enseigne « POCHE DOUCE » : panneau bois, liseré doré. */
export function makeSign() {
  const k = shopKit();
  const face = new THREE.MeshStandardMaterial({
    map: canvasTex(600, 120, (ctx) => {
      ctx.fillStyle = '#7a5a8f';
      ctx.fillRect(0, 0, 600, 120);
      ctx.strokeStyle = '#f2c24a';
      ctx.lineWidth = 7;
      ctx.strokeRect(9, 9, 582, 102);
      ctx.fillStyle = '#fff6e8';
      ctx.font = '700 60px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('POCHE DOUCE', 300, 64);
    }),
    roughness: 0.6,
  });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 0.08), [k.woodDeep, k.woodDeep, k.woodDeep, k.woodDeep, face, k.woodDeep]);
  return sign;
}

/** Comptoir : bas en bois foncé à panneaux clairs, plateau de marbre bordé d'or, caisse enregistreuse. */
export function makeCounter(cells: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const w = cells - 0.06;
  // Comptoir de 2 cases fait dans Blender (panneaux roses encadrés, plateau de marbre veiné), sinon des boîtes
  const model = cells === 2 ? frame('counter_frame') : null;
  if (model) {
    g.add(model, contactShadow(w, 0.86));
    addRegister(g, cells, k);
    return g;
  }
  const base = new THREE.Mesh(rbox(w, 0.74, 0.86, 0.04), k.woodDeep);
  base.position.y = 0.37;
  g.add(base);
  // Panneaux roses : le comptoir reste le repère coloré de la boutique
  const pink = new THREE.MeshStandardMaterial({ color: 0xe8a2b8, roughness: 0.5 });
  for (let i = 0; i < cells; i++) {
    const panel = new THREE.Mesh(rbox(0.74, 0.46, 0.03, 0.02), pink);
    panel.position.set(i - (cells - 1) / 2, 0.38, 0.44);
    const rosette = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), k.gold);
    rosette.position.set(i - (cells - 1) / 2, 0.38, 0.47);
    g.add(panel, rosette);
  }
  const top = new THREE.Mesh(rbox(w + 0.12, 0.07, 0.98, 0.03), boldMarble());
  top.position.y = 0.77;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.025, 0.02), k.gold);
  lip.position.set(0, 0.75, 0.49);
  g.add(top, lip, contactShadow(w, 0.86));
  addRegister(g, cells, k);
  return g;
}

/** Caisse enregistreuse : celle de Blender, sinon corps rose arrondi, écran, touches. */
function addRegister(g: THREE.Group, cells: number, k: ReturnType<typeof shopKit>) {
  const reg = new THREE.Group();
  const body = new THREE.Mesh(rbox(0.5, 0.26, 0.4, 0.06), new THREE.MeshStandardMaterial({ color: 0xe39ab0, roughness: 0.45 }));
  body.position.y = 0.13;
  const screen = new THREE.Mesh(rbox(0.34, 0.16, 0.06, 0.03), new THREE.MeshStandardMaterial({ color: 0x7a5a8f, roughness: 0.4 }));
  screen.position.set(0, 0.34, -0.1);
  screen.rotation.x = -0.25;
  for (let i = 0; i < 6; i++) {
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 10), i % 2 ? k.gold : new THREE.MeshStandardMaterial({ color: 0xfff6e8 }));
    key.position.set(-0.12 + (i % 3) * 0.12, 0.27, 0.04 + Math.floor(i / 3) * 0.1);
    reg.add(key);
  }
  reg.add(body, screen);
  // Caisse faite dans Blender si elle est chargée
  const model = kitPart('register');
  const till = model ?? reg;
  till.position.set(-(cells - 1) / 2, 0.81, -0.05);
  g.add(till);
}

/** Sachets de boosters : couleurs foil du paquet « Poche douce ». */
const PACK_COLORS = [0x8fd6bb, 0xffad96, 0xb9a8ff, 0xffd36b, 0x8fc1ef];
/** Sachet bombé : gonflé au milieu, sertis plats en haut et en bas (comme le paquet qu'on ouvre). */
function pillowGeo(w: number, h: number, d: number) {
  const SEG = 12;
  const g = new THREE.BoxGeometry(w, h, d, SEG, 16, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const nx = p.getX(i) / (w / 2);
    const ny = p.getY(i) / (h / 2);
    const crimp = Math.abs(ny) > 0.8;
    const k = crimp ? 0.08 : Math.sqrt(Math.max(0, 1 - nx ** 4)) * Math.sqrt(Math.max(0, 1 - (Math.abs(ny) / 0.8) ** 6));
    p.setZ(i, p.getZ(i) * Math.max(0.08, k));
    if (crimp) p.setX(i, p.getX(i) * 1.05); // le serti dépasse un peu
    // Bord du serti cranté en zigzag
    if (Math.abs(ny) > 0.999) {
      const col = Math.round(((nx + 1) / 2) * SEG);
      if (col % 2) p.setY(i, p.getY(i) - Math.sign(ny) * 0.016);
    }
  }
  g.computeVertexNormals();
  return g;
}
const packGeo = pillowGeo(0.2, 0.29, 0.075);
/** Face d'un sachet : dégradé foil, bords sertis, médaillon crème avec la mascotte, reflet en biais. */
function packArt(color: number) {
  const W = 64;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const base = new THREE.Color(color);
  const css = (k: number) => `#${base.clone().lerp(new THREE.Color(k > 0 ? 0xffffff : 0x3a2947), Math.abs(k)).getHexString()}`;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, css(0.35));
  g.addColorStop(0.55, css(0));
  g.addColorStop(1, css(-0.18));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Bords sertis (haut et bas) : stries
  for (const y0 of [0, H - 10]) {
    ctx.fillStyle = css(-0.12);
    ctx.fillRect(0, y0, W, 10);
    ctx.fillStyle = css(0.45);
    for (let x = 0; x < W; x += 4) ctx.fillRect(x, y0 + 1, 2, 8);
  }
  // Bandeau titre
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, 16, W - 16, 9);
  ctx.fillStyle = '#7a52a0';
  ctx.fillRect(14, 19, W - 28, 3);
  // Grande étoile blanche (se lit de loin), puis la mascotte (une boule crème à feuille verte)
  ctx.fillStyle = '#fff8ef';
  ctx.strokeStyle = css(-0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 26;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(W / 2 + Math.cos(a) * r, 53 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f6e2d6';
  ctx.beginPath();
  ctx.ellipse(W / 2, 56, 10, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7cc68f';
  ctx.beginPath();
  ctx.ellipse(W / 2 + 3, 44, 5, 2.6, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2947';
  ctx.fillRect(W / 2 - 5, 55, 2, 2);
  ctx.fillRect(W / 2 + 3, 55, 2, 2);
  // Reflet foil en biais
  const sh = ctx.createLinearGradient(0, 0, W, H);
  sh.addColorStop(0.3, 'rgba(255,255,255,0)');
  sh.addColorStop(0.42, 'rgba(255,255,255,0.45)');
  sh.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(0, 10, W, H - 20);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const packMats = PACK_COLORS.map((c) => {
  const side = new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.3 });
  const face = new THREE.MeshStandardMaterial({ map: packArt(c), metalness: 0.25, roughness: 0.32 });
  return [side, side, side, side, face, face];
});

/** Coffret : boîte violette à couvercle doré, médaillon et ruban. */
function coffretArt(color: string) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 72);
  g.addColorStop(0, color);
  g.addColorStop(1, '#3d2a5c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 72);
  ctx.fillStyle = '#f6c24a';
  ctx.fillRect(0, 0, 96, 10);
  ctx.fillRect(44, 0, 8, 72);
  ctx.fillStyle = '#fff8ef';
  ctx.beginPath();
  ctx.arc(48, 40, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7cc68f';
  ctx.beginPath();
  ctx.ellipse(51, 32, 5, 2.5, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(6, 14, 4, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Protège-cartes : paquet transparent coloré, fenêtre qui laisse voir les étuis. */
function etuisArt(color: string) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 48, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillRect(6, 18, 36, 44);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (let y = 24; y < 60; y += 6) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(40, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 4, 48, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Boîte de bundle : carton rose et violet, fenêtre qui montre les sachets en éventail, pastille « carte promo ». */
function bundleArt() {
  const W = 128;
  const H = 96;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f08fb0');
  g.addColorStop(1, '#7a52a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Fenêtre et sachets en éventail
  ctx.fillStyle = '#fff4fa';
  ctx.beginPath();
  ctx.roundRect(6, 20, 86, 70, 8);
  ctx.fill();
  ['#8fd6bb', '#ffad96', '#b9a8ff', '#ffd36b', '#8fc1ef'].forEach((col, i) => {
    ctx.save();
    ctx.translate(49, 100);
    ctx.rotate((i - 2) * 0.26);
    ctx.fillStyle = col;
    ctx.fillRect(-12, -74, 24, 60);
    ctx.strokeStyle = '#3a2947';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-12, -74, 24, 60);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(-12, -74, 24, 5);
    ctx.fillStyle = '#fff8ef';
    ctx.beginPath();
    ctx.arc(0, -46, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  // Reflet sur la fenêtre
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(14, 26);
  ctx.lineTo(40, 26);
  ctx.lineTo(18, 80);
  ctx.lineTo(14, 80);
  ctx.fill();
  ctx.fillStyle = '#fff8ef';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('BUNDLE', 10, 16);
  // Liseré clair : la boîte se détache du rayon
  ctx.strokeStyle = '#fff4fa';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, W - 4, H - 4);
  // Pastille dorée « carte promo »
  ctx.fillStyle = '#f6c24a';
  ctx.beginPath();
  ctx.arc(108, 46, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a52a0';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('+1', 108, 44);
  ctx.fillText('PROMO', 108, 54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Classeur : couverture de couleur, pochettes de cartes en relief, étiquette crème. */
function classeurArt(color: string) {
  const W = 64;
  const H = 88;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  // Dos plus sombre et trois anneaux argentés qui le traversent
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, 12, H);
  for (const y of [18, 44, 70]) {
    ctx.strokeStyle = '#e9edf2';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(10, y, 7, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(80,80,100,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Pochette transparente sur la couverture, avec une carte vedette dedans
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.roundRect(20, 10, 38, 56, 5);
  ctx.fill();
  ctx.fillStyle = '#fff8ef';
  ctx.beginPath();
  ctx.roundRect(25, 15, 28, 42, 3);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(28, 18, 22, 20);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f6c24a';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 3.5 : 8;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(39 + Math.cos(a) * r, 28 + Math.sin(a) * r);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(58,41,71,0.5)';
  ctx.fillRect(28, 42, 22, 3);
  ctx.fillRect(28, 48, 15, 3);
  // Étiquette crème en bas
  ctx.fillStyle = '#fff8ef';
  ctx.beginPath();
  ctx.roundRect(22, 72, 34, 9, 3);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Peluche de la mascotte : boule crème, visage brodé (devant et derrière), feuille sur la tête, deux petons. */
function plushLook(): { geo: THREE.BufferGeometry; mats: THREE.Material[][] } {
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // Grosse tête au visage brodé, petit corps assis, deux bras, deux petons, une pousse à deux feuilles ;
  // quatre couleurs pastel (sinon on croirait des œufs)
  const face = (fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, W, H);
    // Visage en u = 0,25 (devant, +z) et u = 0,75 (derrière) : il se voit des deux côtés du rayon
    for (const u of [0.25, 0.75]) {
      const x = u * W;
      ctx.fillStyle = '#fff8ef';
      ctx.beginPath();
      ctx.ellipse(x, 72, 30, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2947';
      for (const dx of [-14, 14]) {
        ctx.beginPath();
        ctx.ellipse(x + dx, 66, 6, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      for (const dx of [-12, 16]) {
        ctx.beginPath();
        ctx.arc(x + dx, 63, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ff7f9c';
      for (const dx of [-25, 25]) {
        ctx.beginPath();
        ctx.ellipse(x + dx, 78, 7, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#3a2947';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, 76, 6, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    // On redessine le canevas pour la couleur suivante : la texture garde une copie
    const img = document.createElement('canvas');
    img.width = W;
    img.height = H;
    img.getContext('2d')!.drawImage(c, 0, 0);
    t.image = img;
    return t;
  };
  const head = new THREE.SphereGeometry(0.082, 24, 16);
  head.translate(0, 0.035, 0);
  const body = new THREE.SphereGeometry(0.06, 16, 12);
  body.scale(1, 0.85, 0.9);
  body.translate(0, -0.065, 0);
  const arms = [-1, 1].map((s) => {
    const a = new THREE.SphereGeometry(0.026, 10, 8);
    a.scale(1, 1.3, 1);
    a.rotateZ(s * 0.6);
    a.translate(s * 0.062, -0.055, 0.015);
    return a;
  });
  const feet = [-1, 1].map((s) => {
    const f = new THREE.SphereGeometry(0.028, 10, 8);
    f.scale(1, 0.7, 1.3);
    f.translate(s * 0.035, -0.115, 0.03);
    return f;
  });
  const leaves = [-1, 1].map((s) => {
    const l = new THREE.SphereGeometry(0.04, 10, 8);
    l.scale(1.6, 0.4, 0.85);
    l.rotateZ(s * 0.55);
    l.translate(s * 0.036, 0.135, 0);
    return l;
  });
  const geo = mergeGeometries([head, body, ...arms, ...feet, ...leaves], true)!;
  const leafM = new THREE.MeshStandardMaterial({ color: 0x5fbf78, roughness: 0.8 });
  const feetM = new THREE.MeshStandardMaterial({ color: 0xfff1e3, roughness: 0.95 });
  const mats = ['#f7a8c0', '#9fdcc4', '#c8b6f2', '#ffc49a'].map((col) => {
    const headM = new THREE.MeshStandardMaterial({ map: face(col), roughness: 0.95 });
    const bodyM = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 });
    return [headM, bodyM, bodyM, bodyM, feetM, feetM, leafM, leafM];
  });
  return { geo, mats };
}

interface Look {
  geo: THREE.BufferGeometry;
  mats: THREE.Material[][];
  step: number;
  h: number;
  inset: number;
  tilt: number;
}
const looks = new Map<string, Look>();
/** Allure d'un produit en rayon (partagée par tous les rayons). */
function productLook(p: NonNullable<GridItem['product']>): Look {
  let l = looks.get(p);
  if (l) return l;
  const faced = (map: THREE.Texture, side: number, metal = 0.2) => {
    const sm = new THREE.MeshStandardMaterial({ color: side, roughness: 0.4, metalness: metal });
    const fm = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: metal });
    return [sm, sm, sm, sm, fm, fm];
  };
  if (p === 'bundle') {
    const side = new THREE.MeshStandardMaterial({ color: 0xc46aa6, roughness: 0.45 });
    const face = new THREE.MeshStandardMaterial({ map: bundleArt(), roughness: 0.4 });
    const top = new THREE.MeshStandardMaterial({ color: 0xf6c24a, roughness: 0.35, metalness: 0.3 });
    l = { geo: new THREE.BoxGeometry(0.34, 0.25, 0.12), mats: [[side, side, top, side, face, face]], step: 0.4, h: 0.25, inset: 0.06, tilt: 0 };
  } else if (p === 'classeur') {
    const cols = ['#5a8fd0', '#e2574c', '#6fc2a6', '#7a52a0'];
    l = { geo: new THREE.BoxGeometry(0.2, 0.26, 0.07), mats: cols.map((c) => faced(classeurArt(c), new THREE.Color(c).getHex(), 0)), step: 0.24, h: 0.26, inset: 0.04, tilt: -0.2 };
  } else if (p === 'peluche') {
    const pl = plushLook();
    l = { geo: pl.geo, mats: pl.mats, step: 0.22, h: 0.28, inset: 0.05, tilt: 0 };
  } else if (p === 'coffret') {
    const cols = ['#8a63c9', '#c96398', '#5a8fd0'];
    l = { geo: new THREE.BoxGeometry(0.3, 0.22, 0.14), mats: cols.map((c) => faced(coffretArt(c), new THREE.Color(c).getHex(), 0.1)), step: 0.36, h: 0.22, inset: 0.06, tilt: 0 };
  } else if (p === 'etuis') {
    const cols = ['#ff8fa8', '#7fc4ff', '#8fd6bb', '#ffd36b', '#b9a8ff'];
    l = { geo: new THREE.BoxGeometry(0.1, 0.15, 0.025), mats: cols.map((c) => faced(etuisArt(c), new THREE.Color(c).getHex(), 0)), step: 0.14, h: 0.15, inset: 0.05, tilt: -0.08 };
  } else {
    l = { geo: packGeo, mats: packMats, step: 0.23, h: 0.29, inset: 0.04, tilt: -0.12 };
  }
  looks.set(p, l);
  return l;
}

/** Carte exposée : sa face si on l'a, sinon un carton crème ; cadre doré fin. */
function cardMesh(tex: THREE.Texture | null, w: number) {
  const k = shopKit();
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.4), tex ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshStandardMaterial({ color: 0xf3eef6 }));
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, w * 1.4 + 0.03, 0.012), k.gold);
  frame.position.z = -0.008;
  g.add(frame, face);
  return g;
}

/** Meuble fait dans Blender : ses matières de rôle prennent le bois veiné, l'or et le marbre du jeu. */
function frame(name: string) {
  const o = kitPart(name);
  if (!o) return null;
  const k = shopKit();
  const byRole: Record<string, THREE.Material> = { bois_clair: k.woodLight, bois_fonce: k.woodDeep, or: k.gold, marbre: k.marble };
  return paint(o, (m) => {
    const role = (m.material as THREE.Material).name;
    return role === 'marbre_veine' ? boldMarble() : (byRole[role] ?? null);
  });
}

export interface CraftOut {
  /** Sachets (pour suivre la réserve) */
  packs: THREE.Mesh[];
  /** Ce qui tourne sur lui-même (carte du présentoir) */
  spinners: THREE.Object3D[];
  /** Feuillages qui ondulent */
  sway?: THREE.Object3D[];
}

/** Un meuble habillé, centré sur son emprise (posé sur y = 0). */
export function craftItem(it: Pick<GridItem, 'kind' | 'x' | 'z' | 'rot'> & { cards?: number[]; product?: GridItem['product']; goods?: string[] }, cardFace: (n: number) => THREE.Texture | null, out: CraftOut) {
  const k = shopKit();
  const g = new THREE.Group();
  const cells = footprint(it);
  const minX = Math.min(...cells.map((c) => c.x));
  const minZ = Math.min(...cells.map((c) => c.z));
  const sx = Math.max(...cells.map((c) => c.x)) - minX + 1;
  const sz = Math.max(...cells.map((c) => c.z)) - minZ + 1;
  g.position.set(minX + sx / 2, 0, minZ + sz / 2);
  const along = sx >= sz; // grand côté suivant x
  const L = Math.max(sx, sz) - 0.1; // longueur utile
  const D = 0.84; // profondeur
  // On construit le long de x, puis on tourne si le meuble suit z
  const body = new THREE.Group();
  if (!along) body.rotation.y = Math.PI / 2;
  g.add(body);
  // Ombre douce au sol : le meuble est posé, pas collé
  if (it.kind !== 'shelf') g.add(contactShadow(sx - 0.1, sz - 0.1, it.kind === 'plante' || it.kind === 'stand'));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  const cards = it.cards ?? [];
  switch (it.kind) {
    case 'rayon': {
      // Gondole double face : la structure faite dans Blender (montants cintrés, fronton, rails dorés), sinon des boîtes
      const model = frame('rayon_frame');
      if (model) body.add(model);
      else {
        add(rbox(L, 0.16, D, 0.04), k.woodDeep, 0, 0.08, 0);
        add(new THREE.BoxGeometry(L - 0.06, 0.9, 0.06), k.woodLight, 0, 0.6, 0);
        for (const x of [-L / 2 + 0.04, L / 2 - 0.04]) add(rbox(0.07, 1.12, D, 0.02), k.woodDeep, x, 0.56, 0);
        add(rbox(L, 0.06, D + 0.04, 0.02), k.woodDeep, 0, 1.13, 0);
      }
      // Chaque produit a son allure : sachets, coffrets (grosses boîtes), protège-cartes (petits paquets)
      const look = productLook(it.product ?? 'booster');
      const perShelf = Math.max(2, Math.round(L / look.step));
      for (const y of [0.42, 0.78]) {
        for (const side of [-1, 1]) {
          if (!model) add(new THREE.BoxGeometry(L - 0.14, 0.035, D / 2 - 0.06), k.woodLight, 0, y, side * (D / 4));
          for (let i = 0; i < perShelf; i++) {
            const t = (i + 0.5) / perShelf - 0.5;
            const p = add(look.geo, look.mats[(i + (y > 0.5 ? 2 : 0) + (side > 0 ? 1 : 0) + it.x + it.z) % look.mats.length], t * (L - 0.2), y + 0.02 + look.h / 2, side * (D / 4 + look.inset));
            p.rotation.x = side * look.tilt;
            out.packs.push(p);
          }
        }
      }
      break;
    }
    case 'cabinet': {
      // Meuble bas fait dans Blender (panneaux en relief, moulures dorées) ; le verre et les cartes restent du jeu
      const model = frame('cabinet_frame');
      if (model) {
        const posts = model.getObjectByName('cab_posts');
        if (posts) posts.removeFromParent(); // le cadre doré du verre les a déjà
        body.add(model);
      } else {
        add(rbox(L, 0.62, D, 0.04), k.woodDeep, 0, 0.31, 0);
        for (const side of [-1, 1]) for (const x of [-L / 4, L / 4]) add(rbox(L / 2 - 0.12, 0.36, 0.03, 0.02), k.woodLight, x, 0.32, side * (D / 2));
      }
      const cage = glassBox(L - 0.04, 0.38, D - 0.04);
      cage.position.y = 0.62;
      body.add(cage);
      // Reflets sur le dessus et la face avant du verre
      const streak = new THREE.MeshBasicMaterial({ map: glassStreaks(), transparent: true, depthWrite: false, opacity: 0.85 });
      const topGlass = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.06, D - 0.06), streak);
      topGlass.rotation.x = -Math.PI / 2;
      topGlass.position.y = 1.005;
      topGlass.renderOrder = 6;
      body.add(topGlass);
      for (const side of [-1, 1]) {
        const front = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.06, 0.36), streak);
        front.position.set(0, 0.81, side * (D / 2 - 0.015));
        if (side < 0) front.rotation.y = Math.PI;
        front.renderOrder = 6;
        body.add(front);
      }
      // Dessus vitré (vue de dessus : on voit les cartes), cerclé de bois
      if (!model) {
        for (const z of [-D / 2, D / 2]) add(new THREE.BoxGeometry(L + 0.04, 0.05, 0.06), k.woodDeep, 0, 1.02, z);
        for (const x of [-L / 2, L / 2]) add(new THREE.BoxGeometry(0.06, 0.05, D + 0.04), k.woodDeep, x, 1.02, 0);
      }
      for (let i = 0; i < 4; i++) {
        const c = cardMesh(cards[i] ? cardFace(cards[i]) : null, 0.3);
        c.position.set(((i + 0.5) / 4 - 0.5) * (L - 0.25), 0.8, 0.05);
        c.rotation.x = -1.15; // presque à plat : lisibles d'en haut
        body.add(c);
      }
      // Petite lampe dans la vitrine : les cartes brillent
      add(new THREE.BoxGeometry(L - 0.2, 0.02, 0.04), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), 0, 0.99, -D / 2 + 0.05);
      break;
    }
    case 'stand': {
      // Colonne cannelée en marbre, bagues et plateau dorés (Blender), sinon des cylindres
      const model = frame('stand_frame');
      if (model) body.add(model);
      else {
        add(rbox(0.62, 0.1, 0.62, 0.03), k.woodDeep, 0, 0.05, 0);
        add(new THREE.CylinderGeometry(0.17, 0.2, 0.66, 16), k.marble, 0, 0.43, 0);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          add(new THREE.CylinderGeometry(0.008, 0.008, 0.6, 4), k.gold, Math.cos(a) * 0.185, 0.43, Math.sin(a) * 0.185);
        }
        add(new THREE.CylinderGeometry(0.28, 0.22, 0.07, 24), k.gold, 0, 0.8, 0);
      }
      const spin = new THREE.Group();
      const c = cardMesh(cards[0] ? cardFace(cards[0]) : null, 0.42);
      c.position.y = 1.18;
      spin.add(c);
      body.add(spin);
      out.spinners.push(spin);
      break;
    }
    case 'shelf': {
      // Banc bas + planche murale à lèvre dorée et équerres, 3 cartes encadrées au mur
      const onX0 = it.x === 0;
      const wall = new THREE.Group();
      wall.rotation.y = onX0 ? Math.PI / 2 : 0;
      g.remove(body);
      g.add(wall);
      const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        wall.add(m);
        return m;
      };
      // Banc à portes et planche à équerres (Blender), sinon des boîtes
      const model = frame('shelf_frame');
      if (model) wall.add(model);
      else {
        put(rbox(0.9, 0.42, 0.6, 0.04), k.woodDeep, 0, 0.21, -0.12);
        put(rbox(0.86, 0.04, 0.38, 0.02), k.woodLight, 0, 0.44, -0.12);
        put(rbox(0.92, 0.06, 0.26, 0.02), k.woodDeep, 0, 1.22, -0.33);
        put(new THREE.BoxGeometry(0.9, 0.02, 0.02), k.gold, 0, 1.25, -0.2);
        for (const x of [-0.36, 0.36]) put(new THREE.BoxGeometry(0.04, 0.2, 0.2), k.woodDeep, x, 1.1, -0.38);
      }
      for (let i = 0; i < 3; i++) {
        const c = cardMesh(cards[i] ? cardFace(cards[i]) : null, 0.24);
        c.position.set((i - 1) * 0.29, 1.47, -0.4);
        wall.add(c);
      }
      break;
    }
    case 'trophy': {
      // Vitrine aux trésors : socle en bois foncé à moulure dorée, cloche de verre, trois objets sur des gradins
      add(rbox(0.72, 0.5, 0.72, 0.04), k.woodDeep, 0, 0.25, 0);
      add(new THREE.BoxGeometry(0.74, 0.03, 0.74), k.gold, 0, 0.51, 0);
      add(rbox(0.66, 0.04, 0.66, 0.02), k.woodLight, 0, 0.54, 0);
      // Gradin du fond (l'objet du fond est un peu plus haut)
      add(rbox(0.3, 0.08, 0.2, 0.02), k.woodLight, 0, 0.6, -0.16);
      const glass = glassBox(0.66, 0.56, 0.66);
      glass.position.y = 0.56;
      body.add(glass);
      add(rbox(0.7, 0.05, 0.7, 0.02), k.woodDeep, 0, 1.14, 0);
      const spots: [number, number, number][] = [
        [0, 0.64, -0.16],
        [-0.17, 0.56, 0.12],
        [0.17, 0.56, 0.12],
      ];
      (it.goods ?? []).forEach((id, i) => {
        const d = id ? goodieById(id) : undefined;
        if (!d || !spots[i]) return;
        const m = goodieModel(d, cardFace);
        m.position.set(...spots[i]);
        m.scale.setScalar(1.3);
        body.add(m);
      });
      break;
    }
    case 'plante': {
      // Plante faite dans Blender (deux sortes, selon la case), sinon pot + boules de feuilles
      const model = kitPart((it.x + it.z) % 2 ? 'plant_b' : 'plant_a');
      if (model) {
        model.rotation.y = (it.x * 1.7 + it.z) % (Math.PI * 2);
        body.add(model);
        model.traverse((o) => {
          if (/leaves|flowers|stems/.test(o.name)) out.sway?.push(o);
        });
        break;
      }
      const pot = new THREE.MeshStandardMaterial({ color: 0xd98c6a, roughness: 0.8 });
      add(new THREE.CylinderGeometry(0.22, 0.16, 0.34, 16), pot, 0, 0.17, 0);
      add(new THREE.TorusGeometry(0.22, 0.03, 8, 20), pot, 0, 0.34, 0).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 16), new THREE.MeshStandardMaterial({ color: 0x6b4a3a }), 0, 0.33, 0);
      const leaf = new THREE.MeshStandardMaterial({ color: 0x5fb36a, roughness: 0.6 });
      const leafDark = new THREE.MeshStandardMaterial({ color: 0x3f9457, roughness: 0.6 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + it.x;
        const l = add(new THREE.SphereGeometry(0.16, 12, 8), i % 2 ? leaf : leafDark, Math.cos(a) * 0.13, 0.62 + (i % 3) * 0.1, Math.sin(a) * 0.13);
        l.scale.set(0.7, 1.5, 0.45);
        l.rotation.set(Math.sin(a) * 0.5, -a, Math.cos(a) * 0.5);
      }
      add(new THREE.SphereGeometry(0.15, 12, 8), leaf, 0, 0.88, 0).scale.set(0.8, 1.2, 0.8);
      break;
    }
  }
  return g;
}
