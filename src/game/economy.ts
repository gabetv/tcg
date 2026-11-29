// Économie du mode idle. Tout est déterministe : le temps est passé en paramètre (ms),
// donc le hors-ligne et l'en-ligne sont le même calcul, et tout se teste.
import { cardByNum } from './catalog';
import type { Collection } from './collection';

/** Valeurs de départ, à équilibrer (voir PLAN-V2.md). */
export const ECO = {
  startCoins: 12000,
  startBoosters: 5,
  boosterPrice: 12000,
  boxPrice: 100000,
  boxPacks: 10, // dont 1 premium (épique ou mieux garantie)
  sellValue: [25, 80, 260, 1000, 5000], // par rareté (~10 % d'un booster en moyenne)
  baseIncome: 0.25, // pièces/s au niveau 0 du comptoir
  incomePerLevel: 0.15, // pièces/s ajoutées par niveau de comptoir
  collectionBonus: 0.008, // +0,8 % de revenu par carte différente
  baseOfflineHours: 4,
  counterCost: [4000, 1.6] as [number, number], // [coût initial, croissance]
  showcaseCost: [40000, 1.9] as [number, number],
  vaultCost: [90000, 360000],
  supplierCost: [75000, 2.2] as [number, number],
  arenaReward: [1200, 250] as [number, number], // pièces au premier passage : base + palier × pas
  arenaRepeat: 0.2, // part de la récompense quand on rejoue un palier déjà passé
  arenaStart: 0.85, // force des adversaires au premier palier (accueillant)
  arenaGrowth: 0.027, // puis +2,7 % par palier
  arenaRarityEvery: 5, // les adversaires gagnent une rareté tous les 5 paliers (max épique)
  arenaTickets: 5, // combats d'avance au maximum
  arenaTicketHours: 2, // un ticket revient toutes les 2 h
  displayIncome: [0.01, 0.025, 0.05, 0.12, 0.3], // pièces/s par carte exposée, selon sa rareté
  furnitureRefund: 0.5, // part remboursée quand on retire un meuble
}

/** Version de l'échelle des prix. Avant l'équilibrage (v1), un booster valait 100 pièces. */
export const ECO_VERSION = 2;
const V1_TO_V2 = 120; // 12 000 / 100

export type UpgradeId = 'counter' | 'showcase' | 'vault' | 'supplier';

export interface UpgradeDef {
  label: string;
  desc: string;
  max: number;
  cost: (level: number) => number; // coût pour passer de level à level + 1
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  counter: { label: 'Comptoir', desc: 'plus de pièces par seconde', max: 50, cost: (l) => Math.round(ECO.counterCost[0] * ECO.counterCost[1] ** l) },
  showcase: { label: 'Vitrine', desc: '+50 % au bonus de collection', max: 10, cost: (l) => Math.round(ECO.showcaseCost[0] * ECO.showcaseCost[1] ** l) },
  vault: { label: 'Coffre', desc: '+4 h de caisse pleine', max: 2, cost: (l) => ECO.vaultCost[l] ?? Infinity },
  supplier: { label: 'Fournisseur', desc: '−5 % sur boosters et boîtes', max: 4, cost: (l) => Math.round(ECO.supplierCost[0] * ECO.supplierCost[1] ** l) },
};

