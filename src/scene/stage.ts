import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass } from 'postprocessing';
import { BACKDROPS, CONFIG } from '../config';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import { CARD_H, CARD_W } from '../card/CardMesh';

/** Rendu, caméra, post-traitement et lumière. Propriétaire unique du tone mapping et du bloom. */
export function createStage(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, CONFIG.maxPixelRatio));
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  if (CONFIG.packFoil) {
    // Reflets du foil : une pièce lumineuse neutre, pré-filtrée une fois au démarrage
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = CONFIG.envIntensity;
    pmrem.dispose();
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe6d6e6, CONFIG.packFoil ? 0.35 : 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, CONFIG.packFoil ? 0.9 : 1.6);
  sun.position.set(2, 3, 5);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  scene.add(camera);

  // Fond : plan collé à la caméra, mélange entre le dégradé clair et le profond (+ vignette en profond)
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: {
      uTopA: { value: new THREE.Color(BACKDROPS.light[0]) },
      uBotA: { value: new THREE.Color(BACKDROPS.light[1]) },
      uTopB: { value: new THREE.Color(BACKDROPS.deep[0]) },
      uBotB: { value: new THREE.Color(BACKDROPS.deep[1]) },
      uMix: { value: 0 },
      uDim: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopA, uBotA, uTopB, uBotB;
      uniform float uMix, uDim;
      varying vec2 vUv;
      void main() {
        vec3 a = mix(uBotA, uTopA, vUv.y);
        vec3 b = mix(uBotB, uTopB, vUv.y);
        float vig = 1.0 - 0.45 * smoothstep(0.3, 0.8, length((vUv - 0.5) * vec2(1.0, 0.8))) * uMix;
        float core = exp(-dot((vUv - 0.5) * vec2(1.6, 1.0), (vUv - 0.5) * vec2(1.6, 1.0)) * 10.0);
        float dimK = mix(uDim, 1.0, core * 0.6); // les bords plongent, le centre garde sa couleur
        gl_FragColor = vec4(mix(a, b, uMix) * vig * dimK, 1.0);
      }
    `,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMat);
  backdrop.position.z = -60;
  backdrop.renderOrder = -10;
  camera.add(backdrop);
  const composer = new EffectComposer(renderer, { multisampling: 4, frameBufferType: THREE.HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));
  if (CONFIG.bloom) {
    composer.addPass(
      new EffectPass(camera, new BloomEffect({ luminanceThreshold: 1.0, luminanceSmoothing: 0.08, intensity: 1.2, mipmapBlur: true })),
    );
  }

  /** Taille visible en unités monde, dans le plan z = 0. */
  const view = { w: 1, h: 1, pxPerUnit: 1 };
  const camBase = new THREE.Vector3();
  const shakeOffset = { x: 0, y: 0, amp: 0 };

  function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const k = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * CONFIG.cardFill;
    const dist = Math.max(CARD_H / k, CARD_W / (k * camera.aspect));
    camera.position.set(0, -0.35, dist);
    camera.lookAt(0, -0.35, 0);
    camera.updateProjectionMatrix();
    camBase.copy(camera.position);
    const bh = 2 * 60 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.1;
    backdrop.scale.set(bh * camera.aspect, bh, 1);
    view.h = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    view.w = view.h * camera.aspect;
    view.pxPerUnit = h / view.h;
  }
  resize();
  addEventListener('resize', resize);

  /** Position écran (px) d'un point du monde, pour placer des badges HTML. */
  const tmp = new THREE.Vector3();
  function toScreen(p: THREE.Vector3) {
    tmp.copy(p).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * innerWidth, y: (-tmp.y * 0.5 + 0.5) * innerHeight };
  }

  /** Secousse caméra qui s'amortit (amplitude en unités monde). */
  function shake(amp: number, duration: number) {
    if (!CONFIG.cameraShake) return;
    gsap.fromTo(shakeOffset, { amp }, { amp: 0, duration, ease: 'power2.out' });
  }

  /** Assombrit (ou rend) le fond : 1 = normal. */
  function dim(level: number, duration = 0.4) {
    if (!CONFIG.dimBackground) return;
    gsap.to(backdropMat.uniforms.uDim, { value: level, duration, ease: 'power2.out' });
  }

  /** Ambiance : profonde pendant l'ouverture, claire ailleurs. */
  function mood(deep: boolean, duration = 0.8) {
    const on = deep && CONFIG.deepStage;
    document.body.classList.toggle('deep', on);
    gsap.to(backdropMat.uniforms.uMix, { value: on ? 1 : 0, duration, ease: 'power2.inOut' });
  }

  /** Taille d'une particule : pixels par unité monde à distance 1. */
  function pointScale() {
    return (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }

  function beforeRender(time: number) {
    const a = shakeOffset.amp;
    camera.position.set(camBase.x + Math.sin(time * 71) * a, camBase.y + Math.cos(time * 83) * a, camBase.z);
  }

  return { renderer, scene, camera, composer, view, toScreen, shake, dim, mood, pointScale, beforeRender };
}

export type Stage = ReturnType<typeof createStage>;
