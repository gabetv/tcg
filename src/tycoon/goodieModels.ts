// Modèles 3D des objets de collection (environ 0,25 de haut, posés sur y = 0) : figurines des créatures
// sur socle, boîtes de boosters scellées, pin's, porte-clés, mug, dé doré, tapis roulé et carte géante.
import * as THREE from 'three';
import type { GoodieDef } from '../game/goodies';

const std = (color: number, roughness = 0.55, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const goldM = () => std(0xf6c24a, 0.3, 0.6);

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Petite créature chibi : corps rond, yeux, et l'attribut de son élément (flamme, vague, feuille, couronne). */
function figurine(d: GoodieDef) {
  const g = new THREE.Group();
  const gold = d.element === 'or';
  const body = gold ? goldM() : std(d.color, 0.45);
  // Socle rond, liseré doré
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.035, 24), std(0x3a2947, 0.4), 0, 0.0175, 0));
  const rim = mesh(new THREE.TorusGeometry(0.115, 0.008, 6, 24), goldM(), 0, 0.035, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  const b = mesh(new THREE.SphereGeometry(0.08, 20, 14), body, 0, 0.115, 0);
  b.scale.set(1, 0.95, 0.9);
  g.add(b);
  // Pieds
  for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), body, s * 0.04, 0.045, 0.03));
  // Yeux et joues
  const eye = std(0x3a2947, 0.3);
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(0.013, 8, 6), eye, s * 0.03, 0.13, 0.068);
    e.scale.set(1, 1.3, 0.6);
    g.add(e);
    g.add(mesh(new THREE.SphereGeometry(0.004, 6, 4), std(0xffffff, 0.2), s * 0.03 + 0.004, 0.137, 0.075));
    const ch = mesh(new THREE.SphereGeometry(0.012, 8, 6), std(0xff9fb0, 0.6), s * 0.05, 0.11, 0.06);
    ch.scale.set(1.3, 0.7, 0.4);
    g.add(ch);
  }
  // Attribut de l'élément
  if (d.element === 'braise') {
    const flame = mesh(new THREE.ConeGeometry(0.035, 0.09, 12), std(0xffb347, 0.4), 0, 0.23, 0);
    g.add(flame, mesh(new THREE.ConeGeometry(0.02, 0.05, 10), std(0xfff1a8, 0.3), 0, 0.215, 0.012));
  } else if (d.element === 'maree') {
    const curl = mesh(new THREE.TorusGeometry(0.03, 0.012, 8, 16, Math.PI * 1.4), std(0xbfe4ff, 0.3), 0, 0.2, 0);
    curl.rotation.z = -0.5;
    g.add(curl);
    // Nageoires
    for (const s of [-1, 1]) {
      const f = mesh(new THREE.SphereGeometry(0.03, 10, 8), body, s * 0.08, 0.1, -0.01);
      f.scale.set(0.5, 0.9, 1.2);
      g.add(f);
    }
  } else if (d.element === 'feuille') {
    const leaf = mesh(new THREE.SphereGeometry(0.035, 10, 8), std(0x4fae66, 0.6), 0.02, 0.205, 0);
    leaf.scale.set(1.6, 0.35, 0.8);
    leaf.rotation.z = -0.5;
    g.add(leaf);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.025, 10, 8), body, s * 0.045, 0.19, 0);
      ear.scale.set(0.6, 1.4, 0.6);
      ear.rotation.z = -s * 0.35;
      g.add(ear);
    }
  } else if (gold) {
    const crown = mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.04, 5, 1, true), std(0xffe27a, 0.2, 0.8), 0, 0.205, 0);
    (crown.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    g.add(crown, mesh(new THREE.SphereGeometry(0.01, 8, 6), std(0xff6fa0, 0.2), 0, 0.2, 0.038));
    const leaf = mesh(new THREE.SphereGeometry(0.03, 10, 8), goldM(), 0.04, 0.215, 0);
    leaf.scale.set(1.5, 0.35, 0.8);
    g.add(leaf);
  }
  return g;
}

/** Boîte de boosters scellée : carton à la couleur de l'élément, fenêtre de sachets, film brillant. */
function box(d: GoodieDef) {
  const face = canvas(128, 96, (ctx) => {
    const gr = ctx.createLinearGradient(0, 0, 128, 96);
    if (d.element === 'holo') ['#ff9fb0', '#ffd36b', '#8fd6bb', '#8fc1ef', '#b9a8ff'].forEach((c, i) => gr.addColorStop(i / 4, c));
    else {
      gr.addColorStop(0, css(new THREE.Color(d.color).lerp(new THREE.Color(0xffffff), 0.3).getHex()));
      gr.addColorStop(1, css(new THREE.Color(d.color).lerp(new THREE.Color(0x3a2947), 0.35).getHex()));
    }
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = '#fff8ef';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('BOOSTER BOX', 8, 16);
    ctx.font = '9px system-ui, sans-serif';
    ctx.fillText(d.element === 'or' ? 'PREMIÈRE ÉDITION' : '36 boosters', 8, 28);
    // Rangée de sachets vus d'en haut
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = ['#8fd6bb', '#ffad96', '#b9a8ff', '#ffd36b', '#8fc1ef', '#ff9fb0'][i];
      ctx.fillRect(10 + i * 18, 40, 14, 44);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(10 + i * 18, 40, 14, 4);
    }
    ctx.strokeStyle = '#fff8ef';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 92);
  });
  const side = d.element === 'or' ? goldM() : std(d.color, 0.45);
  const faceM = new THREE.MeshStandardMaterial({ map: face, roughness: 0.25, metalness: d.element === 'holo' || d.element === 'or' ? 0.35 : 0.05 });
  const top = std(0xfff8ef, 0.3);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.14), [side, side, top, side, faceM, faceM]);
  m.position.y = 0.085;
  const g = new THREE.Group();
  g.add(m);
  // Sceau doré « scellé » sur le dessus
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.006, 16), goldM(), 0.06, 0.173, 0.03));
  return g;
}

