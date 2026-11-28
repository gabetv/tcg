import { describe, expect, it } from 'vitest';
import { ARENA_STAGES, arenaReward, effect, makeFighter, opponent, simulate, statsOf, type Fighter } from './battle';
import { CATALOG, cardByNum } from './catalog';
import { Collection } from './collection';
import {
  ECO,
  accrue,
  boosterPrice,
  buyBooster,
  buyBox,
  buyUpgrade,
  collect,
  economyFromJSON,
  incomePerSecond,
  newEconomy,
  registerCapSeconds,
  sellCard,
  sellDuplicates,
  takePack,
  upgradeCost,
  useTicket,
  nextTicketIn,
} from './economy';
import { drawPack } from './packs';
import { mulberry32 } from './rng';
import { parseSave, serializeSave } from './storage';

const T0 = 1_700_000_000_000;

// Les chiffres viennent d'ECO (réglés par l'équilibrage) : les tests vérifient les règles, pas les valeurs.
describe('économie : caisse et encaissement', () => {
  it('démarre avec le pécule et les boosters offerts', () => {
    const s = newEconomy(T0);
    expect(s.coins).toBe(ECO.startCoins);
    expect(s.packs).toEqual({ standard: ECO.startBoosters, premium: 0 });
    expect(s.arena.tickets).toBe(ECO.arenaTickets);
  });
  it('remplit la caisse au revenu de base, puis encaisse les pièces entières', () => {
    const s = newEconomy(T0);
    const secs = 42;
    expect(accrue(s, 0, T0 + secs * 1000).gained).toBeCloseTo(ECO.baseIncome * secs);
    const got = collect(s);
    expect(got).toBe(Math.floor(ECO.baseIncome * secs));
    expect(s.coins).toBe(ECO.startCoins + got);
    expect(s.register).toBeCloseTo(ECO.baseIncome * secs - got);
  });
  it('plafonne la caisse (hors ligne compris)', () => {
    const s = newEconomy(T0);
    accrue(s, 0, T0 + 24 * 3600 * 1000);
    expect(s.register).toBeCloseTo(ECO.baseIncome * ECO.baseOfflineHours * 3600);
  });
  it('le coffre allonge le plafond, une horloge qui recule ne rapporte rien', () => {
    const s = newEconomy(T0);
    s.upgrades.vault = 2;
    expect(registerCapSeconds(s)).toBe((ECO.baseOfflineHours + 8) * 3600);
    expect(accrue(s, 0, T0 - 60_000).gained).toBe(0);
  });
  it('le comptoir et la collection augmentent le revenu', () => {
    const s = newEconomy(T0);
    s.upgrades.counter = 4;
    const base = ECO.baseIncome + 4 * ECO.incomePerLevel;
    expect(incomePerSecond(s, 0)).toBeCloseTo(base);
    expect(incomePerSecond(s, 10)).toBeCloseTo(base * (1 + 10 * ECO.collectionBonus));
    s.upgrades.showcase = 2;
    expect(incomePerSecond(s, 10)).toBeCloseTo(base * (1 + 10 * ECO.collectionBonus * 2));
  });
  it('les tickets d’arène se consomment et reviennent avec le temps, jusqu’au maximum', () => {
    const s = newEconomy(T0);
    for (let i = 0; i < ECO.arenaTickets; i++) expect(useTicket(s)).toBe(true);
    expect(useTicket(s)).toBe(false);
    const h = ECO.arenaTicketHours * 3600 * 1000;
    expect(nextTicketIn(s, T0)).toBe(h);
    accrue(s, 0, T0 + h * 2.5);
    expect(s.arena.tickets).toBe(2);
    accrue(s, 0, T0 + h * 100);
    expect(s.arena.tickets).toBe(ECO.arenaTickets);
  });
});

