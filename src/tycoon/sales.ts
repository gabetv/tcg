// Économie des ventes (V3) : les clients achètent des articles en rayon, la réserve se vide,
// on la remplit en payant le fournisseur. Pur et déterministe, comme economy.ts.
//
// Calibrage : au réglage de référence (prix normal, réputation stable), le revenu net des ventes
// vaut celui de l'ancienne caisse (`incomePerSecond`) — tout l'équilibrage V2 reste valable.
// La gestion déplace ce revenu : prix, réputation, ruptures de stock.
import { incomePerSecond, registerCapSeconds, regenTickets, type EconomyState } from '../game/economy';
import { attraction } from './layout';
import { noteSale, staffOf } from './staff';

export const SALES = {
  /** Ventes par seconde à popularité 1 et prix normal, mesurées sur la simulation des clients (tycoon.test). */
  ref: 0.3,
  /** Part du prix de vente payée au fournisseur. */
  costShare: 0.4,
  prices: [0.8, 1, 1.25, 1.5],
  priceLabels: ['Soldes −20 %', 'Normal', '+25 %', '+50 %'],
  /** Effet du prix sur les ventes, mesuré sur la simulation (les soldes saturent un peu la file). */
  buy: [1.13, 1, 0.77, 0.57],
  /** Ce que la simulation applique à la chance d'achat pour obtenir `buy`. */
  buyChance: [1.2, 1, 0.75, 0.5],
  /** Réputation vers laquelle la boutique tend à chaque prix, rayons pleins (mesurée sur la simulation). */
  steadyRep: [4.4, 3.9, 3.0, 2.6],
  /** … et rayons vides. */
  emptyRep: 1.8,
  /** Réputation perdue quand personne ne ramasse les papiers (hors ligne). */
  litterRep: 0.3,
  /** Demi-vie de la réputation hors ligne (s). */
  repHalfLife: 1200,
  /** Poids d'une visite dans la réputation (moyenne glissante sur ~30 clients). */
  repStep: 0.035,
  startRep: 3.5,
  /** Une nouvelle boutique démarre avec la réserve à moitié pleine. */
  startStock: 0.5,
};

export type PriceLevel = 0 | 1 | 2 | 3;

export interface SalesState {
  /** Articles en réserve (les rayons se servent dedans). */
  stock: number;
  price: PriceLevel;
  /** Réputation, de 1 à 5 étoiles. */
  rep: number;
}

/** Contenance de la réserve : ~4 h de ventes de référence (+4 h par niveau de coffre). */
export const stockCap = (s: EconomyState) => Math.round(SALES.ref * registerCapSeconds(s));

export function salesOf(s: EconomyState): SalesState {
  if (!s.sales) s.sales = { stock: Math.round(stockCap(s) * SALES.startStock), price: 1, rep: SALES.startRep };
  return s.sales;
}

/** Multiplicateur d'affluence : 3,9 étoiles ≈ 1. */
export const popularity = (rep: number) => 0.4 + 0.15 * rep;

const basePrice = (s: EconomyState, owned: number) => incomePerSecond(s, owned) / (SALES.ref * (1 - SALES.costShare));
export const unitPrice = (s: EconomyState, owned: number) => basePrice(s, owned) * SALES.prices[salesOf(s).price];
/** Prix d'achat au fournisseur : le niveau du fournisseur fait baisser la facture. */
export const unitCost = (s: EconomyState, owned: number) => basePrice(s, owned) * SALES.costShare * (1 - 0.05 * s.upgrades.supplier);

/** Affluence totale : réputation × attrait du plan (rayons, plantes). */
export const crowd = (s: EconomyState) => popularity(salesOf(s).rep) * (s.grid ? attraction(s.grid) : 1);

/** Ventes par seconde attendues (hors ligne). */
export function salesRate(s: EconomyState) {
  return SALES.ref * crowd(s) * SALES.buy[salesOf(s).price];
}

/** Durée de vente qu'il reste en réserve (s). */
export const stockSeconds = (s: EconomyState) => salesOf(s).stock / Math.max(1e-6, salesRate(s));

