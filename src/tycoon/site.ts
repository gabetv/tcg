// Le chantier d'agrandissement : planches au sol, rubalise, plots, briques, escabeau, et une pancarte
// qui montre l'avancée des travaux. Il occupe les cases que la boutique va gagner.
import * as THREE from 'three';
import type { Cell } from './grid';

const std = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

/** Planches de chantier, posées dans la longueur (64 px par case). */
function plankTexture(w: number, d: number, alongX: boolean) {
  const PX = 64;
  const c = document.createElement('canvas');
  c.width = w * PX;
  c.height = d * PX;
  const g = c.getContext('2d')!;
  const tones = ['#d9b27c', '#cfa56d', '#e2bd88', '#c99c63'];
  const rows = (alongX ? d : w) * 4;
  const len = (alongX ? w : d) * PX;
  for (let r = 0; r < rows; r++) {
    let u = -Math.random() * PX * 1.5;
    while (u < len) {
      const l = PX * (1.2 + Math.random() * 1.4);
      g.fillStyle = tones[Math.floor(Math.random() * tones.length)];
      const [x, y, ww, hh] = alongX ? [u, r * 16, l, 16] : [r * 16, u, 16, l];
      g.fillRect(x, y, ww, hh);
      g.fillStyle = 'rgba(90,60,30,0.35)';
      if (alongX) (g.fillRect(x, y + 15, ww, 1), g.fillRect(x + ww - 1, y, 1, hh));
      else (g.fillRect(x + 15, y, 1, hh), g.fillRect(x, y + hh - 1, ww, 1));
      // Deux clous en bout de planche
      g.fillStyle = 'rgba(60,50,45,0.5)';
      const [nx, ny] = alongX ? [x + ww - 5, y + 4] : [x + 4, y + hh - 5];
      g.fillRect(nx, ny, 2, 2);
      g.fillRect(alongX ? nx : nx + 7, alongX ? ny + 7 : ny, 2, 2);
      u += l;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Bandes rouges et blanches en biais (rubalise, plots). */
function stripes(repeat: number) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#e2574c';
  for (let x = -16; x < 64; x += 32) {
    g.beginPath();
    g.moveTo(x, 16);
    g.lineTo(x + 16, 0);
    g.lineTo(x + 32, 0);
    g.lineTo(x + 16, 16);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(repeat, 1);
  return t;
}

export interface Site {
  group: THREE.Group;
  /** Ce qu'on touche pour ouvrir la fiche des travaux */
  pickables: THREE.Object3D[];
  /** La pancarte (plus grande en vue d'ensemble) */
  sign: THREE.Sprite;
  /** Centre du chantier */
  center: { x: number; z: number };
  /** Met à jour la pancarte : avancée (0..1) et temps restant */
  label(p: number, left: string): void;
  /** Le chemin de l'ouvrier : une ligne le long de la rubalise, côté chantier */
  lane: { a: THREE.Vector3; b: THREE.Vector3 };
  /** Les cases du chantier, pour les faire briller à la fin */
  cells: Cell[];
}

export function makeSite(cells: Cell[]): Site {
  const x0 = Math.min(...cells.map((c) => c.x));
  const x1 = Math.max(...cells.map((c) => c.x)) + 1;
  const z0 = Math.min(...cells.map((c) => c.z));
  const z1 = Math.max(...cells.map((c) => c.z)) + 1;
  // La boutique gagne des rangées (z) ou des colonnes (x) : la rubalise suit le bord intérieur
  const alongX = z0 > 0;
  const L = alongX ? x1 - x0 : z1 - z0;
  /** u : le long du bord ; row : distance au bord (0,5 = contre la rubalise, 1,5 = au fond) */
  const at = (u: number, row: number, y = 0) => (alongX ? new THREE.Vector3(x0 + u, y, z0 + row) : new THREE.Vector3(x0 + row, y, z0 + u));
  const group = new THREE.Group();
  const pickables: THREE.Object3D[] = [];

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(x1 - x0, z1 - z0),
    new THREE.MeshStandardMaterial({
      map: plankTexture(x1 - x0, z1 - z0, alongX),
      roughness: 0.85,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((x0 + x1) / 2, 0.018, (z0 + z1) / 2);
  floor.receiveShadow = true;
  group.add(floor);
  pickables.push(floor);

  // Rubalise : poteaux tous les mètres, une barre rayée et une bande qui pend un peu
  const postMat = new THREE.MeshStandardMaterial({
    map: stripes(1),
    roughness: 0.6,
  });
  const postGeo = new THREE.CylinderGeometry(0.035, 0.045, 0.72, 8);
  const footGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.05, 10);
  const footMat = std(0x3c3a40);
  for (let u = 0.15; u <= L - 0.1; u += 1) {
    const p = at(u, 0.08, 0.36);
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.copy(p);
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(p.x, 0.025, p.z);
    group.add(post, foot);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(alongX ? L - 0.2 : 0.04, 0.07, alongX ? 0.04 : L - 0.2), new THREE.MeshStandardMaterial({ map: stripes(L * 2), roughness: 0.6 }));
  rail.position.copy(at(L / 2, 0.08, 0.62));
  group.add(rail);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(alongX ? L - 0.2 : 0.015, 0.05, alongX ? 0.015 : L - 0.2), new THREE.MeshStandardMaterial({ map: stripes(L * 3), roughness: 0.6 }));
  tape.position.copy(at(L / 2, 0.08, 0.36));
  group.add(tape);

  // Plots orange aux deux bouts
  const coneMat = std(0xf08a3c, 0.55);
  const coneBand = std(0xffffff, 0.5);
  for (const u of [0.55, L - 0.55]) {
    const cone = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 14), coneMat);
    body.position.y = 0.25;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.07, 14), coneBand);
    band.position.y = 0.26;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.34), coneMat);
    base.position.y = 0.02;
    cone.add(body, band, base);
    cone.position.copy(at(u, 0.5));
    group.add(cone);
  }

  // Palette de briques
  const pallet = new THREE.Group();
  const wood = std(0xb98a55);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 0.7), wood);
  deck.position.y = 0.05;
  pallet.add(deck);
  const brickGeo = new THREE.BoxGeometry(0.22, 0.1, 0.11);
  const brickMats = [std(0xc8664a), std(0xb9573e), std(0xd57658)];
  let n = 0;
  for (let y = 0; y < 3; y++)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 5; j++) {
        if (y === 2 && j > 2 && i > 0) continue; // il en manque : on est en train de s'en servir
        const b = new THREE.Mesh(brickGeo, brickMats[n++ % 3]);
        b.position.set(-0.24 + i * 0.24, 0.155 + y * 0.105, -0.26 + j * 0.13);
        pallet.add(b);
      }
  pallet.position.copy(at(L * 0.28, 1.4));
  pallet.rotation.y = alongX ? 0 : Math.PI / 2;
  group.add(pallet);

  // Seau de peinture et caisse à outils
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 14), std(0x6fc2a6, 0.5));
  bucket.position.copy(at(L * 0.5 - 0.3, 1.45, 0.13));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.02, 14), std(0xf4f0ea, 0.5));
  lid.position.copy(at(L * 0.5 - 0.3, 1.45, 0.27));
  const tools = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.2), std(0xe2574c, 0.5));
  tools.position.copy(at(L * 0.5 + 0.2, 1.5, 0.09));
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.04), std(0x3c3a40));
  handle.position.copy(at(L * 0.5 + 0.2, 1.5, 0.22));
  if (!alongX) ((tools.rotation.y = Math.PI / 2), (handle.rotation.y = Math.PI / 2));
  group.add(bucket, lid, tools, handle);

  // Escabeau
  const ladder = new THREE.Group();
  const alu = std(0xc9ccd2, 0.4);
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    for (const x of [-0.17, 0.17]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.2, 0.035), alu);
      rail.position.set(x, 0.6, 0);
      leg.add(rail);
    }
    if (s > 0)
      for (let i = 0; i < 4; i++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.07), alu);
        rung.position.set(0, 0.25 + i * 0.25, 0.02);
        leg.add(rung);
      }
    leg.rotation.x = s * 0.2;
    leg.position.z = s * 0.12;
    ladder.add(leg);
  }
  ladder.position.copy(at(L * 0.72, 1.4));
  ladder.rotation.y = alongX ? 0 : Math.PI / 2;
  group.add(ladder);

  // Tas de sable
  if (L > 7) {
    const sand = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 16), std(0xe8cf98, 0.95));
    sand.position.copy(at(L * 0.88, 1.35, 0.16));
    sand.scale.z = 0.8;
    group.add(sand);
  }

  // Pancarte : 🚧 Travaux, avancée et temps restant
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 136;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sign.renderOrder = 9;
  sign.scale.set(2.3, 2.3 * (136 / 384), 1);
  sign.position.copy(at(L / 2, 1, 2.3));
  group.add(sign);
  pickables.push(sign);
  let last = '';
  const label = (p: number, left: string) => {
    const key = `${Math.floor(p * 100)}|${left}`;
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, 384, 136);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath();
    g.roundRect(8, 12, 368, 118, 26);
    g.fill();
    g.fillStyle = '#fffaf0';
    g.strokeStyle = '#f08a3c';
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(6, 6, 368, 116, 26);
    g.fill();
    g.stroke();
    g.fillStyle = '#3a2947';
    g.font = 'bold 38px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(`🚧 Travaux ${Math.floor(p * 100)} %`, 26, 42);
    g.font = '28px system-ui, sans-serif';
    g.fillStyle = '#5d4a6b';
    g.fillText(left, 26, 80);
    // Barre d'avancée
    g.fillStyle = '#efe3d3';
    g.beginPath();
    g.roundRect(26, 98, 332, 12, 6);
    g.fill();
    g.fillStyle = '#f08a3c';
    g.beginPath();
    g.roundRect(26, 98, Math.max(12, 332 * p), 12, 6);
    g.fill();
    tex.needsUpdate = true;
  };
  label(0, '');

  return {
    group,
    pickables,
    sign,
    center: { x: (x0 + x1) / 2, z: (z0 + z1) / 2 },
    label,
    lane: { a: at(1, 0.5), b: at(L - 1.2, 0.5) },
    cells,
  };
}
