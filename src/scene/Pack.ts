import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG } from '../config';

export const PACK_W = 2.7;
export const PACK_H = 3.9;
const DEPTH = 0.24; // bombé du coussin
const CRIMP = 0.2; // hauteur des soudures dentelées
export const TEAR_Y = PACK_H / 2 - CRIMP - 0.12;
const SEGMENTS = 24;
const TW = 1024;
const TH = Math.round((TW * PACK_H) / PACK_W);

const ss = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Bombé du coussin : nul sur les bords et dans les soudures. */
function bulge(x: number, y: number) {
  const sx = Math.sqrt(Math.max(0, 1 - Math.abs((2 * x) / PACK_W) ** 4));
  const top = PACK_H / 2 - CRIMP;
  const bot = -PACK_H / 2 + CRIMP;
  if (y > top || y < bot) return 0;
  return DEPTH * sx * ss(clamp01((top - y) / 0.45)) * ss(clamp01((y - bot) / 0.45));
}

/** Morceau de coussin entre x0..x1 et y0..y1 (coordonnées du paquet). side = 1 face avant, -1 dos. */
function piece(x0: number, x1: number, y0: number, y1: number, side: 1 | -1) {
  // Le dos est construit comme une face avant miroir, puis retourné : ses faces regardent bien vers l'arrière.
  const a = side === 1 ? x0 : -x1;
  const b = side === 1 ? x1 : -x0;
  const segX = Math.max(2, Math.round(((b - a) / PACK_W) * 48));
  const segY = Math.max(2, Math.round(((y1 - y0) / PACK_H) * 70));
  const g = new THREE.PlaneGeometry(b - a, y1 - y0, segX, segY);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (a + b) / 2;
    const y = pos.getY(i) + (y0 + y1) / 2;
    pos.setXYZ(i, x, y, bulge(x, y));
    uv.setXY(i, (x + PACK_W / 2) / PACK_W, (y + PACK_H / 2) / PACK_H);
  }
  if (side === -1) g.rotateY(Math.PI);
  g.computeVertexNormals();
  return g;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

const crimpPx = (CRIMP / PACK_H) * TH;
const tearPx = (1 - (TEAR_Y + PACK_H / 2) / PACK_H) * TH;