function misc(d: GoodieDef, cardFace: (n: number) => THREE.Texture | null) {
  const g = new THREE.Group();
  switch (d.kind) {
    case 'pin': {
      // Gros pin's rond sur un petit chevalet
      const face = canvas(64, 64, (ctx) => {
        ctx.fillStyle = '#f29bb4';
        ctx.beginPath();
        ctx.arc(32, 32, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff8ef';
        ctx.beginPath();
        ctx.arc(32, 34, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7cc68f';
        ctx.beginPath();
        ctx.ellipse(37, 18, 8, 4, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a2947';
        ctx.fillRect(25, 32, 4, 4);
        ctx.fillRect(35, 32, 4, 4);
      });
      // Cylindre : côté, dessus (l'image), dessous
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.015, 28), [goldM(), new THREE.MeshStandardMaterial({ map: face, roughness: 0.3 }), goldM()]);
      disc.position.set(0, 0.1, 0);
      disc.rotation.x = Math.PI / 2 - 0.25;
      g.add(disc, mesh(new THREE.BoxGeometry(0.02, 0.12, 0.02), std(0x8a6a4a), 0, 0.05, -0.03));
      break;
    }
    case 'keychain': {
      const ring = mesh(new THREE.TorusGeometry(0.035, 0.007, 8, 20), std(0xc9ccd2, 0.25, 0.8), 0, 0.2, 0);
      const ball = mesh(new THREE.SphereGeometry(0.06, 16, 12), std(0xf6e2d6, 0.7), 0, 0.1, 0);
      const leaf = mesh(new THREE.SphereGeometry(0.025, 10, 8), std(0x7cc68f, 0.6), 0.02, 0.165, 0);
      leaf.scale.set(1.6, 0.4, 0.8);
      g.add(ring, ball, leaf, mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6), std(0xc9ccd2, 0.25, 0.8), 0, 0.165, 0));
      for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.009, 6, 4), std(0x3a2947), s * 0.02, 0.11, 0.055));
      break;
    }
    case 'mug': {
      const mug = std(0xfaf6f0, 0.35);
      const band = std(d.color, 0.4);
      g.add(mesh(new THREE.CylinderGeometry(0.07, 0.065, 0.15, 24), mug, 0, 0.075, 0), mesh(new THREE.CylinderGeometry(0.0705, 0.0705, 0.05, 24, 1, true), band, 0, 0.09, 0));
      const h = mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 16, Math.PI), mug, 0.07, 0.08, 0);
      h.rotation.z = -Math.PI / 2;
      g.add(h, mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.005, 20), std(0x6b4a3a, 0.2), 0, 0.14, 0));
      break;
    }
    case 'dice': {
      const d20 = mesh(new THREE.IcosahedronGeometry(0.085, 0), std(0xf6c24a, 0.25, 0.75), 0, 0.09, 0);
      d20.rotation.set(0.3, 0.4, 0);
      g.add(d20, mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.02, 20), std(0x7a52a0, 0.6), 0, 0.01, 0));
      break;
    }
    case 'playmat': {
      // Tapis roulé, lien doré, l'image dépasse au bout
      const art = cardFace(d.card ?? 59);
      const roll = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.26, 20), art ? new THREE.MeshStandardMaterial({ map: art, roughness: 0.6 }) : std(d.color, 0.6), 0, 0.05, 0);
      roll.rotation.z = Math.PI / 2;
      g.add(roll);
      for (const x of [-0.07, 0.07]) {
        const tie = mesh(new THREE.TorusGeometry(0.047, 0.006, 6, 20), goldM(), x, 0.05, 0);
        tie.rotation.y = Math.PI / 2;
        g.add(tie);
      }
      break;
    }
    case 'jumbo': {
      // Carte géante dans un cadre doré, sur un chevalet
      const art = cardFace(d.card ?? 58);
      const card = mesh(new THREE.PlaneGeometry(0.17, 0.24), art ? new THREE.MeshBasicMaterial({ map: art }) : std(0xf3eef6), 0, 0.15, 0.006);
      const frame = mesh(new THREE.BoxGeometry(0.19, 0.26, 0.01), goldM(), 0, 0.15, 0);
      const g2 = new THREE.Group();
      g2.add(frame, card);
      g2.rotation.x = -0.18;
      g.add(g2, mesh(new THREE.BoxGeometry(0.02, 0.2, 0.02), std(0x8a6a4a), 0, 0.1, -0.05));
      break;
    }
  }
  return g;
}

/** Le modèle d'un objet de collection. */
export function goodieModel(d: GoodieDef, cardFace: (n: number) => THREE.Texture | null): THREE.Group {
  if (d.kind === 'figurine') return figurine(d);
  if (d.kind === 'box') return box(d);
  return misc(d, cardFace);
}
