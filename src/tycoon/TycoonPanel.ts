import gsap from 'gsap';
import type { Game } from '../game/Game';
import { cardByNum } from '../game/catalog';
import { mulberry32 } from '../game/rng';
import { FLOORS, UPGRADES, WALLS, cardDisplayIncome, incomePerSecond, sellValue, type FurnitureKind, type GridKind } from '../game/economy';
import type { ShopPanel } from '../hub/ShopPanel';
import { STARS, el, fmt, fmt1, fmtDuration } from '../hub/dom';
import { ui } from '../ui';
import { buzz, setSound, sfx, soundOn } from '../audio/sfx';
import { musicOn, setMusic } from '../audio/music';
import {
  EXPAND_COST,
  EXPAND_CROWD,
  GRID_DEFS,
  LEVELS,
  buildProgress,
  canPlace,
  expandBlock,
  expandCost,
  finishBuild,
  newCells,
  rushBuild,
  rushCost,
  sizeLevel,
  startExpand,
  findSpot,
  footprint,
  hideCardOn,
  isShownOnGrid,
  itemCost,
  layoutOf,
  migrateClassic,
  moveItem,
  placeItem,
  removeItem,
  showCardOn,
  validateGrid,
} from './layout';
import {
  PRODUCTS,
  PRODUCT_IDS,
  productLocked,
  SALES,
  advisedPrice,
  autoRestock,
  buyChanceAt,
  crowd,
  emptiest,
  fillAllCost,
  fillCost,
  fillOf,
  fillRayon,
  noteVisit,
  priceLevel,
  productOf,
  rayonCap,
  rayonFor,
  rayons,
  salesOf,
  sellOne,
  setProduct,
  setRayonPrice,
  stockSeconds,
  takeStock,
  unitPrice,
} from './sales';
import { FAMILIES, FAMILY_IDS, GOODIE, GOODIES, RARITY_NAMES, buyCapsule, capsuleCost, familyComplete, goodieById, goodiesOf, ownedGoodies, sellGoodieDupes, shownCount } from '../game/goodies';
import { ADS, AD_IDS, activeAd, adBlock, adCost, adMult, startAd, type AdId } from './ads';
import { DAILY, claimDaily, dailyDay, dailyReady, giftOf } from './daily';
import { ORDERS, canDeliver, deliverOrder, deliverable, dropOrder, orderBook, orderCard, refreshOrders } from './orders';
import { RANKS, XP, addPrestige, prestigeOf, rankCrowd, rankOf, rankPrice, rankProgress, themeUnlocked, type RankDef } from './rank';
import { MISSIONS, claimMission, claimable, missionsOf, noteMission, noteRep, rewardOf, type Mission } from './missions';
import type { MissionKind } from '../game/economy';
import { THOUGHTS, fmtCoins, type TapHit, type TycoonHooks, type TycoonScene } from './TycoonScene';
import { SIM, type Task, type Thought } from './sim';
import {
  STAFF,
  acceptOffer,
  collectorOffer,
  hire,
  hireCost,
  noteComplaint,
  noteSale,
  noteVisitor,
  paySpeed,
  staffOf,
  statsOf,
  type Offer,
  type StaffRole,
} from './staff';

/** Événements en ligne : premier passage puis intervalle (s), au hasard entre les deux bornes. */
const VIP_EVERY: [number, number] = [240, 420];
const RUSH_EVERY: [number, number] = [300, 480];
const RUSH_SECONDS = 45;
const COMPLAINTS: Thought[] = ['rupture', 'cher', 'file', 'sale', 'caisse'];

/** Ce que les clients pensent d'un prix (niveau 0 = bon plan … 3 = très cher). */
const FACES = [
  { at: 0.5, icon: '😍', text: 'Bon plan : ils adorent, la réputation monte' },
  { at: 1.5, icon: '😊', text: 'Prix juste' },
  { at: 2.5, icon: '😐', text: 'Cher : moins d’acheteurs, la réputation baisse' },
  { at: 99, icon: '😠', text: 'Trop cher : ils repartent les mains vides' },
];
const faceOf = (m: number) => FACES.find((f) => priceLevel(m) < f.at)!;

/** Ordre du catalogue d'aménagement. */
const CATALOG_KINDS: GridKind[] = ['rayon', 'cabinet', 'stand', 'shelf', 'plante', 'trophy'];

/** Ce qu'on est en train de poser : un meuble neuf (kind) ou un meuble déplacé (id). */
interface Placing {
  kind: GridKind;
  id?: string;
  x: number;
  z: number;
  rot: 0 | 1;
}

/** Barre du bas de la boutique de gestion : réputation, réserve + réassort, prix, menu, aménagement. */
export class TycoonPanel {
  readonly root = el('div', { class: 'tycoon-bar card' });
  private readonly stars = el('span', { class: 'tb-stars' });
  private readonly repN = el('span', { class: 'tb-rep-n' });
  /** Rang de la boutique : icône et petite barre vers le rang suivant */
  private readonly rankIcon = el('span', { class: 'tb-rank-i' });
  private readonly rankFill = el('i');
  /** Bulle du premier lancement guidé */
  private readonly tutoEl = el('div', { class: 'tuto' });
  private readonly stockTxt = el('div', { class: 'small muted tb-stock-txt' });
  private readonly stockPct = el('strong');
  private readonly fill = el('div', { class: 'bar-fill tb-fill' });
  private readonly restockBtn = el('button', { class: 'primary tb-restock', onClick: () => this.restock() });
  /** Fiche rayon ouverte, et ses parties qui bougent */
  private rayonOpen: string | null = null;
  private rayonRefs: { fill: HTMLElement; txt: HTMLElement; btn: HTMLButtonElement } | null = null;
  /** Le prochain paiement a été encaissé à la main : petit pourboire */
  private tipNext = false;
  /** Bouton des missions du jour (pastille = récompenses à récupérer) */
  /** Bouton ☰ : pastille quand une commande peut être livrée ou que le cadeau du jour attend */
  private readonly menuBtn = el('button', { class: 'tb-more tb-missions', text: '☰', title: 'Achats et améliorations', onClick: () => ((this.menu.hidden = !this.menu.hidden), this.syncBackdrop()) });
  /** Ligne d'aide en bas, remplacée par la pub en cours ou une commande prête */
  private readonly tipEl = el('span', { class: 'small muted tb-tip', text: '👆 Touche un rayon, le sol ou le comptoir : tu y vas' });
  private dailyShown = false;
  /** Fond voilé derrière le menu et les fiches : le toucher les ferme (et la boutique ne reçoit pas le toucher) */
  private readonly backdrop = el('div', { class: 'tb-backdrop' });
  /** Tuiles du menu avec une pastille */
  private tileDaily: HTMLElement | null = null;
  private tileOrders: HTMLElement | null = null;
  /** Vue à la première personne (👁️) ou vue d'ensemble (🗺️) */
  private readonly fpBtn = el('button', { class: 'tb-more', text: '👁️', title: 'Vue à la première personne', onClick: () => this.toggleFirstPerson() });
  private readonly missionBtn = el('button', { class: 'tb-more tb-missions', text: '🎯', title: 'Missions du jour', onClick: () => this.openMissions() });
  private readonly menu = el('div', { class: 'tb-menu card' });
  /** Fiche du bas (cartes d'un meuble) */
  private readonly sheet = el('div', { class: 'tb-sheet card' });
  /** Barre normale (réserve, prix) et barre d'aménagement : l'une ou l'autre */
  private readonly normal = el('div', { class: 'tb-normal' });
  private readonly editBox = el('div', { class: 'tb-edit' });
  private scene: TycoonScene | null = null;
  private editing = false;
  private placing: Placing | null = null;
  private selected: string | null = null;
  private lastThought = 0;
  /** Une annonce importante (mission accomplie) reste affichée jusqu'à cette heure */
  private importantUntil = 0;
  /** Fiche Agrandir ouverte : ce qui bouge pendant les travaux */
  private expandLive: { bar: HTMLElement; txt: HTMLElement; rush: HTMLButtonElement } | null = null;
  /** Explications données sur les papiers par terre (deux fois au plus) */
  private litterHints = 0;
  private sayTimer = 0;
  private readonly rng = mulberry32(Date.now() >>> 0);
  /** Prochain collectionneur / prochaine affluence (ms, horloge de la page) */
  private nextVip = performance.now() + 90_000;
  private nextRush = performance.now() + 150_000;
  private rushUntil = 0;
  private rushShown = false;
  private offer: { id: number; o: Offer } | null = null;

