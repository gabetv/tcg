import * as THREE from 'three';
import gsap from 'gsap';
import { CARD_H, CardMesh } from '../card/CardMesh';
import { Sparks } from '../fx/Sparks';
import type { AttackEvent, BattleResult, Element, Fighter } from '../game/battle';
import { cardByNum } from '../game/catalog';
import type { Stage } from './stage';

const ELEMENT_COLOR: Record<Element, string> = { braise: '#ff7a3d', maree: '#4fb3ff', feuille: '#6fd36b' };
const SCALE = 0.36;
// Attente sur l'horloge de GSAP : la vitesse ×2 (timeScale) accélère aussi les pauses
const wait = (s: number) => new Promise<void>((r) => gsap.delayedCall(s, r));

/** Barre de PV avec le chiffre « PV / max » écrit dessus. */
interface HpBar {
  bar: THREE.Group;
  fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  shown: { v: number };
}

interface Slot extends HpBar {
  card: CardMesh;
  home: THREE.Vector3;
  f: Fighter;
  hp: number;
}

const BAR_W = 0.86;
const BAR_H = 0.22;

function drawHp(b: HpBar, max: number) {
  const { ctx } = b;
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  ctx.font = '700 64px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#2b2238';
  const text = `${Math.max(0, Math.round(b.shown.v))} / ${max}`;
  ctx.strokeText(text, w / 2, h / 2 + 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, w / 2, h / 2 + 3);
  b.tex.needsUpdate = true;
}

/** L'arène en 3D : rejoue le journal d'un combat avec de vraies cartes holo. */
export class ArenaScene extends THREE.Group {
  private readonly slots = new Map<string, Slot>();
  private readonly cards: CardMesh[] = [];
  private readonly bars: HpBar[] = [];
  private readonly sparks = new Sparks(500);
  private readonly floaters: HTMLElement;
  private skipping = false;
  private readonly tmp = new THREE.Vector3();

