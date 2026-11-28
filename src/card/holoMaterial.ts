import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Masque : R = cadre (holo), G = intérieur de l'illustration, B = métal (bordures).
// Les mélanges se font en espace gamma ; le passage final (postprocessing) encode en sRGB.
const fragmentShader = /* glsl */ `
  uniform sampler2D uFace;
  uniform sampler2D uMask;
  uniform sampler2D uArt;
  uniform vec4 uArtRect;      // rectangle de l'illustration dessinée, en uv de carte (x, y, largeur, hauteur)
  uniform float uParallax;    // décalage de l'illustration avec l'inclinaison (profondeur)
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uGlare, uHoloFrame, uHoloArt, uFoil, uSparkle, uSat;
  uniform float uMetal;
  uniform vec3 uMetalTint;    // en sRGB
  uniform float uPaper;       // grain papier (communes)
  varying vec2 vUv;

  vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec4 face = texture2D(uFace, vUv);
    if (face.a < 0.02) discard;
    vec3 col = pow(face.rgb, vec3(1.0 / 2.2));
    vec3 m = texture2D(uMask, vUv).rgb;
    float frame = m.r;
    float art = m.g;
    float metal = m.b;
    vec2 t = uTilt;

    // Parallaxe : l'illustration glisse un peu à l'opposé de l'inclinaison, comme au fond d'une fenêtre
    if (uParallax > 0.0 && art > 0.5) {
      vec2 auv = (vUv - uArtRect.xy) / uArtRect.zw - t * uParallax;
      vec3 a = pow(texture2D(uArt, auv).rgb, vec3(1.0 / 2.2));
      col = mix(col, a, art);
    }

    // Lumière qui suit l'inclinaison
    vec2 gp = vec2(0.5 + t.x * 0.75, 0.5 + t.y * 0.75);
    vec2 d = (vUv - gp) * vec2(1.0, 0.72);
    float glare = exp(-dot(d, d) * 16.0);
    float band = exp(-dot(d, d) * 2.2);

    // Holo arc-en-ciel du cadre : la teinte tourne fortement avec l'angle,
    // et des stries de reflet ne s'allument que sous la lumière (base assombrie, comme un vrai film holographique)
    float hue = fract(dot(vUv - 0.5, vec2(0.9, 1.4)) * 2.6 + t.x * 1.7 - t.y * 1.3 + uTime * 0.015);
    vec3 rainbow = hsv2rgb(vec3(hue, min(1.0, uSat * 1.35), 1.0));
    float stripes = 0.5 + 0.5 * sin((dot(vUv, vec2(1.0, 1.6)) + t.x * 0.9 - t.y * 0.7) * 30.0);
    float lit = band * (0.3 + 0.7 * stripes);
    vec3 holo = col * mix(1.0, 0.5, uHoloFrame) + rainbow * lit * 0.95;
    col = mix(col, holo, frame * min(1.0, uHoloFrame * 1.2));

    // Holo de l'illustration : seulement sur les zones claires (les ombres restent profondes)
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col += rainbow * art * uHoloArt * smoothstep(0.45, 0.95, lum) * (0.25 + 0.75 * band) * 0.35;

    // Foil en relief : treillis de losanges qui ne s'allume que sous la lumière
    vec2 g = vUv * vec2(22.0, 30.8);
    vec2 f = fract(g) - 0.5;
    float dd = abs(f.x) + abs(f.y);
    float diamond = 1.0 - smoothstep(0.32, 0.38, dd);
    float bevel = smoothstep(0.2, 0.36, dd) * diamond; // arête du losange, plus brillante
    col += (diamond * 0.5 + bevel) * (0.1 + 0.9 * band) * frame * uFoil * vec3(1.0, 0.86, 0.55) * 0.45;

    // Métal brossé des bordures : stries fines + bande de reflet qui court avec l'inclinaison
    float mb = exp(-pow((dot(vUv - 0.5, vec2(0.6, 1.0)) - (t.x * 0.55 - t.y * 0.45)) * 3.5, 2.0));
    float brushed = 0.5 + 0.5 * sin((vUv.x * 0.35 + vUv.y) * 1400.0 + hash(floor(vUv * 40.0)) * 6.0);
    vec3 metalCol = uMetalTint * (0.55 + 0.5 * mb + 0.07 * brushed) + pow(mb, 8.0) * 0.45;
    col = mix(col, metalCol, metal * uMetal);

    // Grain papier des communes
    col *= 1.0 - uPaper * (hash(floor(vUv * vec2(400.0, 560.0))) - 0.5) * 0.08 * (1.0 - art);

    col += glare * uGlare * 0.3;
    col = pow(max(col, 0.0), vec3(2.2));

    // Paillettes : chaque cellule scintille à un angle différent (linéaire, > 1 = bloom)
    vec2 sg = vUv * vec2(30.0, 42.0);
    vec2 sc = floor(sg);
    vec2 sf = fract(sg) - 0.5;
    float r = hash(sc);
    vec2 q = sf - (vec2(hash(sc + 1.7), hash(sc + 3.1)) - 0.5) * 0.6;
    float st = max(0.0, 1.0 - length(q) * 7.0);
    st += max(0.0, 1.0 - abs(q.x) * 40.0) * max(0.0, 1.0 - abs(q.y) * 4.0) * 0.6;
    st += max(0.0, 1.0 - abs(q.y) * 40.0) * max(0.0, 1.0 - abs(q.x) * 4.0) * 0.6;
    float tw = pow(max(0.0, sin(r * 60.0 + t.x * 9.0 + t.y * 7.0 + uTime * 1.2)), 24.0);
    col += st * tw * step(0.55, r) * (frame + metal + art * 0.6) * uSparkle * vec3(1.0, 0.96, 0.85) * 3.0;

    gl_FragColor = vec4(col, face.a);
  }
`;

