import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG, RARITIES } from '../config';
import { createCardMaterial, srgbVec, type CardUniforms } from '../card/holoMaterial';
import { cardByNum } from '../game/catalog';
import { Collection, PER_PAGE, pageCount } from '../game/collection';

export const SLOT_W = 0.78;
export const SLOT_H = 1.092; // 5:7
const GAP = 0.12;
const PAGE_W = 3 * SLOT_W + 2 * GAP + 0.34;
const PAGE_H = 3 * SLOT_H + 2 * GAP + 0.5;

export interface MiniFace {
  face: THREE.Texture;
  mask: THREE.Texture;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function srgbTexture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Couverture en cuir surpiqué. */
function coverTexture() {
  const [c, ctx] = canvas(512, 640);
  ctx.fillStyle = '#5d4870';
  ctx.fillRect(0, 0, 512, 640);
  // grain du cuir
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 640, 2, 2);
  }
  ctx.setLineDash([10, 7]);
  ctx.strokeStyle = 'rgba(255,225,190,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(14, 14, 484, 612, 18);
  ctx.stroke();
  return srgbTexture(c);
}

/** Papier de la page, avec le compteur « n/9 » en bas. */
function pageTexture(label: string, complete: boolean) {
  const [c, ctx] = canvas(512, 680);
  const g = ctx.createLinearGradient(0, 0, 0, 680);
  g.addColorStop(0, '#fbf6f1');
  g.addColorStop(1, '#f1e9e4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 680);
  // trous des anneaux, côté reliure
  ctx.fillStyle = '#d9cfd6';
  for (const y of [120, 340, 560]) {
    ctx.beginPath();
    ctx.arc(18, y, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = complete ? '#c98a12' : 'rgba(77,60,82,0.55)';
  ctx.font = '600 22px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 256, 662);
  return srgbTexture(c);
}

function silhouetteTexture(num: number) {
  const [c, ctx] = canvas(192, 269);
  ctx.fillStyle = 'rgba(205,195,212,0.45)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 180, 257, 16);
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = 'rgba(140,125,150,0.6)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = 'rgba(77,60,82,0.5)';
  ctx.font = '600 44px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num).padStart(3, '0'), 96, 134);
  return srgbTexture(c);
}

/** Pochette plastique : reflet qui glisse avec l'inclinaison, bords et ouverture plus brillants. */
function sleeveMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTilt: { value: new THREE.Vector2() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uTilt;
      varying vec2 vUv;
      void main() {
        float d = dot(vUv - 0.5, normalize(vec2(1.0, 1.4))) - (uTilt.x * 0.6 - uTilt.y * 0.5);
        float band = exp(-d * d * 40.0) * 0.28 + exp(-pow(d + 0.25, 2.0) * 140.0) * 0.16;
        float edge = (1.0 - smoothstep(0.0, 0.035, vUv.x)) + (1.0 - smoothstep(0.0, 0.035, 1.0 - vUv.x))
                   + (1.0 - smoothstep(0.0, 0.025, vUv.y));
        float lip = exp(-pow((vUv.y - 0.93) * 60.0, 2.0)); // ouverture de la pochette
        gl_FragColor = vec4(vec3(band + edge * 0.1 + lip * 0.12), 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Une page : pivote sur la reliure (bord gauche). */
class Sheet extends THREE.Group {
  readonly content = new THREE.Group();
  private readonly paper: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly slots: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  readonly cards: { mesh: THREE.Mesh; uniforms: CardUniforms }[] = [];
  readonly sleeves: THREE.ShaderMaterial[] = [];
  readonly sleeveMeshes: THREE.Mesh[] = [];
  readonly gold: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    super();
    this.position.x = -PAGE_W / 2;
    this.content.position.x = PAGE_W / 2;
    this.add(this.content);
    this.paper = new THREE.Mesh(
      new THREE.PlaneGeometry(PAGE_W, PAGE_H),
      new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }),
    );
    this.paper.position.z = -0.01;
    this.content.add(this.paper);

    // Liseré doré des pages complètes
    this.gold = new THREE.Mesh(
      new THREE.PlaneGeometry(PAGE_W - 0.06, PAGE_H - 0.06),
      new THREE.MeshBasicMaterial({ map: goldFrameTexture(), transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.gold.position.z = 0.001;
    this.content.add(this.gold);

    const geo = new THREE.PlaneGeometry(SLOT_W, SLOT_H);
    for (let i = 0; i < PER_PAGE; i++) {
      const p = slotLocal(i);
      const slot = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true }));
      slot.position.copy(p);
      const { material, uniforms } = createCardMaterial(new THREE.Texture(), new THREE.Texture());
      const card = new THREE.Mesh(geo, material);
      card.position.copy(p).setZ(0.01);
      const sleeveMat = sleeveMaterial();
      const sleeve = new THREE.Mesh(new THREE.PlaneGeometry(SLOT_W + 0.06, SLOT_H + 0.05), sleeveMat);
      sleeve.position.copy(p).setZ(0.03);
      sleeve.renderOrder = 3;
      this.slots.push(slot);
      this.cards.push({ mesh: card, uniforms });
      this.sleeves.push(sleeveMat);
      this.sleeveMeshes.push(sleeve);
      this.content.add(slot, card, sleeve);
    }
  }

  setPaper(label: string, complete: boolean) {
    this.paper.material.map?.dispose();
    this.paper.material.map = pageTexture(label, complete);
    this.paper.material.needsUpdate = true;
    this.gold.visible = complete;
  }
}

function slotLocal(i: number) {
  const col = i % 3;
  const row = Math.floor(i / 3);
  return new THREE.Vector3((col - 1) * (SLOT_W + GAP), (1 - row) * (SLOT_H + GAP) + 0.08, 0);
}

function goldFrameTexture() {
  const [c, ctx] = canvas(512, 680);
  const g = ctx.createLinearGradient(0, 0, 512, 680);
  g.addColorStop(0, '#ffe08a');
  g.addColorStop(0.5, '#d49b1c');
  g.addColorStop(1, '#ffe7a3');
  ctx.strokeStyle = g;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 664, 16);
  ctx.stroke();
  return srgbTexture(c);
}

/**
 * Classeur : couverture en cuir, anneaux, une page à la fois (format téléphone),
 * pochettes plastique, cartes rangées avec leur holo, pages qui tournent sur la reliure.
 */
export class Binder extends THREE.Group {
  page = 0;
  readonly pages: number;
  private sheet: Sheet;
  private spare: Sheet;
  private hidden = new Set<number>();
  private readonly silhouettes = new Map<number, THREE.Texture>();
  turning = false;

  constructor(
    private collection: Collection,
    private miniFace: (num: number) => MiniFace,
  ) {
    super();
    this.pages = pageCount(collection.size);

    const cover = new THREE.Mesh(
      new THREE.PlaneGeometry(PAGE_W + 0.32, PAGE_H + 0.3),
      new THREE.MeshStandardMaterial({ map: coverTexture(), roughness: 0.75, metalness: 0.05 }),
    );
    cover.position.set(0.04, 0, -0.06);
    this.add(cover);

    const ringMat = new THREE.MeshStandardMaterial({ color: 0xd8d0de, metalness: 0.85, roughness: 0.25 });
    for (const y of [-1.25, 0, 1.25]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 10, 28), ringMat);
      ring.position.set(-PAGE_W / 2 + 0.06, y, 0.02);
      ring.rotation.y = Math.PI / 2;
      this.add(ring);
    }

    this.sheet = new Sheet();
    this.spare = new Sheet();
    this.spare.visible = false;
    this.add(this.sheet, this.spare);
  }

  /** Position monde d'une pochette de la page affichée. */
  slotWorld(i: number) {
    this.sheet.content.updateMatrixWorld(true);
    return this.sheet.content.localToWorld(slotLocal(i).setZ(0.02));
  }

  /** Affiche une page sans animation. `hide` : cartes possédées mais encore en vol. */
  showPage(p: number, hide: number[] = []) {
    this.page = THREE.MathUtils.clamp(p, 0, this.pages - 1);
    this.hidden = new Set(hide);
    this.fill(this.sheet, this.page);
  }

  reveal(num: number) {
    this.hidden.delete(num);
    this.fill(this.sheet, this.page);
  }

  refresh() {
    this.fill(this.sheet, this.page);
  }

  pageOwned(p: number) {
    let n = 0;
    for (let i = 0; i < PER_PAGE; i++) {
      const num = p * PER_PAGE + i + 1;
      if (num <= this.collection.size && this.collection.count(num) > 0) n++;
    }
    return n;
  }

  pageSize(p: number) {
    return Math.min(PER_PAGE, this.collection.size - p * PER_PAGE);
  }

  private fill(sheet: Sheet, p: number) {
    const owned = this.pageOwned(p);
    const size = this.pageSize(p);
    sheet.setPaper(`Page ${p + 1} · ${owned}/${size}`, owned === size);
    for (let i = 0; i < PER_PAGE; i++) {
      const num = p * PER_PAGE + i + 1;
      const exists = num <= this.collection.size;
      const slot = sheet.slots[i];
      const card = sheet.cards[i];
      slot.visible = exists;
      sheet.sleeveMeshes[i].visible = exists;
      const has = exists && this.collection.count(num) > 0 && !this.hidden.has(num);
      card.mesh.visible = has;
      if (exists) {
        slot.material.map = this.silhouette(num);
        slot.material.needsUpdate = true;
      }
      if (has) {
        const mf = this.miniFace(num);
        const r = RARITIES[cardByNum(num).rarity];
        const u = card.uniforms;
        u.uFace.value = mf.face;
        u.uMask.value = mf.mask;
        u.uArt.value = mf.face;
        u.uParallax.value = 0;
        u.uGlare.value = CONFIG.glare ? r.glare : 0;
        u.uHoloFrame.value = CONFIG.holo ? r.holoFrame : 0;
        u.uHoloArt.value = CONFIG.holo ? r.holoArt : 0;
        u.uFoil.value = CONFIG.holo ? r.foil : 0;
        u.uSparkle.value = CONFIG.sparkles ? r.sparkle * 0.6 : 0;
        u.uSat.value = r.sat;
        u.uMetal.value = CONFIG.holo ? r.metal : 0;
        u.uMetalTint.value.copy(srgbVec(r.metalTint));
        u.uPaper.value = r.paper;
      }
    }
  }

  /** Tourne d'une page. dir = +1 suivante, -1 précédente. */
  turn(dir: number): Promise<boolean> {
    return this.turnTo(this.page + dir);
  }

  /** Tourne jusqu'à une page (une seule animation, dans le bon sens). Les cartes cachées le restent. */
  turnTo(target: number): Promise<boolean> {
    if (this.turning || target === this.page || target < 0 || target >= this.pages) return Promise.resolve(false);
    const dir = Math.sign(target - this.page);
    this.turning = true;
    const leaving = this.sheet;
    const arriving = this.spare;
    this.fill(arriving, target);
    arriving.visible = true;
    return new Promise((done) => {
      const finish = () => {
        leaving.visible = false;
        leaving.rotation.y = 0;
        leaving.position.z = 0;
        arriving.rotation.y = 0;
        arriving.position.z = 0;
        this.sheet = arriving;
        this.spare = leaving;
        this.page = target;
        this.turning = false;
        done(true);
      };
      if (dir > 0) {
        // La page actuelle se soulève et passe par-dessus la reliure ; la suivante est dessous
        arriving.position.z = -0.005;
        leaving.position.z = 0.005;
        const tl = gsap.timeline({ onComplete: finish });
        tl.to(leaving.rotation, { y: -Math.PI * 0.98, duration: 0.5, ease: 'power2.inOut' });
        tl.to(leaving.position, { z: 0.35, duration: 0.25, ease: 'sine.out', yoyo: true, repeat: 1 }, 0);
      } else {
        // La page précédente revient de la gauche et recouvre l'actuelle
        arriving.rotation.y = -Math.PI * 0.98;
        arriving.position.z = 0.005;
        leaving.position.z = -0.005;
        const tl = gsap.timeline({ onComplete: finish });
        tl.to(arriving.rotation, { y: 0, duration: 0.5, ease: 'power2.inOut' });
        tl.to(arriving.position, { z: 0.35, duration: 0.25, ease: 'sine.out', yoyo: true, repeat: 1 }, 0);
      }
    });
  }

  /** Vague de lumière sur les 9 cartes, liseré doré : la page vient d'être complétée. */
  celebratePage() {
    this.sheet.cards.forEach((c, i) => {
      gsap.fromTo(c.mesh.scale, { x: 1, y: 1 }, { x: 1.12, y: 1.12, duration: 0.18, delay: i * 0.07, yoyo: true, repeat: 1, ease: 'sine.out' });
      gsap.fromTo(c.uniforms.uGlare, { value: 1.6 }, { value: c.uniforms.uGlare.value, duration: 0.6, delay: i * 0.07 });
    });
    gsap.fromTo(this.sheet.gold.material, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.5 });
  }

  update(tiltX: number, tiltY: number, time: number) {
    for (const s of [this.sheet, this.spare]) {
      if (!s.visible) continue;
      for (const c of s.cards) {
        c.uniforms.uTilt.value.set(tiltX, tiltY);
        c.uniforms.uTime.value = time;
      }
      for (const m of s.sleeves) m.uniforms.uTilt.value.set(tiltX, tiltY);
    }
  }

  private silhouette(num: number) {
    let t = this.silhouettes.get(num);
    if (!t) {
      t = silhouetteTexture(num);
      this.silhouettes.set(num, t);
    }
    return t;
  }
}