export interface EconomyState {
  /** Échelle des prix de la sauvegarde (2 = après l'équilibrage V2-6). */
  econ: number;
  coins: number;
  /** Pièces accumulées dans la caisse, à encaisser d'un geste. */
  register: number;
  packs: { standard: number; premium: number };
  upgrades: Record<UpgradeId, number>;
  /** Dernier passage du calcul de revenus (ms depuis 1970). */
  lastTick: number;
  arena: { stage: number; cleared: number; tickets: number; ticketTick: number };
  /** Aménagement de la boutique : meubles posés, cartes exposées, décor. */
  shop: ShopLayout;
  /** V3 — boutique de gestion : réserve, prix, réputation (créé à la première visite). */
  sales?: { rep: number; stock?: number; price?: number; v4?: boolean };
  /** V3 — plan de la boutique de gestion : meubles posés sur la grille. */
  grid?: GridLayout;
  /** Quelle boutique est en service : 'tycoon' = la boutique de gestion (son plan compte pour les cartes exposées). */
  mode?: 'tycoon' | 'classic';
  /** V3 phase 4 — personnel embauché (niveaux) */
  staff?: { cashier: number; stocker: number; cleaner: number };
  /** V3 phase 4 — bilan du jour et de la veille */
  stats?: { today: DayStats; yesterday: DayStats | null };
  /** Premier lancement guidé : étape en cours (absent ou ≥ 4 = terminé) */
  tuto?: number;
  /** Rang de la boutique : prestige accumulé et rang atteint */
  prestige?: { xp: number; level: number; seen: number };
  /** Commandes spéciales des clients (une carte précise, bien payée) */
  orders?: { list: { id: number; num: number; reward: number; until: number; who: string }[]; next: number; seq: number };
  /** Cadeau du jour : dernier jour ouvert (heure locale) et jour de la série (1 à 7) */
  daily?: { last: string; streak: number };
  /** Objets de collection possédés (id → nombre) */
  goodies?: Record<string, number>;
  /** Campagne de pub en cours */
  ad?: { id: string; mult: number; until: number };
  /** Missions du jour (V4) */
  missions?: { day: string; list: { kind: MissionKind; goal: number; progress: number; claimed: boolean }[] };
}

export interface DayStats {
  /** AAAA-MM-JJ (heure locale) */
  day: string;
  visitors: number;
  buyers: number;
  revenue: number;
  /** Somme des satisfactions des visiteurs (moyenne = satSum / visitors) */
  satSum: number;
  /** Plaintes par sorte (rupture, cher, file, sale) */
  complaints: Record<string, number>;
  /** Vendu pendant l'absence (compté aussi dans buyers / revenue) */
  away: number;
}

/** Meubles de la grille : rayon d'articles, plante, et les meubles à cartes de la boutique classique. */
export type GridKind = 'rayon' | 'plante' | 'trophy' | FurnitureKind;

export interface GridItem {
  id: string;
  kind: GridKind;
  x: number;
  z: number;
  /** 0 = posé le long de x, 1 = le long de z (meubles de 2 cases) */
  rot: 0 | 1;
  /** Cartes exposées, case par case (0 = vide) */
  cards: number[];
  /** Ce qu'il a coûté (on en rembourse la moitié) */
  paid: number;
  /** Rayons (V4) : produit vendu, prix (× prix conseillé), articles en rayon */
  product?: ProductId;
  price?: number;
  stock?: number;
  /** Vitrine aux trésors : objets de collection exposés (id, '' = vide) */
  goods?: string[];
}

/** Objectifs des missions du jour. */
export type MissionKind = 'sell' | 'serve' | 'carton' | 'clean' | 'happy' | 'open' | 'coffret' | 'etuis' | 'rep';

/** Ce qu'un rayon peut vendre. */
export type ProductId = 'booster' | 'coffret' | 'etuis' | 'bundle' | 'peluche' | 'classeur';

export interface GridLayout {
  w: number;
  d: number;
  items: GridItem[];
  next: number;
  /** Agrandissement en cours : niveau visé (indice dans LEVELS), début et fin des travaux (ms) */
  build?: { to: number; start: number; end: number };
}

export function newEconomy(now: number): EconomyState {
  return {
    econ: ECO_VERSION,
    coins: ECO.startCoins,
    register: 0,
    packs: { standard: ECO.startBoosters, premium: 0 },
    upgrades: { counter: 0, showcase: 0, vault: 0, supplier: 0 },
    lastTick: now,
    arena: { stage: 0, cleared: 0, tickets: ECO.arenaTickets, ticketTick: now },
    shop: { pieces: {}, shown: {}, wall: 0, floor: 0 },
    tuto: 0,
  };
}

/** Revenu en pièces/s selon le comptoir et la collection (cartes différentes). */
export function incomePerSecond(s: EconomyState, owned: number) {
  const base = ECO.baseIncome + ECO.incomePerLevel * s.upgrades.counter;
  const bonus = 1 + owned * ECO.collectionBonus * (1 + 0.5 * s.upgrades.showcase);
  return base * bonus + displayIncome(s);
}

