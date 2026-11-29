import * as THREE from 'three';
import gsap from 'gsap';
import { CONFIG, RARITIES, RARITY_GLOW } from '../config';
import { CARD_H, CARD_W, CardMesh, canvasTexture } from '../card/CardMesh';
import { drawFace } from '../card/faceCanvas';
import { Rays } from '../fx/Rays';
import { Sparks } from '../fx/Sparks';
import { Binder, SLOT_W, type MiniFace } from '../scene/Binder';
import { PACK_W, Pack, TEAR_Y } from '../scene/Pack';
import type { Stage } from '../scene/stage';
import { ui, type Action } from '../ui';
import { buzz, sfx } from '../audio/sfx';
import { CATALOG, cardByNum, type CardDef } from './catalog';
import { Collection, pageOf, slotOf, type AddResult } from './collection';
import { boosterPrice, boxPrice, buyBooster, buyBox, takePack, type EconomyState } from './economy';
import { fmt } from '../hub/dom';
import { drawPack } from './packs';
import { RARITY_NAMES, packGoodie } from './goodies';
import type { Rng } from './rng';
import { writeSave, type SaveData } from './storage';

export type Phase = 'idle' | 'opening' | 'reveal' | 'summary' | 'storing' | 'binder' | 'empty' | 'away';

export interface GameHooks {
  /** Pièces, boosters ou collection ont changé : rafraîchir le HUD. */
  onChange: () => void;
  /** Plus de boosters : aller à la boutique. */
  goShop: () => void;
  /** Un booster vient d'être ouvert (missions du jour). */
  opened?: () => void;
}

const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
const AUTO_KEY = 'pd-auto-open';
const readAuto = () => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};
const SUMMARY_SCALE = 0.42;
const STACK_Z = -0.6;

/**
 * Le parcours complet en boîtes grises :
 * idle (booster sur la table) → opening (déchirure) → reveal (5 cartes, la meilleure en dernier)
 * → summary (récap, badges NOUVELLE) → storing (vol vers les pochettes) → binder (pages) → idle
 */
export class Game {
  phase: Phase = 'idle';
  readonly collection: Collection;
  readonly economy: EconomyState;
  /** Le booster posé sur la table est-il premium (épique ou mieux garantie) ? */
  premium = false;
  private readonly pack: Pack;
  private readonly binder: Binder;
  private readonly sparks = new Sparks(600);
  private readonly flakes = new Sparks(300, false);
  private readonly rays = new Rays(9);
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private lastTear = 0;
  /** Forcer la rareté de la 5e carte (captures pour les critiques) : ?hit=0..4 */
  forceHit: number | undefined;
  private cards: CardMesh[] = [];
  private drawn: CardDef[] = [];
  private results: AddResult[] = [];
  /** Objet de collection trouvé dans ce booster (ou null) */
  private goodie: ReturnType<typeof packGoodie> = null;
  private revealIdx = 0;
  private busy = false;
  private drag: { x0: number; x: number; dragging: boolean } | null = null;
  private readonly minis = new Map<number, { mini: MiniFace; count: number }>();
  private completeBefore = new Set<number>();
  private readonly tmp = new THREE.Vector3();
  /** Ouverture automatique : déchire, révèle et enchaîne les boosters (réglage mémorisé). */
  auto = readAuto();
  /** « Tout révéler » pour le booster en cours seulement */
  private fast = false;
  private revealing = false;