describe('économie : achats et revente', () => {
  it('refuse un achat sans assez de pièces, sans rien débiter', () => {
    const s = newEconomy(T0);
    const p = boosterPrice(s);
    s.coins = p - 1;
    expect(buyBooster(s)).toBe(false);
    expect(s.coins).toBe(p - 1);
    s.coins = p;
    expect(buyBooster(s)).toBe(true);
    expect([s.coins, s.packs.standard]).toEqual([0, ECO.startBoosters + 1]);
  });
  it('une boîte donne 9 boosters + 1 premium et coûte moins que 10 boosters ; le fournisseur fait des remises', () => {
    const s = newEconomy(T0);
    expect(ECO.boxPrice).toBeLessThan(ECO.boosterPrice * ECO.boxPacks);
    s.coins = ECO.boxPrice;
    expect(buyBox(s)).toBe(true);
    expect(s.packs).toEqual({ standard: ECO.startBoosters + 9, premium: 1 });
    s.upgrades.supplier = 4;
    expect(boosterPrice(s)).toBe(Math.round(ECO.boosterPrice * 0.8));
  });
  it('prend un booster dans l’inventaire', () => {
    const s = newEconomy(T0);
    expect(takePack(s, true)).toBe(false);
    expect(takePack(s, false)).toBe(true);
    expect(s.packs.standard).toBe(ECO.startBoosters - 1);
  });
  it('les améliorations coûtent de plus en plus et ont un maximum', () => {
    const s = newEconomy(T0);
    const c0 = upgradeCost(s, 'counter');
    expect(c0).toBe(ECO.counterCost[0]);
    s.coins = c0;
    expect(buyUpgrade(s, 'counter')).toBe(true);
    expect(upgradeCost(s, 'counter')).toBeGreaterThan(c0);
    s.upgrades.vault = 2;
    s.coins = 1e12;
    expect(buyUpgrade(s, 'vault')).toBe(false);
  });
  it('vend une carte au prix de sa rareté, et les doublons en gardant un exemplaire', () => {
    const s = newEconomy(T0);
    const c = new Collection(60);
    c.add([1, 1, 1, 60, 60, 50]);
    expect(sellCard(s, c, 60)).toBe(ECO.sellValue[4]); // n°60 légendaire
    expect(sellCard(s, c, 7)).toBe(0); // pas possédée
    const r = sellDuplicates(s, c);
    expect(r).toEqual({ coins: 2 * ECO.sellValue[0], cards: 2 });
    expect(c.toJSON()).toEqual({ 1: 1, 50: 1, 60: 1 });
    expect(s.coins).toBe(ECO.startCoins + ECO.sellValue[4] + 2 * ECO.sellValue[0]);
  });
});

describe('boosters premium', () => {
  it('garantissent une épique ou une légendaire', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 1000; i++) expect(drawPack(rng, CATALOG, undefined, true)[4].rarity).toBeGreaterThanOrEqual(3);
  });
});

describe('combat', () => {
  it('les stats sont déterministes et suivent la rareté', () => {
    expect(statsOf(cardByNum(12))).toEqual(statsOf(cardByNum(12)));
    const avg = (r: number) => {
      const cs = CATALOG.filter((c) => c.rarity === r).map((c) => statsOf(c));
      return cs.reduce((s, x) => s + x.hp * x.atk, 0) / cs.length;
    };
    for (let r = 1; r < 5; r++) expect(avg(r)).toBeGreaterThan(avg(r - 1));
  });
  it('les doublons renforcent, plafonnés à +25 %', () => {
    const base = statsOf(cardByNum(5), 1).hp;
    expect(statsOf(cardByNum(5), 3).hp).toBe(Math.round(base * 1.1)); // 2 doublons = +10 %
    expect(statsOf(cardByNum(5), 99).hp).toBe(Math.round(base * 1.25)); // plafond
    expect(statsOf(cardByNum(5), 6).hp).toBe(statsOf(cardByNum(5), 99).hp);
  });
  it('cycle des éléments : Braise > Feuille > Marée > Braise', () => {
    expect(effect('braise', 'feuille')).toBe('fort');
    expect(effect('feuille', 'maree')).toBe('fort');
    expect(effect('maree', 'braise')).toBe('fort');
    expect(effect('feuille', 'braise')).toBe('faible');
    expect(effect('braise', 'braise')).toBe('normal');
  });

  const team = (nums: number[], side: 0 | 1): Fighter[] => nums.map((n, i) => makeFighter(cardByNum(n), 1, side, i));

  it('même graine = même combat ; le combat se termine toujours', () => {
    const a = team([1, 2, 3], 0);
    const b = team([10, 11, 12], 1);
    expect(simulate(a, b, 42)).toEqual(simulate(a, b, 42));
    for (let seed = 0; seed < 200; seed++) {
      const r = simulate(a, b, seed);
      expect(r.rounds).toBeLessThanOrEqual(30);
      expect([0, 1, -1]).toContain(r.winner);
    }
  });
  it('le journal est cohérent : PV jamais négatifs, une carte K.O. n’agit ni n’est visée ensuite', () => {
    const r = simulate(team([1, 2, 3], 0), team([4, 5, 6], 1), 7);
    const ko = new Set<string>();
    for (const e of r.events) {
      expect(e.hpAfter).toBeGreaterThanOrEqual(0);
      expect(ko.has(e.from.join())).toBe(false);
      expect(ko.has(e.to.join())).toBe(false);
      if (e.ko) ko.add(e.to.join());
    }
  });
  it('une équipe de légendaires/épiques bat une équipe de communes dans ≥ 95 % des cas', () => {
    let wins = 0;
    for (let seed = 0; seed < 200; seed++) if (simulate(team([59, 60, 55], 0), team([1, 2, 3], 1), seed).winner === 0) wins++;
    expect(wins).toBeGreaterThanOrEqual(190);
  });
});

