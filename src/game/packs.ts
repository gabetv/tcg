import { CATALOG, type CardDef } from './catalog';
import type { Rng } from './rng';

/**
 * Probabilités de rareté par emplacement (commune, peu commune, rare, épique, légendaire).
 * Le 5e emplacement est la « carte à frissons » : toujours rare ou mieux.
 */
export const SLOT_WEIGHTS: number[][] = [
  [0.75, 0.25, 0, 0, 0],
  [0.75, 0.25, 0, 0, 0],
  [0.75, 0.25, 0, 0, 0],
  [0, 0.6, 0.4, 0, 0],
  [0, 0, 0.7, 0.22, 0.08],
];

export function pickWeighted(weights: number[], x: number): number {
  let acc = 0;
  let last = 0;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] <= 0) continue;
    last = i;
    acc += weights[i];
    if (x < acc) return i;
  }
  return last;
}

/** 5e emplacement d'un booster premium (celui des boîtes) : épique ou mieux garantie. */
export const PREMIUM_HIT = [0, 0, 0, 0.75, 0.25];

/** Tire 5 cartes sans doublon dans le paquet, triées pour que la meilleure soit révélée en dernier. */
export function drawPack(rng: Rng, catalog: CardDef[] = CATALOG, forceHit?: number, premium = false): CardDef[] {
  const out: CardDef[] = [];
  for (const [slot, base] of SLOT_WEIGHTS.entries()) {
    const last = slot === SLOT_WEIGHTS.length - 1;
    const w = last && premium ? PREMIUM_HIT : base;
    const forced = last && forceHit !== undefined && forceHit >= 0 && forceHit <= 4;
    const rarity = forced ? forceHit : pickWeighted(w, rng());
    const pool = catalog.filter((c) => c.rarity === rarity && !out.includes(c));
    out.push(pool[Math.floor(rng() * pool.length)]);
  }
  return out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.rarity - b.c.rarity || a.i - b.i)
    .map((x) => x.c);
}
