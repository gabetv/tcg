// Déchets jetés par les clients : il faut les reconnaître au premier coup d'œil. Sachet de booster
// déchiré, boule de papier froissé ou gobelet renversé, posés sur une tache au sol, et une bulle 🧹
// qui flotte au-dessus (c'est elle qu'on touche pour envoyer son personnage ramasser).
import * as THREE from 'three';
import { canvasTex } from '../scene/shopKit';

let wrapperTex: THREE.Texture | null = null;
/** Sachet de booster ouvert : dégradé brillant, étoile, haut déchiré en dents de scie (transparent). */
function wrapper() {
  wrapperTex ??= canvasTex(96, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 96, 128);
    g.addColorStop(0, '#b693f0');
    g.addColorStop(0.5, '#ffc2e0');
    g.addColorStop(1, '#7fc4ff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(4, 124);
    ctx.lineTo(92, 124);
    ctx.lineTo(92, 26);
    // Bord déchiré
    for (let x = 92, i = 0; x > 4; x -= 8, i++) ctx.lineTo(x - 4, i % 2 ? 14 : 26 + ((i * 5) % 7));
    ctx.lineTo(4, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6b4f7a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 9 : 20;
      ctx.lineTo(48 + Math.cos(a) * r, 76 + Math.sin(a) * r);
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(12, 30, 6, 86);
  });
  return wrapperTex;
}

let stainTex: THREE.Texture | null = null;
/** Tache grise au sol (le carreau a l'air sale). */
function stain() {
  stainTex ??= canvasTex(128, 128, (ctx) => {
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = 'rgba(110,85,70,0.4)';
    ctx.beginPath();
    ctx.ellipse(64, 64, 46, 34, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(110,85,70,0.35)';
    for (const [x, y, r] of [
      [22, 40, 8],
      [104, 86, 6],
      [96, 30, 5],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  return stainTex;
}

const bubbles = new Map<string, THREE.SpriteMaterial>();
/** Bulle blanche cerclée de couleur avec un emoji, pointe vers le bas (à toucher). Échelle conseillée 0.66 × 0.76. */
export function bubbleMat(emoji: string, ring = '#f08a3c') {
  const k = emoji + ring;
  let m = bubbles.get(k);
  if (m) return m;
  m = new THREE.SpriteMaterial({
    map: canvasTex(128, 148, (ctx) => {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = ring;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(64, 60, 52, 0, Math.PI * 2);
      ctx.moveTo(48, 106);
      ctx.lineTo(64, 140);
      ctx.lineTo(80, 106);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(46, 98, 36, 12);
      ctx.font = '66px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emoji, 64, 64);
    }),
    depthTest: false,
    transparent: true,
  });
  bubbles.set(k, m);
  return m;
}

const paperMat = new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.9, flatShading: true });
const cupMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
const cupBand = new THREE.MeshStandardMaterial({ color: 0xf59ab8, roughness: 0.5 });
const lidMat = new THREE.MeshStandardMaterial({ color: 0x8a63c9, roughness: 0.45 });

/** Boule de papier froissé : sommets bousculés, facettes visibles. */
function paperBall(seed: number) {
  const geo = new THREE.IcosahedronGeometry(0.085, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Tirage selon la position (les sommets partagés par plusieurs faces bougent ensemble : pas de trou)
    const h = Math.sin(p.getX(i) * 127.1 + p.getY(i) * 311.7 + p.getZ(i) * 74.7 + seed * 7.3) * 43758.5453;
    const k = 0.75 + (h - Math.floor(h)) * 0.45;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, paperMat);
  m.position.y = 0.07;
  return m;
}

/** Un déchet complet (centré sur sa case) ; `userData.icon` = la bulle à toucher. */
export function makeLitter(seed: number) {
  const g = new THREE.Group();
  const kind = Math.abs(seed) % 3;
  const st = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), new THREE.MeshBasicMaterial({ map: stain(), transparent: true, depthWrite: false }));
  st.rotation.set(-Math.PI / 2, 0, seed);
  st.position.y = 0.013;
  st.renderOrder = 1;
  g.add(st);
  // Les déchets un peu plus gros que nature : on les voit en vue d'ensemble
  const body = new THREE.Group();
  body.scale.setScalar(1.6);
  g.add(body);
  const jitter = (n: number) => ((((seed * 9301 + n * 49297) % 233280) / 233280) - 0.5) * 0.16;
  if (kind === 0) {
    // Sachet de booster vide et déchiré, un peu plié, à côté d'un papier froissé
    const geo = new THREE.PlaneGeometry(0.24, 0.32, 4, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 18) * 0.012 + Math.abs(p.getY(i)) * 0.08);
    geo.computeVertexNormals();
    const w = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: wrapper(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.35 }),
    );
    w.rotation.set(-Math.PI / 2, 0, seed * 0.7);
    w.position.set(jitter(1), 0.03, jitter(2));
    const b = paperBall(seed);
    b.position.x += 0.17;
    b.position.z += 0.08;
    body.add(w, b);
  } else if (kind === 1) {
    // Deux boules de papier froissé
    const a = paperBall(seed);
    a.position.set(jitter(3), 0.07, jitter(4));
    const b = paperBall(seed + 5);
    b.scale.setScalar(0.75);
    b.position.set(0.16, 0.055, 0.1);
    body.add(a, b);
  } else {
    // Gobelet couché, couvercle violet, une flaque de café
    const cup = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.045, 0.17, 16), cupMat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0605, 0.0565, 0.05, 16), cupBand);
    band.position.y = -0.005;
    band.scale.setScalar(1.03);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.068, 0.02, 16), lidMat);
    lid.position.y = 0.09;
    cup.add(shell, band, lid);
    cup.rotation.set(0, seed, Math.PI / 2);
    cup.position.set(jitter(5), 0.062, jitter(6));
    const spill = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), new THREE.MeshStandardMaterial({ color: 0x9a6a48, roughness: 0.15, transparent: true, opacity: 0.75 }));
    spill.rotation.x = -Math.PI / 2;
    spill.scale.set(1.3, 0.8, 1);
    spill.position.set(0.12, 0.015, 0.05);
    body.add(spill, cup);
  }
  const s = new THREE.Sprite(bubbleMat('🧹'));
  s.position.y = 0.95;
  s.scale.set(0.66, 0.76, 1);
  s.renderOrder = 8;
  g.add(s);
  g.userData.icon = s;
  return g;
}