/** Durée pendant laquelle la caisse se remplit sans être encaissée (s). */
export function registerCapSeconds(s: EconomyState) {
  return (ECO.baseOfflineHours + 4 * s.upgrades.vault) * 3600;
}

export function registerCap(s: EconomyState, owned: number) {
  return incomePerSecond(s, owned) * registerCapSeconds(s);
}

/**
 * Fait tourner la boutique jusqu'à `now`. La caisse se remplit, plafonnée.
 * Renvoie les pièces gagnées et la durée écoulée (pour l'écran « pendant ton absence »).
 */
export function accrue(s: EconomyState, owned: number, now: number) {
  const seconds = Math.max(0, (now - s.lastTick) / 1000);
  const before = s.register;
  s.register = Math.min(registerCap(s, owned), s.register + incomePerSecond(s, owned) * seconds);
  s.lastTick = Math.max(s.lastTick, now);
  regenTickets(s, now);
  return { gained: s.register - before, seconds };
}

const TICKET_MS = () => ECO.arenaTicketHours * 3600 * 1000;

/** Les tickets d'arène reviennent avec le temps (même hors ligne), jusqu'au maximum. */
export function regenTickets(s: EconomyState, now: number) {
  const a = s.arena;
  if (a.tickets >= ECO.arenaTickets) {
    a.ticketTick = now;
    return;
  }
  const n = Math.floor((now - a.ticketTick) / TICKET_MS());
  if (n > 0) {
    a.tickets = Math.min(ECO.arenaTickets, a.tickets + n);
    a.ticketTick = a.tickets >= ECO.arenaTickets ? now : a.ticketTick + n * TICKET_MS();
  }
}

/** Temps avant le prochain ticket (ms), 0 si plein. */
export function nextTicketIn(s: EconomyState, now: number) {
  return s.arena.tickets >= ECO.arenaTickets ? 0 : Math.max(0, s.arena.ticketTick + TICKET_MS() - now);
}

export function useTicket(s: EconomyState): boolean {
  if (s.arena.tickets < 1) return false;
  s.arena.tickets--;
  return true;
}

/** Encaisse la caisse (pièces entières ; les fractions restent dans la caisse). */
export function collect(s: EconomyState) {
  const whole = Math.floor(s.register);
  s.coins += whole;
  s.register -= whole;
  return whole;
}

const discount = (s: EconomyState) => 1 - 0.05 * s.upgrades.supplier;
export const boosterPrice = (s: EconomyState) => Math.round(ECO.boosterPrice * discount(s));
export const boxPrice = (s: EconomyState) => Math.round(ECO.boxPrice * discount(s));

export function buyBooster(s: EconomyState, n = 1): boolean {
  const cost = boosterPrice(s) * n;
  if (n < 1 || s.coins < cost) return false;
  s.coins -= cost;
  s.packs.standard += n;
  return true;
}

export function buyBox(s: EconomyState): boolean {
  const cost = boxPrice(s);
  if (s.coins < cost) return false;
  s.coins -= cost;
  s.packs.standard += ECO.boxPacks - 1;
  s.packs.premium += 1;
  return true;
}

/** Prend un booster dans l'inventaire (premium d'abord si demandé). */
export function takePack(s: EconomyState, premium: boolean): boolean {
  if (premium) {
    if (s.packs.premium < 1) return false;
    s.packs.premium--;
    return true;
  }
  if (s.packs.standard < 1) return false;
  s.packs.standard--;
  return true;
}

export function upgradeCost(s: EconomyState, id: UpgradeId) {
  const l = s.upgrades[id];
  return l >= UPGRADES[id].max ? Infinity : UPGRADES[id].cost(l);
}

export function buyUpgrade(s: EconomyState, id: UpgradeId): boolean {
  const cost = upgradeCost(s, id);
  if (!Number.isFinite(cost) || s.coins < cost) return false;
  s.coins -= cost;
  s.upgrades[id]++;
  return true;
}

