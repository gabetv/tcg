import { describe, expect, it } from 'vitest';
import { Collection } from '../game/collection';
import { cardByNum } from '../game/catalog';
import { economyFromJSON, newEconomy, sellValue } from '../game/economy';
import { mulberry32 } from '../game/rng';
import { accrueSales, autoRestock, fillOf, rayonCap, rayons, salesOf } from './sales';
import type { EconomyState } from '../game/economy';

/** Remplit chaque rayon à la part f de sa contenance. */
const fillTo = (s: EconomyState, f: number) => {
  salesOf(s);
  for (const r of rayons(s)) r.stock = Math.round(rayonCap(s, r) * f);
};
import { COLLECTOR_MULT, acceptOffer, collectorOffer, dayKey, hire, hireCost, noteComplaint, noteSale, noteVisitor, paySpeed, staffOf, statsOf } from './staff';

const HOUR = 3600 * 1000;

describe('personnel', () => {
  it('embaucher coûte, par niveaux, jusqu’au maximum', () => {
    const s = newEconomy(0);
    s.coins = 1e9;
    expect(paySpeed(s)).toBe(1);
    expect(hire(s, 'cashier')).toBe(true);
    expect(paySpeed(s)).toBe(1.5);
    hire(s, 'cashier');
    hire(s, 'cashier');
    expect(paySpeed(s)).toBe(2.7);
    expect(hireCost(s, 'cashier')).toBe(Infinity);
    expect(hire(s, 'cashier')).toBe(false);
    s.coins = 10;
    expect(hire(s, 'cleaner')).toBe(false);
  });

  it('le magasinier refait le réassort pendant l’absence, tant qu’il y a des pièces', () => {
    const base = () => {
      const s = newEconomy(0);
      fillTo(s, 1);
      salesOf(s).rep = 3.9;
      s.coins = 1e7;
      return s;
    };
    const alone = base();
    const a = accrueSales(alone, 0, 12 * HOUR);
    const helped = base();
    staffOf(helped).stocker = 1;
    const b = accrueSales(helped, 0, 12 * HOUR);
    expect(a.emptySeconds / 3600).toBeGreaterThan(7);
    expect(b.emptySeconds).toBe(0);
    expect(b.sold).toBeGreaterThan(a.sold * 2.5);
    expect(b.restocked).toBeGreaterThan(0);
    // Sans pièces, il ne peut rien commander
    const broke = base();
    staffOf(broke).stocker = 1;
    broke.coins = 0;
    fillTo(broke, 0);
    expect(accrueSales(broke, 0, 2 * HOUR).sold).toBe(0);
  });

  it('en ligne, le magasinier ouvre un carton dans un rayon sous 25 %', () => {
    const s = newEconomy(0);
    s.coins = 1e7;
    fillTo(s, 0.5);
    expect(autoRestock(s, 0)).toEqual([]); // pas de magasinier
    staffOf(s).stocker = 1;
    expect(autoRestock(s, 0)).toEqual([]); // rayons encore à 50 %
    const r = rayons(s)[1];
    r.stock = Math.round(rayonCap(s, r) * 0.2);
    expect(autoRestock(s, 0).map((x) => x.id)).toEqual([r.id]);
    expect(fillOf(s, r)).toBe(1);
  });

  it('sans agent d’entretien, la réputation tend plus bas', () => {
    const run = (cleaner: number) => {
      const s = newEconomy(0);
      const ss = salesOf(s);
      for (const r of rayons(s)) r.stock = 1e9;
      ss.rep = 3.9;
      staffOf(s).cleaner = cleaner;
      accrueSales(s, 0, 6 * HOUR);
      return ss.rep;
    };
    expect(run(1) - run(0)).toBeGreaterThan(0.2);
  });
});

describe('bilan du jour', () => {
  it('compte visiteurs, ventes, plaintes, et garde la veille', () => {
    const s = newEconomy(0);
    const t0 = new Date(2026, 10, 28, 10).getTime();
    noteVisitor(s, t0, 4);
    noteVisitor(s, t0, 2);
    noteSale(s, t0, 12.5);
    noteComplaint(s, t0, 'rupture');
    const t = statsOf(s, t0);
    expect(t).toMatchObject({ day: dayKey(t0), visitors: 2, buyers: 1, revenue: 12.5, satSum: 6, complaints: { rupture: 1 } });
    const next = new Date(2026, 10, 29, 9).getTime();
    expect(statsOf(s, next).visitors).toBe(0);
    expect(s.stats!.yesterday!.visitors).toBe(2);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), next);
    expect(back.stats!.yesterday!.complaints).toEqual({ rupture: 1 });
  });

  it('les ventes de l’absence comptent dans le bilan', () => {
    const s = newEconomy(0);
    fillTo(s, 1);
    const r = accrueSales(s, 0, HOUR);
    expect(statsOf(s, HOUR).away).toBe(r.sold);
    expect(statsOf(s, HOUR).revenue).toBeCloseTo(r.gained, 5);
  });
});

