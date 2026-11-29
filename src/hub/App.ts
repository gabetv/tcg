import { SET_SIZE } from '../config';
import gsap from 'gsap';
import { accrue, registerCap } from '../game/economy';
import type { ShopScene } from '../scene/ShopScene';
import type { TycoonScene } from '../tycoon/TycoonScene';
import { TycoonPanel } from '../tycoon/TycoonPanel';
import { accrueSales, salesOf, tickOnline } from '../tycoon/sales';
import type { ArenaScene } from '../scene/ArenaScene';
import type { Stage } from '../scene/stage';
import type { Game } from '../game/Game';
import { ui } from '../ui';
import { ArenaPanel } from './ArenaPanel';
import { el, fmt, fmtDuration } from './dom';
import { ShopPanel } from './ShopPanel';

export type Tab = 'shop' | 'open' | 'binder' | 'arena';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'shop', icon: '🏪', label: 'Boutique' },
  { id: 'open', icon: '✨', label: 'Ouvrir' },
  { id: 'binder', icon: '📒', label: 'Classeur' },
  { id: 'arena', icon: '⚔️', label: 'Arène' },
];

/** Le hub : 4 onglets, HUD pièces/boosters, boutique qui tourne en continu, sauvegarde régulière. */
export class App {
  tab: Tab | null = null;
  private shop: ShopPanel;
  private arena: ArenaPanel;
  private tpanel: TycoonPanel | null = null;
  private tabButtons = new Map<Tab, HTMLButtonElement>();
  private lastUi = 0;
  private lastSave = 0;

  constructor(
    private game: Game,
    private shopScene: ShopScene,
    private arenaScene: ArenaScene,
    stage: Stage,
    private tycoon: TycoonScene | null = null,
  ) {
    let lastPulse = 0;
    this.shop = new ShopPanel(game, () => this.hud(), shopScene, (n) =>
      shopScene.playCollect(n, () => {
        const now = performance.now();
        if (now - lastPulse < 60) return;
        lastPulse = now;
        gsap.fromTo('#coins', { scale: 1.18 }, { scale: 1, duration: 0.25, ease: 'back.out(3)' });
      }),
    );
    this.arena = new ArenaPanel(game, () => this.hud(), { scene: arenaScene, mood: (d) => stage.mood(d) });
    document.getElementById('panels')!.append(this.shop.root, this.arena.root);

    const nav = document.getElementById('tabs')!;
    for (const t of TABS) {
      const b = el('button', { onClick: () => this.setTab(t.id) }, el('span', { class: 'ico', text: t.icon }), el('span', { text: t.label }));
      this.tabButtons.set(t.id, b);
      nav.append(b);
    }

    if (tycoon) {
      // Boutique de gestion : le panneau du bas remplace la caisse ; ce qui restait dans la caisse est encaissé
      document.body.classList.add('tycoon');
      this.tpanel = new TycoonPanel(game, () => this.hud(), this.shop);
      this.shop.root.append(this.tpanel.root);
      this.tpanel.attach(tycoon);
      const e = game.economy;
      salesOf(e);
      if (e.register >= 1) {
        e.coins += Math.floor(e.register);
        e.register = 0;
      }
      const away = accrueSales(e, game.collection.owned, Date.now());
      if (away.seconds > 60 && away.sold >= 1) {
        const empty = away.emptySeconds > 600 ? ` Les rayons sont vides depuis ${fmtDuration(away.emptySeconds)} : pense au réassort !` : '';
        const helper = away.restocked > 0 ? ` Ton magasinier a commandé ${fmt(away.restocked)} articles.` : '';
        this.modal(`Pendant ton absence (${fmtDuration(away.seconds)}), tes clients ont acheté ${fmt(away.sold)} articles : +🪙 ${fmt(away.gained)}.${helper}${empty}`);
      }
    } else {
      // Revenus pendant l'absence : même calcul que l'en-ligne
      const away = accrue(game.economy, game.collection.owned, Date.now());
      if (away.seconds > 60 && away.gained >= 1) {
        this.modal(`Pendant ton absence (${fmtDuration(away.seconds)}), ta boutique a rempli la caisse de 🪙 ${fmt(away.gained)}.`);
      }
    }
    game.persist();
    addEventListener('visibilitychange', () => document.hidden && this.save());
    addEventListener('pagehide', () => this.save());
    this.hud();
  }