export const sellValue = (num: number) => ECO.sellValue[cardByNum(num).rarity];

/** Vend un exemplaire. Renvoie les pièces gagnées (0 si la carte n'est pas possédée). */
export function sellCard(s: EconomyState, c: Collection, num: number): number {
  if (c.remove(num, 1) < 1) return 0;
  const v = sellValue(num);
  s.coins += v;
  return v;
}

/** Vend tous les doublons, en gardant toujours un exemplaire de chaque carte. */
export function sellDuplicates(s: EconomyState, c: Collection) {
  let coins = 0;
  let cards = 0;
  for (const num of c.nums()) {
    const extra = c.count(num) - 1;
    if (extra > 0) {
      c.remove(num, extra);
      coins += extra * sellValue(num);
      cards += extra;
    }
  }
  s.coins += coins;
  return { coins, cards };
}

/** Relit une sauvegarde d'économie ; complète ce qui manque plutôt que de planter. */
export function economyFromJSON(data: unknown, now: number): EconomyState {
  const s = newEconomy(now);
  if (!data || typeof data !== 'object') return s;
  const d = data as Partial<EconomyState>;
  const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : def);
  s.coins = num(d.coins, s.coins);
  s.register = num(d.register, 0);
  // Sauvegarde d'avant l'équilibrage : on convertit les pièces à la nouvelle échelle des prix
  if (d.econ !== ECO_VERSION && d.coins !== undefined) {
    s.coins = Math.round(s.coins * V1_TO_V2);
    s.register *= V1_TO_V2;
  }
  s.packs.standard = Math.floor(num(d.packs?.standard, s.packs.standard));
  s.packs.premium = Math.floor(num(d.packs?.premium, 0));
  for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
    s.upgrades[id] = Math.min(UPGRADES[id].max, Math.floor(num(d.upgrades?.[id], 0)));
  }
  // Une horloge qui recule (changement d'heure manuel) ne fait rien gagner
  s.lastTick = Math.min(num(d.lastTick, now), now);
  s.arena.stage = Math.floor(num(d.arena?.stage, 0));
  s.arena.cleared = Math.floor(num(d.arena?.cleared, 0));
  s.arena.tickets = Math.min(ECO.arenaTickets, Math.floor(num(d.arena?.tickets, ECO.arenaTickets)));
  s.arena.ticketTick = Math.min(num(d.arena?.ticketTick, now), now);
  const sa = d.sales;
  if (sa && typeof sa === 'object') {
    s.sales = { rep: Math.min(5, Math.max(1, num(sa.rep, 3.5))) };
    // Anciennes sauvegardes (V3) : réserve et prix globaux, répartis dans les rayons par tycoon/sales
    if (sa.stock !== undefined) s.sales.stock = Math.max(0, Math.floor(num(sa.stock, 0)));
    if (sa.price !== undefined) s.sales.price = Math.min(3, Math.max(0, Math.floor(num(sa.price, 1))));
    if (sa.v4 === true) s.sales.v4 = true;
  }
  if (d.mode === 'tycoon' || d.mode === 'classic') s.mode = d.mode;
  const st = d.staff;
  if (st && typeof st === 'object') {
    s.staff = { cashier: Math.min(3, Math.floor(num(st.cashier, 0))), stocker: Math.min(1, Math.floor(num(st.stocker, 0))), cleaner: Math.min(1, Math.floor(num(st.cleaner, 0))) };
  }
  // Le guide ne s'affiche qu'aux nouveaux joueurs (les anciennes sauvegardes n'ont pas ce champ)
  if (typeof d.tuto === 'number') s.tuto = Math.max(0, Math.floor(d.tuto));
  if (d.goodies && typeof d.goodies === 'object') {
    s.goodies = {};
    for (const [k, v] of Object.entries(d.goodies)) if (typeof k === 'string' && k.length <= 40 && Number.isFinite(v as number) && (v as number) > 0) s.goodies[k] = Math.floor(v as number);
  }
  const od = d.orders;
  if (od && typeof od === 'object' && Array.isArray(od.list)) {
    s.orders = {
      next: num(od.next, 0),
      seq: Math.max(1, Math.floor(num(od.seq, 1))),
      list: od.list
        .filter((o) => o && typeof o === 'object' && Number.isInteger(o.num) && o.num >= 1 && o.num <= 60)
        .slice(0, 5)
        .map((o) => ({ id: Math.floor(num(o.id, 0)), num: o.num, reward: Math.max(0, Math.round(num(o.reward, 0))), until: num(o.until, 0), who: typeof o.who === 'string' ? o.who.slice(0, 20) : 'Un client' })),
    };
  }
  if (d.daily && typeof d.daily === 'object' && typeof d.daily.last === 'string') s.daily = { last: d.daily.last.slice(0, 10), streak: Math.min(7, Math.max(1, Math.floor(num(d.daily.streak, 1)))) };
  if (d.ad && typeof d.ad === 'object' && typeof d.ad.id === 'string') s.ad = { id: d.ad.id, mult: Math.min(3, Math.max(1, num(d.ad.mult, 1))), until: num(d.ad.until, 0) };
  const pr = d.prestige;
  if (pr && typeof pr === 'object') {
    const level = Math.min(5, Math.max(0, Math.floor(num(pr.level, 0))));
    s.prestige = { xp: Math.max(0, num(pr.xp, 0)), level, seen: Math.min(level, Math.max(0, Math.floor(num(pr.seen, level)))) };
  }
  const day = (x: unknown): DayStats | null => {
    if (!x || typeof x !== 'object') return null;
    const o = x as Partial<DayStats>;
    if (typeof o.day !== 'string') return null;
    const complaints: Record<string, number> = {};
    for (const [k, v] of Object.entries(o.complaints ?? {})) complaints[k] = Math.floor(num(v, 0));
    return { day: o.day, visitors: num(o.visitors, 0), buyers: num(o.buyers, 0), revenue: num(o.revenue, 0), satSum: num(o.satSum, 0), complaints, away: num(o.away, 0) };
  };
  const mi = d.missions;
  if (mi && typeof mi === 'object' && typeof mi.day === 'string' && Array.isArray(mi.list)) {
    const kinds = ['sell', 'serve', 'carton', 'clean', 'happy', 'open', 'coffret', 'etuis', 'rep'];
    s.missions = {
      day: mi.day,
      list: mi.list
        .filter((m) => m && typeof m === 'object' && kinds.includes(String(m.kind)))
        .slice(0, 3)
        .map((m) => ({ kind: m.kind as MissionKind, goal: Math.max(1, Math.floor(num(m.goal, 1))), progress: Math.max(0, Math.floor(num(m.progress, 0))), claimed: m.claimed === true })),
    };
  }
  const today = day(d.stats?.today);
  if (today) s.stats = { today, yesterday: day(d.stats?.yesterday) };
  // Plan de la boutique de gestion : forme seulement ici (la géométrie est revérifiée par tycoon/layout)
  const g = d.grid;
  if (g && typeof g === 'object' && Array.isArray(g.items)) {
    const kinds = ['rayon', 'plante', 'shelf', 'stand', 'cabinet', 'trophy'];
    const used = new Set<number>();
    s.grid = {
      w: Math.min(16, Math.max(8, Math.floor(num(g.w, 8)))),
      d: Math.min(16, Math.max(10, Math.floor(num(g.d, 10)))),
      next: Math.floor(num(g.next, 1)),
      ...(g.build && typeof g.build === 'object' && Number.isFinite(g.build.to)
        ? { build: { to: Math.min(15, Math.max(1, Math.floor(g.build.to))), start: num(g.build.start, 0), end: num(g.build.end, 0) } }
        : {}),
      items: g.items
        .filter((it) => it && typeof it === 'object' && kinds.includes(it.kind) && typeof it.id === 'string')
        .map((it) => ({
          id: it.id,
          kind: it.kind,
          x: Math.floor(num(it.x, 0)),
          z: Math.floor(num(it.z, 0)),
          rot: (it.rot === 1 ? 1 : 0) as 0 | 1,
          paid: num(it.paid, 0),
          ...(it.kind === 'rayon'
            ? {
                product: (['booster', 'coffret', 'etuis', 'bundle', 'peluche', 'classeur'].includes(String(it.product)) ? it.product : 'booster') as ProductId,
                ...(it.price !== undefined ? { price: Math.min(2, Math.max(0.6, num(it.price, 1))) } : {}),
                ...(it.stock !== undefined ? { stock: Math.max(0, Math.floor(num(it.stock, 0))) } : {}),
              }
            : {}),
          cards: (Array.isArray(it.cards) ? it.cards : []).map((n) => {
            const ok = Number.isInteger(n) && n >= 1 && n <= 60 && !used.has(n);
            if (ok) used.add(n);
            return ok ? n : 0;
          }),
          ...(it.kind === 'trophy' ? { goods: (Array.isArray(it.goods) ? it.goods : []).slice(0, 3).map((x: unknown) => (typeof x === 'string' ? x.slice(0, 40) : '')) } : {}),
        })),
    };
  }
  // Aménagement : on ne garde que ce qui est cohérent (emplacement connu, bon type de meuble, carte valide)
  const shop = (d as Partial<EconomyState>).shop;
  if (shop && typeof shop === 'object') {
    for (const [spot, kind] of Object.entries(shop.pieces ?? {})) {
      const sp = SPOTS.find((x) => x.id === spot);
      if (sp && kind in FURNITURE && FURNITURE[kind as FurnitureKind].place === sp.place) s.shop.pieces[spot] = kind as FurnitureKind;
    }
    const used = new Set<number>();
    for (const [key, n] of Object.entries(shop.shown ?? {})) {
      const [spot, slot] = key.split(':');
      const kind = s.shop.pieces[spot];
      if (kind && Number(slot) < FURNITURE[kind].slots && Number.isInteger(n) && n >= 1 && n <= 60 && !used.has(n)) {
        s.shop.shown[key] = n;
        used.add(n);
      }
    }
    s.shop.wall = Math.floor(num(shop.wall, 0)) % WALLS.length;
    s.shop.floor = Math.floor(num(shop.floor, 0)) % FLOORS.length;
  }
  return s;
}

