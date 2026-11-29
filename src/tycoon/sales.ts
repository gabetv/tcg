// Économie des ventes (V4) : chaque rayon a son produit, son prix et son stock. Les clients achètent
// dans les rayons ; on remplit un rayon en ouvrant un carton (on paie ce qui manque au fournisseur).
// Pur et déterministe, comme economy.ts.
//
// Calibrage : au prix conseillé, des rayons de boosters rapportent net autant que l'ancienne caisse
// (`incomePerSecond`) — tout l'équilibrage V2 reste valable. Les tables de prix ont été mesurées sur
// la simulation des clients (V3) ; un prix libre est interpolé entre ces mesures.
import { adBoostOver } from './ads';
import { goodieFamilyCrowd } from '../game/goodies';
import { incomePerSecond, registerCapSeconds, regenTickets, type EconomyState, type GridItem, type ProductId } from '../game/economy';
import { attraction, layoutOf } from './layout';
import { noteSale, staffOf } from './staff';
import { XP, addPrestige } from './rank';

export const SALES = {
  /** Ventes par seconde à popularité 1 et prix conseillé, mesurées sur la simulation des clients (tycoon.test). */
  ref: 0.3,
  /**
   * Gain de la boutique de gestion : ×6 par rapport à la caisse de la boutique classique (on y joue
   * activement ; à 0,25 pièce/s un booster demandait 13 h, il en faut ~2 au départ).
   */
  boost: 6,
  /** Part du prix de vente payée au fournisseur. */
  costShare: 0.4,
  /** Points de mesure du prix (× prix conseillé) … */
  prices: [0.8, 1, 1.25, 1.5],
  /** … effet sur les ventes, mesuré (les soldes saturent un peu la file) … */
  buy: [1.13, 1, 0.77, 0.57],
  /** … ce que la simulation applique à la chance d'achat pour obtenir `buy` … */
  buyChance: [1.2, 1, 0.75, 0.5],
  /** … et réputation vers laquelle la boutique tend, rayons pleins. */
  steadyRep: [4.4, 3.9, 3.0, 2.6],
  /** Prix libre : bornes et pas (× prix conseillé) */
  priceMin: 0.6,
  priceMax: 2,
  priceStep: 0.1,
  /** … et rayons vides. */
  emptyRep: 1.8,
  /** Réputation perdue quand personne ne ramasse les papiers (hors ligne). */
  litterRep: 0.3,
  /** Demi-vie de la réputation hors ligne (s). */
  repHalfLife: 1200,
  /** Poids d'une visite dans la réputation (moyenne glissante sur ~30 clients). */
  repStep: 0.035,
  startRep: 3.5,
  /** Une nouvelle boutique démarre avec des rayons à moitié pleins. */
  startStock: 0.5,
  /** Nombre de rayons de la boutique de départ : leur contenance totale = ~4 h de ventes de référence. */
  refRayons: 4,
  /** Le magasinier ouvre un carton quand un rayon passe sous ce seuil. */
  stockerAt: 0.25,
};

/**
 * Produits d'un rayon. `price` : prix conseillé (× booster) ; `demand` : envie d'acheter ;
 * `units` : articles par rayon (× boosters) ; `sat` : satisfaction en plus à l'achat.
 * Revenu par visite ≈ price × demand : booster 1, coffret ~1,1, protège-cartes ~0,65 (mais clients ravis),
 * bundle ~1,15, peluche ~0,95 (clients ravis), classeur ~1,05. `rank` : rang de la boutique demandé.
 */
