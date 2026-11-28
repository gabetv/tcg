import * as THREE from 'three';

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uAdditive;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float core = exp(-dot(p, p) * 7.0);
    float cross = max(0.0, 1.0 - abs(p.x) * 9.0) * max(0.0, 1.0 - abs(p.y))
                + max(0.0, 1.0 - abs(p.y) * 9.0) * max(0.0, 1.0 - abs(p.x));
    float a = (core + cross * 0.5) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = uAdditive > 0.5 ? vec4(vColor * a, 1.0) : vec4(vColor, min(1.0, a));
  }
`;

export interface EmitOptions {
  count: number;
  color: THREE.ColorRepresentation;
  hdr?: number; // > 1 = déclenche le bloom
  speed?: number;
  spread?: number; // dispersion de la vitesse
  dir?: THREE.Vector3; // direction moyenne
  size?: number; // en unités monde
  life?: number; // s
  gravity?: number;
}

/** Pool de particules additives (éclats de papier, étincelles). */
export class Sparks extends THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly grav: Float32Array;
  private cursor = 0;

  /** additive = étincelles lumineuses ; sinon éclats opaques visibles sur fond clair. */
  constructor(
    private readonly n = 500,
    additive = true,
  ) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const alpha = new Float32Array(n);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    super(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 500 }, uAdditive: { value: additive ? 1 : 0 } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    this.pos = pos;
    this.col = col;
    this.size = size;
    this.alpha = alpha;
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.grav = new Float32Array(n);
    this.frustumCulled = false;
    this.renderOrder = 10;
  }

  emit(origin: THREE.Vector3, o: EmitOptions) {
    const c = new THREE.Color(o.color).multiplyScalar(o.hdr ?? 1);
    const dir = o.dir ?? new THREE.Vector3();
    const speed = o.speed ?? 2;
    const spread = o.spread ?? 1;
    for (let k = 0; k < o.count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.n;
      // direction aléatoire sur la sphère, mélangée à la direction moyenne
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.pos.set([origin.x, origin.y, origin.z], i * 3);
      this.vel.set(
        [(dir.x + r * Math.cos(a) * spread) * s, (dir.y + r * Math.sin(a) * spread) * s, (dir.z + u * spread * 0.5) * s],
        i * 3,
      );
      this.col.set([c.r, c.g, c.b], i * 3);
      this.size[i] = (o.size ?? 0.06) * (0.5 + Math.random());
      this.maxLife[i] = (o.life ?? 0.9) * (0.6 + Math.random() * 0.6);
      this.life[i] = this.maxLife[i];
      this.grav[i] = o.gravity ?? 3;
    }
  }

  update(dt: number, scale: number) {
    this.material.uniforms.uScale.value = scale;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t < 0.3 ? t / 0.3 : 1;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-dt * 1.5);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    const g = this.geometry.attributes;
    g.position.needsUpdate = true;
    g.aColor.needsUpdate = true;
    g.aSize.needsUpdate = true;
    g.aAlpha.needsUpdate = true;
  }
}