// ---------- Aménagement de la boutique ----------
export type FurnitureKind = 'shelf' | 'stand' | 'cabinet';
export type Place = 'wall' | 'floor';

export interface FurnitureDef {
  label: string;
  desc: string;
  place: Place;
  slots: number;
  mult: number; // multiplie le revenu des cartes exposées dessus
  cost: number;
}

export const FURNITURE: Record<FurnitureKind, FurnitureDef> = {
  shelf: { label: 'Étagère murale', desc: '3 cartes au mur', place: 'wall', slots: 3, mult: 1, cost: 30000 },
  stand: { label: 'Présentoir', desc: '1 carte mise en valeur, qui tourne sous un projecteur', place: 'floor', slots: 1, mult: 2, cost: 45000 },
  cabinet: { label: 'Meuble vitré', desc: '4 cartes protégées sous verre', place: 'floor', slots: 4, mult: 1.5, cost: 120000 },
};

/** Emplacements de la pièce (positions 3D dans ShopScene). */
export const SPOTS: { id: string; place: Place }[] = [
  { id: 'w1', place: 'wall' },
  { id: 'w2', place: 'wall' },
  { id: 'w3', place: 'wall' },
  { id: 'w4', place: 'wall' },
  { id: 'w5', place: 'wall' },
  { id: 'f1', place: 'floor' },
  { id: 'f2', place: 'floor' },
  { id: 'f3', place: 'floor' },
  { id: 'f4', place: 'floor' },
];