  constructor(
    private stage: Stage,
    private images: Map<string, HTMLImageElement>,
    private rng: Rng,
    save: SaveData,
    private hooks: GameHooks,
  ) {
    this.collection = save.collection;
    this.economy = save.economy;
    this.pack = new Pack(images.get(CATALOG[0].art ?? '') ?? null);
    this.binder = new Binder(this.collection, (n) => this.miniFace(n));
    this.binder.position.z = -0.3;
    this.rays.position.z = -0.25;
    this.rays.intensity = 0;
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(PACK_W * 1.6, PACK_W * 2.1),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.6 }),
    );
    this.shadow.position.set(0.22, -0.32, -1.1);
    stage.scene.add(this.shadow, this.rays, this.pack, this.binder, this.sparks, this.flakes);
  }

  /** Banc d'essai : place la déchirure à p (0..1) sans geste. */
  debugTear(p: number) {
    if (this.phase !== 'idle') return;
    // Simule un glissé du doigt jusqu'à p (éclats compris), sans relâcher
    this.drag = { x0: 0, x: 0, dragging: true };
    this.move(p * PACK_W * this.stage.view.pxPerUnit * 0.8);
    this.drag = null;
  }

  /** Rend visible tout ce qui doit être compilé avant de jouer, le temps d'un renderer.compile. */
  prepareForCompile(on: boolean) {
    this.binder.visible = on;
    if (on) this.binder.showPage(0);
  }

  start() {
    this.toIdle();
  }

  /** Sauvegarde collection + économie. */
  persist() {
    writeSave({ collection: this.collection, economy: this.economy });
  }

  get packsLeft() {
    return this.economy.packs.standard + this.economy.packs.premium;
  }

  /** On peut changer d'onglet seulement hors d'une ouverture en cours. */
  canLeave() {
    return !this.busy && (this.phase === 'idle' || this.phase === 'empty' || this.phase === 'binder' || this.phase === 'away');
  }

  /** Onglet « Ouvrir ». */
  enterOpen() {
    if (this.phase === 'idle' && this.pack.visible) return;
    this.toIdle();
  }

  /** Onglet « Classeur ». */
  enterBinder() {
    this.hideTable();
    this.stage.mood(false);
    this.binder.showPage(this.binder.page);
    this.binder.visible = true;
    this.binder.rotation.set(0, 0, 0);
    this.toBinder();
  }

  /** Onglets Boutique et Arène : la scène 3D se vide. */
  leave() {
    this.hideTable();
    this.binder.visible = false;
    this.phase = 'away';
    this.stage.mood(false);
    ui.hint('');
    ui.actions([]);
    ui.badges([]);
  }

  /** Après une vente : les miniatures et compteurs du classeur suivent. */
  refreshBinder() {
    this.binder.refresh();
  }

  private hideTable() {
    ui.rarityHide();
    this.pack.visible = false;
    this.shadow.visible = false;
    this.cards.forEach((c) => c.dispose());
    this.cards = [];
  }

  // ---------- Entrées ----------
  down(x: number) {
    this.drag = { x0: x, x, dragging: false };
    if (this.phase === 'idle' && !this.busy) {
      this.pack.shiver(this.best);
      sfx('rustle');
      // Le paquet vibre plus fort quand il cache une carte rare
      if (this.best >= 2) buzz(15 + this.best * 10);
    }
  }

  move(x: number) {
    if (!this.drag) return;
    const dx = x - this.drag.x0;
    this.drag.x = x;
    if (Math.abs(dx) > 6) this.drag.dragging = true;
    if (this.phase !== 'idle' || this.busy) return;
    this.tearTo(THREE.MathUtils.clamp(dx / (PACK_W * this.stage.view.pxPerUnit * 0.8), 0, 1));
  }

  /** Avance la déchirure jusqu'à p (0..1), éclats compris. */
  private tearTo(p: number) {
    if (p > this.lastTear + 0.015) sfx('rip', 0, p);
    this.pack.setProgress(p);
    // Éclats de papier au bout de la déchirure, proportionnels à l'avancée
    if (CONFIG.tearFlakes && p > this.lastTear + 0.01) {
      const n = Math.min(12, Math.ceil((p - this.lastTear) * 60));
      this.pack.tearPoint(this.tmp);
      for (const color of ['#d9d1e2', '#ffc3b0', '#a9dcc6']) {
        this.flakes.emit(this.tmp, { count: Math.ceil(n / 3), color, speed: 1.3, dir: new THREE.Vector3(0.3, 0.8, 0.5), spread: 0.8, size: 0.04, life: 0.7, gravity: 4 });
      }
      const g = RARITY_GLOW[this.best];
      if (this.best >= 2) this.sparks.emit(this.tmp, { count: 2, color: g.color, hdr: g.k * 1.5, speed: 1.4, dir: new THREE.Vector3(0, 1, 0.3), spread: 0.6, size: 0.05, life: 0.8, gravity: 0.5 });
    }
    this.lastTear = Math.max(this.lastTear, p);
  }

  /** Rareté de la meilleure carte du paquet en attente. */
  private get best() {
    return this.drawn.length ? this.drawn[this.drawn.length - 1].rarity : 0;
  }

  up() {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if ((this.auto || this.fast) && (this.phase === 'idle' || this.phase === 'opening' || this.phase === 'reveal' || this.phase === 'summary')) {
      this.fast = false;
      if (this.auto) this.setAuto(false);
      return;
    }
    if (this.busy) return;
    if (this.phase === 'idle') {
      if (this.pack.progress >= 0.6) this.open();
      else if (d.dragging) this.pack.springBack();
      else this.nudgePack();
      return;
    }
    if (!d.dragging && this.phase === 'reveal') this.revealStep();
    // Classeur : glisser vers la gauche = page suivante
    if (d.dragging && this.phase === 'binder' && Math.abs(d.x - d.x0) > 50) this.turn(d.x < d.x0 ? 1 : -1);
  }

  /** Action par défaut de chaque étape (clavier, tests). */
  advance() {
    if (this.busy) return this.phase;
    if (this.phase === 'idle') this.open();
    else if (this.phase === 'reveal') this.revealStep();
    else if (this.phase === 'summary') this.store();
    else if (this.phase === 'binder' && this.packsLeft > 0) this.toIdle();
    return this.phase;
  }

  /** Allume / éteint l'ouverture automatique (et reprend là où on en est). */
  setAuto(on: boolean) {
    this.auto = on;
    try {
      localStorage.setItem(AUTO_KEY, on ? '1' : '0');
    } catch {
      /* stockage indisponible : le réglage vaut pour cette visite */
    }
    if (this.phase === 'summary') return this.summaryUi();
    if (this.phase === 'idle' || this.phase === 'opening' || this.phase === 'reveal') this.openUi();
    if (!on) return;
    if (this.phase === 'idle' && !this.busy) this.autoTear();
    else if (this.phase === 'reveal') this.runReveal();
  }

  /** Boutons pendant l'ouverture : « Tout révéler » et l'interrupteur d'ouverture auto. */
  private openUi() {
    const list: Action[] = [];
    if (this.phase === 'reveal' && !this.auto && !this.fast) list.push({ label: '⚡ Tout révéler', onClick: () => this.revealAll() });
    list.push({ label: this.auto ? '⏸ Stop auto' : '⏩ Ouverture auto', primary: this.auto, onClick: () => this.setAuto(!this.auto) });
    if (this.phase === 'idle' && !this.auto) list.push(this.buyAction(false));
    ui.actions(list);
    if (this.auto) ui.hint(`Ouverture auto${this.packsLeft ? ` · ${this.packsLeft} en réserve` : ''} · touche pour arrêter`);
  }

  /** Le paquet se déchire tout seul. */
  private async autoTear() {
    if (this.phase !== 'idle' || this.busy) return;
    this.busy = true;
    const o = { p: this.pack.progress };
    await gsap.to(o, { p: 1, duration: 0.55, ease: 'power1.in', onUpdate: () => this.tearTo(o.p) });
    this.busy = false;
    if (this.phase === 'idle') this.open();
  }

  /** Révèle les cartes l'une après l'autre ; on s'attarde sur les rares. */
  private async runReveal() {
    if (this.revealing) return;
    this.revealing = true;
    while (this.phase === 'reveal' && (this.auto || this.fast)) {
      const c = this.cards[this.revealIdx];
      if (!c) break;
      const flip = !c.faceUp;
      await this.revealStep();
      if (this.phase !== 'reveal') break;
      if (this.auto) ui.hint('Ouverture auto · touche pour arrêter');
      const k = this.fast && !this.auto ? 0.5 : 1;
      await wait(!flip ? 0.12 : (c.rarity >= 3 ? 1.7 : c.rarity >= 2 ? 0.75 : 0.25) * k);
    }
    this.revealing = false;
  }

  private revealAll() {
    if (this.phase !== 'reveal') return;
    this.fast = true;
    this.openUi();
    this.runReveal();
  }

  /** Booster suivant sans passer par le classeur : les cartes y sont déjà rangées. */
  private nextPack() {
    if (this.phase !== 'summary' || this.busy) return;
    this.busy = true;
    ui.badges([]);
    ui.actions([]);
    ui.hint('');
    const cards = this.cards;
    this.cards = [];
    cards.forEach((c, i) => {
      gsap.to(c.position, { y: -this.stage.view.h / 2 - CARD_H, duration: 0.35, delay: i * 0.04, ease: 'power2.in' });
    });
    gsap.delayedCall(0.6, () => {
      cards.forEach((c) => c.dispose());
      this.binder.refresh();
      this.hooks.onChange();
      this.toIdle();
    });
  }

  /** Récap : booster suivant (bouton principal), ou ranger dans le classeur ; en auto on enchaîne. */
  private summaryUi() {
    const fresh = this.results.filter((r) => r.isNew).length;
    const g = this.goodie;
    const said = (fresh ? `${fresh} nouvelle${fresh > 1 ? 's' : ''} carte${fresh > 1 ? 's' : ''} !` : 'Que des doublons cette fois') + (g ? ` · 🎁 Bonus : ${g.def.name} (${RARITY_NAMES[g.def.rarity]})${g.isNew ? ' — nouveau !' : ''}` : '');
    if (g) {
      sfx(g.def.rarity >= 2 ? 'legend' : 'epic', 0.6);
      buzz([30, 30, 90]);
    }
    if (this.auto) {
      ui.hint(`${said} · ${this.packsLeft ? 'suivant…' : 'c’était le dernier'}`);
      ui.actions([{ label: '⏸ Stop auto', primary: true, onClick: () => this.setAuto(false) }]);
      const id = this.results;
      gsap.delayedCall(this.results.some((r) => r.isNew) ? 1.8 : 1.2, () => {
        if (this.phase !== 'summary' || !this.auto || this.busy || this.results !== id) return;
        if (this.packsLeft > 0) this.nextPack();
        else this.store();
      });
      return;
    }
    ui.hint(said);
    ui.actions(
      this.packsLeft > 0
        ? [
            { label: 'Ranger', onClick: () => this.store() },
            { label: `Booster suivant (${this.packsLeft})`, primary: true, onClick: () => this.nextPack() },
            { label: '⏩ Auto', onClick: () => this.setAuto(true) },
          ]
        : [{ label: 'Ranger dans le classeur', primary: true, onClick: () => this.store() }],
    );
  }

  reset() {
    this.collection.clear();
    this.persist();
    this.minis.forEach((m) => {
      m.mini.face.dispose();
      m.mini.mask.dispose();
    });
    this.minis.clear();
    this.binder.refresh();
    this.hooks.onChange();
  }

  // ---------- Étapes ----------
  private toIdle() {
    this.busy = false;
    this.fast = false;
    this.binder.visible = false;
    if (this.packsLeft < 1) return this.toEmpty();
    this.phase = 'idle';
    this.shadow.visible = true;
    this.stage.mood(true);
    // Le contenu est tiré dès que le paquet arrive : la lueur et le frisson peuvent annoncer la rareté.
    // Les boosters premium (des boîtes) passent en premier.
    this.premium = this.economy.packs.premium > 0;
    this.drawn = drawPack(this.rng, CATALOG, this.forceHit, this.premium);
    const g = RARITY_GLOW[this.best];
    this.pack.setGlow(g.color, g.k);
    this.lastTear = 0;
    this.pack.reset();
    this.pack.position.y = this.stage.view.h;
    gsap.to(this.pack.position, { y: 0, duration: 0.6, ease: 'bounce.out' });
    sfx('thud', 0.3);
    this.hooks.onChange();
    ui.hint(`${this.premium ? 'Booster premium ✦ · ' : ''}Glisse le doigt le long du haut du paquet pour le déchirer`);
    ui.badges([]);
    this.openUi();
    if (this.auto) gsap.delayedCall(0.7, () => this.auto && this.autoTear());
  }

  private toEmpty() {
    this.phase = 'empty';
    this.hideTable();
    this.stage.mood(false);
    const can = this.economy.coins >= boosterPrice(this.economy);
    ui.hint(can ? 'Plus de boosters ! Achètes-en directement ici.' : `Plus de boosters, et pas assez de pièces (🪙 ${fmt(boosterPrice(this.economy))} le booster) : ta boutique t’en rapporte.`);
    ui.actions([this.buyAction(true), { label: `🎁 Boîte ×10 · 🪙 ${fmt(boxPrice(this.economy))}`, onClick: () => this.buy(true) }, { label: 'Boutique', onClick: () => this.hooks.goShop() }]);
    ui.badges([]);
  }

  /** Bouton « acheter un booster » de la table d'ouverture. */
  private buyAction(primary: boolean): Action {
    return { label: `🛒 Booster · 🪙 ${fmt(boosterPrice(this.economy))}`, primary, onClick: () => this.buy(false) };
  }

  /** Achat direct depuis l'onglet Ouvrir : le paquet arrive sur la table. */
  private buy(box: boolean) {
    if (this.busy) return;
    if (!(box ? buyBox(this.economy) : buyBooster(this.economy))) {
      ui.hint(`Pas assez de pièces : il faut 🪙 ${fmt(box ? boxPrice(this.economy) : boosterPrice(this.economy))}`);
      return;
    }
    this.persist();
    this.hooks.onChange();
    if (this.phase === 'empty' || this.phase === 'binder') this.toIdle();
    else if (this.phase === 'idle') {
      ui.hint(`${box ? '🎁 10 boosters' : '🎴 1 booster'} de plus · ${this.packsLeft} en réserve`);
      this.openUi();
    }
  }

  private nudgePack() {
    this.pack.setProgress(0.18);
    this.pack.springBack();
  }

  private async open() {
    if (!takePack(this.economy, this.premium)) return this.toEmpty();
    this.hooks.opened?.();
    this.persist();
    this.hooks.onChange();
    this.busy = true;
    this.phase = 'opening';
    ui.hint('');
    this.openUi();
    this.revealIdx = 0;
    this.cards = this.drawn.map((def, i) => {
      const c = new CardMesh(this.stage.renderer);
      c.setFace(def, def.rarity, def.art ? (this.images.get(def.art) ?? null) : null);
      // Dans le paquet : plus petites que la zone bombée, entre la face avant et le dos, la n°0 devant
      c.position.set(0, -0.05, -i * 0.01);
      c.scale.setScalar(0.85);
      this.pack.add(c); // enfant du paquet tant qu'elle est dedans : elle suit son inclinaison
      return c;
    });

    const torn = this.pack.tearOff();
    sfx('tear');
    buzz(this.best >= 3 ? [30, 40, 60] : 25);
    if (CONFIG.burst && this.best >= 2) {
      const g = RARITY_GLOW[this.best];
      this.tmp.set(0, TEAR_Y + 0.1, 0.1);
      this.pack.localToWorld(this.tmp);
      this.sparks.emit(this.tmp, { count: 20 + this.best * 15, color: g.color, hdr: g.k * 1.6, speed: 2.6, dir: new THREE.Vector3(0, 1, 0.2), spread: 0.9, size: 0.06, life: 1.1, gravity: 1.5 });
    }
    await torn;
    // Les cartes quittent le paquet en gardant leur position à l'écran
    this.pack.rotation.set(0, 0, 0);
    this.cards.forEach((c) => this.stage.scene.attach(c));
    // Les cartes sortent par le haut pendant que le paquet tombe
    this.cards.forEach((c, i) => {
      gsap.to(c.position, { y: 1.1, duration: 0.35, delay: i * 0.03, ease: 'power2.out' });
    });
    sfx('cards');
    gsap.to(this.pack.position, { y: -this.stage.view.h - 2, duration: 0.6, delay: 0.15, ease: 'power2.in' });
    await wait(0.45);
    this.cards.forEach((c, i) => {
      // La carte active est devant ; la pile attend en retrait pour que l'inclinaison ne la traverse pas
      gsap.to(c.position, { y: 0, z: i === 0 ? 0.1 : STACK_Z + (4 - i) * 0.015, duration: 0.4, ease: 'back.out(1.6)' });
      gsap.to(c.rotation, { z: (i - 2) * 0.012, duration: 0.4 });
      gsap.to(c.scale, { x: 1, y: 1, z: 1, duration: 0.4 });
    });
    await wait(0.4);
    this.pack.visible = false;
    this.pack.setProgress(0);
    this.phase = 'reveal';
    this.busy = false;
    ui.hint('Touche pour révéler');
    this.openUi();
    if (this.auto) this.runReveal();
  }

  private async revealStep() {
    const c = this.cards[this.revealIdx];
    if (!c) return;
    const isHit = this.revealIdx === this.cards.length - 1;
    if (!c.faceUp) {
      this.busy = true;
      if (isHit && c.rarity >= 2) await this.anticipate(c);
      const flipped = c.flip(true);
      sfx('flip');
      if (c.rarity >= 3) {
        await wait(CONFIG.flipDuration * 0.45);
        this.celebrate(c);
        this.showRarity(c);
      }
      await flipped;
      if (c.rarity < 3) {
        this.showRarity(c);
        sfx('reveal', 0, c.rarity);
        if (c.rarity >= 2) buzz(20);
      }
      this.busy = false;
      ui.hint(isHit ? 'Touche pour voir ton booster' : 'Touche pour la suivante');
      return;
    }
    // Carte déjà vue : elle part sur la droite, la suivante est prête
    ui.rarityHide();
    if (this.rays.visible) gsap.to(this.rays, { intensity: 0, duration: 0.3 });
    this.stage.dim(1);
    gsap.to(c.position, { x: this.stage.view.w / 2 + CARD_W, y: '+=0.4', duration: 0.35, ease: 'power2.in' });
    sfx('swish');
    gsap.to(c.rotation, { z: -0.35, duration: 0.35 });
    this.revealIdx++;
    const next = this.cards[this.revealIdx];
    if (next) gsap.to(next.position, { z: 0.1, duration: 0.25, ease: 'power2.out' });
    if (this.revealIdx === this.cards.length) {
      this.busy = true;
      await wait(0.3);
      this.toSummary();
    } else {
      ui.hint(this.revealIdx === this.cards.length - 1 ? 'La dernière…' : 'Touche pour révéler');
    }
  }

  /** Bandeau « ★★★★★ LÉGENDAIRE » juste sous la carte révélée. */
  private showRarity(c: CardMesh) {
    const r = RARITIES[c.rarity];
    this.tmp.set(0, -CARD_H / 2, c.position.z);
    const p = this.stage.toScreen(this.tmp);
    ui.rarity(c.rarity, r.stars, r.label, p.x, p.y + 14);
  }

  /** La carte tremble avant de se retourner : plus la rareté est haute, plus ça tremble. */
  private anticipate(c: CardMesh): Promise<void> {
    const amp = 0.02 + 0.025 * (c.rarity - 2);
    ui.hint('…');
    // Durée du tremblement (répétitions × aller-retour), pour caler la montée du son dessus
    sfx('riser', 0, (8 + c.rarity * 2 + 1) * 0.045);
    buzz([10, 60, 10, 60, 10, 60]);
    return new Promise((done) => {
      gsap.fromTo(
        c.position,
        { x: -amp },
        { x: amp, duration: 0.045, repeat: 8 + c.rarity * 2, yoyo: true, ease: 'sine.inOut', onComplete: () => { c.position.x = 0; done(); } },
      );
    });
  }

  /** Épique et légendaire : hitstop, flash, coup de zoom, rayons, gerbe, secousse, fond assombri. */
  private celebrate(c: CardMesh) {
    const legendary = c.rarity === 4;
    const g = RARITY_GLOW[c.rarity];
    gsap.globalTimeline.pause();
    setTimeout(() => gsap.globalTimeline.resume(), 70); // hitstop
    // L'éclair se passe derrière la carte (rayons qui explosent puis retombent) : la carte reste nette.
    // Le voile HTML ne touche que les bords de l'écran, brièvement.
    ui.flash(legendary ? '#fff3c4' : '#ffffff', legendary ? 0.55 : 0.35, 0.3);
    sfx(legendary ? 'legend' : 'epic');
    buzz(legendary ? [60, 50, 120, 50, 200] : [50, 40, 90]);
    gsap.fromTo(c.scale, { x: legendary ? 1.14 : 1.08, y: legendary ? 1.14 : 1.08 }, { x: 1, y: 1, duration: 0.8, ease: 'elastic.out(1, 0.4)' });
    if (CONFIG.rays) {
      this.rays.setColor(g.color);
      this.rays.position.set(c.position.x, c.position.y, c.position.z - 0.35);
      gsap.fromTo(this.rays, { intensity: g.k * (legendary ? 3.2 : 2.2) }, { intensity: g.k * 0.6, duration: 1.4, ease: 'expo.out' });
      gsap.fromTo(this.rays.scale, { x: 0.6, y: 0.6 }, { x: 1, y: 1, duration: 0.5, ease: 'expo.out' });
    }
    if (CONFIG.burst) {
      this.tmp.set(c.position.x, c.position.y, c.position.z + 0.2);
      this.sparks.emit(this.tmp, { count: legendary ? 120 : 60, color: g.color, hdr: g.k * 1.8, speed: legendary ? 4.5 : 3.2, spread: 1, size: 0.07, life: 1.3, gravity: 2 });
      this.sparks.emit(this.tmp, { count: legendary ? 40 : 15, color: '#ffffff', hdr: 2.5, speed: 2, spread: 1, size: 0.05, life: 0.8, gravity: 1 });
    }
    if (legendary) {
      this.stage.shake(0.06, 0.6);
      this.stage.dim(0.45, 0.25);
    }
  }

  private toSummary() {
    this.phase = 'summary';
    this.stage.mood(false);
    this.stage.dim(1);
    // Pages déjà complètes avant ce booster : seules les nouvelles complétions seront fêtées
    this.completeBefore = new Set(
      Array.from({ length: this.binder.pages }, (_, p) => p).filter((p) => this.binder.pageOwned(p) === this.binder.pageSize(p)),
    );
    this.results = this.collection.add(this.drawn.map((d) => d.num));
    // Parfois un objet de collection en prime (plus souvent dans un premium)
    this.goodie = packGoodie(this.economy, this.rng, this.premium);
    this.persist();
    const s = SUMMARY_SCALE;
    const cw = CARD_W * s;
    const spacing = Math.min(cw * 1.08, (this.stage.view.w * 0.94 - cw) / 4);
    this.cards.forEach((c, i) => {
      c.position.set(-this.stage.view.w / 2 - CARD_W, 0.3, i * 0.02);
      gsap.to(c.position, { x: (i - 2) * spacing, y: 0.25 - Math.abs(i - 2) * 0.07, duration: 0.5, delay: i * 0.07, ease: 'back.out(1.3)' });
      gsap.to(c.rotation, { z: -(i - 2) * 0.07, duration: 0.5, delay: i * 0.07 });
      gsap.to(c.scale, { x: s, y: s, z: s, duration: 0.5, delay: i * 0.07 });
    });
    ui.badges(this.results.map((r) => (r.isNew ? 'NOUVELLE' : `×${r.count}`)));
    if (this.results.some((r) => r.isNew)) sfx('newcard', 0.5);
    this.hooks.onChange();
    this.fast = false;
    this.busy = false;
    this.summaryUi();
  }

  private async store() {
    if (this.phase !== 'summary' || this.busy) return;
    this.busy = true;
    this.phase = 'storing';
    ui.actions([]);
    ui.badges([]);
    ui.hint('');
    // Une page après l'autre ; celle de la meilleure carte en dernier
    const hitPage = pageOf(this.drawn[this.drawn.length - 1].num);
    const pages = [...new Set(this.drawn.map((d) => pageOf(d.num)))].filter((p) => p !== hitPage).sort((x, y) => x - y);
    pages.push(hitPage);
    this.binder.showPage(pages[0], this.drawn.map((d) => d.num));
    this.binder.visible = true;
    this.shadow.visible = false;
    this.binder.rotation.set(0, 0, 0);
    gsap.fromTo(this.binder.scale, { x: 0.9, y: 0.9, z: 0.9 }, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(2)' });
    await wait(0.3);

    const s = SLOT_W / CARD_W;
    for (const [k, page] of pages.entries()) {
      ui.hint(`Page ${page + 1}`);
      if (k > 0) await this.binder.turnTo(page);
      const idx = this.drawn.map((d, i) => (pageOf(d.num) === page ? i : -1)).filter((i) => i >= 0);
      await Promise.all(
        idx.map(
          (i, j) =>
            new Promise<void>((done) => {
              const c = this.cards[i];
              const def = this.drawn[i];
              const target = this.binder.slotWorld(slotOf(def.num));
              const tl = gsap.timeline({
                delay: j * 0.12,
                onComplete: () => {
                  this.binder.reveal(def.num);
                  c.dispose();
                  done();
                },
              });
              // Vol au-dessus de la pochette, puis glissement vers le bas dans le plastique
              tl.to(c.position, { x: target.x, y: target.y + 0.25, z: target.z + 0.12, duration: 0.42, ease: 'power3.inOut' });
              tl.to(c.rotation, { x: 0, y: 0, z: 0, duration: 0.42 }, '<');
              tl.to(c.scale, { x: s, y: s, z: s, duration: 0.42, ease: 'power2.inOut' }, '<');
              tl.to(c.position, { y: target.y, z: target.z + 0.01, duration: 0.16, ease: 'power2.out' });
            }),
        ),
      );
      if (this.binder.pageOwned(page) === this.binder.pageSize(page) && !this.completeBefore.has(page)) {
        this.binder.celebratePage();
        this.tmp.copy(this.binder.slotWorld(4)).setZ(0.4);
        this.sparks.emit(this.tmp, { count: 80, color: '#ffd54a', hdr: 2.5, speed: 3, spread: 1, size: 0.06, life: 1.2, gravity: 1.5 });
        ui.hint('Page complète !');
        await wait(1.2);
      } else {
        await wait(0.25);
      }
    }
    this.cards = [];
    this.toBinder();
  }

  private toBinder() {
    this.phase = 'binder';
    this.busy = false;
    this.binderUi();
  }

  private binderUi() {
    const done = this.collection.complete;
    ui.hint(done ? 'Collection complète !' : `Page ${this.binder.page + 1}/${this.binder.pages}`);
    ui.actions([
      { label: '◀', onClick: () => this.turn(-1) },
      { label: '▶', onClick: () => this.turn(1) },
      this.packsLeft > 0
        ? { label: `Ouvrir un booster (${this.packsLeft})`, primary: true, onClick: () => this.phase === 'binder' && this.toIdle() }
        : this.buyAction(true),
    ]);
  }

  async turn(dir: number) {
    if (this.phase !== 'binder' || this.binder.turning) return;
    const target = this.binder.page + dir;
    if (target < 0 || target >= this.binder.pages) return;
    ui.hint(`Page ${target + 1}/${this.binder.pages}`);
    if (await this.binder.turn(dir)) this.binderUi();
  }

  // ---------- Miniatures du classeur ----------
  /** Miniature (face + masque holo) d'une carte possédée, avec ×N si doublons. */
  miniFace(num: number): MiniFace {
    const count = this.collection.count(num);
    const cached = this.minis.get(num);
    if (cached && cached.count === count) return cached.mini;
    if (cached) {
      cached.mini.face.dispose();
      cached.mini.mask.dispose();
    }
    const def = cardByNum(num);
    const big = drawFace(def.art ? (this.images.get(def.art) ?? null) : null, def, RARITIES[def.rarity]);
    const shrink = (src: HTMLCanvasElement) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 358;
      c.getContext('2d')!.drawImage(src, 0, 0, 256, 358);
      return c;
    };
    const face = shrink(big.face);
    if (count > 1) {
      const ctx = face.getContext('2d')!;
      ctx.fillStyle = '#4d3c52';
      ctx.beginPath();
      ctx.arc(222, 324, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 24px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${count}`, 222, 325);
    }
    const mini = { face: canvasTexture(this.stage.renderer, face, true), mask: canvasTexture(this.stage.renderer, shrink(big.mask), false) };
    this.minis.set(num, { mini, count });
    return mini;
  }

  // ---------- Boucle ----------
  update(time: number, dt: number, tiltX: number, tiltY: number) {
    this.sparks.update(dt, this.stage.pointScale());
    this.flakes.update(dt, this.stage.pointScale());
    this.rays.tick(time);
    this.shadow.position.x = 0.22 - tiltX * 0.3;
    this.shadow.position.y = -0.32 - tiltY * 0.25;
    // Au repos le paquet est tourné de trois quarts : on voit son bombé et sa tranche
    if (this.phase === 'idle' || this.phase === 'opening') this.pack.rotation.set(-tiltY * 0.22 - 0.06, tiltX * 0.28 - 0.2, 0.02);
    this.pack.updateSheen(tiltX, tiltY, time);
    const top = this.phase === 'reveal' ? this.cards[this.revealIdx] : null;
    for (const c of this.cards) {
      c.update(tiltX, tiltY, time);
      if (c === top) c.rotation.set(-tiltY * CONFIG.tiltMax, tiltX * CONFIG.tiltMax, c.rotation.z);
      else if (this.phase === 'summary') c.rotation.set(-tiltY * 0.2, tiltX * 0.2, c.rotation.z);
    }
    if (this.phase === 'binder' || this.phase === 'storing') {
      this.binder.rotation.x = -tiltY * 0.1;
      this.binder.update(tiltX, tiltY, time);
    }
    if (this.phase === 'summary') {
      this.cards.forEach((c, i) => {
        this.tmp.set(0, CARD_H / 2, 0.05);
        c.localToWorld(this.tmp);
        const p = this.stage.toScreen(this.tmp);
        ui.placeBadge(i, p.x, p.y);
      });
    }
  }
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(30,14,40,1)');
  g.addColorStop(0.5, 'rgba(30,14,40,0.55)');
  g.addColorStop(1, 'rgba(30,14,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