  constructor(
    private game: Game,
    private onChange: () => void,
    private shop: ShopPanel,
  ) {
    // Les améliorations parlent de la réserve, plus de la caisse
    UPGRADES.counter.desc = 'tes articles se vendent plus cher';
    UPGRADES.vault.desc = '+4 h de réserve (les rayons tiennent plus longtemps)';
    UPGRADES.supplier.desc = '−5 % sur tes boosters, tes boîtes et le réassort';
    // Plan de la boutique : reprise des meubles de la boutique classique, puis vérification
    this.eco.mode = 'tycoon';
    migrateClassic(this.eco);
    validateGrid(this.eco);

    this.menu.hidden = true;
    this.sheet.hidden = true;
    this.editBox.hidden = true;
    // Menu ☰ : des tuiles illustrées, rangées par thème (au lieu d'une longue liste de texte)
    const tile = (icon: string, label: string, f: () => void) => {
      const ico = el('span', { class: 'tb-tile-ico', text: icon });
      const lab = el('span', { class: 'tb-tile-l', text: label });
      return el(
        'button',
        {
          class: 'tb-tile',
          onClick: () => {
            this.menu.hidden = true;
            f();
            this.syncBackdrop();
          },
        },
        ico,
        lab,
      );
    };
    const buy = (pick: Parameters<ShopPanel['touch']>[0]) => () => this.shop.touch(pick);
    const section = (title: string, ...tiles: HTMLElement[]) => [el('div', { class: 'tb-menu-h', text: title }), el('div', { class: 'tb-tiles' }, ...tiles)];
    this.tileDaily = tile('🎁', 'Cadeau du jour', () => this.openDaily());
    this.tileOrders = tile('📋', 'Commandes', () => this.openOrders());
    // Son et musique : le menu reste ouvert pour voir le changement
    const toggle = (get: () => boolean, set: (v: boolean) => void, on: [string, string], off: [string, string]) => {
      const ico = el('span', { class: 'tb-tile-ico' });
      const lab = el('span', { class: 'tb-tile-l' });
      const paint = () => {
        const [i, l] = get() ? on : off;
        ico.textContent = i;
        lab.textContent = l;
      };
      paint();
      return el(
        'button',
        {
          class: 'tb-tile',
          onClick: () => {
            set(!get());
            paint();
            sfx('tap');
          },
        },
        ico,
        lab,
      );
    };
    this.menu.append(
      el('div', { class: 'tb-menu-top' }, el('strong', { text: 'Menu' }), el('button', { class: 'close', text: '✕', title: 'Fermer', onClick: () => this.closeAll() })),
      ...section('Chaque jour', this.tileDaily, this.tileOrders, tile('🎯', 'Missions', () => this.openMissions())),
      ...section('Ma boutique', tile('📐', 'Agrandir', () => this.openExpand()), tile('👥', 'Personnel', () => this.openStaff()), tile('📣', 'Publicité', () => this.openAds()), tile('🛠️', 'Aménager', () => this.setEditing(true)), tile('🎨', 'Décor', () => this.openDecor()), tile('📊', 'Bilan du jour', () => this.openStats())),
      ...section('Collection', tile('🏆', 'Mes objets', () => this.openGoodies()), tile('🎴', 'Boosters', buy('booster')), tile('🎁', 'Boîte ×10', buy('box')), tile('♻️', 'Revendre doublons', buy('resale'))),
      ...section('Améliorations', tile('⬆️', 'Comptoir', buy('counter')), tile('🔒', 'Coffre', buy('vault')), tile('🚚', 'Fournisseur', buy('supplier'))),
      ...section('Réglages', toggle(soundOn, setSound, ['🔊', 'Son activé'], ['🔇', 'Son coupé']), toggle(musicOn, setMusic, ['🎵', 'Musique activée'], ['🔕', 'Musique coupée'])),
    );
    // Fermer : toucher à côté, ou la touche Échap
    this.backdrop.hidden = true;
    this.backdrop.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeAll();
    });
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeAll();
    });
    this.normal.append(
      el(
        'div',
        { class: 'tb-row' },
        el(
          'button',
          { class: 'tb-rep', title: 'Rang de la boutique', onClick: () => this.openRank() },
          this.stars,
          this.repN,
          el('span', { class: 'tb-rank' }, this.rankIcon, el('span', { class: 'tb-rank-bar' }, this.rankFill)),
        ),
        el(
          'div',
          { class: 'tb-stock' },
          el('div', {}, el('span', { text: 'Rayons ' }), this.stockPct),
          el('div', { class: 'bar' }, this.fill),
          this.stockTxt,
        ),
        this.restockBtn,
      ),
      el(
        'div',
        { class: 'tb-row' },
        this.tipEl,
        this.fpBtn,
        this.missionBtn,
        el('button', { class: 'tb-more', text: '🛠️', title: 'Aménager la boutique', onClick: () => this.setEditing(true) }),
        this.menuBtn,
      ),
    );
    this.root.append(this.menu, this.sheet, this.tutoEl, this.normal, this.editBox);
    this.renderTuto();
    this.tick();
  }

  private get eco() {
    return this.game.economy;
  }

  private get owned() {
    return this.game.collection.owned;
  }

  private get grid() {
    return layoutOf(this.eco);
  }

  /** La scène de la boutique (posée par App après la construction). */
  attach(scene: TycoonScene) {
    this.scene = scene;
    scene.connect(this.hooks);
    scene.setTheme(this.eco.shop.wall, this.eco.shop.floor);
    scene.setLayout(this.grid);
  }

  /** Ce que la scène et la simulation demandent à la boutique. */
  readonly hooks: TycoonHooks = {
    popularity: () => crowd(this.eco) * rankCrowd(this.eco) * adMult(this.eco, Date.now()) * (performance.now() < this.rushUntil ? 2 : 1),
    payTime: () => SIM.pay / paySpeed(this.eco),
    cleaner: () => staffOf(this.eco).cleaner > 0,
    stocker: () => staffOf(this.eco).stocker > 0,
    cashierLevel: () => staffOf(this.eco).cashier,
    cashier: () => staffOf(this.eco).cashier > 0,
    vipDue: () => {
      if (performance.now() < this.nextVip || this.offer) return false;
      this.nextVip = performance.now() + 1000 * (VIP_EVERY[0] + this.rng() * (VIP_EVERY[1] - VIP_EVERY[0]));
      return !!collectorOffer(this.game.collection, this.rng);
    },
    vipArrived: (id) => {
      // Il paie 6× le rachat, plus une demi-heure de revenu de la boutique : ça compte à tout moment de la partie
      const o = collectorOffer(this.game.collection, this.rng, incomePerSecond(this.eco, this.owned) * 1800);
      if (!o) return this.scene?.sim.dismissVip(id, false);
      this.offer = { id, o };
      this.say('🃏 Un collectionneur (couronne dorée) veut te parler : touche-le !', 7000);
    },
    taskDone: (task, ok) => this.taskDone(task, ok),
    productColor: (id) => ({ booster: 0xf29bb4, coffret: 0x8a63c9, etuis: 0x7fc4ff, bundle: 0xd65a8a, peluche: 0xf6e2d6, classeur: 0x5a8fd0 })[rayons(this.eco).find((r) => r.id === id)?.product ?? 'booster'],
    littered: () => {
      // Les premières fois, on explique ce que c'est et quoi faire
      if (this.litterHints >= 2 || performance.now() < this.importantUntil) return;
      this.litterHints++;
      this.say('🧹 Un client a jeté un papier par terre ! Touche la bulle 🧹 : ton personnage le ramasse. Un sol sale rend les clients moins contents.', 7000);
    },
    cleaned: (byHand) => {
      this.say('🧹 Papier ramassé');
      if (byHand) this.mission('clean');
    },
    price: (id) => priceLevel(rayonFor(this.eco, id)?.price ?? 1),
    buyMult: (id) => {
      const r = rayonFor(this.eco, id);
      return r ? buyChanceAt(r.price ?? 1) * productOf(r).demand : 1;
    },
    takeStock: (id) => takeStock(this.eco, id),
    paidSat: (item) => {
      const r = rayons(this.eco).find((x) => x.id === item);
      return r ? productOf(r).sat : 0;
    },
    sell: (item) => {
      let v = sellOne(this.eco, this.owned, item);
      // Prestige de la boutique : les clients paient un peu plus
      const extra = v * (rankPrice(this.eco) - 1);
      this.eco.coins += extra;
      v += extra;
      this.prestige(XP.sale);
      if (this.tipNext) {
        // Encaissé à la main : le client laisse un pourboire
        this.tipNext = false;
        const tip = v * 0.15;
        this.eco.coins += tip;
        v += tip;
        this.say(`🤝 Encaissé à la main · pourboire +🪙 ${fmtCoins(tip)}`, 2500);
      }
      noteSale(this.eco, Date.now(), v);
      this.tutoDone(2);
      this.mission('sell');
      const product = rayons(this.eco).find((x) => x.id === item)?.product;
      if (product === 'coffret' || product === 'etuis') this.mission(product);
      this.onChange();
      return v;
    },
    visit: (sat) => {
      if (sat >= 4.5) this.mission('happy');
      if (sat >= 4.5) this.prestige(XP.happy);
      noteVisit(this.eco, sat);
      noteVisitor(this.eco, Date.now(), sat);
    },
    rayonInfo: (id) => {
      const r = rayons(this.eco).find((x) => x.id === id);
      return r ? { fill: fillOf(this.eco, r), tag: `${productOf(r).icon} ${fmtCoins(unitPrice(this.eco, this.owned, r))}` } : null;
    },
    thought: (kind) => this.thought(kind),
    tap: (hit) => this.tap(hit),
    cardFace: (num) => this.game.miniFace(num).face,
  };

  // ---------- Messages ----------
  private thought(kind: Thought) {
    if (COMPLAINTS.includes(kind)) noteComplaint(this.eco, Date.now(), kind);
    // Les plaintes importantes s'affichent aussi en haut, avec ce qu'il faut faire (au plus une toutes les 6 s)
    if (kind !== 'rupture' && kind !== 'file' && kind !== 'sale' && kind !== 'caisse') return;
    const now = performance.now();
    if (now - this.lastThought < 6000 || now < this.importantUntil) return;
    this.lastThought = now;
    const st = staffOf(this.eco);
    const advice =
      kind === 'rupture'
        ? 'touche le rayon vide (⚠️) puis « Ouvrir un carton » : ton personnage l’apporte'
        : kind === 'caisse'
          ? 'touche la sonnette 🛎️ ou le comptoir : ton personnage va encaisser (ou embauche un vendeur, ☰ › Personnel)'
          : kind === 'file'
          ? st.cashier < 3
            ? `${st.cashier ? 'forme' : 'embauche'} un vendeur (☰ › Personnel)`
            : 'trop de monde à la fois'
          : st.cleaner
            ? 'l’agent d’entretien arrive'
            : 'touche les papiers : ton personnage les ramasse (ou embauche un agent d’entretien, ☰ › Personnel)';
    this.say(`${THOUGHTS[kind].icon} « ${THOUGHTS[kind].text} » → ${advice}`, 6000);
  }

  /** Message en haut de l'écran, effacé au bout de 4 s. */
  private say(text: string, ms = 4000) {
    ui.hint(text);
    clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => ui.hint(''), ms);
  }

  // ---------- Toucher la boutique ----------
  private tap(hit: TapHit) {
    if (this.editing) return this.tapEditing(hit);
    if (hit.customerId !== undefined) return this.openOffer(hit.customerId);
    if (hit.site) return this.openExpand();
    if (hit.litter) {
      if (!this.scene?.sim.playerDo({ kind: 'clean', cell: hit.litter })) this.say('🧹 C’est déjà prévu');
      return;
    }
    if (hit.kind === 'shelf' && hit.itemId) this.openRayon(hit.itemId);
    else if (hit.kind === 'counter') {
      // Quelqu'un paie : on encaisse à la main (plus vite, avec un pourboire) ; sinon, le comptoir
      // Ton personnage file à la caisse et encaisse le client qui paie
      this.scene?.sim.playerDo({ kind: 'serve' });
    } else if (!hit.kind && hit.cell && !hit.itemId) {
      // Le sol : ton personnage y va
      this.scene?.sim.playerDo({ kind: 'walk', cell: hit.cell });
    }
    else if (hit.itemId && hit.kind === 'showcase') {
      if (this.grid.items.find((i) => i.id === hit.itemId)?.kind === 'trophy') this.openTrophy(hit.itemId);
      else this.openCards(hit.itemId);
    }
  }

  private tapEditing(hit: TapHit) {
    if (this.placing) {
      if (!hit.cell) return;
      // Le meuble suit le doigt : la case touchée devient son coin
      this.placing.x = hit.cell.x;
      this.placing.z = hit.cell.z;
      this.refreshGhost();
      return;
    }
    const it = hit.itemId ? this.grid.items.find((i) => i.id === hit.itemId) : undefined;
    this.selected = it ? it.id : null;
    this.scene?.setSelected(it ?? null);
    this.renderEdit();
  }

  // ---------- Réserve et prix ----------
  /** Ouvre un carton dans chaque rayon qui en a besoin (les plus vides d'abord). */
  private restock() {
    const todo = [...rayons(this.eco)].filter((r) => fillOf(this.eco, r) < 0.999).sort((a, b) => fillOf(this.eco, a) - fillOf(this.eco, b));
    if (!todo.length) return;
    if (this.eco.coins < fillCost(this.eco, this.owned, todo[0]) * 0.05) return this.say('✋ Pas assez de pièces pour un carton');
    const queued = todo.filter((r) => this.scene?.sim.playerDo({ kind: 'fill', fixtureId: r.id })).length;
    gsap.fromTo(this.fill, { filter: 'brightness(1.6)' }, { filter: 'brightness(1)', duration: 0.6 });
    this.say(queued ? `📦 Tournée de ${queued} carton${queued > 1 ? 's' : ''} : ton personnage s’en occupe` : '📦 Les cartons sont déjà en route');
  }

  /** Un carton pour ce rayon est-il déjà prévu ? */
  private fillPending(id: string) {
    const pl = this.scene?.sim.player;
    return !!pl && [pl.current, ...pl.tasks].some((t) => t?.kind === 'fill' && t.fixtureId === id);
  }

  /** Ton personnage a fini une tâche : on applique ce qu'elle fait. */
  private taskDone(task: Task, ok: boolean) {
    if (task.kind === 'fill') {
      const it = rayons(this.eco).find((r) => r.id === task.fixtureId);
      if (!it || !ok) return;
      const n = fillRayon(this.eco, this.owned, it);
      if (n < 1) return this.say(fillOf(this.eco, it) >= 0.999 ? '📦 Ce rayon était déjà plein' : '✋ Pas assez de pièces pour ce carton');
      this.scene?.unbox(it.id, fillOf(this.eco, it));
      this.mission('carton');
      this.tutoDone(1);
      this.say(`📦 Carton rangé : ${fmt(n)} ${productOf(it).label.toLowerCase()} en rayon`);
      this.changed();
    } else if (task.kind === 'clean') {
      if (!ok) return;
      this.say('🧹 Papier ramassé');
      this.mission('clean');
      this.tutoDone(3);
    } else if (task.kind === 'serve') {
      if (ok) {
        // Le paiement se termine à l'instant : le client laisse un pourboire
        this.tipNext = true;
        this.mission('serve');
      } else if (performance.now() > this.importantUntil) this.say('🪙 Tu es à la caisse : les clients qui arrivent paient tout de suite. Sans vendeur, reste là pour encaisser !');
    }
  }

  // ---------- Missions du jour ----------
  /** Un booster ouvert (onglet Ouvrir). */
  noteOpened() {
    this.mission('open');
  }

  private mission(kind: MissionKind, n = 1) {
    if (n > 0) this.announce(noteMission(this.eco, Date.now(), kind, n));
  }

  /** Mission accomplie : on le dit, la pastille 🎯 s'allume. */
  private announce(done: Mission[]) {
    for (const m of done) {
      this.say(`🎯 Mission accomplie : ${MISSIONS[m.kind].text(m.goal)} → touche 🎯 pour ta récompense`, 6000);
      this.importantUntil = performance.now() + 6000;
      gsap.fromTo(this.missionBtn, { scale: 1.5, rotate: -15 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
      this.scene?.cheer();
    }
  }

  private openMissions() {
    const now = Date.now();
    const list = missionsOf(this.eco, now);
    const rows = list.map((m, i) => {
      const def = MISSIONS[m.kind];
      const r = rewardOf(this.eco, this.owned, m);
      const done = m.progress >= m.goal;
      const reward = r.packs ? `🎴 ${r.packs} booster${r.packs > 1 ? 's' : ''}` : `🪙 ${fmt(r.coins)}`;
      return el(
        'div',
        { class: `tb-mission${m.claimed ? ' claimed' : done ? ' done' : ''}` },
        el('span', { class: 'tb-mission-ico', text: def.icon }),
        el(
          'div',
          { class: 'tb-mission-body' },
          el('strong', { text: def.text(m.goal) }),
          (() => {
            const f = el('div', { class: 'bar-fill tb-fill' });
            f.style.width = `${Math.round((100 * m.progress) / m.goal)}%`;
            return el('div', { class: 'bar' }, f);
          })(),
          el('div', { class: 'small muted', text: `${m.kind === 'rep' ? `${(m.progress / 10).toFixed(1).replace('.', ',')} / ${(m.goal / 10).toFixed(1).replace('.', ',')} ★` : `${fmt(m.progress)} / ${fmt(m.goal)}`} · récompense ${reward}` }),
        ),
        m.claimed
          ? el('span', { class: 'tb-mission-ok', text: '✓' })
          : el('button', {
              class: done ? 'primary' : '',
              text: done ? 'Récupérer' : '…',
              disabled: !done,
              onClick: () => {
                const got = claimMission(this.eco, this.owned, Date.now(), i);
                if (!got) return;
                this.prestige(XP.mission);
                this.say(got.packs ? `🎴 +${got.packs} booster à ouvrir !` : `🪙 +${fmt(got.coins)} !`);
                ui.flash('#fff3c4', 0.35, 0.4);
                this.changed();
                this.openMissions();
              },
            }),
      );
    });
    this.showSheet([el('h3', { text: '🎯 Missions du jour' }), el('p', { class: 'small muted', text: 'Trois nouvelles chaque jour. Les ventes faites pendant ton absence ne comptent pas : il faut jouer !' }), ...rows]);
  }

  // ---------- Fiche d'un rayon : produit, prix, carton ----------
  private openRayon(id: string) {
    const it = rayons(this.eco).find((r) => r.id === id);
    if (!it) return;
    salesOf(this.eco);
    this.rayonOpen = id;
    this.tutoDone(0);
    const num = rayons(this.eco).indexOf(it) + 1;
    const P = productOf(it);
    const m = it.price ?? 1;
    const face = faceOf(m);
    const buyers = Math.round(Math.min(95, SIM.buyChance * 100 * buyChanceAt(m) * P.demand));
    const products = el(
      'div',
      { class: 'tb-prods' },
      ...PRODUCT_IDS.map((pid) =>
        el(
          'button',
          {
            class: `tb-prod${(it.product ?? 'booster') === pid ? ' on' : ''}${productLocked(this.eco, pid) ? ' locked' : ''}`,
            onClick: () => {
              if ((it.product ?? 'booster') === pid) return;
              if (productLocked(this.eco, pid)) return this.say(`🔒 ${PRODUCTS[pid].label} : il faut le rang « ${RANKS[PRODUCTS[pid].rank!].name} » (touche les étoiles pour voir ton rang)`);
              const back = setProduct(this.eco, this.owned, it, pid);
              this.say(`${PRODUCTS[pid].icon} Rayon ${num} : ${PRODUCTS[pid].label}${back ? ` · le reste est repris +🪙 ${fmt(back)}` : ''} — ouvre un carton pour le garnir`);
              this.scene?.setLayout(this.grid);
              this.changed();
              this.openRayon(id);
            },
          },
          el('span', { class: 'tb-prod-ico', text: productLocked(this.eco, pid) ? '🔒' : PRODUCTS[pid].icon }),
          el('span', { text: PRODUCTS[pid].label }),
        ),
      ),
    );
    const step = (d: number) =>
      el('button', {
        class: 'tb-step',
        text: d < 0 ? '−' : '+',
        disabled: d < 0 ? m <= SALES.priceMin + 1e-6 : m >= SALES.priceMax - 1e-6,
        onClick: () => {
          setRayonPrice(it, m + d * SALES.priceStep);
          this.changed();
          this.openRayon(id);
        },
      });
    const pct = Math.round((m - 1) * 100);
    const fill = el('div', { class: 'bar-fill tb-fill' });
    const txt = el('div', { class: 'small muted' });
    const btn = el('button', { class: 'primary wide tb-carton', onClick: () => this.fillOne(id) }) as HTMLButtonElement;
    this.rayonRefs = { fill, txt, btn };
    this.showSheet([
      el('h3', { text: `${P.icon} Rayon ${num} · ${P.label}` }),
      products,
      el('p', { class: 'small muted', text: P.desc }),
      el(
        'div',
        { class: 'tb-price-row' },
        step(-1),
        el(
          'div',
          { class: 'tb-price-big' },
          el('strong', { text: `🪙 ${fmtCoins(unitPrice(this.eco, this.owned, it))}` }),
          el('span', { class: 'small muted', text: pct ? `${pct > 0 ? '+' : ''}${pct} % du prix conseillé (🪙 ${fmtCoins(advisedPrice(this.eco, this.owned, it))})` : 'prix conseillé' }),
        ),
        step(1),
      ),
      el('div', { class: 'tb-face' }, el('span', { class: 'tb-face-ico', text: face.icon }), el('span', { class: 'small', text: `${face.text} · ~${buyers} % des clients achètent` })),
      el('div', { class: 'tb-rayon-stock' }, el('div', { class: 'bar' }, fill), txt),
      btn,
    ]);
    this.renderRayonStock();
  }

  /** Parties de la fiche rayon qui bougent avec les ventes. */
  private renderRayonStock() {
    const it = this.rayonOpen ? rayons(this.eco).find((r) => r.id === this.rayonOpen) : undefined;
    if (!it || !this.rayonRefs || this.sheet.hidden) {
      this.rayonOpen = null;
      return;
    }
    const f = fillOf(this.eco, it);
    this.rayonRefs.fill.style.width = `${Math.round(f * 100)}%`;
    this.rayonRefs.fill.classList.toggle('low', f < 0.25);
    this.rayonRefs.txt.textContent = `${fmt(it.stock ?? 0)} / ${fmt(rayonCap(this.eco, it))} articles${(it.stock ?? 0) >= 1 ? ` · ${fmtDuration(stockSeconds(this.eco, it))} de ventes` : ' · rayon vide !'}`;
    const cost = fillCost(this.eco, this.owned, it);
    const full = f >= 0.999;
    const pending = this.fillPending(it.id);
    this.rayonRefs.btn.textContent = full ? 'Rayon plein ✓' : pending ? '📦 Carton en route…' : `📦 Ouvrir un carton · 🪙 ${fmt(cost)}`;
    this.rayonRefs.btn.disabled = full || pending || this.eco.coins < 1;
  }

  /** Un carton pour ce rayon : ton personnage va le chercher, l'apporte et range les articles. */
  private fillOne(id: string) {
    const it = rayons(this.eco).find((r) => r.id === id);
    if (!it) return;
    if (this.eco.coins < fillCost(this.eco, this.owned, it) * 0.05) return this.say('✋ Pas assez de pièces pour ce carton');
    if (!this.scene?.sim.playerDo({ kind: 'fill', fixtureId: id })) return this.say('📦 Ce carton est déjà en route');
    this.say(`📦 Tu vas chercher un carton pour le rayon ${rayons(this.eco).indexOf(it) + 1}`);
    this.renderRayonStock();
  }

  private changed() {
    this.onChange();
    this.game.persist();
    this.tick();
  }

  // ---------- Aménager ----------
  /** Vue à la première personne : tu vois la boutique par les yeux de ton personnage. */
  private toggleFirstPerson(on = !this.scene?.firstPerson) {
    if (!this.scene) return;
    this.scene.setFirstPerson(on);
    this.fpBtn.textContent = on ? '🗺️' : '👁️';
    this.fpBtn.title = on ? 'Vue d’ensemble' : 'Vue à la première personne';
    this.fpBtn.classList.toggle('on', on);
    sfx('swish');
    if (on) {
      this.importantUntil = performance.now() + 5000;
      this.say('👁️ Tu vois par les yeux de ton personnage : glisse pour regarder, touche le sol pour marcher, touche un meuble pour le voir de près. 🗺️ pour revenir.', 6000);
    }
  }

  setEditing(on: boolean) {
    if (on && this.scene?.firstPerson) this.toggleFirstPerson(false);
    this.editing = on;
    this.placing = null;
    this.selected = null;
    this.menu.hidden = true;
    this.sheet.hidden = true;
    this.normal.hidden = on;
    this.editBox.hidden = !on;
    this.scene?.setEditing(on);
    if (on) this.say('🛠️ Choisis un meuble à poser, ou touche un meuble pour le déplacer');
    this.renderEdit();
  }

  private startPlacing(p: Placing) {
    this.placing = p;
    this.scene?.setSelected(null);
    this.refreshGhost();
    this.renderEdit();
  }

  private placeCheck() {
    const p = this.placing!;
    const r = canPlace(this.grid, p, p.id);
    if (!r.ok) return r;
    if (!p.id) {
      const cost = itemCost(this.grid, p.kind);
      if (!Number.isFinite(cost)) return { ok: false as const, why: 'Tu as déjà le maximum' };
      if (this.eco.coins < cost) return { ok: false as const, why: 'Pas assez de pièces' };
    }
    return r;
  }

  private refreshGhost() {
    this.scene?.hideItem(this.placing?.id ?? null);
    if (!this.placing) return this.scene?.setGhost(null);
    const r = this.placeCheck();
    const cards = this.placing.id ? this.grid.items.find((i) => i.id === this.placing!.id)?.cards : undefined;
    this.scene?.setGhost({ ...this.placing, cards }, r.ok);
    this.renderEdit();
  }

  private confirmPlace() {
    const p = this.placing;
    if (!p) return;
    const r = p.id ? moveItem(this.eco, p.id, p.x, p.z, p.rot) : placeItem(this.eco, p.kind, p.x, p.z, p.rot);
    if (!r.ok) return this.say(`✋ ${r.why}`);
    this.say(p.id ? '✓ Meuble déplacé' : `✓ ${GRID_DEFS[p.kind].label} posé${p.kind === 'plante' ? 'e' : ''}`);
    this.placing = null;
    this.scene?.setLayout(this.grid);
    // Le meuble posé reste sélectionné (petit panneau) : on le voit s'illuminer, on peut le redéplacer tout de suite
    const placedId = p.id ?? this.grid.items[this.grid.items.length - 1]?.id;
    this.selected = placedId ?? null;
    this.scene?.flashCells(footprint(p), placedId);
    const placed = this.grid.items.find((i) => i.id === placedId);
    if (placed) this.scene?.setSelected(placed);
    this.refreshGhost();
    this.changed();
    this.renderEdit();
  }

  /** Tourne un meuble sur place (s'il a la place) ; sinon on dit pourquoi. */
  private rotate(id: string) {
    const it = this.grid.items.find((i) => i.id === id);
    if (!it) return;
    const r = moveItem(this.eco, id, it.x, it.z, it.rot ? 0 : 1);
    if (!r.ok) return this.say(`✋ Pas la place de le tourner ici : ${r.why.toLowerCase()} — déplace-le d'abord`);
    this.scene?.setLayout(this.grid);
    this.scene?.flashCells(footprint(it), id);
    this.scene?.setSelected(it);
    this.changed();
  }

  private remove(id: string) {
    const r = removeItem(this.eco, id);
    if (!r.ok) return this.say(`✋ ${r.why}`);
    this.say(`🗑️ Meuble retiré${r.refund ? ` · +🪙 ${fmt(r.refund)}` : ''}`);
    this.selected = null;
    this.scene?.setSelected(null);
    this.scene?.setLayout(this.grid);
    this.changed();
    this.renderEdit();
  }

  // ---------- Objets de collection ----------
  /** Toutes les familles, ce qu'on a (et ce qui manque), la capsule mystère, la revente des doubles. */
  private openGoodies() {
    this.menu.hidden = true;
    const own = goodiesOf(this.eco);
    const ips = incomePerSecond(this.eco, this.owned);
    const cost = capsuleCost(ips);
    const dupes = GOODIES.reduce((a, g) => a + Math.max(0, (own[g.id] ?? 0) - Math.max(1, shownCount(this.eco, g.id))) * GOODIE.dupeValue[g.rarity], 0);
    const families = FAMILY_IDS.map((f) => {
      const list = GOODIES.filter((g) => g.family === f);
      const got = list.filter((g) => (own[g.id] ?? 0) > 0).length;
      const done = familyComplete(this.eco, f);
      return el(
        'div',
        { class: 'goodie-fam' },
        el('div', { class: 'goodie-fam-h' }, el('strong', { text: `${FAMILIES[f].icon} ${FAMILIES[f].label}` }), el('span', { class: `small ${done ? 'goodie-done' : 'muted'}`, text: done ? '✓ complète · +5 % de clients' : `${got} / ${list.length}` })),
        el(
          'div',
          { class: 'goodie-grid' },
          ...list.map((g) => {
            const n = own[g.id] ?? 0;
            return el(
              'div',
              { class: `goodie-tile r${g.rarity}${n ? '' : ' missing'}`, title: g.name },
              el('span', { class: 'goodie-ico', text: n ? FAMILIES[g.family].icon : '❔' }),
              el('span', { class: 'goodie-name', text: n ? g.name.replace(/^(Figurine|Boîte scellée) /, '') : '???' }),
              el('span', { class: 'goodie-r', text: `${RARITY_NAMES[g.rarity]}${n > 1 ? ` · ×${n}` : ''}` }),
            );
          }),
        ),
      );
    });
    this.showSheet([
      el('h3', { text: `🏆 Mes objets · ${ownedGoodies(this.eco)} / ${GOODIES.length}` }),
      el('p', { class: 'small muted', text: 'On en trouve parfois en ouvrant un booster (plus souvent dans les premium), ou dans la capsule mystère. Expose-les dans une 💎 vitrine aux trésors (🛠️ Aménager) : ils attirent des clients. Une famille complète : +5 % de clients pour toujours.' }),
      el('div', { class: 'tb-row' },
        el('button', {
          class: 'primary',
          text: `🎰 Capsule mystère · 🪙 ${fmt(cost)}`,
          disabled: this.eco.coins < cost,
          onClick: () => {
            const r = buyCapsule(this.eco, this.rng, ips);
            if (!r) return this.say('✋ Pas assez de pièces');
            sfx(r.def.rarity >= 2 ? 'legend' : r.isNew ? 'epic' : 'reveal', 0, r.def.rarity);
            buzz(r.def.rarity >= 2 ? [40, 40, 120] : 30);
            if (r.def.rarity >= 2) ui.flash('#fff3c4', 0.4, 0.4);
            this.importantUntil = performance.now() + 5000;
            this.say(`🎰 ${r.isNew ? 'Nouveau ! ' : ''}${r.def.name} (${RARITY_NAMES[r.def.rarity]})${r.isNew ? '' : ` · tu en as ${r.count}`}`, 5000);
            this.changed();
            this.openGoodies();
          },
        }),
        el('button', {
          text: dupes ? `♻️ Revendre les doubles · +🪙 ${fmt(dupes)}` : '♻️ Aucun double',
          disabled: !dupes,
          onClick: () => {
            const got = sellGoodieDupes(this.eco);
            if (got) this.say(`♻️ Doubles revendus : +🪙 ${fmt(got)}`);
            this.changed();
            this.openGoodies();
          },
        }),
      ),
      ...families,
    ]);
  }

  /** Une vitrine aux trésors : ses trois places, et les objets qu'on peut y mettre. */
  private openTrophy(id: string, pickSlot: number | null = null) {
    const it = this.grid.items.find((i) => i.id === id);
    if (!it || it.kind !== 'trophy') return;
    while ((it.goods ??= []).length < 3) it.goods.push('');
    const own = goodiesOf(this.eco);
    const redraw = () => {
      this.scene?.setLayout(this.grid);
      this.changed();
    };
    if (pickSlot === null) {
      const rows = it.goods.map((gid, k) => {
        const d = gid ? goodieById(gid) : undefined;
        return el(
          'div',
          { class: 'row' },
          d ? el('div', {}, el('strong', { text: d.name }), el('div', { class: 'small muted', text: `${RARITY_NAMES[d.rarity]} · +${Math.round(GOODIE.showCrowd[d.rarity] * 100)} % de clients` })) : el('span', { class: 'muted', text: `Place ${k + 1} : vide` }),
          el('button', { class: d ? '' : 'primary', text: d ? 'Changer' : 'Exposer', onClick: () => this.openTrophy(id, k) }),
          d
            ? el('button', {
                text: 'Retirer',
                onClick: () => {
                  it.goods![k] = '';
                  redraw();
                  this.openTrophy(id);
                },
              })
            : null,
        );
      });
      this.showSheet([
        el('h3', { text: '💎 Vitrine aux trésors' }),
        el('p', { class: 'small muted', text: 'Chaque objet exposé fait venir des clients (plus il est rare, plus il attire). Il reste à toi : on peut le changer quand on veut.' }),
        ...rows,
        ownedGoodies(this.eco) ? null : el('p', { class: 'small', text: '🎰 Tu n’as pas encore d’objet : ouvre des boosters ou essaie la capsule mystère (☰ › Mes objets).' }),
      ]);
      return;
    }
    // Choix d'un objet pour la place `pickSlot` : ceux qu'on possède et qui ne sont pas déjà tous exposés
    const free = GOODIES.filter((g) => (own[g.id] ?? 0) > shownCount(this.eco, g.id) || it.goods![pickSlot] === g.id).sort((a, b) => b.rarity - a.rarity);
    this.showSheet([
      el('h3', { text: `💎 Place ${pickSlot + 1}` }),
      ...(free.length
        ? free.map((g) =>
            el(
              'div',
              { class: 'row' },
              el('div', {}, el('strong', { text: g.name }), el('div', { class: 'small muted', text: `${RARITY_NAMES[g.rarity]} · +${Math.round(GOODIE.showCrowd[g.rarity] * 100)} % de clients` })),
              el('button', {
                class: 'primary',
                text: 'Exposer',
                onClick: () => {
                  it.goods![pickSlot] = g.id;
                  sfx('sparkle');
                  redraw();
                  this.scene?.flashCells(footprint(it), it.id);
                  this.openTrophy(id);
                },
              }),
            ),
          )
        : [el('p', { class: 'muted', text: 'Aucun objet disponible : ils sont déjà tous exposés, ou tu n’en as pas encore.' })]),
      el('button', { class: 'wide', text: '← Retour', onClick: () => this.openTrophy(id) }),
    ]);
  }

  // ---------- Commandes spéciales ----------
  private openOrders() {
    this.menu.hidden = true;
    refreshOrders(this.eco, Date.now(), this.rng, this.orderBonus());
    const c = this.game.collection;
    const b = orderBook(this.eco);
    const left = (t: number) => {
      const m = Math.max(0, Math.round((t - Date.now()) / 60000));
      return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
    };
    const rows = b.list.map((o) => {
      const card = orderCard(o);
      const have = c.count(o.num);
      const ok = canDeliver(c, o);
      return el(
        'div',
        { class: `row order-row${ok ? ' ready' : ''}` },
        el(
          'div',
          {},
          el('strong', { text: `${o.who} cherche ${card.name}` }),
          el('div', { class: 'small muted', text: `${STARS(card.rarity)} n° ${o.num} · tu en as ${have}${ok ? '' : have === 1 ? ' (il t’en faut un 2e)' : ''} · encore ${left(o.until)}` }),
        ),
        el(
          'div',
          { class: 'order-btns' },
          el('button', {
            class: ok ? 'primary' : '',
            text: `Livrer · 🪙 ${fmt(o.reward)}`,
            disabled: !ok,
            onClick: () => {
              const got = deliverOrder(this.eco, c, o.id);
              if (!got) return;
              sfx('fanfare');
              buzz([30, 30, 80]);
              this.scene?.cheer();
              this.say(`📋 « Merci ! » ${o.who} repart avec sa carte : +🪙 ${fmt(got)} et +${ORDERS.xp} ★ de prestige`);
              noteSale(this.eco, Date.now(), got);
              this.changed();
              this.openOrders();
            },
          }),
          el('button', {
            class: 'order-drop',
            text: '✕',
            title: 'Refuser la commande',
            onClick: () => {
              dropOrder(this.eco, o.id);
              this.changed();
              this.openOrders();
            },
          }),
        ),
      );
    });
    const next = Math.max(0, Math.round((b.next - Date.now()) / 60000));
    this.showSheet([
      el('h3', { text: '📋 Commandes spéciales' }),
      el('p', { class: 'small muted', text: `Des clients cherchent une carte précise et la paient ${ORDERS.mult}× le rachat. Livre un doublon (tu gardes toujours un exemplaire). Ouvre des boosters pour trouver les cartes demandées !` }),
      ...(rows.length ? rows : [el('p', { class: 'muted', text: 'Aucune commande pour l’instant.' })]),
      el('p', { class: 'small muted', text: b.list.length >= ORDERS.max ? `${ORDERS.max} commandes au plus : livre ou refuse pour en recevoir une autre.` : `Prochaine commande dans ${next >= 60 ? `${Math.floor(next / 60)} h ${String(next % 60).padStart(2, '0')}` : `${next} min`}.` }),
    ]);
  }

  /** Bonus d'une commande : dix minutes de revenu de la boutique (elle compte à tout moment de la partie). */
  private orderBonus() {
    return Math.round(incomePerSecond(this.eco, this.owned) * 600);
  }

  // ---------- Cadeau du jour ----------
  private openDaily() {
    this.menu.hidden = true;
    const now = Date.now();
    const ready = dailyReady(this.eco, now);
    const today = dailyDay(this.eco, now);
    const ips = incomePerSecond(this.eco, this.owned);
    const tiles = DAILY.map((_, i) => {
      const day = i + 1;
      const g = giftOf(day, ips);
      const done = ready ? day < today : day <= today;
      const what = [g.coins ? `🪙 ${fmt(g.coins)}` : '', g.boosters ? `🎴 ×${g.boosters}` : '', g.premium ? `✦ ×${g.premium}` : ''].filter(Boolean).join(' ');
      return el(
        'div',
        { class: `daily-tile${done ? ' done' : ''}${ready && day === today ? ' now' : ''}${day === 7 ? ' big' : ''}` },
        el('span', { class: 'daily-n', text: `Jour ${day}` }),
        el('span', { class: 'daily-ico', text: done ? '✓' : g.premium ? '🎁' : g.boosters ? '🎴' : '🪙' }),
        el('span', { class: 'daily-what', text: what }),
      );
    });
    this.showSheet([
      el('h3', { text: '🎁 Cadeau du jour' }),
      el('p', { class: 'small muted', text: 'Un cadeau chaque jour, de plus en plus beau. Si tu manques un jour, la série repart au jour 1.' }),
      el('div', { class: 'daily-grid' }, ...tiles),
      ready
        ? el('button', {
            class: 'primary wide',
            text: `Ouvrir le cadeau du jour ${today}`,
            onClick: () => {
              const r = claimDaily(this.eco, Date.now(), ips);
              if (!r) return;
              sfx('legend');
              buzz([40, 40, 120]);
              ui.flash('#fff3c4', 0.4, 0.4);
              const parts = [r.gift.coins ? `🪙 ${fmt(r.gift.coins)}` : '', r.gift.boosters ? `${r.gift.boosters} booster${r.gift.boosters > 1 ? 's' : ''} 🎴` : '', r.gift.premium ? `${r.gift.premium} booster premium ✦` : ''].filter(Boolean);
              this.importantUntil = performance.now() + 5000;
              this.say(`🎁 Jour ${r.day} : ${parts.join(' et ')} !${r.gift.boosters || r.gift.premium ? ' Ouvre-les dans l’onglet Ouvrir.' : ''}`, 5000);
              this.changed();
              this.openDaily();
            },
          })
        : el('p', { class: 'tb-build-t', text: `✓ Déjà ouvert aujourd’hui. Reviens demain pour le jour ${(today % 7) + 1} !` }),
    ]);
  }

  // ---------- Publicité ----------
  private openAds() {
    this.menu.hidden = true;
    const now = Date.now();
    const ips = incomePerSecond(this.eco, this.owned);
    const cur = activeAd(this.eco, now);
    const rows = AD_IDS.map((id: AdId) => {
      const a = ADS[id];
      const why = adBlock(this.eco, id, now, ips);
      const locked = (this.eco.prestige?.level ?? 0) < a.rank;
      return el(
        'div',
        { class: `row rank-row${cur?.id === id ? ' now' : ''}${locked ? ' locked' : ' got'}` },
        el('span', { class: 'rank-ic', text: locked ? '🔒' : a.icon }),
        el('div', {}, el('strong', { text: a.label }), el('div', { class: 'small muted', text: `×${String(a.mult).replace('.', ',')} clients pendant ${a.mins} min${locked ? ` · rang « ${RANKS[a.rank].name} »` : ''}` })),
        el('button', {
          class: 'primary',
          text: `🪙 ${fmt(adCost(id, ips))}`,
          disabled: !!why,
          onClick: () => {
            if (!startAd(this.eco, id, Date.now(), ips)) return;
            sfx('fanfare');
            this.scene?.cheer();
            this.importantUntil = performance.now() + 5000;
            this.say(`${a.icon} ${a.label} : ×${String(a.mult).replace('.', ',')} clients pendant ${a.mins} min (même si tu pars) !`, 5000);
            this.changed();
            this.openAds();
          },
        }),
      );
    });
    this.showSheet([
      el('h3', { text: '📣 Publicité' }),
      el('p', { class: 'small muted', text: cur ? `En cours : ${ADS[cur.id as AdId]?.label ?? 'campagne'}, encore ${Math.ceil((cur.until - now) / 60000)} min. Une campagne à la fois.` : 'Fais connaître ta boutique : plus de clients pendant un moment, aussi quand tu n’es pas là. Une campagne à la fois.' }),
      ...rows,
    ]);
  }

  // ---------- Agrandir la boutique ----------
  private static mins(m: number) {
    return m < 1 ? `${Math.round(m * 60)} s` : `${m} min`;
  }

  /** Lance les travaux du niveau suivant. */
  private beginBuild() {
    const r = startExpand(this.eco, Date.now());
    if (!r.ok) return this.say(`✋ ${r.why}`);
    const lv = LEVELS[this.grid.build!.to];
    sfx('build');
    buzz(30);
    this.importantUntil = performance.now() + 5000;
    this.say(`🚧 Les travaux commencent : ${lv.icon} ${lv.name} dans ${TycoonPanel.mins(lv.mins)}. La boutique reste ouverte !`, 5000);
    this.scene?.setLayout(this.grid);
    this.changed();
    if (this.editing) this.setEditing(false);
    this.sheet.hidden = true;
    this.scene?.showSite();
  }

  private rush() {
    const before = { w: this.grid.w, d: this.grid.d };
    if (!rushBuild(this.eco, Date.now())) return this.say('✋ Pas assez de pièces');
    this.buildDone(before);
  }

  /** Fin des travaux (ici, ou pendant ton absence) : les nouvelles cases s'illuminent, on fête ça. */
  private buildDone(before: { w: number; d: number }) {
    const g = this.grid;
    const i = sizeLevel(g);
    const lv = LEVELS[i];
    this.scene?.setLayout(g);
    setTimeout(() => this.scene?.flashCells(newCells(before, g)), 350);
    this.scene?.cheer();
    sfx('fanfare');
    buzz([40, 40, 120]);
    ui.flash('#fff3c4', 0.4, 0.4);
    this.importantUntil = performance.now() + 6000;
    this.say(`${lv.icon} Travaux finis : ${lv.name} ! ${g.w} × ${g.d} cases, +${Math.round(i * EXPAND_CROWD * 100)} % de clients. Touche 🛠️ pour aménager la place gagnée.`, 6000);
    this.changed();
    if (this.expandLive && !this.sheet.hidden) this.openExpand();
    if (this.editing) this.renderEdit();
  }

  /** Les niveaux de la boutique : où l'on en est, les travaux en cours, ce que demande le suivant. */
  private openExpand() {
    this.menu.hidden = true;
    const g = this.grid;
    const lvl = sizeLevel(g);
    const cur = LEVELS[lvl];
    const rank = prestigeOf(this.eco).level;
    const top: HTMLElement[] = [];
    this.expandLive = null;
    if (g.build) {
      const next = LEVELS[g.build.to];
      const bar = el('div', { class: 'bar-fill tb-fill' });
      const txt = el('p', { class: 'small' });
      const rushBtn = el('button', { class: 'wide', onClick: () => this.rush() }) as HTMLButtonElement;
      this.expandLive = { bar, txt, rush: rushBtn };
      top.push(
        el('p', { class: 'tb-build-t', text: `🚧 Travaux en cours : ${next.icon} ${next.name} (${next.w} × ${next.d})` }),
        el('div', { class: 'bar' }, bar),
        txt,
        rushBtn,
        el('p', { class: 'small muted', text: 'La boutique reste ouverte pendant les travaux, et ils avancent aussi quand tu n’es pas là.' }),
      );
    } else if (lvl < LEVELS.length - 1) {
      const next = LEVELS[lvl + 1];
      const cost = expandCost(g);
      const why = expandBlock(this.eco);
      top.push(
        el('button', {
          class: 'primary wide tb-grow-btn',
          text: `📐 Agrandir · 🪙 ${fmt(cost)} · ⏱ ${TycoonPanel.mins(next.mins)}`,
          disabled: !!why,
          onClick: () => this.beginBuild(),
        }),
      );
      if (why) top.push(el('p', { class: 'small tb-edit-msg ko', text: `✋ ${why}${why.startsWith('Pas assez') ? ` (il te manque 🪙 ${fmt(cost - this.eco.coins)})` : ''}` }));
    } else top.push(el('p', { class: 'tb-build-t', text: '🎉 Ta boutique a sa taille maximum !' }));
    const rows = LEVELS.map((L, i) => {
      const got = i <= lvl;
      const building = g.build?.to === i;
      const cost = Math.round(EXPAND_COST[0] * EXPAND_COST[1] ** (i - 1));
      const sub =
        i === 0
          ? `${L.w} × ${L.d} cases · taille de départ`
          : [
              `${L.w} × ${L.d} cases`,
              `+${Math.round(i * EXPAND_CROWD * 100)} % de clients`,
              got ? '' : building ? '🚧 en travaux' : `🪙 ${fmt(cost)} · ⏱ ${TycoonPanel.mins(L.mins)}`,
              !got && rank < L.rank ? `⭐ rang « ${RANKS[L.rank].name} »` : '',
            ]
              .filter(Boolean)
              .join(' · ');
      return el(
        'div',
        { class: `row rank-row${got ? ' got' : ''}${i === lvl ? ' now' : ''}${!got && rank < L.rank ? ' locked' : ''}` },
        el('span', { class: 'rank-ic', text: L.icon }),
        el('div', {}, el('strong', { text: L.name }), el('div', { class: 'small muted', text: `${got ? '✓ ' : ''}${sub}` })),
      );
    });
    this.showSheet([
      el('h3', { text: `📐 ${cur.icon} ${cur.name}` }),
      el('p', { class: 'small muted', text: `Ta boutique fait ${g.w} × ${g.d} cases.${lvl < LEVELS.length - 1 && !g.build ? ` Prochain niveau : ${LEVELS[lvl + 1].icon} ${LEVELS[lvl + 1].name}.` : ''} Plus grande, elle a de la place pour d’autres meubles et attire plus de clients.` }),
      ...top,
      ...rows,
    ]);
    this.updateExpandLive();
  }

  /** Avancée des travaux dans la fiche ouverte (sans la reconstruire : les boutons restent sous le doigt). */
  private updateExpandLive() {
    const live = this.expandLive;
    if (!live || !live.bar.isConnected) return (this.expandLive = null);
    const g = this.grid;
    const p = buildProgress(g, Date.now());
    if (p === null || !g.build) return;
    const s = Math.max(0, Math.ceil((g.build.end - Date.now()) / 1000));
    live.bar.style.width = `${Math.round(p * 100)}%`;
    live.txt.textContent = `${Math.floor(p * 100)} % · encore ${s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`}`;
    const cost = rushCost(g, Date.now());
    live.rush.textContent = `⚡ Finir maintenant · 🪙 ${fmt(cost)}`;
    live.rush.disabled = this.eco.coins < cost;
  }

  private renderEdit() {
    if (!this.editing) return;
    const g = this.grid;
    const done = el('button', { class: 'primary', text: '✓ Terminer', onClick: () => this.setEditing(false) });
    const rows: HTMLElement[] = [];
    if (this.placing) {
      const p = this.placing;
      const r = this.placeCheck();
      const cost = p.id ? 0 : itemCost(g, p.kind);
      rows.push(
        el('div', { class: `small tb-edit-msg ${r.ok ? 'ok' : 'ko'}`, text: r.ok ? `Touche une case pour le placer · ${GRID_DEFS[p.kind].desc}` : `✋ ${r.why} — touche une autre case` }),
        el(
          'div',
          { class: 'tb-row' },
          el('button', { text: '✕ Annuler', onClick: () => ((this.placing = null), this.refreshGhost(), this.renderEdit()) }),
          GRID_DEFS[p.kind].len === 2 ? el('button', { text: '⟳ Tourner', onClick: () => ((p.rot = p.rot ? 0 : 1), this.refreshGhost()) }) : null,
          el('button', { class: 'primary tb-grow', text: p.id ? '✓ Ici' : `✓ Poser${cost ? ` · 🪙 ${fmt(cost)}` : ' (offert)'}`, disabled: !r.ok, onClick: () => this.confirmPlace() }),
        ),
      );
    } else if (this.selected) {
      const it = g.items.find((i) => i.id === this.selected)!;
      const def = GRID_DEFS[it.kind];
      rows.push(
        el('div', { class: 'small tb-edit-msg', text: `${def.icon} ${def.label} · ${def.desc}` }),
        el(
          'div',
          { class: 'tb-row tb-wrap' },
          el('button', { text: '✥ Déplacer', onClick: () => this.startPlacing({ kind: it.kind, id: it.id, x: it.x, z: it.z, rot: it.rot }) }),
          def.len === 2 ? el('button', { text: '⟳ Tourner', onClick: () => this.rotate(it.id) }) : null,
          def.slots ? el('button', { text: '🃏 Cartes', onClick: () => this.openCards(it.id) }) : null,
          it.kind === 'trophy' ? el('button', { text: '💎 Objets', onClick: () => this.openTrophy(it.id) }) : null,
          el('button', { text: `🗑️ Retirer${it.paid ? ` · +🪙 ${fmt(Math.round(it.paid / 2))}` : ''}`, onClick: () => this.remove(it.id) }),
          done,
        ),
      );
    } else {
      const chips = CATALOG_KINDS.map((k) => {
        const cost = itemCost(g, k);
        const def = GRID_DEFS[k];
        return el(
          'button',
          {
            class: 'tb-cat',
            disabled: !Number.isFinite(cost),
            onClick: () => {
              const spot = findSpot(g, k, { x: Math.floor(g.w / 2) - 1, z: Math.floor(g.d / 2) }) ?? { x: Math.floor(g.w / 2), z: Math.floor(g.d / 2), rot: 0 as const };
              this.startPlacing({ kind: k, ...spot });
            },
          },
          el('span', { class: 'tb-cat-ico', text: def.icon }),
          el('span', { class: 'tb-cat-name', text: def.label }),
          el('span', { class: 'tb-cat-fx', text: def.short }),
          el('span', { class: 'tb-cat-cost', text: !Number.isFinite(cost) ? 'max' : cost ? `🪙 ${fmt(cost)}` : 'offert' }),
        );
      });
      const ec = expandCost(g);
      const bp = buildProgress(g, Date.now());
      chips.push(
        el(
          'button',
          { class: 'tb-cat', onClick: () => this.openExpand() },
          el('span', { class: 'tb-cat-ico', text: bp !== null ? '🚧' : '📐' }),
          el('span', { class: 'tb-cat-name', text: bp !== null ? 'Travaux' : 'Agrandir' }),
          el('span', { class: 'tb-cat-fx', text: bp !== null ? `${Math.floor(bp * 100)} %` : Number.isFinite(ec) ? LEVELS[sizeLevel(g) + 1].name : 'taille max' }),
          el('span', { class: 'tb-cat-cost', text: bp !== null ? 'voir' : Number.isFinite(ec) ? `🪙 ${fmt(ec)}` : 'max' }),
        ),
      );
      rows.push(
        el('div', { class: 'small tb-edit-msg', text: `Boutique ${g.w} × ${g.d} · touche un meuble pour le déplacer` }),
        el('div', { class: 'tb-cats' }, ...chips),
        el('div', { class: 'tb-row tb-end' }, el('button', { text: '🎨 Décor (gratuit)', onClick: () => this.openDecor() }), done),
      );
    }
    this.editBox.replaceChildren(...rows);
  }

  // ---------- Fiches ----------
  /** Papier peint et sol, gratuits (les mêmes que la boutique classique). */
  private openDecor() {
    const shop = this.eco.shop;
    const swatch = (label: string, colors: [string, string], on: boolean, pick: () => void) =>
      el(
        'button',
        { class: `swatch${on ? ' on' : ''}`, onClick: pick },
        el('span', { class: 'chip-color', html: `<i style="background:${colors[0]}"></i><i style="background:${colors[1]}"></i>` }),
        el('span', { text: label }),
      );
    const apply = () => {
      this.scene?.setTheme(shop.wall, shop.floor);
      this.changed();
      this.openDecor();
    };
    this.showSheet([
      el('h3', { text: '🎨 Décor' }),
      el('p', { class: 'muted', text: 'Gratuit : change autant que tu veux.' }),
      el('div', { class: 'small', text: 'Papier peint' }),
      el('div', { class: 'swatches' }, ...WALLS.map((w, i) => (themeUnlocked(this.eco, w.rank) ? swatch(w.label, w.colors, shop.wall === i, () => ((shop.wall = i), apply())) : this.lockedSwatch(w.label, w.colors, w.rank!)))),
      el('div', { class: 'small', text: 'Sol' }),
      el('div', { class: 'swatches' }, ...FLOORS.map((f, i) => (themeUnlocked(this.eco, f.rank) ? swatch(f.label, f.colors, shop.floor === i, () => ((shop.floor = i), apply())) : this.lockedSwatch(f.label, f.colors, f.rank!)))),
    ]);
  }

  /** Décor pas encore débloqué : grisé, il dit quel rang l'ouvre. */
  private lockedSwatch(label: string, colors: [string, string], rank: number) {
    return el(
      'button',
      { class: 'swatch locked', onClick: () => this.say(`🔒 ${label} : se débloque au rang ${RANKS[rank].icon} ${RANKS[rank].name}`) },
      el('span', { class: 'chip-color', html: `<i style="background:${colors[0]}"></i><i style="background:${colors[1]}"></i>` }),
      el('span', { text: `🔒 ${label}` }),
    );
  }

  // ---------- Premier lancement guidé ----------
  /** Étapes : chacune se termine toute seule quand le joueur l'a faite. */
  private static readonly TUTO = [
    '👋 Bienvenue dans ta boutique ! Touche un rayon pour voir ce qu’il vend.',
    '📦 Touche « Ouvrir un carton » : ton personnage va remplir le rayon (ça coûte un peu de pièces).',
    '🛎️ Les clients paient à la caisse, et seulement si ton personnage est derrière le comptoir ! Touche le comptoir pour qu’il y retourne, et attends une vente.',
    '🧹 Oh, un papier par terre ! Touche la bulle 🧹 : ton personnage le ramasse.',
  ];

  private get tutoStep() {
    return this.eco.tuto ?? 99;
  }

  /** L'étape `step` est faite : on passe à la suivante. */
  private tutoDone(step: number) {
    if (this.tutoStep !== step) return;
    this.eco.tuto = step + 1;
    sfx('newcard');
    if (this.eco.tuto === 3) setTimeout(() => this.scene?.sim.dropLitter(), 600);
    this.renderTuto();
    this.changed();
  }

  private renderTuto() {
    const step = this.tutoStep;
    this.tutoEl.hidden = step > TycoonPanel.TUTO.length;
    if (this.tutoEl.hidden) return;
    const skip = el('button', { class: 'tuto-skip', text: 'Passer', onClick: () => ((this.eco.tuto = 99), this.renderTuto(), this.changed()) });
    if (step === TycoonPanel.TUTO.length) {
      // Fin : où aller ensuite
      this.tutoEl.replaceChildren(
        el('span', { class: 'tuto-n', text: '✓' }),
        el('span', { class: 'tuto-t', text: '✨ Bravo, tu sais tenir ta boutique ! Ouvre tes boosters dans l’onglet Ouvrir. Les missions 🎯 et le rang ⭐ (touche les étoiles) te guident ensuite.' }),
        el('button', { class: 'primary tuto-skip', text: 'C’est parti', onClick: () => ((this.eco.tuto = 99), this.renderTuto(), this.changed()) }),
      );
    } else {
      this.tutoEl.replaceChildren(el('span', { class: 'tuto-n', text: `${step + 1}/${TycoonPanel.TUTO.length}` }), el('span', { class: 'tuto-t', text: TycoonPanel.TUTO[step] }), skip);
    }
    gsap.fromTo(this.tutoEl, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'back.out(2)' });
  }

  // ---------- Rang de la boutique ----------
  /** Gagne du prestige ; un rang atteint est fêté. */
  private prestige(n: number) {
    this.celebrateRanks(addPrestige(this.eco, n));
  }

  private celebrateRanks(reached: RankDef[]) {
    const r = reached[reached.length - 1];
    if (!r) return;
    const pg = prestigeOf(this.eco);
    pg.seen = pg.level;
    sfx('legend');
    buzz([60, 50, 120, 50, 200]);
    ui.flash('#fff3c4', 0.5, 0.5);
    this.scene?.cheer();
    const gifts = reached.reduce((a, x) => ({ premium: a.premium + x.reward.premium, coins: a.coins + x.reward.coins }), { premium: 0, coins: 0 });
    this.importantUntil = performance.now() + 7000;
    this.say(`${r.icon} Nouveau rang : ${r.name} ! Cadeau : ${gifts.premium} booster${gifts.premium > 1 ? 's' : ''} premium ✦ et 🪙 ${fmt(gifts.coins)}`, 7000);
    gsap.fromTo('.tb-rep', { scale: 1.4 }, { scale: 1, duration: 0.8, ease: 'elastic.out(1, 0.4)' });
    this.changed();
    this.openRank(r);
  }

  /** Les rangs, ce qu'il manque pour le suivant, ce que chacun donne. */
  private openRank(justReached?: RankDef) {
    const p = prestigeOf(this.eco);
    const pr = rankProgress(this.eco);
    const bar = el('div', { class: 'bar-fill tb-fill' });
    bar.style.width = `${Math.round(pr.k * 100)}%`;
    const rows = RANKS.map((r, i) => {
      const got = p.level >= i;
      const perks = [
        r.reward.premium ? `🎴 ${r.reward.premium} premium ✦` : '',
        r.reward.coins ? `🪙 ${fmt(r.reward.coins)}` : '',
        r.unlock ? `🎨 ${r.unlock}` : '',
        i ? `+${Math.round(i * 6)} % de clients, +${Math.round(i * 3)} % sur les prix` : 'le début de l’aventure',
      ].filter(Boolean);
      return el(
        'div',
        { class: `row rank-row${got ? ' got' : ''}${i === p.level ? ' now' : ''}` },
        el('span', { class: 'rank-ic', text: r.icon }),
        el('div', {}, el('strong', { text: r.name }), el('div', { class: 'small muted', text: `${got ? '✓ ' : `${fmt(r.xp)} ★ · `}${perks.join(' · ')}` })),
      );
    });
    this.showSheet([
      el('h3', { text: justReached ? `🎉 ${justReached.icon} ${justReached.name} !` : `${rankOf(this.eco).icon} ${rankOf(this.eco).name}` }),
      el('p', {
        class: 'small muted',
        text: pr.next ? `Prestige ${fmt(Math.floor(p.xp))} ★ · encore ${fmt(pr.left)} ★ pour ${pr.next.icon} ${pr.next.name}` : `Prestige ${fmt(Math.floor(p.xp))} ★ · rang maximum !`,
      }),
      el('div', { class: 'bar' }, bar),
      el('p', { class: 'small muted', text: `Gagne du prestige : +${XP.sale} ★ par vente, +${XP.happy} ★ par client ravi, +${XP.mission} ★ par mission (les ventes en ton absence comptent pour un quart).` }),
      ...rows,
    ]);
  }

  /** Ferme le menu et toutes les fiches ouvertes. */
  private closeAll() {
    this.menu.hidden = true;
    this.sheet.hidden = true;
    if (this.shop.sheetOpen) this.shop.close();
    this.syncBackdrop();
  }

  /** Le fond voilé n'apparaît que si quelque chose est ouvert. */
  private syncBackdrop() {
    // Il vit sous tous les panneaux de l'interface (pas dans la carte du bas, qui changerait son repère)
    const layer = this.root.parentElement;
    if (layer && this.backdrop.parentElement !== layer) layer.prepend(this.backdrop);
    this.backdrop.hidden = this.menu.hidden && this.sheet.hidden && !this.shop.sheetOpen;
  }

  private showSheet(rows: (HTMLElement | null)[]) {
    const close = el('button', { class: 'close', text: '✕', title: 'Fermer', onClick: () => ((this.sheet.hidden = true), this.syncBackdrop()) });
    this.sheet.replaceChildren(close, ...rows.filter((r): r is HTMLElement => !!r));
    this.menu.hidden = true;
    const wasHidden = this.sheet.hidden;
    this.sheet.hidden = false;
    this.syncBackdrop();
    if (wasHidden) {
      this.sheet.scrollTop = 0;
      gsap.fromTo(this.sheet, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.22, ease: 'back.out(2)' });
    }
  }

  private openStaff() {
    const st = staffOf(this.eco);
    const rows = (Object.keys(STAFF) as StaffRole[]).map((role) => {
      const def = STAFF[role];
      const lvl = st[role];
      const cost = hireCost(this.eco, role);
      const now = lvl ? def.levels[lvl - 1] : 'personne pour l’instant';
      const next = def.levels[lvl];
      return el(
        'div',
        { class: 'row' },
        el(
          'div',
          {},
          el('strong', { text: `${def.icon} ${def.label}${def.levels.length > 1 && lvl ? ` · niv. ${lvl}` : ''}` }),
          el('div', { class: 'small muted', text: lvl ? `✓ ${now}` : now }),
          next ? el('div', { class: 'small', text: `${lvl ? 'Ensuite' : 'Embauché'} : ${next}` }) : null,
        ),
        Number.isFinite(cost)
          ? el('button', {
              class: 'primary tb-hire',
              text: `${lvl ? 'Former' : 'Embaucher'}
🪙 ${fmt(cost)}`,
              disabled: this.eco.coins < cost,
              onClick: () => {
                if (!hire(this.eco, role)) return;
                this.say(`${def.icon} ${def.label} ${lvl ? 'formé' : 'embauché'} !`);
                this.changed();
                this.openStaff();
              },
            })
          : el('span', { class: 'small muted', text: 'au maximum' }),
      );
    });
    this.showSheet([el('h3', { text: '👥 Personnel' }), el('p', { class: 'muted', text: 'Une fois embauché, il travaille pour toujours (pas de salaire).' }), ...rows]);
  }

  private openStats() {
    const t = statsOf(this.eco, Date.now());
    const y = this.eco.stats?.yesterday ?? null;
    const avg = t.visitors ? t.satSum / t.visitors : 0;
    const line = (label: string, value: string) => el('div', { class: 'row' }, el('span', { text: label }), el('strong', { text: value }));
    const comp = COMPLAINTS.filter((k) => t.complaints[k]).map((k) => `${THOUGHTS[k].icon} ${t.complaints[k]}`);
    this.showSheet([
      el('h3', { text: '📊 Bilan du jour' }),
      line('Visiteurs', fmt(t.visitors)),
      line('Ventes', `${fmt(t.buyers)}${t.away ? ` (dont ${fmt(t.away)} pendant ton absence)` : ''}`),
      line('Chiffre d’affaires', `🪙 ${fmt(t.revenue)}`),
      line('Satisfaction', t.visitors ? `${'★'.repeat(Math.round(avg))}${'☆'.repeat(5 - Math.round(avg))} ${fmt1(avg)}` : '—'),
      line('Plaintes', comp.length ? comp.join('  ') : 'aucune 🎉'),
      y ? el('p', { class: 'small muted', text: `Hier : ${fmt(y.visitors)} visiteurs, ${fmt(y.buyers)} ventes, 🪙 ${fmt(y.revenue)}` }) : null,
    ]);
  }

  private openOffer(id: number) {
    if (!this.offer || this.offer.id !== id) return;
    const { o } = this.offer;
    const c = cardByNum(o.num);
    const close = () => {
      this.offer = null;
      this.sheet.hidden = true;
    };
    this.showSheet([
      el('h3', { text: '🃏 Le collectionneur' }),
      el('p', { text: `« J’achète ton doublon de ${c.name} pour 🪙 ${fmt(o.price)} ! » Bien plus que le rachat (🪙 ${fmt(sellValue(o.num))}).` }),
      el('div', { class: 'small muted', text: `${STARS(c.rarity)} · tu en as ${this.game.collection.count(o.num)} · tu en gardes au moins un` }),
      el(
        'div',
        { class: 'tb-row' },
        el('button', {
          text: 'Refuser',
          onClick: () => {
            this.scene?.sim.dismissVip(id, false);
            close();
          },
        }),
        el('button', {
          class: 'primary',
          text: `Vendre · +🪙 ${fmt(o.price)}`,
          onClick: () => {
            if (acceptOffer(this.eco, this.game.collection, o)) {
              noteSale(this.eco, Date.now(), o.price);
              this.say(`🃏 Vendu ! +🪙 ${fmt(o.price)}`);
              this.scene?.sim.dismissVip(id, true);
              this.changed();
            }
            close();
          },
        }),
      ),
    ]);
  }

  // ---------- Cartes exposées ----------
  private openCards(id: string, pickSlot: number | null = null) {
    const it = this.grid.items.find((i) => i.id === id);
    if (!it || !GRID_DEFS[it.kind].slots) return;
    const kind = it.kind as FurnitureKind;
    const def = GRID_DEFS[it.kind];
    const close = el('button', { class: 'close', text: '✕', onClick: () => ((this.sheet.hidden = true), this.syncBackdrop()) });
    const rows: (HTMLElement | null)[] = [close, el('h3', { text: `${def.icon} ${def.label}` }), el('p', { class: 'muted', text: 'Chaque carte exposée rapporte en continu et rend tes articles plus chers. Elle reste dans ton classeur.' })];
    if (pickSlot === null) {
      for (let k = 0; k < def.slots; k++) {
        const n = it.cards[k] ?? 0;
        const c = n ? cardByNum(n) : null;
        rows.push(
          el(
            'div',
            { class: 'row' },
            c
              ? el('div', {}, el('strong', { text: c.name }), el('div', { class: 'small muted', text: `${STARS(c.rarity)} · +${fmt(cardDisplayIncome(n, kind) * 3600)}/h` }))
              : el('span', { class: 'muted', text: `Case ${k + 1} : vide` }),
            el('button', {
              class: c ? '' : 'primary',
              text: c ? 'Retirer' : 'Choisir',
              onClick: () => {
                if (c) {
                  hideCardOn(this.eco, id, k);
                  this.scene?.setLayout(this.grid);
                  this.changed();
                  this.openCards(id);
                } else this.openCards(id, k);
              },
            }),
          ),
        );
      }
    } else {
      const choices = this.game.collection
        .nums()
        .filter((n) => !isShownOnGrid(this.eco, n))
        .sort((a, b) => cardDisplayIncome(b, kind) - cardDisplayIncome(a, kind))
        .slice(0, 12);
      rows.push(
        choices.length
          ? el(
              'div',
              { class: 'picks' },
              ...choices.map((n) => {
                const c = cardByNum(n);
                return el(
                  'button',
                  {
                    class: `pick r${c.rarity}`,
                    onClick: () => {
                      showCardOn(this.eco, this.game.collection, id, pickSlot, n);
                      this.scene?.setLayout(this.grid);
                      this.changed();
                      this.openCards(id);
                    },
                  },
                  el('strong', { text: c.name }),
                  el('div', { class: 'small', text: `${STARS(c.rarity)} · +${fmt(cardDisplayIncome(n, kind) * 3600)}/h` }),
                );
              }),
            )
          : el('p', { class: 'muted', text: 'Toutes tes cartes sont déjà exposées. Ouvre des boosters !' }),
        el('button', { class: 'wide', text: '← Retour', onClick: () => this.openCards(id) }),
      );
    }
    this.sheet.replaceChildren(...rows.filter((r): r is HTMLElement => !!r));
    if (this.sheet.hidden) {
      this.sheet.hidden = false;
      gsap.fromTo(this.sheet, { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.22, ease: 'back.out(2)' });
    }
  }

  // ---------- Mise à jour ----------
  /** Mise à jour légère (4 fois par seconde). */
  tick() {
    // Le magasinier commande quand la réserve passe sous 25 %
    const filled = autoRestock(this.eco, this.owned);
    if (filled.length) {
      for (const r of filled) this.scene?.unbox(r.id, fillOf(this.eco, r));
      this.say(`📦 Le magasinier a ouvert ${filled.length > 1 ? `${filled.length} cartons` : 'un carton'}`);
      this.onChange();
    }
    // Affluence : de temps en temps, deux fois plus de clients pendant 45 s
    const now = performance.now();
    if (now > this.nextRush && !this.editing) {
      this.nextRush = now + 1000 * (RUSH_EVERY[0] + this.rng() * (RUSH_EVERY[1] - RUSH_EVERY[0]));
      this.rushUntil = now + RUSH_SECONDS * 1000;
    }
    if (now < this.rushUntil) {
      ui.hint(`🎉 Affluence ! Deux fois plus de clients · ${Math.ceil((this.rushUntil - now) / 1000)} s`);
      this.rushShown = true;
    } else if (this.rushShown) {
      this.rushShown = false;
      ui.hint('');
    }
    this.announce(noteRep(this.eco, Date.now()));
    const ready = claimable(this.eco, Date.now());
    this.missionBtn.dataset.badge = ready ? String(ready) : '';
    this.missionBtn.classList.toggle('ready', ready > 0);
    const ss = salesOf(this.eco);
    const r = Math.round(ss.rep);
    this.stars.textContent = '★'.repeat(r) + '☆'.repeat(5 - r);
    this.repN.textContent = fmt1(ss.rep);
    // Guide : rayons déjà pleins, l'étape du carton est sans objet
    if (this.tutoStep === 1 && rayons(this.eco).every((r) => fillOf(this.eco, r) >= 0.999)) this.tutoDone(1);
    const pr = rankProgress(this.eco);
    this.rankIcon.textContent = rankOf(this.eco).icon;
    this.rankFill.style.width = `${Math.round(pr.k * 100)}%`;
    // Commandes spéciales : une nouvelle arrive de temps en temps
    const added = refreshOrders(this.eco, Date.now(), this.rng, this.orderBonus());
    if (added.length && performance.now() > this.importantUntil) {
      const o = added[added.length - 1];
      this.say(`📋 Nouvelle commande : ${o.who} cherche ${orderCard(o).name} (${STARS(orderCard(o).rarity)}) · ☰ › Commandes`, 6000);
      sfx('bell');
      this.changed();
    }
    const toDeliver = deliverable(this.eco, this.game.collection).length;
    const gift = dailyReady(this.eco, Date.now());
    if (this.tileDaily) this.tileDaily.dataset.badge = gift ? '1' : '';
    if (this.tileOrders) this.tileOrders.dataset.badge = toDeliver ? String(toDeliver) : '';
    this.syncBackdrop();
    this.menuBtn.dataset.badge = toDeliver + (gift ? 1 : 0) ? String(toDeliver + (gift ? 1 : 0)) : '';
    // Le cadeau du jour s'ouvre tout seul à l'arrivée (après le guide)
    if (gift && !this.dailyShown && this.tutoStep > 4 && this.sheet.hidden && !this.editing) {
      this.dailyShown = true;
      this.openDaily();
    }
    const ad = activeAd(this.eco, Date.now());
    this.tipEl.textContent = this.scene?.firstPerson
      ? '👁️ Glisse pour regarder · touche le sol pour marcher · touche un meuble ou un client'
      : ad
      ? `${ADS[ad.id as AdId]?.icon ?? '📣'} Pub en cours : ×${String(ad.mult).replace('.', ',')} clients · encore ${Math.ceil((ad.until - Date.now()) / 60000)} min`
      : toDeliver
        ? `📋 ${toDeliver > 1 ? `${toDeliver} commandes peuvent` : 'Une commande peut'} être livrée${toDeliver > 1 ? 's' : ''} : ☰ › Commandes`
        : '👆 Touche un rayon, le sol ou le comptoir : tu y vas';
    this.tipEl.classList.toggle('tb-tip-on', !!ad || toDeliver > 0);
    // Travaux d'agrandissement : finis (ici ou pendant ton absence) ?
    const gl = this.grid;
    if (gl.build) {
      const before = { w: gl.w, d: gl.d };
      if (finishBuild(this.eco, Date.now())) this.buildDone(before);
      else this.updateExpandLive();
    }
    // Un rang atteint pendant ton absence : on le fête au retour
    const pg = prestigeOf(this.eco);
    if (pg.seen < pg.level && !this.editing) this.celebrateRanks(RANKS.slice(pg.seen + 1, pg.level + 1));
    // Rayons : remplissage moyen, et le plus vide (c'est lui qui compte)
    const rs = rayons(this.eco);
    const low = emptiest(this.eco);
    const avg = rs.length ? rs.reduce((a, r) => a + fillOf(this.eco, r), 0) / rs.length : 0;
    const lowFill = low ? fillOf(this.eco, low) : 0;
    this.stockPct.textContent = `${Math.round(avg * 100)} %`;
    this.fill.style.width = `${Math.min(100, avg * 100)}%`;
    this.fill.classList.toggle('low', lowFill < 0.25);
    const empties = rs.filter((r) => (r.stock ?? 0) < 1).length;
    this.stockTxt.textContent = empties ? `${empties} rayon${empties > 1 ? 's' : ''} vide${empties > 1 ? 's' : ''} !` : low ? `le plus vide : ${fmtDuration(stockSeconds(this.eco, low))}` : '';
    this.stockTxt.classList.toggle('empty', empties > 0);
    const cost = fillAllCost(this.eco, this.owned);
    const full = rs.every((r) => fillOf(this.eco, r) >= 0.999);
    this.restockBtn.textContent = full ? 'Rayons pleins ✓' : `📦 Tout remplir
🪙 ${fmt(cost)}`;
    this.restockBtn.disabled = full || this.eco.coins < 1;
    this.restockBtn.classList.toggle('urgent', !full && lowFill < 0.25);
    this.renderRayonStock();
  }
}

