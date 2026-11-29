import * as THREE from 'three';
import './theme.css';
import { CONFIG, asset } from './config';
import { CardMesh } from './card/CardMesh';
import { CATALOG } from './game/catalog';
import { Game } from './game/Game';
import { mulberry32 } from './game/rng';
import { loadSave } from './game/storage';
import { App } from './hub/App';
import { ShopScene } from './scene/ShopScene';
import { ArenaScene } from './scene/ArenaScene';
import { TycoonScene } from './tycoon/TycoonScene';
import { SET_SIZE } from './config';
import { createStage } from './scene/stage';
import { loadKit } from './scene/models';

const stage = createStage(document.getElementById('app')!);

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = ko;
    img.src = asset(src);
  });
}

async function start() {
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 40px Fredoka`)));
  const arts = [...new Set(CATALOG.map((c) => c.art).filter((a): a is string => !!a))];
  const [images] = await Promise.all([new Map(await Promise.all(arts.map(async (src) => [src, await loadImage(src)] as const))), loadKit()]);

  // ?seed=123 rend les boosters reproductibles (tests, captures pour les critiques)
  const seedParam = Number(new URLSearchParams(location.search).get('seed'));
  let app: App | null = null;
  const game = new Game(stage, images, mulberry32(seedParam || Date.now() >>> 0), loadSave(SET_SIZE), {
    onChange: () => app?.hud(),
    goShop: () => app?.setTab('shop'),
    opened: () => app?.boosterOpened(),
  });
  const hitParam = new URLSearchParams(location.search).get('hit');
  if (hitParam !== null) game.forceHit = Number(hitParam);

  // Précompilation : une carte témoin reste dans la scène (minuscule, hors champ) pour garder son shader en cache
  const warm = new CardMesh(stage.renderer);
  warm.scale.setScalar(0.001);
  warm.position.set(0, 0, -50);
  stage.scene.add(warm);
  game.prepareForCompile(true);
  stage.renderer.compile(stage.scene, stage.camera);
  game.prepareForCompile(false);

  // ---------- Entrées ----------
  const target = new THREE.Vector2();
  const tilt = new THREE.Vector2();
  let lastInput = -Infinity;
  let lastX: number | null = null;
  addEventListener('pointermove', (e) => {
    target.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
    lastInput = performance.now();
    game.move(e.clientX);
    if (lastX !== null) app?.drag(e.clientX - lastX);
    if (lastX !== null) lastX = e.clientX;
  });
  addEventListener('pointerup', () => (lastX = null));
  let tapStart: { x: number; y: number } | null = null;
  stage.renderer.domElement.addEventListener('pointerdown', (e) => {
    tapStart = { x: e.clientX, y: e.clientY };
    lastX = e.clientX;
    game.down(e.clientX);
  });
  stage.renderer.domElement.addEventListener('pointerup', (e) => {
    if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 10) app?.tap(e.clientX, e.clientY);
    tapStart = null;
  });
  addEventListener('pointerup', () => game.up());
  addEventListener('pointercancel', () => game.up());
  if (CONFIG.gyro) {
    addEventListener('deviceorientation', (e) => {
      if (e.gamma == null || e.beta == null) return;
      target.set(THREE.MathUtils.clamp(e.gamma / 25, -1, 1), THREE.MathUtils.clamp((45 - e.beta) / 25, -1, 1));
      lastInput = performance.now();
    });
  }
  addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      game.advance();
    }
    if (e.key === 'ArrowLeft') game.turn(-1);
    if (e.key === 'ArrowRight') game.turn(1);
  });

  // ---------- Boucle ----------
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
    if (CONFIG.idleSway && performance.now() - lastInput > 2500) {
      tx = Math.sin(time * 0.6) * 0.35;
      ty = Math.sin(time * 0.9) * 0.2;
    }
    const k = 1 - Math.exp(-dt * CONFIG.tiltSpring);
    tilt.x += (tx - tilt.x) * k;
    tilt.y += (ty - tilt.y) * k;
    game.update(time, dt, tilt.x, tilt.y);
    app?.tick(performance.now(), dt, time, tilt.x, tilt.y);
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

  const shopScene = new ShopScene(stage, images, images.get(CATALOG[0].art ?? '') ?? null);
  const arenaScene = new ArenaScene(stage, images);
  // V3 : boutique de gestion (interrupteur CONFIG.tycoon / ?tycoon=1)
  const tycoon = CONFIG.tycoon ? new TycoonScene(stage) : null; // branchée sur l'économie par App
  if (import.meta.env.DEV) Object.assign(window, { __tycoon: tycoon, __stage: stage }); // tests au navigateur seulement
  stage.scene.add(shopScene, arenaScene);
  if (tycoon) stage.scene.add(tycoon);
  shopScene.visible = arenaScene.visible = true; // précompile leurs shaders aussi
  if (tycoon) tycoon.visible = true;
  stage.renderer.compile(stage.scene, stage.camera);
  shopScene.visible = arenaScene.visible = false;
  if (tycoon) tycoon.visible = false;
  addEventListener('resize', () => {
    shopScene.layoutFor();
    if (tycoon?.visible) tycoon.show(true);
  });
  app = new App(game, shopScene, arenaScene, stage, tycoon);
  // ?tab=open|binder|arena pour arriver directement sur un onglet (tests)
  const tabParam = new URLSearchParams(location.search).get('tab');
  app.setTab(tabParam === 'open' || tabParam === 'binder' || tabParam === 'arena' ? tabParam : 'shop');
  document.body.classList.add('ready');
  Object.assign(window, { __game: game, __app: app, __tycoon: tycoon });
}
start();