export const PRODUCTS: Record<ProductId, { label: string; icon: string; price: number; demand: number; units: number; sat: number; desc: string; rank?: number }> = {
  booster: { label: 'Boosters', icon: '🎴', price: 1, demand: 1, units: 1, sat: 0, desc: 'Le classique : un bon équilibre.' },
  coffret: { label: 'Coffrets', icon: '🎁', price: 3, demand: 0.36, units: 0.5, sat: 0.3, desc: '3× plus chers, moins d’acheteurs : le rayon tient bien plus longtemps.' },
  etuis: { label: 'Protège-cartes', icon: '🛡️', price: 0.5, demand: 1.3, units: 1.2, sat: 0.4, desc: 'Petit prix, beaucoup d’acheteurs, clients ravis… mais il se vide vite.' },
  classeur: { label: 'Classeurs', icon: '📒', price: 1.5, demand: 0.7, units: 0.7, sat: 0.2, desc: 'Le rangement des collectionneurs : un peu plus cher qu’un booster, ils partent bien.' },
  bundle: { label: 'Bundles', icon: '📦', price: 6, demand: 0.19, units: 0.3, sat: 0.25, desc: '6 boosters et une carte promo dans une belle boîte : très cher, peu d’acheteurs, le rayon dure des heures.', rank: 1 },
  peluche: { label: 'Peluches', icon: '🧸', price: 2, demand: 0.48, units: 0.6, sat: 0.7, desc: 'La mascotte en peluche : les clients repartent ravis (la réputation grimpe).', rank: 2 },
};
/** Un produit encore verrouillé (rang de la boutique trop bas) ? */
export const productLocked = (s: EconomyState, p: ProductId) => (PRODUCTS[p].rank ?? 0) > (s.prestige?.level ?? 0);
export const PRODUCT_IDS = Object.keys(PRODUCTS) as ProductId[];

