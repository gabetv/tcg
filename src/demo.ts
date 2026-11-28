// Banc d'essai d'une carte : même composant et même rendu que le jeu.
// Touches : 1-5 rareté, ← → créature, espace retourner, B fond clair/profond.
import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG, CREATURES, RARITIES, asset } from './config';
import { CardMesh } from './card/CardMesh';
import { createStage } from './scene/stage';

const stage = createStage(document.getElementById('app')!);
const state = { creature: 0, rarity: 2, deep: false, frozen: null as THREE.Vector2 | null };
const images: HTMLImageElement[] = [];
let card: CardMesh;

function setCard(creature: number, rarity: number, punch = true) {
  state.creature = creature;
  state.rarity = rarity;
  card.setFace(CREATURES[creature], rarity, images[creature]);
  if (punch) gsap.fromTo(card.scale, { x: 1.06, y: 1.06 }, { x: 1, y: 1, duration: 0.5, ease: 'elastic.out(1, 0.45)' });
  refreshUi();
}

function chip(parent: HTMLElement, label: string, onClick: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', onClick);
  parent.appendChild(b);
  return b;
}
const rarityButtons = RARITIES.map((r, i) => chip(document.getElementById('rarities')!, r.label, () => setCard(state.creature, i)));
const creatureButtons = CREATURES.map((c, i) =>
  chip(document.getElementById('creatures')!, c.id.endsWith('-l') ? `${c.name} ✦` : c.name, () => setCard(i, state.rarity)),
);
function refreshUi() {
  rarityButtons.forEach((b, i) => b.classList.toggle('on', i === state.rarity));
  creatureButtons.forEach((b, i) => b.classList.toggle('on', i === state.creature));
}

const target = new THREE.Vector2();
const tilt = new THREE.Vector2();
let lastInput = -Infinity;
let down: { x: number; y: number } | null = null;
addEventListener('pointermove', (e) => {
  target.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
  lastInput = performance.now();
});
stage.renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
stage.renderer.domElement.addEventListener('pointerup', (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) card.flip(!card.faceUp);
  down = null;
});
addEventListener('keydown', (e) => {
  const n = Number(e.key);
  if (n >= 1 && n <= RARITIES.length) setCard(state.creature, n - 1);
  if (e.key === 'ArrowRight') setCard((state.creature + 1) % CREATURES.length, state.rarity);
  if (e.key === 'ArrowLeft') setCard((state.creature + CREATURES.length - 1) % CREATURES.length, state.rarity);
  if (e.key === ' ') card.flip(!card.faceUp);
  if (e.key === 'b' || e.key === 'B') toggleDeep();
});
function toggleDeep() {
  state.deep = !state.deep;
  stage.mood(state.deep, 0.4);
}

async function start() {
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 40px Fredoka`)));
  images.push(
    ...(await Promise.all(
      CREATURES.map(
        (c) =>
          new Promise<HTMLImageElement>((ok, ko) => {
            const img = new Image();
            img.onload = () => ok(img);
            img.onerror = ko;
            img.src = asset(c.art);
          }),
      ),
    )),
  );
  card = new CardMesh(stage.renderer);
  card.flipper.rotation.y = 0;
  card.faceUp = true;
  stage.scene.add(card);
  setCard(0, state.rarity, false);
  stage.renderer.compile(stage.scene, stage.camera);

  const fpsEl = document.getElementById('fps')!;
  fpsEl.hidden = !CONFIG.showFps;
  const clock = new THREE.Clock();
  let time = 0;
  let frames = 0;
  let acc = 0;
  stage.renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    time += dt;
    let tx = target.x;
    let ty = target.y;
    if (state.frozen) {
      tx = state.frozen.x;
      ty = state.frozen.y;
    } else if (CONFIG.idleSway && performance.now() - lastInput > 2500) {
      tx = Math.sin(time * 0.6) * 0.35;
      ty = Math.sin(time * 0.9) * 0.2;
    }
    const k = state.frozen ? 1 : 1 - Math.exp(-dt * CONFIG.tiltSpring);
    tilt.x += (tx - tilt.x) * k;
    tilt.y += (ty - tilt.y) * k;
    card.rotation.set(-tilt.y * CONFIG.tiltMax, tilt.x * CONFIG.tiltMax, 0);
    card.update(tilt.x, tilt.y, time);
    stage.beforeRender(time);
    stage.composer.render(dt);
    frames++;
    acc += dt;
    if (acc >= 0.5) {
      fpsEl.textContent = `${Math.round(frames / acc)} fps`;
      frames = 0;
      acc = 0;
    }
  });
  document.body.classList.add('ready');
}
start();

// Accès de test : __card.setTilt(x, y) fige l'inclinaison, __card.setTilt(null) la libère
Object.assign(window, {
  __card: {
    state,
    setCard,
    toggleDeep,
    flip: () => card.flip(!card.faceUp),
    setTilt: (x: number | null, y = 0) => (state.frozen = x === null ? null : new THREE.Vector2(x, y)),
  },
});