/** Décors (papier peint : [fond, rayure] ; parquet : [lame, lame]). Gratuits. */
/** Décors ; `rank` = rang de la boutique qui le débloque (boutique de gestion). */
export interface Theme {
  label: string;
  colors: [string, string];
  rank?: number;
  /** Sol en carreaux (sinon parquet) */
  checker?: boolean;
}
export const WALLS: Theme[] = [
  { label: 'Rose bonbon', colors: ['#fbe3e8', '#f5d0d9'] },
  { label: 'Menthe', colors: ['#dff3ea', '#c9eadb'] },
  { label: 'Lavande', colors: ['#ebe4fb', '#dcd1f5'] },
  { label: 'Pêche', colors: ['#ffe8d9', '#ffd7c0'] },
  { label: 'Nuit', colors: ['#3a3157', '#463b69'] },
  { label: 'Citron', colors: ['#fff6cf', '#fbe9a6'], rank: 1 },
  { label: 'Or royal', colors: ['#f6e6bd', '#e8cf8f'], rank: 3 },
  { label: 'Ciel étoilé', colors: ['#27315c', '#33407a'], rank: 5 },
];
export const FLOORS: Theme[] = [
  { label: 'Chêne clair', colors: ['#d8b393', '#ceaa88'] },
  { label: 'Noyer', colors: ['#9c7357', '#8e684e'] },
  { label: 'Damier', colors: ['#f4eee9', '#cfc3d6'], checker: true },
  { label: 'Marbre', colors: ['#f7f4f8', '#dfd8e6'], checker: true, rank: 2 },
  { label: 'Damier menthe', colors: ['#e8f7f0', '#bfe4d3'], checker: true, rank: 4 },
];

