import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Trois couches pour donner de la profondeur :
// 1. un cœur chaud (blanc → couleur) juste derrière la carte ;
// 2. de longs rayons de longueurs inégales, séparés par de vrais vides (pas de voile uniforme) ;
// 3. des rayons fins qui tournent en sens inverse, parcourus de traînées qui filent vers l'extérieur.
const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  // Valeur par rayon, interpolée : chaque rayon a sa propre longueur et sa propre force
  float perRay(float a, float count, float seed) {
    float x = a / 6.2831853 * count;
    float i = floor(x);
    float f = smoothstep(0.0, 1.0, fract(x));
    return mix(hash(i + seed), hash(mod(i + 1.0, count) + seed), f);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.y, p.x) + 3.14159265;

    // 1. Cœur
    float core = exp(-r * r * 22.0);
    float halo = exp(-r * 9.0) * 0.22; // serré : un halo large salit le fond violet en taupe

    // 2. Grands rayons
    float a1 = a + uTime * 0.18;
    float s1 = pow(max(0.0, sin(a1 * 6.0)), 14.0);
    float len1 = 0.45 + 0.55 * perRay(a1, 6.0, 3.0);
    float big = s1 * smoothstep(len1, 0.05, r) * (0.55 + 0.45 * perRay(a1, 6.0, 9.0));

    // 3. Rayons fins à contre-sens, avec des traînées qui filent vers l'extérieur
    float a2 = a - uTime * 0.12 + 0.4;
    float s2 = pow(max(0.0, sin(a2 * 11.0)), 30.0);
    float len2 = 0.35 + 0.6 * perRay(a2, 11.0, 17.0);
    float streak = 0.55 + 0.45 * sin(r * 26.0 - uTime * 5.0 + perRay(a2, 11.0, 5.0) * 6.0);
    float thin = s2 * smoothstep(len2, 0.04, r) * streak;

    // Couleur : blanc chaud au centre, couleur de rareté au milieu, plus saturée au bout
    vec3 hot = mix(vec3(1.0), uColor, smoothstep(0.0, 0.35, r));
    vec3 deep = uColor * 0.9;
    vec3 tint = mix(hot, deep, smoothstep(0.35, 0.9, r));

    vec3 c = tint * (big * 1.1 + thin * 0.9 + halo) + vec3(1.0, 0.97, 0.9) * core * 1.4;
    gl_FragColor = vec4(c * uIntensity, 1.0);
  }
`;

/** Rayons tournants additifs, derrière une carte ou au-dessus du paquet. */
export class Rays extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  constructor(size = 9) {
    super(
      new THREE.PlaneGeometry(size, size),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 }, uColor: { value: new THREE.Color('#ffd54a') } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.renderOrder = -1;
  }

  get intensity() {
    return this.material.uniforms.uIntensity.value;
  }
  set intensity(v: number) {
    this.material.uniforms.uIntensity.value = v;
    this.visible = v > 0.001;
  }

  setColor(c: THREE.ColorRepresentation) {
    this.material.uniforms.uColor.value.set(c);
  }

  tick(time: number) {
    this.material.uniforms.uTime.value = time;
  }
}