describe('collectionneur', () => {
  it('demande un doublon, plutôt rare, et le paie 6× le rachat', () => {
    const c = new Collection(60);
    c.add([1, 2, 2, 60, 60, 30]);
    const rng = mulberry32(3);
    for (let i = 0; i < 20; i++) {
      const o = collectorOffer(c, rng)!;
      expect(c.count(o.num)).toBeGreaterThanOrEqual(2);
      expect(o.price).toBe(Math.round(sellValue(o.num) * COLLECTOR_MULT));
    }
    // Avec une légendaire en double, il la demande toujours ou presque (au pire un cran en dessous)
    const o = collectorOffer(c, mulberry32(1))!;
    expect(cardByNum(o.num).rarity).toBeGreaterThanOrEqual(cardByNum(60).rarity - 1);
  });

  it('rien à demander sans doublon ; la vente garde toujours un exemplaire', () => {
    const c = new Collection(60);
    c.add([5, 6]);
    expect(collectorOffer(c, mulberry32(1))).toBeNull();
    c.add([5]);
    const s = newEconomy(0);
    const o = collectorOffer(c, mulberry32(1))!;
    const coins = s.coins;
    expect(acceptOffer(s, c, o)).toBe(true);
    expect(c.count(5)).toBe(1);
    expect(s.coins).toBe(coins + o.price);
    expect(acceptOffer(s, c, o)).toBe(false);
  });
});

import { ShopSim, defaultMap, type SimHooks } from './sim';

describe('employés et événements dans la boutique', () => {
  const run = (hooks: Partial<SimHooks>, seconds: number, seed = 2) => {
    const sim = new ShopSim(defaultMap(), mulberry32(seed), { popularity: () => 1, price: () => 1, buyMult: () => 1, takeStock: () => true, ...hooks });
    const ev: Record<string, number> = {};
    let litterSum = 0;
    let n = 0;
    for (let t = 0; t < seconds; t += 0.05) {
      sim.step(0.05);
      for (const e of sim.events) ev[e.t] = (ev[e.t] ?? 0) + 1;
      sim.events.length = 0;
      litterSum += sim.litter.length;
      n++;
      for (const w of sim.workers) if (w.x >= 0) expect(sim.grid.isFree(Math.floor(w.x), Math.floor(w.z))).toBe(true);
    }
    return { sim, ev, litter: litterSum / n };
  };

  it('les papiers s’accumulent sans agent d’entretien, il les ramasse', () => {
    const dirty = run({}, 900);
    const clean = run({ cleaner: () => true }, 900);
    expect(dirty.sim.litter.length).toBeGreaterThan(8);
    expect(clean.litter).toBeLessThan(dirty.litter / 3);
    expect(clean.ev.cleaned).toBeGreaterThan(25);
  });

  it('un vendeur encaisse plus vite : plus de ventes quand la boutique est pleine', () => {
    const slow = run({ popularity: () => 2.2 }, 900);
    const fast = run({ popularity: () => 2.2, payTime: () => 0.6 }, 900);
    expect(fast.ev.pay).toBeGreaterThan(slow.ev.pay * 1.1);
    expect((fast.ev.thought ?? 0) >= 0).toBe(true);
  });

  it('le collectionneur entre, attend sans acheter, et repart quand on lui répond', () => {
    let due = true;
    const sim = new ShopSim(defaultMap(), mulberry32(8), { popularity: () => 0.01, price: () => 1, buyMult: () => 1, takeStock: () => true, vipDue: () => due });
    let vipEvent = 0;
    let vipId = -1;
    for (let t = 0; t < 30; t += 0.05) {
      sim.step(0.05);
      due = false;
      for (const e of sim.events) if (e.t === 'vip') (vipEvent++, (vipId = e.id));
      sim.events.length = 0;
    }
    expect(vipEvent).toBe(1);
    const vip = sim.customers.find((c) => c.id === vipId)!;
    expect(vip.state).toBe('wait');
    sim.dismissVip(vipId, true);
    let gone = false;
    let paid = false;
    for (let t = 0; t < 30; t += 0.05) {
      sim.step(0.05);
      for (const e of sim.events) {
        if (e.t === 'gone' && e.id === vipId) gone = e.sat === 5;
        if (e.t === 'pay' && e.id === vipId) paid = true;
      }
      sim.events.length = 0;
    }
    expect(gone).toBe(true);
    expect(paid).toBe(false);
  });

  it('toucher un papier le ramasse', () => {
    const { sim } = run({}, 600);
    const l = sim.litter[0];
    expect(sim.cleanAt(l)).toBe(true);
    expect(sim.cleanAt(l)).toBe(false);
  });
});

