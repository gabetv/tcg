// Combat automatique 3 contre 3. Fonction pure : mêmes équipes + même graine = même combat.
// La scène 3D ne fait que rejouer le journal des coups.
import { CATALOG, type CardDef } from './catalog';
import { ECO } from './economy';
import { mulberry32 } from './rng';

export type Element = 'braise' | 'maree' | 'feuille';
export const ELEMENTS: Element[] = ['braise', 'maree', 'feuille'];
export const ELEMENT_LABEL: Record<Element, string> = { braise: 'Braise', maree: 'Marée', feuille: 'Feuille' };

/** Cycle d'avantage : Braise > Feuille > Marée > Braise. */
const BEATS: Record<Element, Element> = { braise: 'feuille', feuille: 'maree', maree: 'braise' };

export type Effect = 'fort' | 'faible' | 'normal';
export function effect(att: Element, def: Element): Effect {
  if (BEATS[att] === def) return 'fort';
  if (BEATS[def] === att) return 'faible';
  return 'normal';
}
const EFFECT_MULT: Record<Effect, number> = { fort: 1.5, faible: 0.75, normal: 1 };

/** Fourchettes de stats par rareté : [min, max]. */
export const STAT_RANGES = {
  hp: [
    [20, 26],
    [28, 34],
    [38, 46],
    [52, 60],
    [70, 80],
  ],
  atk: [
    [4, 6],
    [6, 8],
    [8, 11],
    [11, 14],
    [15, 18],
  ],
} as const;


export interface CardStats {
  hp: number;
  atk: number;
  spd: number;
  element: Element;
}

/** Stats déterministes d'une carte ; chaque doublon ajoute +5 % (plafond +25 %). */
export function statsOf(def: CardDef, copies = 1): CardStats {
  const r = mulberry32(def.num * 7919);
  const pick = ([a, b]: readonly [number, number]) => a + Math.floor(r() * (b - a + 1));
  const bonus = 1 + 0.05 * Math.min(5, Math.max(0, copies - 1));
  const hp = Math.round(pick(STAT_RANGES.hp[def.rarity]) * bonus);
  const atk = Math.round(pick(STAT_RANGES.atk[def.rarity]) * bonus);
  const spd = 1 + Math.floor(r() * 10);
  return { hp, atk, spd, element: def.element };
}

export interface Fighter extends CardStats {
  num: number;
  name: string;
  rarity: number;
  maxHp: number;
  side: 0 | 1;
  slot: number;
}

export function makeFighter(def: CardDef, copies: number, side: 0 | 1, slot: number, mult = 1): Fighter {
  const s = statsOf(def, copies);
  const hp = Math.round(s.hp * mult);
  return { ...s, hp, maxHp: hp, atk: Math.round(s.atk * mult), num: def.num, name: def.name, rarity: def.rarity, side, slot };
}

export interface AttackEvent {
  round: number;
  from: [0 | 1, number];
  to: [0 | 1, number];
  dmg: number;
  crit: boolean;
  effect: Effect;
  hpAfter: number;
  ko: boolean;
}

export interface BattleResult {
  events: AttackEvent[];
  /** 0 = joueur, 1 = adversaire, -1 = égalité */
  winner: 0 | 1 | -1;
  rounds: number;
}

export function simulate(teamA: Fighter[], teamB: Fighter[], seed: number, maxRounds = 30): BattleResult {
  const rng = mulberry32(seed);
  const all = [...teamA, ...teamB].map((f) => ({ ...f }));
  const alive = (side: 0 | 1) => all.filter((f) => f.side === side && f.hp > 0);
  const events: AttackEvent[] = [];

  for (let round = 1; round <= maxRounds; round++) {
    const order = all.filter((f) => f.hp > 0).sort((x, y) => y.spd - x.spd || x.side - y.side || x.slot - y.slot);
    for (const f of order) {
      if (f.hp <= 0) continue; // mis K.O. plus tôt dans ce tour
      const foes = alive(f.side === 0 ? 1 : 0);
      if (!foes.length) break;
      // On vise l'adversaire le plus affaibli : les K.O. arrivent vite, c'est lisible
      const target = foes.reduce((m, x) => (x.hp < m.hp || (x.hp === m.hp && x.slot < m.slot) ? x : m));
      const eff = effect(f.element, target.element);
      const crit = rng() < 0.1;
      const dmg = Math.max(1, Math.round(f.atk * EFFECT_MULT[eff] * (0.85 + rng() * 0.3) * (crit ? 1.5 : 1)));
      target.hp = Math.max(0, target.hp - dmg);
      events.push({ round, from: [f.side, f.slot], to: [target.side, target.slot], dmg, crit, effect: eff, hpAfter: target.hp, ko: target.hp === 0 });
    }
    const a = alive(0).length;
    const b = alive(1).length;
    if (!a || !b) return { events, winner: a ? 0 : b ? 1 : -1, rounds: round };
  }
  // Temps écoulé : victoire aux points (part de PV restants)
  const ratio = (side: 0 | 1) => all.filter((f) => f.side === side).reduce((s, f) => s + f.hp / f.maxHp, 0);
  const ra = ratio(0);
  const rb = ratio(1);
  return { events, winner: ra > rb ? 0 : rb > ra ? 1 : -1, rounds: maxRounds };
}

// ---------- Arène ----------
export const ARENA_STAGES = 30;

/** Équipe adverse d'un palier : plus rare et plus forte en montant. Déterministe. */
export function opponent(stage: number): Fighter[] {
  const r = mulberry32(1000 + stage);
  const maxR = Math.min(3, Math.floor(stage / ECO.arenaRarityEvery));
  const mult = ECO.arenaStart + stage * ECO.arenaGrowth;
  const used = new Set<number>();
  return [0, 1, 2].map((slot) => {
    let rarity = Math.max(0, maxR - (r() < 0.5 ? 1 : 0));
    let pool = CATALOG.filter((c) => c.rarity === rarity && !used.has(c.num));
    // Rareté épuisée (ex. seulement 4 épiques) : on descend d'un cran plutôt que de planter
    while (!pool.length && rarity > 0) pool = CATALOG.filter((c) => c.rarity === --rarity && !used.has(c.num));
    const def = pool[Math.floor(r() * pool.length)];
    used.add(def.num);
    return makeFighter(def, 1, 1, slot, mult);
  });
}

/** Récompense d'une victoire : pleine au premier passage (+ un booster tous les 5 paliers), réduite ensuite. */
export function arenaReward(stage: number, firstClear: boolean) {
  const coins = Math.round((ECO.arenaReward[0] + stage * ECO.arenaReward[1]) * (firstClear ? 1 : ECO.arenaRepeat));
  const boosters = firstClear && (stage + 1) % 5 === 0 ? 1 : 0;
  return { coins, boosters };
}
