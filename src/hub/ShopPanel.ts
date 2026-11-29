import { SALES } from '../tycoon/sales';
import gsap from 'gsap';
import {
  ECO,
  UPGRADES,
  boosterPrice,
  boxPrice,
  buyBooster,
  buyBox,
  buyUpgrade,
  collect,
  incomePerSecond,
  registerCap,
  registerCapSeconds,
  sellDuplicates,
  sellValue,
  upgradeCost,
  FLOORS,
  FURNITURE,
  SPOTS,
  WALLS,
  cardDisplayIncome,
  displayIncome,
  hideCard,
  isShown,
  placeFurniture,
  removeFurniture,
  showCard,
  type EconomyState,
  type FurnitureKind,
  type UpgradeId,
} from '../game/economy';
import { cardByNum } from '../game/catalog';
import type { Game } from '../game/Game';
import type { ShopPick, ShopScene, Station } from '../scene/ShopScene';
import { SPOT_POS } from '../scene/ShopFurniture';
import { STARS, el, fmt, fmt1, fmtDuration } from './dom';
import { RANKS, themeUnlocked } from '../tycoon/rank';

/** Ce que montre la fiche du bas. */
type SheetState =
  | { t: 'station'; st: Station }
  | { t: 'install'; spot: string }
  | { t: 'piece'; spot: string }
  | { t: 'pick'; spot: string; slot: number }
  | { t: 'decor' };

/**
 * Interface de la boutique 3D : une barre de caisse compacte en bas,
 * et une fiche qui s'ouvre quand on touche un objet de la pièce.
 */
export class ShopPanel {
  readonly root = el('section', { class: 'shop-ui' });
  private registerEl = el('strong', { class: 'reg' });
  private barFill = el('div', { class: 'bar-fill' });
  private incomeEl = el('div', { class: 'small muted' });
  private collectBtn = el('button', { class: 'primary', text: 'Encaisser', onClick: () => this.collect() });
  private sheet = el('div', { class: 'sheet card' });
  private open: SheetState | null = null;
  private editing = false;
  private editBtn = el('button', { class: 'edit', text: '🛠️ Aménager', onClick: () => this.toggleEdit() });
  private decorBtn = el('button', { class: 'decor', text: '🎨 Décor', onClick: () => this.show({ t: 'decor' }) });

  constructor(
    private game: Game,
    private onChange: () => void,
    private scene: ShopScene,
    private onCollected: (amount: number) => void,
  ) {
    this.sheet.hidden = true;
    const nav = (side: -1 | 1, label: string) => el('button', { class: `nav nav-${side < 0 ? 'l' : 'r'}`, text: label, onClick: () => this.scene.panTo(side) });
    this.root.append(
      nav(-1, '◀ Aile gauche'),
      nav(1, 'Aile droite ▶'),
      el('div', { class: 'edit-bar' }, this.editBtn, this.decorBtn),
      this.sheet,
      el(
        'div',
        { class: 'cashbar card' },
        el('div', { class: 'cash-info' }, el('div', {}, el('span', { text: 'Caisse ' }), this.registerEl), el('div', { class: 'bar' }, this.barFill), this.incomeEl),
        this.collectBtn,
      ),
    );
    this.decorBtn.hidden = true;
    this.render();
  }

  private get eco(): EconomyState {
    return this.game.economy;
  }

  /** Mise à jour légère (4 fois par seconde). */
  tick() {
    const owned = this.game.collection.owned;
    const cap = registerCap(this.eco, owned);
    this.registerEl.textContent = `🪙 ${fmt(this.eco.register)}`;
    this.barFill.style.width = `${Math.min(100, (this.eco.register / cap) * 100)}%`;
    const inc = incomePerSecond(this.eco, owned);
    const full = this.eco.register >= cap - 0.5;
    this.incomeEl.textContent = full ? 'Caisse pleine — encaisse pour continuer à gagner' : `+${fmt1(inc)}/s · pleine dans ${fmtDuration((cap - this.eco.register) / inc)}`;
    this.collectBtn.disabled = this.eco.register < 1;
    this.scene.tags.jar?.set('Caisse', `🪙 ${fmt(this.eco.register)}`, '#c98a12');
  }

  collect() {
    const got = collect(this.eco);
    if (got < 1) return;
    this.onCollected(got);
    this.changed();
  }

  /** Toucher un objet ou un emplacement de la pièce. */
  touch(p: ShopPick) {
    if (p === 'jar') return this.collect();
    if (p.startsWith('spot:')) {
      const spot = p.slice(5);
      if (this.eco.shop.pieces[spot]) return this.show({ t: 'piece', spot });
      if (this.editing) return this.show({ t: 'install', spot });
      return;
    }
    const st = p as Station;
    if (this.open?.t === 'station' && this.open.st === st) return this.close();
    this.show({ t: 'station', st });
  }