export interface SalesState {
  /** Réputation, de 1 à 5 étoiles. */
  rep: number;
  /** Anciennes sauvegardes (V3) : réserve globale et niveau de prix, répartis dans les rayons au chargement */
  stock?: number;
  price?: number;
  /** Rayons déjà répartis (V4) : un rayon neuf arrive vide */
  v4?: boolean;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Interpolation linéaire (prolongée aux bouts par la dernière pente). */
function interp(xs: number[], ys: number[], x: number) {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return ys[i] + t * (ys[i + 1] - ys[i]);
}
/** Chance d'achat appliquée par la simulation, au prix m (× conseillé). */
export const buyChanceAt = (m: number) => clamp(interp(SALES.prices, SALES.buyChance, m), 0.05, 1.5);
/** Ventes mesurées au prix m (pour l'absence). */
export const buyAt = (m: number) => clamp(interp(SALES.prices, SALES.buy, m), 0.04, 1.35);
export const steadyRepAt = (m: number) => clamp(interp(SALES.prices, SALES.steadyRep, m), 1.5, 4.8);
/** Le prix vu par les clients : 0 = bon plan, 1 = normal, 2 = cher, 3 = très cher. */
export const priceLevel = (m: number) => interp(SALES.prices, [0, 1, 2, 3], m);

/** Les rayons de la boutique (meubles qui vendent). */
export const rayons = (s: EconomyState) => layoutOf(s).items.filter((it) => it.kind === 'rayon');
export const productOf = (it: GridItem) => PRODUCTS[it.product ?? 'booster'];

/** Contenance d'un rayon (articles). */
export const rayonCap = (s: EconomyState, it: GridItem) => Math.max(1, Math.round(((SALES.ref * registerCapSeconds(s)) / SALES.refRayons) * productOf(it).units));

export function salesOf(s: EconomyState): SalesState {
  if (!s.sales) s.sales = { rep: SALES.startRep };
  const ss = s.sales;
  const rs = rayons(s);
  // Répartition (une fois) : l'ancienne réserve globale va dans les rayons, l'ancien prix devient celui de chaque rayon
  if (!ss.v4) {
    const caps = rs.map((r) => rayonCap(s, { ...r, product: 'booster' }));
    const total = caps.reduce((a, b) => a + b, 0);
    const legacy = ss.stock;
    rs.forEach((r, i) => {
      r.product ??= 'booster';
      r.price ??= SALES.prices[ss.price ?? 1] ?? 1;
      r.stock ??= legacy === undefined ? Math.round(caps[i] * SALES.startStock) : Math.min(caps[i], Math.round((legacy * caps[i]) / Math.max(1, total)));
    });
    delete ss.stock;
    delete ss.price;
    ss.v4 = true;
  }
  for (const r of rs) {
    r.product ??= 'booster';
    r.price ??= 1;
    r.stock ??= 0;
  }
  return ss;
}

/** Multiplicateur d'affluence : 3,9 étoiles ≈ 1. */
export const popularity = (rep: number) => 0.4 + 0.15 * rep;

const basePrice = (s: EconomyState, owned: number) => (SALES.boost * incomePerSecond(s, owned)) / (SALES.ref * (1 - SALES.costShare));
/** Prix de vente d'un article de ce rayon. */
export const unitPrice = (s: EconomyState, owned: number, it: GridItem) => basePrice(s, owned) * productOf(it).price * (it.price ?? 1);
/** Prix conseillé (pour l'affichage du réglage). */
export const advisedPrice = (s: EconomyState, owned: number, it: GridItem) => basePrice(s, owned) * productOf(it).price;
/** Prix d'achat au fournisseur : le niveau du fournisseur fait baisser la facture. */
export const unitCost = (s: EconomyState, owned: number, it: GridItem) => basePrice(s, owned) * SALES.costShare * productOf(it).price * (1 - 0.05 * s.upgrades.supplier);

/** Affluence totale : réputation × attrait du plan (rayons, plantes). */
export const crowd = (s: EconomyState) => popularity(salesOf(s).rep) * (s.grid ? attraction(s.grid) : 1) * goodieFamilyCrowd(s);

/** Ventes par seconde d'un rayon (hors ligne : les clients se répartissent entre les rayons). */
export function rayonRate(s: EconomyState, it: GridItem) {
  const n = Math.max(1, rayons(s).length);
  return (SALES.ref * crowd(s) * buyAt(it.price ?? 1) * productOf(it).demand) / n;
}

/** Durée de vente qu'il reste dans un rayon (s). */
export const stockSeconds = (s: EconomyState, it: GridItem) => (it.stock ?? 0) / Math.max(1e-6, rayonRate(s, it));
/** Remplissage d'un rayon (0–1). */
export const fillOf = (s: EconomyState, it: GridItem) => Math.min(1, (it.stock ?? 0) / rayonCap(s, it));
/** Le rayon le plus vide (ou null s'il n'y en a pas). */
export function emptiest(s: EconomyState) {
  salesOf(s);
  const rs = rayons(s);
  return rs.length ? rs.reduce((a, b) => (fillOf(s, b) < fillOf(s, a) ? b : a)) : null;
}

/** Ce que coûte un carton pour remplir ce rayon. */
export const fillCost = (s: EconomyState, owned: number, it: GridItem) => Math.ceil(Math.max(0, rayonCap(s, it) - (it.stock ?? 0)) * unitCost(s, owned, it));
export const fillAllCost = (s: EconomyState, owned: number) => rayons(s).reduce((a, r) => a + fillCost(s, owned, r), 0);

/** Ouvre un carton dans ce rayon : le remplit autant que les pièces le permettent. Renvoie le nombre d'articles posés. */
export function fillRayon(s: EconomyState, owned: number, it: GridItem) {
  salesOf(s);
  const cost = unitCost(s, owned, it);
  const n = Math.floor(Math.min(rayonCap(s, it) - (it.stock ?? 0), s.coins / cost));
  if (n < 1) return 0;
  s.coins -= n * cost;
  it.stock = (it.stock ?? 0) + n;
  return n;
}

/** Remplit tous les rayons, les plus vides d'abord. */
export function fillAll(s: EconomyState, owned: number) {
  salesOf(s);
  return [...rayons(s)].sort((a, b) => fillOf(s, a) - fillOf(s, b)).reduce((a, r) => a + fillRayon(s, owned, r), 0);
}

/** Change le produit d'un rayon : ce qui restait est repris au prix d'achat. */
export function setProduct(s: EconomyState, owned: number, it: GridItem, p: ProductId) {
  if ((it.product ?? 'booster') === p || productLocked(s, p)) return 0;
  const refund = Math.floor((it.stock ?? 0) * unitCost(s, owned, it));
  s.coins += refund;
  it.product = p;
  it.stock = 0;
  it.price = 1;
  return refund;
}

/** Règle le prix d'un rayon (× prix conseillé), au pas de 10 %. */
export function setRayonPrice(it: GridItem, m: number) {
  it.price = Math.round(clamp(m, SALES.priceMin, SALES.priceMax) / SALES.priceStep) * SALES.priceStep;
  it.price = Math.round(it.price * 100) / 100;
}

/** Le rayon où un client se sert : celui qu'il regarde, ou (devant une vitrine) le mieux garni. */
export function rayonFor(s: EconomyState, fixtureId?: string): GridItem | null {
  salesOf(s);
  const rs = rayons(s);
  return rs.find((r) => r.id === fixtureId) ?? (rs.length ? rs.reduce((a, b) => (fillOf(s, b) > fillOf(s, a) ? b : a)) : null);
}

/** Un client décide d'acheter : il prend un article (id du rayon) ; null = rupture. */
export function takeStock(s: EconomyState, fixtureId?: string): string | null {
  const r = rayonFor(s, fixtureId);
  if (!r || (r.stock ?? 0) < 1) return null;
  r.stock = (r.stock ?? 0) - 1;
  return r.id;
}

/** Il paie à la caisse : les pièces arrivent directement. */
export function sellOne(s: EconomyState, owned: number, itemId?: string) {
  const it = rayons(s).find((r) => r.id === itemId);
  const v = it ? unitPrice(s, owned, it) : basePrice(s, owned);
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
 * Fait tourner la boutique jusqu'à `now` sans clients à l'écran (absence) : chaque rayon vend à son
 * rythme jusqu'à être vide ; le magasinier ouvre un carton à chaque rupture, tant qu'il y a des pièces.
 */
export function accrueSales(s: EconomyState, owned: number, now: number) {
  const seconds = Math.max(0, (now - s.lastTick) / 1000);
  const ss = salesOf(s);
  const staff = staffOf(s);
  const rs = rayons(s);
  let sold = 0;
  let gained = 0;
  let restocked = 0;
  let allEmpty = rs.length ? seconds : 0;
  // Une campagne de pub qui a tourné pendant l'absence : plus de clients, au prorata de sa durée
  const boost = adBoostOver(s, s.lastTick, now);
  for (const r of rs) {
    const rate = rayonRate(s, r) * boost;
    const price = unitPrice(s, owned, r);
    let left = seconds;
    for (let round = 0; round < 20 && left > 0; round++) {
      const n = Math.floor(Math.min(r.stock ?? 0, rate * left));
      const t = rate > 0 ? Math.min(left, n / rate) : left;
      sold += n;
      gained += n * price;
      r.stock = (r.stock ?? 0) - n;
      s.coins += n * price;
      left -= t;
      if (left <= 0 || !staff.stocker) break;
      const got = fillRayon(s, owned, r);
      if (got < 1) break;
      restocked += got;
    }
    allEmpty = Math.min(allEmpty, (r.stock ?? 0) < 1 ? left : 0);
  }
  // Réputation : vers ce que valent les prix (moins les papiers sans agent d'entretien), puis vers le bas si tout était vide
  const avgPrice = rs.length ? rs.reduce((a, r) => a + (r.price ?? 1), 0) / rs.length : 1;
  const steady = steadyRepAt(avgPrice) - (staff.cleaner ? 0 : SALES.litterRep);
  ss.rep = drift(ss.rep, steady, seconds - allEmpty);
  if (allEmpty > 0) ss.rep = drift(ss.rep, SALES.emptyRep, allEmpty);
  if (sold > 0) {
    noteSale(s, now, gained, sold, true);
    // Le prestige gagné en ton absence : un quart ; les rangs atteints sont annoncés au retour (voir le panneau)
    addPrestige(s, Math.floor(sold * XP.awayShare));
  }
  s.lastTick = Math.max(s.lastTick, now);
  regenTickets(s, now);
  return { gained, sold, seconds, emptySeconds: allEmpty, restocked };
}

/** Magasinier en ligne : un rayon sous 25 % → il ouvre un carton (si les pièces suffisent). Renvoie les rayons remplis. */
export function autoRestock(s: EconomyState, owned: number): GridItem[] {
  if (!staffOf(s).stocker) return [];
  salesOf(s);
  return rayons(s).filter((r) => fillOf(s, r) < SALES.stockerAt && fillRayon(s, owned, r) > 0);
}

/** En ligne, les ventes viennent des clients à l'écran : on avance seulement l'horloge. */
export function tickOnline(s: EconomyState, now: number) {
  s.lastTick = Math.max(s.lastTick, now);
  regenTickets(s, now);
}