  setTab(t: Tab) {
    if (t === this.tab) return;
    if (!this.game.canLeave() || this.arena.busy) {
      ui.hint(this.arena.busy ? 'Combat en cours…' : 'Termine d’abord ton booster');
      return;
    }
    this.tab = t;
    this.tabButtons.forEach((b, id) => b.classList.toggle('on', id === t));
    this.shop.root.hidden = t !== 'shop';
    this.arena.root.hidden = t !== 'arena';
    document.body.dataset.tab = t;
    this.shopScene.show(t === 'shop' && !this.tycoon);
    this.tycoon?.show(t === 'shop');
    if (t === 'shop') {
      this.game.leave();
      this.shop.close();
      this.shop.render();
      if (this.tycoon) ui.hint('');
    } else if (t === 'arena') {
      this.game.leave();
      this.arena.render();
    } else if (t === 'open') this.game.enterOpen();
    else this.game.enterBinder();
  }

  /** Compteurs du haut : pièces, boosters, collection. */
  /** Un booster ouvert compte pour les missions de la boutique. */
  boosterOpened() {
    this.tpanel?.noteOpened();
  }

  hud() {
    const e = this.game.economy;
    document.getElementById('coins')!.innerHTML = `<i class="ico">🪙</i>${fmt(e.coins)}`;
    document.getElementById('packs')!.innerHTML = `<i class="ico">🎴</i>${e.packs.standard + e.packs.premium}${e.packs.premium ? ` (${e.packs.premium}✦)` : ''}`;
    ui.counter(this.game.collection.owned, SET_SIZE);
    const openBtn = this.tabButtons.get('open');
    if (openBtn) openBtn.dataset.badge = String(e.packs.standard + e.packs.premium || '');
  }

  /** Toucher un objet de la boutique : bocal = encaisser, le reste ouvre sa fiche ; ailleurs = fermer. */
  tap(x: number, y: number) {
    if (this.tab !== 'shop' || this.tycoon) return;
    const st = this.shopScene.pick(x, y);
    if (st) this.shop.touch(st);
    else this.shop.close();
  }

  /** Glisser dans la boutique : on se déplace dans la pièce. */
  drag(dxPx: number) {
    if (this.tab === 'shop' && !this.tycoon) this.shopScene.panBy(dxPx);
  }

  /** Appelé à chaque image : la caisse se remplit en continu, le bocal suit. */
  tick(now: number, dt: number, time: number, tiltX: number, tiltY: number) {
    const e = this.game.economy;
    const owned = this.game.collection.owned;
    // En mode gestion, l'argent vient des clients à l'écran : on avance seulement l'horloge
    if (this.tycoon) tickOnline(e, Date.now());
    else accrue(e, owned, Date.now());
    if (this.tab === 'shop' && this.tycoon) this.tycoon.update(dt);
    else if (this.tab === 'shop') {
      this.shopScene.setFill(e.register / registerCap(e, owned));
      this.shopScene.update(dt, time, tiltX, tiltY);
    }
    this.arenaScene.update(dt, time, tiltX, tiltY);
    if (now - this.lastUi > 250) {
      this.lastUi = now;
      if (this.tab === 'shop') this.shop.tick();
      if (this.tab === 'shop') this.tpanel?.tick();
      if (this.tab === 'arena') this.arena.tick();
    }
    if (now - this.lastSave > 15000) {
      this.lastSave = now;
      this.save();
    }
  }

  private save() {
    this.game.persist();
  }

  private modal(text: string) {
    const m: HTMLElement = el('div', { class: 'modal' });
    m.append(el('div', { class: 'card' }, el('p', { text }), el('button', { class: 'primary wide', text: 'Super !', onClick: () => m.remove() })));
    document.body.append(m);
  }
}
