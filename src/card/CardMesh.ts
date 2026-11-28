import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG, RARITIES } from '../config';
import { drawBack, drawFace, type FaceCanvases, type FaceInfo } from './faceCanvas';
import { createCardMaterial, srgbVec } from './holoMaterial';

export const CARD_W = 2.5;
export const CARD_H = 3.5;
const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);

export function canvasTexture(renderer: THREE.WebGLRenderer, c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

const artCache = new WeakMap<HTMLImageElement, THREE.Texture>();
function artTexture(renderer: THREE.WebGLRenderer, img: HTMLImageElement) {
  let t = artCache.get(img);
  if (!t) {
    t = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    artCache.set(img, t);
  }
  return t;
}

// Le dos est commun à toutes les cartes : une seule texture, créée après le chargement de la police.
let backTex: { face: THREE.Texture; mask: THREE.Texture } | null = null;
let blankTex: THREE.Texture | null = null;

/** Une carte : face holo + dos, avec retournement. Face cachée à la création. */
export class CardMesh extends THREE.Group {
  readonly flipper = new THREE.Group();
  readonly front;
  readonly back;
  faceUp = false;
  rarity = 0;
  lastFace: FaceCanvases | null = null;

  constructor(private renderer: THREE.WebGLRenderer) {
    super();
    if (!backTex) {
      const b = drawBack();
      backTex = { face: canvasTexture(renderer, b.face, true), mask: canvasTexture(renderer, b.mask, false) };
      blankTex = canvasTexture(renderer, document.createElement('canvas'), false);
    }
    this.back = createCardMaterial(backTex.face, backTex.mask);
    // Le dos a aussi de la matière : holo léger + treillis foil qui s'allument sous la lumière
    const bu = this.back.uniforms;
    bu.uGlare.value = CONFIG.glare ? 0.3 : 0;
    bu.uHoloFrame.value = CONFIG.holo ? 0.45 : 0;
    bu.uFoil.value = CONFIG.holo ? 0.7 : 0;
    bu.uSparkle.value = CONFIG.sparkles ? 0.15 : 0;
    bu.uSat.value = 0.45;
    this.front = createCardMaterial(blankTex!, blankTex!);

    const frontMesh = new THREE.Mesh(geo, this.front.material);
    const backMesh = new THREE.Mesh(geo, this.back.material);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -0.004;
    this.flipper.add(frontMesh, backMesh);
    this.flipper.rotation.y = Math.PI;
    this.add(this.flipper);
  }

  setFace(info: FaceInfo, rarity: number, art: HTMLImageElement | null) {
    this.disposeFront();
    const r = RARITIES[rarity];
    this.rarity = rarity;
    this.lastFace = drawFace(art, info, r);
    const u = this.front.uniforms;
    u.uFace.value = canvasTexture(this.renderer, this.lastFace.face, true);
    u.uMask.value = canvasTexture(this.renderer, this.lastFace.mask, false);
    u.uGlare.value = CONFIG.glare ? r.glare : 0;
    u.uHoloFrame.value = CONFIG.holo ? r.holoFrame : 0;
    u.uHoloArt.value = CONFIG.holo ? r.holoArt : 0;
    u.uFoil.value = CONFIG.holo ? r.foil : 0;
    u.uSparkle.value = CONFIG.sparkles ? r.sparkle : 0;
    u.uSat.value = r.sat;
    u.uMetal.value = CONFIG.holo ? r.metal : 0;
    u.uMetalTint.value.copy(srgbVec(r.metalTint));
    u.uPaper.value = r.paper;
    // Parallaxe : l'illustration est relue depuis sa propre texture (partagée entre cartes)
    const parallax = art && CONFIG.parallax ? r.parallax : 0;
    u.uParallax.value = parallax;
    if (art && parallax > 0) {
      u.uArt.value = artTexture(this.renderer, art);
      u.uArtRect.value.set(...this.lastFace.artRect);
    } else {
      u.uArt.value = u.uFace.value;
    }
  }

  /** Retourne la carte. Renvoie une promesse résolue à la fin du mouvement. */
  flip(faceUp: boolean, duration = CONFIG.flipDuration): Promise<void> {
    this.faceUp = faceUp;
    return new Promise((done) => {
      gsap.to(this.flipper.rotation, { y: faceUp ? 0 : Math.PI, duration, ease: 'back.out(1.5)', onComplete: () => done() });
      gsap.fromTo(this.flipper.position, { z: 0 }, { z: 0.5, duration: duration / 2, yoyo: true, repeat: 1, ease: 'sine.out' });
    });
  }

  update(tiltX: number, tiltY: number, time: number) {
    this.front.uniforms.uTilt.value.set(tiltX, tiltY);
    this.back.uniforms.uTilt.value.set(-tiltX, tiltY);
    this.front.uniforms.uTime.value = this.back.uniforms.uTime.value = time;
  }

  private disposeFront() {
    const u = this.front.uniforms;
    if (u.uFace.value !== blankTex) u.uFace.value.dispose();
    if (u.uMask.value !== blankTex) u.uMask.value.dispose();
  }

  dispose() {
    gsap.killTweensOf([this.position, this.rotation, this.scale, this.flipper.rotation, this.flipper.position]);
    this.disposeFront();
    this.front.material.dispose();
    this.back.material.dispose();
    this.removeFromParent();
  }
}