  private show(state: SheetState) {
    this.open = state;
    this.renderSheet();
    gsap.fromTo(this.sheet, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'back.out(2)' });
  }

  /** Mode Aménager : les emplacements libres apparaissent. */
  toggleEdit(on = !this.editing) {
    this.editing = on;
    this.editBtn.textContent = on ? '✓ Terminer' : '🛠️ Aménager';
    this.editBtn.classList.toggle('primary', on);
    this.decorBtn.hidden = !on;
    this.scene.furniture.setEditing(on);
    if (!on && (this.open?.t === 'install' || this.open?.t === 'decor')) this.close();
  }

  /** Une fiche de la boutique classique est ouverte (achats, améliorations) */
  get sheetOpen() {
    return !!this.open;
  }

  close() {
    this.open = null;
    this.renderSheet();
  }

  private changed(bump?: Station) {
    if (bump && bump !== 'jar') this.scene.bump(bump);
    this.game.persist();
    this.onChange();
    this.render();
  }

  private dupes() {
    const c = this.game.collection;
    let cards = 0;
    let coins = 0;
    for (const n of c.nums()) {
      const extra = c.count(n) - 1;
      cards += extra;
      coins += extra * sellValue(n);
    }
    return { cards, coins };
  }

  private upgradeLine(id: UpgradeId, level = this.eco.upgrades[id]) {
    const owned = this.game.collection.owned;
    switch (id) {
      case 'counter':
        // Boutique de gestion : ce que les ventes rapportent à l'heure (prix conseillé, boutique bien notée)
        if (this.eco.mode === 'tycoon') return `≈ ${fmt(SALES.boost * (ECO.baseIncome + ECO.incomePerLevel * level) * 3600)} pièces/h de ventes`;
        return `+${fmt1(ECO.baseIncome + ECO.incomePerLevel * level)}/s de base`;
      case 'showcase':
        return `+${Math.round(owned * ECO.collectionBonus * (1 + 0.5 * level) * 100)} % (collection)`;
      case 'vault':
        return `caisse pleine en ${ECO.baseOfflineHours + 4 * level} h`;
      case 'supplier':
        return `−${5 * level} % sur les boosters`;
    }
  }

  /** Étiquettes 3D + fiche ouverte. */
  render() {
    this.tick();
    const e = this.eco;
    const d = this.dupes();
    const up = (id: UpgradeId) => ({ level: e.upgrades[id], line: `${this.upgradeLine(id)}${Number.isFinite(upgradeCost(e, id)) ? ` · 🪙 ${fmt(upgradeCost(e, id))}` : ' · max'}` });
    this.scene.setInfo({
      boosterPrice: `🪙 ${fmt(boosterPrice(e))}`,
      boxPrice: `🪙 ${fmt(boxPrice(e))}`,
      register: `🪙 ${fmt(e.register)}`,
      counter: up('counter'),
      showcase: up('showcase'),
      vault: up('vault'),
      supplier: up('supplier'),
      resale: d.cards ? `${d.cards} doublon(s) · +🪙 ${fmt(d.coins)}` : 'aucun doublon',
    });
    this.scene.refreshShowcase(this.game.collection);
    this.scene.setLayout(e.shop, (n) => this.game.miniFace(n));
    this.renderSheet();
  }

  private renderSheet() {
    const o = this.open;
    this.sheet.hidden = !o;
    if (!o) return;
    const e = this.eco;
    const close = el('button', { class: 'close', text: '✕', onClick: () => this.close() });
    if (o.t === 'install') return this.renderInstall(o.spot, close);
    if (o.t === 'piece') return this.renderPiece(o.spot, close);
    if (o.t === 'pick') return this.renderPick(o.spot, o.slot, close);
    if (o.t === 'decor') return this.renderDecor(close);
    const st = o.st;
    const bag = el('div', { class: 'small muted', text: `Dans ton sac : ${e.packs.standard} booster(s), ${e.packs.premium} premium ✦` });

    if (st === 'booster' || st === 'box') {
      const box = st === 'box';
      const price = box ? boxPrice(e) : boosterPrice(e);
      this.sheet.replaceChildren(
        close,
        el('h2', { text: box ? 'Boîte de 10 boosters' : 'Booster' }),
        el('p', { class: 'muted', text: box ? '9 boosters + 1 booster premium ✦ (épique ou légendaire garantie), moins cher que 10 boosters.' : '5 cartes, dont une rare ou mieux.' }),
        bag,
        el('button', {
          class: 'primary wide',
          text: `Acheter · 🪙 ${fmt(price)}`,
          disabled: e.coins < price,
          onClick: () => (box ? buyBox(e) : buyBooster(e)) && this.changed(st),
        }),
      );
      return;
    }

    if (st === 'resale') {
      const d = this.dupes();
      this.sheet.replaceChildren(
        close,
        el('h2', { text: 'Comptoir de rachat' }),
        el('p', { class: 'muted', text: 'On rachète tes doublons. Tu gardes toujours un exemplaire de chaque carte (les doublons renforcent aussi tes cartes à l’arène).' }),
        el('div', { class: 'small', text: `Rachat : commune ${ECO.sellValue[0]} · peu commune ${ECO.sellValue[1]} · rare ${ECO.sellValue[2]} · épique ${fmt(ECO.sellValue[3])} · légendaire ${fmt(ECO.sellValue[4])}` }),
        el('button', {
          class: 'primary wide',
          text: d.cards ? `Vendre ${d.cards} doublon(s) · +🪙 ${fmt(d.coins)}` : 'Aucun doublon à vendre',
          disabled: !d.cards,
          onClick: () => {
            sellDuplicates(e, this.game.collection);
            this.game.refreshBinder();
            this.changed('resale');
          },
        }),
      );
      return;
    }

    // Améliorations
    const id = st as UpgradeId;
    const u = UPGRADES[id];
    const lvl = e.upgrades[id];
    const cost = upgradeCost(e, id);
    const maxed = !Number.isFinite(cost);
    const parts: (HTMLElement | null)[] = [
      close,
      el('h2', { text: `${u.label} · niveau ${lvl}/${u.max}` }),
      el('p', { class: 'muted', text: u.desc }),
      el('div', { class: 'row' }, el('span', { text: 'Maintenant' }), el('strong', { text: this.upgradeLine(id, lvl) })),
      maxed ? null : el('div', { class: 'row' }, el('span', { text: 'Niveau suivant' }), el('strong', { text: this.upgradeLine(id, lvl + 1) })),
      id === 'vault' ? el('div', { class: 'small muted', text: `Actuellement ${fmtDuration(registerCapSeconds(e))} de caisse` }) : null,
      el('button', {
        class: 'primary wide',
        text: maxed ? 'Niveau maximum' : `Améliorer · 🪙 ${fmt(cost)}`,
        disabled: maxed || e.coins < cost,
        onClick: () => buyUpgrade(e, id) && this.changed(st),
      }),
    ];
    this.sheet.replaceChildren(...parts.filter((p): p is HTMLElement => p !== null));
  }

  // ---------- Aménagement ----------
  private after() {
    this.game.persist();
    this.onChange();
    this.render();
  }

  private renderInstall(spot: string, close: HTMLElement) {
    const e = this.eco;
    const place = SPOTS.find((x) => x.id === spot)!.place;
    const kinds = (Object.keys(FURNITURE) as FurnitureKind[]).filter((k) => FURNITURE[k].place === place);
    this.sheet.replaceChildren(
      close,
      el('h2', { text: place === 'wall' ? 'Installer au mur' : 'Installer au sol' }),
      el('p', { class: 'muted', text: 'Chaque carte exposée rapporte des pièces en continu, selon sa rareté et le meuble.' }),
      ...kinds.map((k) => {
        const f = FURNITURE[k];
        return el(
          'div',
          { class: 'row' },
          el('div', {}, el('strong', { text: f.label }), el('div', { class: 'small muted', text: `${f.desc} · ${f.slots} carte(s) · revenu ×${fmt1(f.mult)}` })),
          el('button', {
            class: 'primary',
            text: `🪙 ${fmt(f.cost)}`,
            disabled: e.coins < f.cost,
            onClick: () => {
              if (!placeFurniture(e, spot, k)) return;
              this.after();
              this.scene.focusX(SPOT_POS[spot].x);
              this.show({ t: 'piece', spot });
            },
          }),
        );
      }),
    );
  }

  private renderPiece(spot: string, close: HTMLElement) {
    const e = this.eco;
    const kind = e.shop.pieces[spot];
    if (!kind) return this.close();
    const f = FURNITURE[kind];
    let total = 0;
    const rows = Array.from({ length: f.slots }, (_, i) => {
      const num = e.shop.shown[`${spot}:${i}`];
      if (num === undefined) {
        return el(
          'div',
          { class: 'row' },
          el('span', { class: 'muted', text: `Case ${i + 1} : vide` }),
          el('button', { text: 'Exposer une carte', onClick: () => this.show({ t: 'pick', spot, slot: i }) }),
        );
      }
      const def = cardByNum(num);
      const inc = cardDisplayIncome(num, kind);
      total += inc;
      return el(
        'div',
        { class: 'row' },
        el('div', {}, el('strong', { text: def.name }), el('div', { class: 'small muted', text: `${STARS(def.rarity)} · +${fmt(inc * 3600)} pièces/h` })),
        el(
          'div',
          { class: 'btns' },
          el('button', { text: 'Changer', onClick: () => this.show({ t: 'pick', spot, slot: i }) }),
          el('button', {
            text: '✕',
            title: 'Retirer la carte',
            onClick: () => {
              hideCard(e, spot, i);
              this.after();
            },
          }),
        ),
      );
    });
    const refund = Math.round(f.cost * ECO.furnitureRefund);
    this.sheet.replaceChildren(
      close,
      el('h2', { text: f.label }),
      el('p', {
        class: 'muted',
        text: `Revenu ×${fmt1(f.mult)} · ce meuble rapporte +${fmt(total * 3600)} pièces/h (toute l’exposition : +${fmt(displayIncome(e) * 3600)}/h)`,
      }),
      ...rows,
      el('button', {
        class: 'wide',
        text: `Retirer le meuble · +🪙 ${fmt(refund)}`,
        onClick: () => {
          removeFurniture(e, spot);
          this.open = null;
          this.after();
        },
      }),
    );
  }

  private renderPick(spot: string, slot: number, close: HTMLElement) {
    const e = this.eco;
    const kind = e.shop.pieces[spot];
    if (!kind) return this.close();
    const current = e.shop.shown[`${spot}:${slot}`];
    const c = this.game.collection;
    const choices = c
      .nums()
      .filter((n) => n === current || !isShown(e, n))
      .sort((a, b) => cardDisplayIncome(b, kind) - cardDisplayIncome(a, kind) || a - b);
    this.sheet.replaceChildren(
      close,
      el('h2', { text: 'Choisir une carte à exposer' }),
      el('p', { class: 'muted', text: 'Elle reste dans ton classeur ; une carte ne peut être exposée qu’à un seul endroit.' }),
      choices.length
        ? el(
            'div',
            { class: 'picks' },
            ...choices.map((n) => {
              const def = cardByNum(n);
              return el(
                'button',
                {
                  class: `pick r${def.rarity}${n === current ? ' on' : ''}`,
                  onClick: () => {
                    if (showCard(e, c, spot, slot, n)) {
                      this.after();
                      this.show({ t: 'piece', spot });
                    }
                  },
                },
                el('strong', { text: def.name }),
                el('div', { class: 'small', text: `${STARS(def.rarity)} · +${fmt(cardDisplayIncome(n, kind) * 3600)}/h` }),
              );
            }),
          )
        : el('div', { class: 'muted', text: 'Toutes tes cartes sont déjà exposées. Ouvre des boosters !' }),
      el('button', { class: 'wide', text: '← Retour au meuble', onClick: () => this.show({ t: 'piece', spot }) }),
    );
  }

  private renderDecor(close: HTMLElement) {
    const e = this.eco;
    const swatch = (label: string, colors: [string, string], on: boolean, pick: () => void) =>
      el(
        'button',
        {
          class: `swatch${on ? ' on' : ''}`,
          title: label,
          onClick: () => {
            pick();
            this.after();
          },
        },
        el('span', { class: 'chip-color', html: `<i style="background:${colors[0]}"></i><i style="background:${colors[1]}"></i>` }),
        el('span', { class: 'small', text: label }),
      );
    this.sheet.replaceChildren(
      close,
      el('h2', { text: 'Décor de la boutique' }),
      el('h3', { text: 'Papier peint' }),
      el('div', { class: 'swatches' }, ...WALLS.map((w, i) => (themeUnlocked(e, w.rank) ? swatch(w.label, w.colors, e.shop.wall === i, () => (e.shop.wall = i)) : swatch(`🔒 ${RANKS[w.rank!].icon}`, w.colors, false, () => {})))),
      el('h3', { text: 'Sol' }),
      el('div', { class: 'swatches' }, ...FLOORS.map((w, i) => (themeUnlocked(e, w.rank) ? swatch(w.label, w.colors, e.shop.floor === i, () => (e.shop.floor = i)) : swatch(`🔒 ${RANKS[w.rank!].icon}`, w.colors, false, () => {})))),
    );
  }
}
