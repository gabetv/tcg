import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG, RARITIES } from '../config';
import { createCardMaterial, srgbVec, type CardUniforms } from '../card/holoMaterial';
import { cardByNum } from '../game/catalog';
import { FURNITURE, SPOTS, type FurnitureKind, type ShopLayout } from '../game/economy';
import type { MiniFace } from './Binder';
import { glassBox, rbox, shopKit } from './shopKit';

/** Positions des emplacements dans la pièce (repère local de la pièce). */
export const SPOT_POS: Record<string, THREE.Vector3> = {
  w1: new THREE.Vector3(-7.6, 0.45, -1.38),
  w2: new THREE.Vector3(-6.1, 0.45, -1.38),
  w3: new THREE.Vector3(-2.2, 0.55, -1.38),
  w4: new THREE.Vector3(6.1, 0.45, -1.38),
  w5: new THREE.Vector3(7.6, 0.45, -1.38),
  f1: new THREE.Vector3(-7.6, -2.2, -0.75),
  f2: new THREE.Vector3(-6.1, -2.2, -0.75),
  f3: new THREE.Vector3(6.1, -2.2, -0.75),
  f4: new THREE.Vector3(7.6, -2.2, -0.75),
};

const CARD_RATIO = 1.4; // hauteur / largeur

interface Slot {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  uniforms: CardUniforms;
  empty: THREE.Mesh;
}

interface Piece {
  kind: FurnitureKind;
  group: THREE.Group;
  slots: Slot[];
  spinner?: THREE.Object3D;
}

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Contour pointillé « + » d'un emplacement libre (visible en mode Aménager). */
function ghostTexture(label: string) {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 240, 26);
    ctx.fill();
    ctx.setLineDash([16, 12]);
    ctx.strokeStyle = 'rgba(77,60,82,0.7)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = 'rgba(77,60,82,0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 110px Fredoka, sans-serif';
    ctx.fillText('+', 128, 112);
    ctx.font = '600 26px Fredoka, sans-serif';
    ctx.fillText(label, 128, 196);
  });
}

const emptyTex = canvasTex(128, 180, (ctx) => {
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(77,60,82,0.45)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(5, 5, 118, 170, 12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(77,60,82,0.4)';
  ctx.font = '700 60px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+', 64, 90);
});

/**
 * Les meubles du joueur : étagères au mur, présentoirs et meubles vitrés au sol,
 * avec les cartes exposées en miniature holo.
 */
export class ShopFurniture extends THREE.Group {
  private readonly pieces = new Map<string, Piece>();
  private readonly ghosts = new Map<string, THREE.Mesh>();
  private editing = false;

  constructor() {
    super();
    for (const sp of SPOTS) {
      const p = SPOT_POS[sp.id];
      const wall = sp.place === 'wall';
      const g = new THREE.Mesh(
        new THREE.PlaneGeometry(wall ? 1.25 : 1.1, wall ? 0.85 : 1.5),
        new THREE.MeshBasicMaterial({ map: ghostTexture(wall ? 'Mur' : 'Sol'), transparent: true, depthWrite: false }),
      );
      g.position.set(p.x, wall ? p.y + 0.4 : p.y + 0.8, p.z + (wall ? 0.05 : 0.2));
      g.userData.station = `spot:${sp.id}`;
      g.renderOrder = 5;
      g.visible = false;
      this.ghosts.set(sp.id, g);
      this.add(g);
    }
  }

  /** Objets touchables (emplacements visibles et meubles). */
  pickables(): THREE.Object3D[] {
    return [...[...this.ghosts.values()].filter((g) => g.visible), ...[...this.pieces.values()].map((p) => p.group)];
  }

  setEditing(on: boolean) {
    this.editing = on;
    for (const [id, g] of this.ghosts) g.visible = on && !this.pieces.has(id);
  }

  /** Reconstruit les meubles qui ont changé et met les cartes exposées à jour. */
  setLayout(layout: ShopLayout, miniFace: (num: number) => MiniFace) {
    for (const [spot, piece] of this.pieces) {
      if (layout.pieces[spot] !== piece.kind) {
        piece.group.removeFromParent();
        piece.slots.forEach((s) => s.mesh.material.dispose());
        this.pieces.delete(spot);
      }
    }
    for (const [spot, kind] of Object.entries(layout.pieces)) {
      if (!this.pieces.has(spot)) this.build(spot, kind, true);
      const piece = this.pieces.get(spot)!;
      piece.slots.forEach((s, i) => {
        const num = layout.shown[`${spot}:${i}`];
        s.mesh.visible = num !== undefined;
        s.empty.visible = num === undefined;
        if (num === undefined) return;
        const mf = miniFace(num);
        const r = RARITIES[cardByNum(num).rarity];
        const u = s.uniforms;
        u.uFace.value = mf.face;
        u.uMask.value = mf.mask;
        u.uArt.value = mf.face;
        u.uGlare.value = CONFIG.glare ? r.glare : 0;
        u.uHoloFrame.value = CONFIG.holo ? r.holoFrame : 0;
        u.uHoloArt.value = CONFIG.holo ? r.holoArt : 0;
        u.uFoil.value = CONFIG.holo ? r.foil : 0;
        u.uSparkle.value = CONFIG.sparkles ? r.sparkle * 0.7 : 0;
        u.uSat.value = r.sat;
        u.uMetal.value = CONFIG.holo ? r.metal : 0;
        u.uMetalTint.value.copy(srgbVec(r.metalTint));
        u.uPaper.value = r.paper;
      });
    }
    this.setEditing(this.editing);
  }