export interface ShopLayout {
  pieces: Record<string, FurnitureKind>; // emplacement → meuble
  shown: Record<string, number>; // `${emplacement}:${case}` → n° de carte
  wall: number;
  floor: number;
}

/** Revenu des cartes exposées (pièces/s). */
export function displayIncome(s: EconomyState) {
  let total = 0;
  if (s.mode === 'tycoon' && s.grid) {
    for (const it of s.grid.items) {
      if (!(it.kind in FURNITURE)) continue;
      for (const n of it.cards) if (n) total += cardDisplayIncome(n, it.kind as FurnitureKind);
    }
    return total;
  }
  for (const [key, num] of Object.entries(s.shop.shown)) {
    const kind = s.shop.pieces[key.split(':')[0]];
    if (kind) total += ECO.displayIncome[cardByNum(num).rarity] * FURNITURE[kind].mult;
  }
  return total;
}

/** Ce que rapporterait une carte posée sur ce meuble. */
export function cardDisplayIncome(num: number, kind: FurnitureKind) {
  return ECO.displayIncome[cardByNum(num).rarity] * FURNITURE[kind].mult;
}

export function placeFurniture(s: EconomyState, spot: string, kind: FurnitureKind): boolean {
  const sp = SPOTS.find((x) => x.id === spot);
  const def = FURNITURE[kind];
  if (!sp || sp.place !== def.place || s.shop.pieces[spot] || s.coins < def.cost) return false;
  s.coins -= def.cost;
  s.shop.pieces[spot] = kind;
  return true;
}

/** Retire un meuble : les cartes reviennent au classeur (elles n'en sont jamais parties), remboursement partiel. */
export function removeFurniture(s: EconomyState, spot: string): number {
  const kind = s.shop.pieces[spot];
  if (!kind) return 0;
  delete s.shop.pieces[spot];
  for (const key of Object.keys(s.shop.shown)) if (key.startsWith(`${spot}:`)) delete s.shop.shown[key];
  const refund = Math.round(FURNITURE[kind].cost * ECO.furnitureRefund);
  s.coins += refund;
  return refund;
}

/** Expose une carte possédée. Une même carte ne peut être exposée qu'à un seul endroit. */
export function showCard(s: EconomyState, c: Collection, spot: string, slot: number, num: number): boolean {
  const kind = s.shop.pieces[spot];
  if (!kind || slot < 0 || slot >= FURNITURE[kind].slots || c.count(num) < 1) return false;
  if (Object.entries(s.shop.shown).some(([k, n]) => n === num && k !== `${spot}:${slot}`)) return false;
  s.shop.shown[`${spot}:${slot}`] = num;
  return true;
}

export function hideCard(s: EconomyState, spot: string, slot: number) {
  delete s.shop.shown[`${spot}:${slot}`];
}

export function isShown(s: EconomyState, num: number) {
  return Object.values(s.shop.shown).includes(num);
}
