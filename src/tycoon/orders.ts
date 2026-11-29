// Commandes spéciales : des clients laissent une commande pour une carte précise et la paient bien plus
// que le rachat. Une nouvelle commande arrive toutes les 2 h (3 au plus), chacune attend 24 h.
// On livre un doublon : on garde toujours un exemplaire dans son classeur. Pur et testé.
import { CATALOG, cardByNum } from '../game/catalog';
import type { Collection } from '../game/collection';
import { sellValue, type EconomyState } from '../game/economy';
import { addPrestige } from './rank';

export interface Order {
  id: number;
  num: number;
  /** Ce que paie le client (pièces) */
  reward: number;
  /** Fin de l'attente (ms) */
  until: number;
  /** Prénom du client (pour l'histoire) */
  who: string;
}

export const ORDERS = {
  max: 3,
  every: 2 * 3600_000,
  life: 24 * 3600_000,
  /** × le rachat de la carte */
  mult: 8,
  /** Prestige par commande livrée */
  xp: 10,
  /** Chances relatives par rareté : surtout des communes, parfois une légendaire */
  weights: [5, 3, 2, 1, 0.35],
};

const NAMES = ['Léa', 'Hugo', 'Inès', 'Nathan', 'Jade', 'Louis', 'Chloé', 'Gabriel', 'Lina', 'Adam', 'Zoé', 'Raphaël', 'Mila', 'Tom', 'Rose', 'Sacha'];

export function orderBook(s: EconomyState) {
  if (!s.orders) s.orders = { list: [], next: 0, seq: 1 };
  return s.orders;
}

function pick(taken: Set<number>, rng: () => number) {
  const pool = CATALOG.filter((c) => !taken.has(c.num));
  const total = pool.reduce((a, c) => a + ORDERS.weights[c.rarity], 0);
  let r = rng() * total;
  for (const c of pool) {
    r -= ORDERS.weights[c.rarity];
    if (r <= 0) return c.num;
  }
  return pool[pool.length - 1].num;
}

/**
 * Met le carnet à jour : les commandes trop vieilles partent, les nouvelles arrivent (une toutes les 2 h,
 * la première tout de suite). `bonus` : pièces en plus sur chaque nouvelle commande (le revenu du moment).
 * Renvoie les commandes arrivées.
 */
export function refreshOrders(s: EconomyState, now: number, rng: () => number, bonus = 0): Order[] {
  const b = orderBook(s);
  b.list = b.list.filter((o) => o.until > now);
  if (!b.next) b.next = now;
  const added: Order[] = [];
  // Après une longue absence, pas plus de commandes que de places (et pas d'arriéré)
  while (b.next <= now && b.list.length < ORDERS.max) {
    const num = pick(new Set(b.list.map((o) => o.num)), rng);
    const o: Order = { id: b.seq++, num, reward: Math.round(sellValue(num) * ORDERS.mult + bonus), until: Math.max(now, b.next) + ORDERS.life, who: NAMES[Math.floor(rng() * NAMES.length)] };
    b.list.push(o);
    added.push(o);
    b.next += ORDERS.every;
  }
  if (b.next <= now) b.next = now + ORDERS.every;
  return added;
}

/** Peut-on livrer cette commande (un doublon : on garde au moins un exemplaire) ? */
export const canDeliver = (c: Collection, o: Order) => c.count(o.num) >= 2;

/** Livre une commande : la carte quitte le classeur (un exemplaire), le client paie. Renvoie le montant. */
export function deliverOrder(s: EconomyState, c: Collection, id: number): number {
  const b = orderBook(s);
  const o = b.list.find((x) => x.id === id);
  if (!o || !canDeliver(c, o)) return 0;
  c.remove(o.num, 1);
  s.coins += o.reward;
  b.list = b.list.filter((x) => x !== o);
  addPrestige(s, ORDERS.xp);
  return o.reward;
}

/** Refuse une commande (la place se libère pour la suivante). */
export function dropOrder(s: EconomyState, id: number) {
  const b = orderBook(s);
  b.list = b.list.filter((x) => x.id !== id);
}

/** Les commandes qu'on peut livrer tout de suite. */
export const deliverable = (s: EconomyState, c: Collection) => orderBook(s).list.filter((o) => canDeliver(c, o));

export const orderCard = (o: Order) => cardByNum(o.num);