describe('personnage du joueur', () => {
  const run = (sim: ShopSim, secs: number) => {
    const done: { kind: string; ok: boolean }[] = [];
    for (let t = 0; t < secs; t += 0.1) {
      sim.step(0.1);
      for (const e of sim.events) if (e.t === 'done') done.push({ kind: e.task.kind, ok: e.ok });
      sim.events.length = 0;
    }
    return done;
  };
  const quiet = () => new ShopSim(defaultMap(), mulberry32(5), { popularity: () => 0.01, price: () => 1, buyMult: () => 1, takeStock: () => true });

  it('va ramasser un papier, puis remplir un rayon, l’un après l’autre', () => {
    const sim = quiet();
    const cell = { x: 2, z: 9 };
    sim.litter.push(cell);
    const shelf = sim.map.fixtures.find((f) => f.kind === 'shelf')!;
    expect(sim.playerDo({ kind: 'clean', cell })).not.toBeNull();
    expect(sim.playerDo({ kind: 'fill', fixtureId: shelf.id })).not.toBeNull();
    expect(sim.playerDo({ kind: 'fill', fixtureId: shelf.id })).toBeNull(); // déjà prévu
    expect(sim.playerTasks).toBe(2);
    const done = run(sim, 30);
    expect(done).toEqual([
      { kind: 'clean', ok: true },
      { kind: 'fill', ok: true },
    ]);
    expect(sim.litter).toHaveLength(0);
    expect(sim.playerTasks).toBe(0);
  });

  it('retourne à la caisse et y reste ; encaisse quand quelqu’un paie', () => {
    const sim = quiet();
    let spot = { x: 0, z: 0 };
    for (let z = sim.map.d - 1; z >= 0 && !spot.x; z--) for (let x = 1; x < sim.map.w; x++) if (sim.grid.isFree(x, z)) spot = { x, z };
    expect(sim.playerDo({ kind: 'walk', cell: spot })).not.toBeNull();
    run(sim, 15);
    expect([Math.floor(sim.player.x), Math.floor(sim.player.z)]).toEqual([spot.x, spot.z]);
    expect(sim.player.atTill).toBe(false);
    sim.playerDo({ kind: 'serve' });
    const done = run(sim, 15);
    expect(done.map((d) => d.kind)).toEqual(['serve']);
    expect(sim.player.atTill).toBe(true);
    const counter = sim.map.fixtures.find((f) => f.kind === 'counter')!.cells[0];
    expect(Math.floor(sim.player.x)).toBe(counter.x);
    expect(Math.floor(sim.player.z)).toBe(counter.z - 1);
  });

  it('sans vendeur, le client attend que ton personnage soit à la caisse', () => {
    let cashier = false;
    const sim = new ShopSim(defaultMap(), mulberry32(3), { popularity: () => 2, price: () => 1, buyMult: () => 9, takeStock: () => true, cashier: () => cashier });
    let spot = { x: 0, z: 0 };
    for (let z = sim.map.d - 1; z >= 0 && !spot.x; z--) for (let x = 1; x < sim.map.w; x++) if (sim.grid.isFree(x, z)) spot = { x, z };
    sim.playerDo({ kind: 'walk', cell: spot });
    let paid = 0;
    let told = 0;
    const go = (secs: number) => {
      for (let t = 0; t < secs; t += 0.1) {
        sim.step(0.1);
        for (const e of sim.events) {
          if (e.t === 'pay') paid++;
          if (e.t === 'thought' && e.kind === 'caisse') told++;
        }
        sim.events.length = 0;
      }
    };
    go(60);
    expect(paid).toBe(0);
    expect(told).toBeGreaterThan(0);
    expect(sim.tillWaiting).toBe(true);
    expect(sim.customers.find((c) => c.state === 'pay')!.sat).toBeLessThan(3.5);
    // Ton personnage revient : la file se vide
    sim.playerDo({ kind: 'walk', cell: spot }); // (annule rien : déjà sur place)
    sim.player.tasks.length = 0;
    sim.playerDo({ kind: 'serve' });
    go(30);
    expect(paid).toBeGreaterThan(1);
    expect(sim.tillManned()).toBe(true);
    // Un vendeur : plus besoin d'être là
    cashier = true;
    sim.playerDo({ kind: 'walk', cell: spot });
    const before = paid;
    go(40);
    expect(sim.tillManned()).toBe(true);
    expect(paid).toBeGreaterThan(before);
  });
});
