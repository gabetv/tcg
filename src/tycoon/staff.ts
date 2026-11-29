// Personnel, bilan du jour et collectionneur (V3 phase 4). Pur et testé.
import type { Collection } from '../game/collection';
import { cardByNum } from '../game/catalog';
import { sellValue, type DayStats, type EconomyState } from '../game/economy';
import type { Rng } from '../game/rng';

export type StaffRole = 'cashier' | 'stocker' | 'cleaner';

export interface StaffDef {
  label: string;
  icon: string;
  /** Effet à chaque niveau (index = niveau atteint − 1) */
  levels: string[];
  costs: number[];
}

export const STAFF: Record<StaffRole, StaffDef> = {
  cashier: { label: 'Vendeur', icon: '🧑‍💼', levels: ['tient la caisse à ta place (1,5× plus vite)', 'encaisse 2× plus vite', 'encaisse 2,7× plus vite'], costs: [60000, 150000, 400000] },
  stocker: { label: 'Magasinier', icon: '📦', levels: ['refait le réassort tout seul, même quand tu es absent'], costs: [200000] },
  cleaner: { label: 'Agent d’entretien', icon: '🧹', levels: ['ramasse les papiers : les clients restent contents'], costs: [80000] },
};

/** Vitesse d'encaissement selon le niveau du vendeur (0 = personne : ton personnage doit être derrière le comptoir). */
export const PAY_SPEED = [1, 1.5, 2, 2.7];

export function staffOf(s: EconomyState) {
  if (!s.staff) s.staff = { cashier: 0, stocker: 0, cleaner: 0 };
  return s.staff;
}

export function hireCost(s: EconomyState, role: StaffRole) {
  return STAFF[role].costs[staffOf(s)[role]] ?? Infinity;
}

export function hire(s: EconomyState, role: StaffRole): boolean {
  const cost = hireCost(s, role);
  if (!Number.isFinite(cost) || s.coins < cost) return false;
  s.coins -= cost;
  staffOf(s)[role]++;
  return true;
}

export const paySpeed = (s: EconomyState) => PAY_SPEED[staffOf(s).cashier] ?? 1;

// ---------- Bilan du jour ----------
export const dayKey = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const emptyDay = (day: string): DayStats => ({ day, visitors: 0, buyers: 0, revenue: 0, satSum: 0, complaints: {}, away: 0 });

/** Le bilan du jour (on passe au jour suivant à minuit : la veille est gardée). */
export function statsOf(s: EconomyState, now: number) {
  const key = dayKey(now);
  if (!s.stats) s.stats = { today: emptyDay(key), yesterday: null };
  if (s.stats.today.day !== key) s.stats = { today: emptyDay(key), yesterday: s.stats.today };
  return s.stats.today;
}

export function noteVisitor(s: EconomyState, now: number, sat: number) {
  const t = statsOf(s, now);
  t.visitors++;
  t.satSum += sat;
}

export function noteSale(s: EconomyState, now: number, amount: number, n = 1, away = false) {
  const t = statsOf(s, now);
  t.buyers += n;
  t.revenue += amount;
  if (away) t.away += n;
}

export function noteComplaint(s: EconomyState, now: number, kind: string) {
  const t = statsOf(s, now);
  t.complaints[kind] = (t.complaints[kind] ?? 0) + 1;
}

// ---------- Collectionneur ----------
export interface Offer {
  num: number;
  price: number;
}

/** Combien le collectionneur paie un doublon : 6× le rachat habituel. */
export const COLLECTOR_MULT = 6;

/**
 * Le collectionneur demande un de tes doublons (les plus rares d'abord, au hasard parmi eux). Null si tu n'as aucun doublon.
 * `bonus` : ce qu'il ajoute selon la réputation de la boutique (une demi-heure de revenu, passé par le panneau).
 */
export function collectorOffer(c: Collection, rng: Rng, bonus = 0): Offer | null {
  const dupes = c.nums().filter((n) => c.count(n) >= 2);
  if (!dupes.length) return null;
  const best = Math.max(...dupes.map((n) => cardByNum(n).rarity));
  // Il vise ce que tu as de plus rare en double, parfois un cran en dessous
  const pool = dupes.filter((n) => cardByNum(n).rarity >= best - (rng() < 0.3 ? 1 : 0));
  const num = pool[Math.floor(rng() * pool.length)];
  return { num, price: Math.round(sellValue(num) * COLLECTOR_MULT + bonus) };
}

/** Vend le doublon au collectionneur. Faux si tu n'as plus le doublon. */
export function acceptOffer(s: EconomyState, c: Collection, o: Offer): boolean {
  if (c.count(o.num) < 2) return false;
  c.remove(o.num, 1);
  s.coins += o.price;
  return true;
}