describe('arène', () => {
  it('30 paliers de difficulté croissante, adversaires déterministes', () => {
    expect(opponent(5)).toEqual(opponent(5));
    const power = (s: number) => opponent(s).reduce((t, f) => t + f.hp * f.atk, 0);
    expect(power(ARENA_STAGES - 1)).toBeGreaterThan(power(15));
    expect(power(15)).toBeGreaterThan(power(0));
  });
  it('le premier palier est gagnable avec des communes (≥ 30 % des combats)', () => {
    let wins = 0;
    const me = [1, 2, 3].map((n, i) => makeFighter(cardByNum(n), 1, 0, i));
    for (let seed = 0; seed < 200; seed++) if (simulate(me, opponent(0), seed).winner === 0) wins++;
    expect(wins).toBeGreaterThanOrEqual(60);
  });
  it('récompenses : pleines au premier passage, réduites ensuite, booster tous les 5 paliers', () => {
    const full = ECO.arenaReward[0] + 4 * ECO.arenaReward[1];
    expect(arenaReward(4, true)).toEqual({ coins: full, boosters: 1 });
    expect(arenaReward(4, false)).toEqual({ coins: Math.round(full * ECO.arenaRepeat), boosters: 0 });
    expect(arenaReward(3, true).boosters).toBe(0);
  });
  it('tous les paliers ont 3 adversaires (aucune rareté épuisée)', () => {
    for (let st = 0; st < ARENA_STAGES; st++) {
      const o = opponent(st);
      expect(o).toHaveLength(3);
      expect(new Set(o.map((f) => f.num)).size).toBe(3);
    }
  });
});

describe('sauvegarde v2', () => {
  it('migre une collection v1 sans perte et démarre l’économie', () => {
    const d = parseSave(null, JSON.stringify({ 1: 2, 60: 1 }), 60, T0);
    expect(d.collection.toJSON()).toEqual({ 1: 2, 60: 1 });
    expect(d.economy.coins).toBe(ECO.startCoins);
  });
  it('relit ce qu’elle écrit, et répare une économie abîmée', () => {
    const d = parseSave(null, null, 60, T0);
    d.economy.coins = 1234;
    d.economy.upgrades.counter = 3;
    d.collection.add([5]);
    const back = parseSave(serializeSave(d), null, 60, T0);
    expect(back.economy.coins).toBe(1234);
    expect(back.economy.upgrades.counter).toBe(3);
    expect(back.collection.toJSON()).toEqual({ 5: 1 });
    const broken = economyFromJSON({ econ: 2, coins: -5, upgrades: { vault: 99 }, lastTick: T0 + 1e9 }, T0);
    expect(broken.coins).toBe(ECO.startCoins);
    expect(broken.upgrades.vault).toBe(2);
    expect(broken.lastTick).toBe(T0);
  });
  it('convertit les pièces d’une sauvegarde d’avant l’équilibrage', () => {
    const old = economyFromJSON({ coins: 358, register: 10, packs: { standard: 2, premium: 0 } }, T0);
    expect(old.coins).toBe(358 * 120);
    expect(old.register).toBe(1200);
    const fresh = newEconomy(T0);
    fresh.coins = 5000;
    expect(economyFromJSON(JSON.parse(JSON.stringify(fresh)), T0).coins).toBe(5000);
  });
  it('préfère la v2 à la v1 quand les deux existent', () => {
    const d = parseSave(null, null, 60, T0);
    d.collection.add([9]);
    expect(parseSave(serializeSave(d), JSON.stringify({ 1: 1 }), 60, T0).collection.toJSON()).toEqual({ 9: 1 });
  });
});