  constructor(
    private stage: Stage,
    private images: Map<string, HTMLImageElement>,
  ) {
    super();
    for (let i = 0; i < 6; i++) {
      const c = new CardMesh(stage.renderer);
      c.scale.setScalar(SCALE);
      this.cards.push(c);
      // Barre de PV : fond sombre + remplissage vert ancré à gauche
      const bar = new THREE.Group();
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, BAR_H), new THREE.MeshBasicMaterial({ color: 0x2b2238, transparent: true, opacity: 0.8 }));
      const fw = BAR_W - 0.04;
      const geo = new THREE.PlaneGeometry(fw, BAR_H - 0.05);
      geo.translate(fw / 2, 0, 0);
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x6fd38b }));
      fill.position.set(-fw / 2, 0, 0.002);
      // Chiffre des PV par-dessus la barre (canvas 4× la taille pour rester net)
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = Math.round((512 * BAR_H) / BAR_W);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const label = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, BAR_H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      label.position.z = 0.004;
      bar.add(bg, fill, label);
      this.bars.push({ bar, fill, ctx: canvas.getContext('2d')!, tex, shown: { v: 0 } });
      this.add(c, bar);
    }
    this.add(this.sparks);
    this.floaters = document.createElement('div');
    this.floaters.className = 'floaters';
    document.body.append(this.floaters);
    this.visible = false;
  }

  show(on: boolean) {
    this.visible = on;
    if (!on) this.floaters.replaceChildren();
  }

  /** Passe le combat : tout se termine immédiatement. */
  skip() {
    this.skipping = true;
  }

  private placeAll(mine: Fighter[], foes: Fighter[]) {
    this.slots.clear();
    const sp = Math.min(1.15, this.stage.view.w * 0.33);
    const rows: [Fighter[], number][] = [
      [foes, 0.95],
      [mine, -1.05],
    ];
    let i = 0;
    for (const [team, y] of rows) {
      team.forEach((f, k) => {
        const card = this.cards[i];
        const hb = this.bars[i];
        const { bar, fill } = hb;
        i++;
        const def = cardByNum(f.num);
        card.setFace(def, def.rarity, def.art ? (this.images.get(def.art) ?? null) : null);
        const home = new THREE.Vector3((k - (team.length - 1) / 2) * sp, y, 0);
        card.visible = true;
        bar.visible = true;
        bar.position.set(home.x, home.y - (CARD_H * SCALE) / 2 - 0.14, 0.05);
        fill.scale.x = 1;
        fill.material.color.set(0x6fd38b);
        gsap.killTweensOf(hb.shown);
        hb.shown.v = f.maxHp;
        drawHp(hb, f.maxHp);
        this.slots.set(`${f.side},${f.slot}`, { ...hb, card, home, f, hp: f.maxHp });
      });
    }
    for (; i < 6; i++) {
      this.cards[i].visible = false;
      this.bars[i].bar.visible = false;
    }
  }

  /** Rejoue un combat. Se résout à la fin (ou tout de suite si on passe). */
  async play(mine: Fighter[], foes: Fighter[], result: BattleResult, onLog: (text: string) => void) {
    this.skipping = false;
    this.show(true);
    this.placeAll(mine, foes);

    // Entrée : ton équipe monte face visible, l'adversaire descend face cachée puis se retourne
    for (const s of this.slots.values()) {
      const fromTop = s.f.side === 1;
      s.card.position.set(s.home.x, s.home.y + (fromTop ? 3 : -3), 0);
      s.card.rotation.set(0, 0, 0);
      s.card.flipper.rotation.y = fromTop ? Math.PI : 0;
      s.card.faceUp = !fromTop;
      gsap.to(s.card.position, { y: s.home.y, duration: 0.55, delay: s.f.slot * 0.08, ease: 'back.out(1.4)' });
    }
    await wait(0.75);
    for (const s of this.slots.values()) if (s.f.side === 1) s.card.flip(true, 0.45);
    await wait(0.6);

    for (const e of result.events) {
      if (this.skipping) {
        this.applyHit(e, true);
        continue;
      }
      await this.attack(e, onLog);
    }

    // Fin : les gagnants sautillent
    if (result.winner !== -1) {
      for (const s of this.slots.values()) {
        if (s.f.side !== result.winner || s.hp <= 0) continue;
        gsap.fromTo(s.card.position, { y: s.home.y }, { y: s.home.y + 0.25, duration: 0.22, yoyo: true, repeat: 3, ease: 'sine.out' });
        this.sparks.emit(s.card.position.clone().setZ(0.3), { count: 30, color: '#ffd54a', hdr: 2.2, speed: 2.4, spread: 1, size: 0.05, life: 1, gravity: 2 });
      }
    }
    await wait(this.skipping ? 0.2 : 0.9);
  }

  private async attack(e: AttackEvent, onLog: (t: string) => void) {
    const a = this.slots.get(e.from.join())!;
    const t = this.slots.get(e.to.join())!;
    // Charge : la carte se soulève et fonce vers sa cible
    const dir = this.tmp.copy(t.home).sub(a.home);
    const hit = a.home.clone().addScaledVector(dir, 0.62).setZ(0.6);
    const tl = gsap.timeline();
    tl.to(a.card.position, { z: 0.35, duration: 0.1, ease: 'power1.out' });
    tl.to(a.card.position, { x: hit.x, y: hit.y, z: hit.z, duration: 0.16, ease: 'power3.in' });
    tl.to(a.card.rotation, { z: Math.atan2(dir.x, -dir.y) * 0.15, duration: 0.16 }, '<');
    await tl;

    this.applyHit(e, false);
    const name = (s: Slot) => s.f.name;
    onLog(
      `${name(a)} → ${name(t)} : ${e.dmg}${e.crit ? ' (critique)' : ''}${e.effect === 'fort' ? ' · super efficace' : e.effect === 'faible' ? ' · peu efficace' : ''}${e.ko ? ' · K.O. !' : ''}`,
    );

    gsap.to(a.card.position, { x: a.home.x, y: a.home.y, z: 0, duration: 0.26, ease: 'power2.out' });
    gsap.to(a.card.rotation, { z: 0, duration: 0.26 });
    await wait(e.ko ? 0.75 : 0.45);
  }

  /** Effet d'un coup : PV, impact, chiffres, K.O. */
  private applyHit(e: AttackEvent, instant: boolean) {
    const a = this.slots.get(e.from.join())!;
    const t = this.slots.get(e.to.join())!;
    t.hp = e.hpAfter;
    const ratio = t.hp / t.f.maxHp;
    const max = t.f.maxHp;
    gsap.killTweensOf(t.shown);
    if (instant) {
      t.fill.scale.x = Math.max(0.0001, ratio);
      t.shown.v = t.hp;
      drawHp(t, max);
    } else {
      gsap.to(t.fill.scale, { x: Math.max(0.0001, ratio), duration: 0.35, ease: 'power2.out' });
      // Le chiffre descend en même temps que la barre
      gsap.to(t.shown, { v: t.hp, duration: 0.35, ease: 'power2.out', onUpdate: () => drawHp(t, max) });
    }
    t.fill.material.color.set(ratio > 0.5 ? 0x6fd38b : ratio > 0.25 ? 0xf2c24a : 0xe2574c);

    if (!instant) {
      // Impact : la cible recule, s'illumine ; étincelles de l'élément de l'attaquant
      const back = t.f.side === 1 ? 0.12 : -0.12;
      gsap.fromTo(t.card.position, { y: t.home.y + back, x: t.home.x + (Math.random() - 0.5) * 0.1 }, { y: t.home.y, x: t.home.x, duration: 0.35, ease: 'elastic.out(1, 0.35)' });
      const u = t.card.front.uniforms.uGlare;
      const g0 = u.value;
      gsap.fromTo(u, { value: 2.2 }, { value: g0, duration: 0.35 });
      const color = ELEMENT_COLOR[a.f.element];
      this.sparks.emit(t.card.position.clone().setZ(0.35), {
        count: e.crit ? 50 : e.effect === 'fort' ? 34 : 20,
        color,
        hdr: e.effect === 'fort' ? 2.6 : 1.8,
        speed: e.crit ? 3.6 : 2.4,
        spread: 1,
        size: 0.05,
        life: 0.7,
        gravity: 2,
      });
      if (e.crit) this.stage.shake(0.04, 0.35);
      this.floatText(t, `−${e.dmg}${e.crit ? '!' : ''}`, e.crit ? 'crit' : e.effect);
      if (e.effect !== 'normal') this.floatText(t, e.effect === 'fort' ? 'Super efficace' : 'Peu efficace', `label ${e.effect}`, 0.25);
    }
    if (e.ko) this.knockOut(t, instant);
  }

  private knockOut(s: Slot, instant: boolean) {
    const d = instant ? 0.01 : 0.5;
    s.card.flip(false, d);
    gsap.to(s.card.position, { z: -0.5, y: s.home.y + (s.f.side === 1 ? 0.2 : -0.2), duration: d, delay: instant ? 0 : 0.15 });
    gsap.to(s.card.scale, { x: SCALE * 0.85, y: SCALE * 0.85, duration: d });
    gsap.to(s.bar.scale, { x: 0.0001, duration: d });
  }

  private floatText(s: Slot, text: string, cls: string, delay = 0) {
    this.tmp.copy(s.card.position).setZ(0.3);
    this.tmp.y += (CARD_H * SCALE) / 4;
    const p = this.stage.toScreen(this.tmp);
    const d = document.createElement('div');
    d.className = `floater ${cls}`;
    d.textContent = text;
    d.style.left = `${p.x}px`;
    d.style.top = `${p.y}px`;
    this.floaters.append(d);
    gsap.fromTo(d, { y: 0, opacity: 0, scale: 0.6 }, { y: -50, opacity: 1, scale: 1, duration: 0.25, delay, ease: 'back.out(2)' });
    gsap.to(d, { opacity: 0, y: -80, duration: 0.5, delay: delay + 0.55, onComplete: () => d.remove() });
  }

  /** Remet toutes les cartes au repos (après un combat). */
  reset() {
    gsap.killTweensOf(this.cards.flatMap((c) => [c.position, c.rotation, c.scale]));
    this.bars.forEach((b) => (b.bar.scale.x = 1));
    this.cards.forEach((c) => {
      c.scale.setScalar(SCALE);
      c.position.z = 0;
    });
  }

  update(dt: number, time: number, tiltX: number, tiltY: number) {
    if (!this.visible) return;
    this.sparks.update(dt, this.stage.pointScale());
    for (const c of this.cards) {
      if (!c.visible) continue;
      c.update(tiltX, tiltY, time);
      c.rotation.x = -tiltY * 0.15;
      c.rotation.y = tiltX * 0.2;
    }
  }
}