export type CardUniforms = {
  uFace: THREE.IUniform<THREE.Texture>;
  uMask: THREE.IUniform<THREE.Texture>;
  uArt: THREE.IUniform<THREE.Texture>;
  uArtRect: THREE.IUniform<THREE.Vector4>;
  uParallax: THREE.IUniform<number>;
  uTilt: THREE.IUniform<THREE.Vector2>;
  uTime: THREE.IUniform<number>;
  uGlare: THREE.IUniform<number>;
  uHoloFrame: THREE.IUniform<number>;
  uHoloArt: THREE.IUniform<number>;
  uFoil: THREE.IUniform<number>;
  uSparkle: THREE.IUniform<number>;
  uSat: THREE.IUniform<number>;
  uMetal: THREE.IUniform<number>;
  uMetalTint: THREE.IUniform<THREE.Vector3>;
  uPaper: THREE.IUniform<number>;
};

export function createCardMaterial(face: THREE.Texture, mask: THREE.Texture) {
  const uniforms: CardUniforms = {
    uFace: { value: face },
    uMask: { value: mask },
    uArt: { value: face },
    uArtRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uParallax: { value: 0 },
    uTilt: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    uGlare: { value: 0 },
    uHoloFrame: { value: 0 },
    uHoloArt: { value: 0 },
    uFoil: { value: 0 },
    uSparkle: { value: 0 },
    uSat: { value: 0 },
    uMetal: { value: 0 },
    uMetalTint: { value: new THREE.Vector3(1, 1, 1) },
    uPaper: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader });
  material.alphaToCoverage = true; // bords arrondis lissés par le MSAA
  return { material, uniforms };
}

/** Couleur hexadécimale → composantes sRGB brutes (le shader mélange en gamma). */
export function srgbVec(hex: string) {
  const c = new THREE.Color();
  c.setStyle(hex, THREE.SRGBColorSpace);
  c.convertLinearToSRGB();
  return new THREE.Vector3(c.r, c.g, c.b);
}