function drawWrapper(front: boolean, art: HTMLImageElement | null) {
  const [c, ctx] = canvas(TW, TH);
  const g = ctx.createLinearGradient(0, 0, TW, TH);
  // Couleurs plus franches que le reste de l'interface : le foil a besoin de matière à refléter
  g.addColorStop(0, front ? '#7ccbad' : '#ffb19d');
  g.addColorStop(0.55, front ? '#a6b6ec' : '#cdb7ee');
  g.addColorStop(1, front ? '#ff9c84' : '#8fd3b8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TW, TH);
  // motif d'étoiles
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  for (let y = 30; y < TH; y += 70)
    for (let x = (y / 70) % 2 ? 30 : 65; x < TW; x += 70) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (front) {
    // Fenêtre ronde avec la créature
    const cx = TW / 2;
    const cy = TH * 0.53;
    const r = 330;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    if (art) {
      const s = Math.max((2 * r) / art.width, (2 * r) / art.height);
      ctx.drawImage(art, cx - (art.width * s) / 2, cy - (art.height * s) / 2 - 20, art.width * s, art.height * s);
    } else {
      ctx.fillStyle = '#e7e0ea';
      ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
    ctx.restore();
    // Logo : encre foncée, contour blanc épais et ombre portée — il reste lisible sous la lueur
    const ly = tearPx + 140;
    ctx.font = '700 118px Fredoka, sans-serif';
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.shadowColor = 'rgba(46,30,60,0.45)';
    ctx.shadowOffsetY = 10;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 30;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText('POCHE DOUCE', cx, ly);
    ctx.restore();
    ctx.fillStyle = '#3a2947';
    ctx.fillText('POCHE DOUCE', cx, ly);
    // Pastille du bas
    ctx.fillStyle = 'rgba(77,60,82,0.88)';
    ctx.beginPath();
    ctx.roundRect(cx - 250, TH - crimpPx - 170, 500, 84, 42);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '600 44px Fredoka, sans-serif';
    ctx.fillText('BOOSTER · 5 CARTES', cx, TH - crimpPx - 127);
    // Ligne de déchirure pointillée + encoche
    ctx.setLineDash([18, 14]);
    ctx.strokeStyle = 'rgba(77,60,82,0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(40, tearPx);
    ctx.lineTo(TW - 20, tearPx);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = 'rgba(77,60,82,0.8)';
    ctx.font = '700 70px Fredoka, sans-serif';
    ctx.fillText('POCHE DOUCE', TW / 2, TH * 0.42);
    ctx.font = '400 42px Fredoka, sans-serif';
    ctx.fillText('5 cartes à collectionner', TW / 2, TH * 0.5);
    ctx.fillText('60 créatures à trouver', TW / 2, TH * 0.55);
  }

  // Volume peint : bords du coussin assombris, bosse éclairée en haut à gauche
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  for (const [x0, x1] of [[0, TW * 0.22], [TW, TW * 0.78]]) {
    const e = ctx.createLinearGradient(x0, 0, x1, 0);
    e.addColorStop(0, 'rgba(70,45,95,0.55)');
    e.addColorStop(1, 'rgba(70,45,95,0)');
    ctx.fillStyle = e;
    ctx.fillRect(0, 0, TW, TH);
  }
  for (const [y0, y1] of [[crimpPx, crimpPx + TH * 0.1], [TH - crimpPx, TH - crimpPx - TH * 0.12]]) {
    const e = ctx.createLinearGradient(0, y0, 0, y1);
    e.addColorStop(0, 'rgba(70,45,95,0.45)');
    e.addColorStop(1, 'rgba(70,45,95,0)');
    ctx.fillStyle = e;
    ctx.fillRect(0, 0, TW, TH);
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const hl = ctx.createRadialGradient(TW * 0.3, TH * 0.3, 10, TW * 0.3, TH * 0.3, TW * 0.75);
  hl.addColorStop(0, 'rgba(255,255,255,0.28)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(0, 0, TW, TH);
  ctx.restore();

  // Soudures dentelées haut et bas, argentées et striées
  for (const y0 of [0, TH - crimpPx]) {
    const sg = ctx.createLinearGradient(0, y0, 0, y0 + crimpPx);
    sg.addColorStop(0, '#f1edf5');
    sg.addColorStop(1, '#d4ccdc');
    ctx.fillStyle = sg;
    ctx.fillRect(0, y0, TW, crimpPx);
    ctx.fillStyle = 'rgba(120,100,135,0.25)';
    for (let x = 0; x < TW; x += 12) ctx.fillRect(x, y0, 5, crimpPx);
  }
  // Dents : on découpe des triangles sur les bords extérieurs
  ctx.globalCompositeOperation = 'destination-out';
  const tooth = 28;
  for (let x = 0; x < TW; x += tooth) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + tooth, 0);
    ctx.lineTo(x + tooth / 2, 18);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, TH);
    ctx.lineTo(x + tooth, TH);
    ctx.lineTo(x + tooth / 2, TH - 18);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Relief : plis froissés partout, stries verticales dans les soudures. */
function drawBump() {
  const w = 512;
  const h = Math.round((w * PACK_H) / PACK_W);
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  ctx.filter = 'blur(1.2px)';
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath();
    let x = Math.random() * w;
    let y = Math.random() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      x += (Math.random() - 0.5) * 160;
      y += (Math.random() - 0.5) * 160;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.filter = 'none';
  const cp = (CRIMP / PACK_H) * h;
  for (const y0 of [0, h - cp])
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = (x / 6) % 2 ? '#a8a8a8' : '#585858';
      ctx.fillRect(x, y0, 3, cp);
    }
  return new THREE.CanvasTexture(c);
}

function zigzagTexture() {
  const [c, ctx] = canvas(512, 32);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, 16);
  for (let x = 0; x <= 512; x += 8) ctx.lineTo(x, 6 + Math.random() * 6);
  for (let x = 512; x >= 0; x -= 8) ctx.lineTo(x, 20 + Math.random() * 6);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Halo qui monte de l'ouverture : demi-ellipse, nul sous la ligne de déchirure. */
function glowTexture() {
  const [c, ctx] = canvas(256, 256);
  // Ellipse douce centrée bas, puis fondu vers 0 sur les 25 % du bas : aucun bord net
  ctx.save();
  ctx.translate(128, 190);
  ctx.scale(1, 0.75);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 125);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-128, -256, 256, 512);
  ctx.restore();
  ctx.globalCompositeOperation = 'destination-in';
  const m = ctx.createLinearGradient(0, 256, 0, 180);
  m.addColorStop(0, 'rgba(0,0,0,0)');
  m.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = m;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** Trait de lumière le long de la déchirure : fin, très intense au centre. */
function slitTexture() {
  const [c, ctx] = canvas(8, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.5, 'rgba(255,255,255,1)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 64);
  return new THREE.CanvasTexture(c);
}

function foilMaterial(map: THREE.Texture, bump: THREE.Texture) {
  const foil = CONFIG.packFoil;
  return new THREE.MeshPhysicalMaterial({
    map,
    bumpMap: bump,
    bumpScale: 1.2,
    alphaTest: 0.5,
    metalness: foil ? 0.15 : 0,
    roughness: foil ? 0.35 : 0.6,
    iridescence: foil ? 0.45 : 0,
    iridescenceIOR: 1.6,
    iridescenceThicknessRange: [180, 520],
    clearcoat: foil ? 0.4 : 0,
    clearcoatRoughness: 0.2,
  });
}

/** Reflet foil par-dessus la face avant : bande arc-en-ciel et éclats qui glissent avec l'inclinaison. */
function sheenMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTilt: { value: new THREE.Vector2() }, uTime: { value: 0 }, uStrength: { value: CONFIG.packFoil ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uTilt; uniform float uTime; uniform float uStrength;
      varying vec2 vUv;
      vec3 hsv2rgb(vec3 c) {
        vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
        vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
        return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
      }
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        float d = dot(vUv - 0.5, normalize(vec2(1.0, 1.6)));
        float c = uTilt.x * 0.5 - uTilt.y * 0.4 + sin(uTime * 0.4) * 0.03;
        float band = exp(-pow((d - c) * 5.0, 2.0)) + 0.5 * exp(-pow((d - c + 0.3) * 13.0, 2.0));
        vec3 rainbow = hsv2rgb(vec3(fract(d * 1.6 + uTilt.x * 0.6 + uTilt.y * 0.4), 0.45, 1.0));
        vec2 g = vUv * vec2(90.0, 130.0);
        float n = hash(floor(g));
        float dot2 = 1.0 - smoothstep(0.05, 0.4, length(fract(g) - 0.5)); // éclat rond, pas carré
        // Peu d'éclats, et seulement ceux qui « attrapent » la lumière à cet angle : sinon on lit de la poussière
        float glint = step(0.99, n) * dot2 * pow(max(0.0, sin(n * 80.0 + uTilt.x * 12.0 + uTilt.y * 9.0)), 24.0);
        vec3 col = rainbow * band * 0.32 + vec3(1.0) * glint * 1.6;
        gl_FragColor = vec4(col * uStrength, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Booster en foil : coussin, soudures dentelées, bande du haut qui se décolle segment par segment. */
export class Pack extends THREE.Group {
  private readonly strip = new THREE.Group();
  private readonly segs: THREE.Group[] = [];
  private readonly edge: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly slit: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly sheen: THREE.ShaderMaterial;
  private readonly glowBase = new THREE.Color();
  private glowK = 1;
  private glowBoost = 1;
  private glowVis = 0;
  progress = 0;

  constructor(art: HTMLImageElement | null) {
    super();
    const bump = drawBump();
    const front = foilMaterial(drawWrapper(true, art), bump);
    const back = foilMaterial(drawWrapper(false, art), bump);

    // Corps (sous la ligne de déchirure)
    const bodyFront = piece(-PACK_W / 2, PACK_W / 2, -PACK_H / 2, TEAR_Y, 1);
    this.add(new THREE.Mesh(bodyFront, front));
    this.add(new THREE.Mesh(piece(-PACK_W / 2, PACK_W / 2, -PACK_H / 2, TEAR_Y, -1), back));
    this.sheen = sheenMaterial();
    const sheenMesh = new THREE.Mesh(bodyFront, this.sheen);
    sheenMesh.renderOrder = 2;
    this.add(sheenMesh);

    // Bande du haut, en segments pivotant sur la ligne de déchirure
    const sw = PACK_W / SEGMENTS;
    for (let i = 0; i < SEGMENTS; i++) {
      const x0 = -PACK_W / 2 + i * sw;
      const cx = x0 + sw / 2;
      const seg = new THREE.Group();
      for (const side of [1, -1] as const) {
        const g = piece(x0, x0 + sw, TEAR_Y, PACK_H / 2, side);
        g.translate(-cx, -TEAR_Y, 0);
        seg.add(new THREE.Mesh(g, side === 1 ? front : back));
      }
      seg.position.set(cx, TEAR_Y, 0);
      this.segs.push(seg);
      this.strip.add(seg);
    }
    this.add(this.strip);

    // Bord blanc déchiré qui suit le doigt
    this.edge = new THREE.Mesh(
      new THREE.PlaneGeometry(PACK_W, 0.05),
      new THREE.MeshBasicMaterial({ map: zigzagTexture(), transparent: true, depthWrite: false }),
    );
    this.edge.position.set(0, TEAR_Y, bulge(0, TEAR_Y) + 0.006);
    this.add(this.edge);

    // Lueur de rareté qui sort de l'ouverture
    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(PACK_W * 1.25, 2.2),
      // Mélange normal (pas additif) : sur un fond presque blanc, une lumière additive ne se voit pas.
      // La couleur dépasse 1 pour les raretés hautes : le bloom la fait briller.
      // Dessiné par-dessus la bande (depthTest désactivé) : la lumière se voit dès le début du geste.
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
    );
    // Le bas du halo s'arrête sur la ligne de déchirure : la lumière sort du paquet sans couvrir le logo
    this.glow.position.set(0, TEAR_Y + 0.8, 0.3);
    this.glow.scale.set(1.3, 0.9, 1);
    this.glow.renderOrder = 5;
    this.add(this.glow);

    // Trait de lumière exactement là où le papier est ouvert
    this.slit = new THREE.Mesh(
      new THREE.PlaneGeometry(PACK_W, 0.22),
      new THREE.MeshBasicMaterial({ map: slitTexture(), transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.slit.position.set(0, TEAR_Y + 0.02, bulge(0, TEAR_Y) + 0.014);
    this.slit.renderOrder = 6;
    this.add(this.slit);
    this.reset();
  }

  setGlow(color: THREE.ColorRepresentation, k: number) {
    this.glowBase.set(color);
    this.glowK = CONFIG.rarityGlow ? k : 0;
    this.applyGlow();
  }

  private applyGlow() {
    this.glow.material.color.copy(this.glowBase).multiplyScalar(this.glowK * this.glowBoost);
    this.glow.material.opacity = this.glowVis * 0.85;
    this.glow.visible = this.glowVis > 0.001 && this.glowK > 0;
    // Le trait est plus intense que le halo : c'est la source de la lumière
    this.slit.material.color.copy(this.glowBase).multiplyScalar(Math.max(1, this.glowK * 1.4) * this.glowBoost);
    this.slit.material.opacity = Math.min(1, this.progress * 6);
    this.slit.visible = this.glow.visible || (this.progress > 0.005 && this.glowK > 0);
  }

  /** 0 = intact, 1 = bande entièrement décollée. Suit le doigt. */
  setProgress(p: number) {
    this.progress = p;
    const n = this.segs.length;
    this.segs.forEach((g, i) => {
      // q : ce segment se décolle ; extra : il continue de s'enrouler pendant que la déchirure avance
      const q = ss(clamp01((p * n * 1.1 - i) / 2));
      const extra = ss(Math.min(1, Math.max(0, p * n * 1.1 - i - 2) / 8));
      g.rotation.x = q * 0.6 + extra * 0.5;
      g.position.y = TEAR_Y + q * 0.025 + extra * 0.1;
      g.position.z = q * 0.04 + extra * 0.1;
    });
    this.edge.scale.x = Math.max(0.0001, p);
    this.edge.position.x = -PACK_W / 2 + (PACK_W * p) / 2;
    this.edge.visible = p > 0.005;
    this.slit.scale.x = Math.max(0.0001, p);
    this.slit.position.x = -PACK_W / 2 + (PACK_W * p) / 2;
    // La lueur arrive vite : nettement visible dès 20-40 % de déchirure
    this.glowVis = ss(clamp01((p - 0.03) / 0.35));
    this.applyGlow();
  }

  /** Le reflet suit l'inclinaison. */
  updateSheen(tiltX: number, tiltY: number, time: number) {
    this.sheen.uniforms.uTilt.value.set(tiltX, tiltY);
    this.sheen.uniforms.uTime.value = time;
  }

  /** Position monde du bout de la déchirure (pour les éclats). */
  tearPoint(out: THREE.Vector3) {
    out.set(-PACK_W / 2 + PACK_W * this.progress, TEAR_Y + 0.02, bulge(0, TEAR_Y) + 0.05);
    return this.localToWorld(out);
  }

  /** Le paquet frémit au toucher ; plus la carte cachée est rare, plus il tremble. */
  shiver(rarity: number) {
    if (!CONFIG.packShake) return;
    const amp = 0.006 + 0.01 * rarity;
    gsap.fromTo(this.position, { x: -amp }, { x: amp, duration: 0.04, repeat: 3 + rarity * 2, yoyo: true, ease: 'sine.inOut', onComplete: () => { this.position.x = 0; } });
  }

  springBack() {
    gsap.to(this, { progress: 0, duration: 0.35, ease: 'back.out(2)', onUpdate: () => this.setProgress(this.progress) });
  }

  /** La bande cède et s'envole ; la lueur flambe. */
  tearOff(): Promise<void> {
    return new Promise((done) => {
      gsap.killTweensOf(this);
      const tl = gsap.timeline({ onComplete: () => done() });
      tl.to(this, { progress: 1, duration: 0.12, ease: 'power1.out', onUpdate: () => this.setProgress(this.progress) });
      tl.to(this.strip.position, { x: 3.2, y: 2.6, z: 1.2, duration: 0.6, ease: 'power2.in' });
      tl.to(this.strip.rotation, { x: 1.4, z: -0.9, duration: 0.6, ease: 'power2.in' }, '<');
      tl.to(this, { glowBoost: 1.8, duration: 0.15, ease: 'power2.out', onUpdate: () => this.applyGlow() }, '<');
      tl.to(this, { glowBoost: 1.1, duration: 0.5, ease: 'power2.inOut', onUpdate: () => this.applyGlow() });
    });
  }

  reset() {
    gsap.killTweensOf([this, this.strip.position, this.strip.rotation, this.position]);
    this.strip.position.set(0, 0, 0);
    this.strip.rotation.set(0, 0, 0);
    this.glowBoost = 1;
    this.setProgress(0);
    this.position.set(0, 0, 0);
    this.rotation.set(0, 0, 0);
    this.visible = true;
  }
}