  private cardSlot(w: number): Slot {
    const geo = new THREE.PlaneGeometry(w, w * CARD_RATIO);
    const { material, uniforms } = createCardMaterial(new THREE.Texture(), new THREE.Texture());
    const mesh = new THREE.Mesh(geo, material);
    const empty = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: emptyTex, transparent: true, depthWrite: false }));
    empty.visible = false;
    return { mesh, uniforms, empty };
  }

  private build(spot: string, kind: FurnitureKind, animate: boolean) {
    const g = new THREE.Group();
    const p = SPOT_POS[spot];
    g.position.copy(p);
    g.userData.station = `spot:${spot}`;
    const slots: Slot[] = [];
    let spinner: THREE.Object3D | undefined;
    const n = FURNITURE[kind].slots;

    if (kind === 'shelf') {
      const k = shopKit();
      const plank = new THREE.Mesh(rbox(1.38, 0.07, 0.32, 0.03), k.woodDeep);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.02, 0.02), k.gold);
      lip.position.set(0, 0.03, 0.165);
      for (const x of [-0.55, 0.55]) {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(0.26, 0);
        shape.quadraticCurveTo(0.05, -0.05, 0, -0.24);
        shape.lineTo(0, 0);
        const br = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }), k.woodDeep);
        br.rotation.y = -Math.PI / 2;
        br.position.set(x + 0.02, -0.035, -0.14);
        g.add(br);
      }
      g.add(plank, lip);
      for (let i = 0; i < n; i++) {
        const s = this.cardSlot(0.36);
        for (const m of [s.mesh, s.empty]) {
          m.position.set((i - 1) * 0.42, 0.03 + 0.25, 0.02);
          m.rotation.x = -0.12;
          g.add(m);
        }
        slots.push(s);
      }
    } else if (kind === 'stand') {
      const k = shopKit();
      const plinth = new THREE.Mesh(rbox(0.6, 0.1, 0.6, 0.03), k.woodDeep);
      plinth.position.y = 0.05;
      // Colonne cannelée : un cylindre à facettes + des cannelures dorées
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.72, 16), k.marble);
      ped.position.y = 0.46;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.66, 4), k.gold);
        flute.position.set(Math.cos(a) * 0.195, 0.46, Math.sin(a) * 0.195);
        g.add(flute);
      }
      const ringLow = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 32), k.gold);
      ringLow.rotation.x = Math.PI / 2;
      ringLow.position.y = 0.11;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.07, 32), k.gold);
      top.position.y = 0.86;
      g.add(plinth, ringLow);
      // Cône de lumière du projecteur
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.5, 1.6, 32, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
      );
      beam.position.y = 1.6;
      g.add(ped, top, beam);
      spinner = new THREE.Group();
      spinner.position.y = 1.28;
      const s = this.cardSlot(0.44);
      spinner.add(s.mesh, s.empty);
      g.add(spinner);
      slots.push(s);
    } else {
      const k = shopKit();
      const base = new THREE.Mesh(rbox(1.32, 0.8, 0.55, 0.04), k.woodDeep);
      base.position.y = 0.4;
      for (const x of [-0.33, 0.33]) {
        const panel = new THREE.Mesh(rbox(0.56, 0.5, 0.03, 0.02), k.woodLight);
        panel.position.set(x, 0.4, 0.28);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), k.gold);
        knob.position.set(x + (x < 0 ? 0.2 : -0.2), 0.4, 0.31);
        g.add(panel, knob);
      }
      const cage = glassBox(1.3, 0.62, 0.53);
      cage.position.y = 0.8;
      const lid = new THREE.Mesh(rbox(1.4, 0.07, 0.62, 0.03), k.woodDeep);
      lid.position.y = 1.455;
      g.add(base, cage, lid);
      for (let i = 0; i < n; i++) {
        const s = this.cardSlot(0.27);
        for (const m of [s.mesh, s.empty]) {
          m.position.set((i - 1.5) * 0.31, 1.1, 0.02);
          g.add(m);
        }
        slots.push(s);
      }
    }
    this.add(g);
    this.pieces.set(spot, { kind, group: g, slots, spinner });
    if (animate) gsap.fromTo(g.scale, { x: 0.3, y: 0.3, z: 0.3 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(2)' });
  }

  update(dt: number, time: number, tiltX: number, tiltY: number) {
    for (const piece of this.pieces.values()) {
      if (piece.spinner) piece.spinner.rotation.y += dt * 0.9;
      for (const s of piece.slots) {
        if (!s.mesh.visible) continue;
        s.uniforms.uTilt.value.set(tiltX + (piece.spinner ? Math.sin(piece.spinner.rotation.y) * 0.8 : 0), tiltY);
        s.uniforms.uTime.value = time;
      }
    }
  }
}