export function restockCost(s: EconomyState, owned: number) {
  const ss = salesOf(s);
  return Math.ceil(Math.max(0, stockCap(s) - ss.stock) * unitCost(s, owned));
}

/** Remplit la réserve autant que les pièces le permettent. Renvoie le nombre d'articles achetés. */
export function restock(s: EconomyState, owned: number) {
  const ss = salesOf(s);
  const cost = unitCost(s, owned);
  const n = Math.floor(Math.min(stockCap(s) - ss.stock, s.coins / cost));
  if (n < 1) return 0;
  s.coins -= n * cost;
  ss.stock += n;
  return n;
}

export function setPrice(s: EconomyState, p: PriceLevel) {
  salesOf(s).price = p;
}

/** Un client décide d'acheter : il prend un article en rayon (faux si rupture). */
export function takeStock(s: EconomyState) {
  const ss = salesOf(s);
  if (ss.stock < 1) return false;
  ss.stock -= 1;
  return true;
}

/** Il paie à la caisse : les pièces arrivent directement. */
export function sellOne(s: EconomyState, owned: number) {
  const v = unitPrice(s, owned);
  s.coins += v;
  return v;
}

/** Un client repart avec une satisfaction de 1 à 5 : la réputation glisse vers elle. */
export function noteVisit(s: EconomyState, sat: number) {
  const ss = salesOf(s);
  ss.rep = Math.min(5, Math.max(1, ss.rep + (sat - ss.rep) * SALES.repStep));
}

const drift = (rep: number, target: number, seconds: number) => target + (rep - target) * 0.5 ** (seconds / SALES.repHalfLife);

/**
 * Fait tourner la boutique jusqu'à `now` sans clients à l'écran (absence) :
 * ventes au rythme attendu jusqu'à épuisement de la réserve, puis plus rien.
 */
export function accrueSales(s: EconomyState, owned: number, now: number) {
  const seconds = Math.max(0, (now - s.lastTick) / 1000);
  const ss = salesOf(s);
  const staff = staffOf(s);
  const price = unitPrice(s, owned);
  // Sans agent d'entretien, les papiers s'accumulent : la réputation tend un peu plus bas
  const steady = SALES.steadyRep[ss.price] - (staff.cleaner ? 0 : SALES.litterRep);
  let left = seconds;
  let sold = 0;
  let restocked = 0;
  // Le magasinier relance le réassort à chaque rupture, tant qu'il y a des pièces (20 fois au plus)
  for (let round = 0; round < 20 && left > 0; round++) {
    const rate = salesRate(s);
    const n = Math.floor(Math.min(ss.stock, rate * left));
    const t = rate > 0 ? Math.min(left, n / rate) : left;
    sold += n;
    ss.stock -= n;
    s.coins += n * price;
    ss.rep = drift(ss.rep, steady, t);
    left -= t;
    if (left <= 0 || !staff.stocker) break;
    const got = restock(s, owned);
    if (got < 1) break;
    restocked += got;
  }
  const empty = ss.stock < 1 ? left : 0;
  if (empty > 0) ss.rep = drift(ss.rep, SALES.emptyRep, empty);
  const gained = sold * price;
  if (sold > 0) noteSale(s, now, gained, sold, true);
  s.lastTick = Math.max(s.lastTick, now);
  regenTickets(s, now);
  return { gained, sold, seconds, emptySeconds: empty, restocked };
}

/** Magasinier en ligne : réserve sous 25 % → il commande (si les pièces suffisent). */
export function autoRestock(s: EconomyState, owned: number) {
  if (!staffOf(s).stocker) return 0;
  const ss = salesOf(s);
  return ss.stock < stockCap(s) * 0.25 ? restock(s, owned) : 0;
}

/** En ligne, les ventes viennent des clients à l'écran : on avance seulement l'horloge. */
export function tickOnline(s: EconomyState, now: number) {
  s.lastTick = Math.max(s.lastTick, now);
  regenTickets(s, now);
}
