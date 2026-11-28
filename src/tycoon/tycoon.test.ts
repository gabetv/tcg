import { describe, expect, it } from 'vitest';
import { economyFromJSON, incomePerSecond, newEconomy } from '../game/economy';
import { mulberry32 } from '../game/rng';
import { Grid } from './grid';
import { SALES, accrueSales, noteVisit, popularity, restock, restockCost, salesOf, setPrice, stockCap, takeStock, unitCost, unitPrice } from './sales';
import { SIM, ShopSim, defaultMap } from './sim';

describe('grille', () => {
  it('contourne un mur sans couper les coins', () => {
    const g = new Grid(5, 5);
    for (let z = 0; z < 4; z++) g.setBlocked(2, z);
    const p = g.path({ x: 0, z: 0 }, { x: 4, z: 0 })!;
    expect(p[0]).toEqual({ x: 0, z: 0 });
    expect(p.at(-1)).toEqual({ x: 4, z: 0 });
    expect(p.some((c) => c.x === 2 && c.z === 4)).toBe(true); // passe par la seule ouverture
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1];
      const b = p[i];
      expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z))).toBe(1);
      if (a.x !== b.x && a.z !== b.z) {
        expect(g.isFree(b.x, a.z) && g.isFree(a.x, b.z)).toBe(true);
      }
    }
  });

  it('rend null quand il n’y a pas de passage', () => {
    const g = new Grid(4, 4);
    for (let z = 0; z < 4; z++) g.setBlocked(2, z);
    expect(g.path({ x: 0, z: 0 }, { x: 3, z: 3 })).toBeNull();
  });
});

describe('clients', () => {
  const run = (seconds: number, seed = 7) => {
    const sim = new ShopSim(defaultMap(), mulberry32(seed));
    const pays: number[] = [];
    let spawns = 0;
    let gone = 0;
    let maxAge = 0;
    for (let t = 0; t < seconds; t += 0.05) {
      sim.step(0.05);
      for (const e of sim.events) {
        if (e.t === 'pay') pays.push(e.id);
        if (e.t === 'spawn') spawns++;
        if (e.t === 'gone') gone++;
      }
      sim.events.length = 0;
      for (const c of sim.customers) maxAge = Math.max(maxAge, c.age);
      expect(sim.customers.filter((c) => c.state === 'pay').length).toBeLessThanOrEqual(1);
      expect(sim.customers.length).toBeLessThanOrEqual(SIM.maxCustomers);
    }
    return { sim, pays, spawns, gone, maxAge };
  };

  it('des clients entrent, achètent et ressortent', () => {
    const r = run(600);
    expect(r.spawns).toBeGreaterThan(100);
    expect(r.pays.length).toBeGreaterThan(40);
    expect(r.gone).toBeGreaterThan(90);
  });

  it('personne ne reste coincé', () => {
    expect(run(900, 3).maxAge).toBeLessThan(120);
  });

  it('la file est servie dans l’ordre d’arrivée', () => {
    const sim = new ShopSim(defaultMap(), mulberry32(11));
    const joined: number[] = [];
    const paid: number[] = [];
    const inLine = new Set<number>();
    for (let t = 0; t < 600; t += 0.05) {
      sim.step(0.05);
      // Deux clients peuvent rejoindre la file dans la même image : on les range par place
      const fresh = sim.customers.filter((c) => (c.state === 'toQueue' || c.state === 'queue' || c.state === 'pay') && !inLine.has(c.id));
      fresh.sort((a, b) => a.slot - b.slot);
      for (const c of fresh) {
        inLine.add(c.id);
        joined.push(c.id);
      }
      for (const e of sim.events) if (e.t === 'pay') paid.push(e.id);
      sim.events.length = 0;
    }
    expect(paid.length).toBeGreaterThan(20);
    expect(paid).toEqual(joined.slice(0, paid.length));
  });

  it('on ne disparaît qu’en passant la porte (pas au milieu de la boutique)', () => {
    const sim = new ShopSim(defaultMap(), mulberry32(9));
    const last = new Map<number, { x: number; z: number }>();
    let gone = 0;
    for (let t = 0; t < 600; t += 0.05) {
      sim.step(0.05);
      for (const e of sim.events) {
        if (e.t !== 'gone') continue;
        const p = last.get(e.id)!;
        expect(p.x).toBeLessThan(0.2); // déjà dehors, derrière la porte
        gone++;
      }
      sim.events.length = 0;
      for (const c of sim.customers) last.set(c.id, { x: c.x, z: c.z });
    }
    expect(gone).toBeGreaterThan(50);
  });

  it('reste dans la boutique (hors porte)', () => {
    const sim = new ShopSim(defaultMap(), mulberry32(5));
    for (let t = 0; t < 300; t += 0.05) {
      sim.step(0.05);
      for (const c of sim.customers) {
        if (c.x < 0) continue; // dehors, devant la porte
        const free = sim.grid.isFree(Math.floor(c.x), Math.floor(c.z));
        expect(free).toBe(true);
      }
    }
  });
});

describe('ventes', () => {
  const HOUR = 3600 * 1000;

  it('la simulation vend au rythme de référence (±10 %)', () => {
    const sim = new ShopSim(defaultMap(), mulberry32(42), { popularity: () => 1, price: () => 1, buyMult: () => 1, takeStock: () => true });
    let sold = 0;
    const T = 3600;
    for (let t = 0; t < T; t += 0.1) {
      sim.step(0.1);
      for (const e of sim.events) if (e.t === 'pay') sold++;
      sim.events.length = 0;
    }
    expect(sold / T).toBeGreaterThan(SALES.ref * 0.9);
    expect(sold / T).toBeLessThan(SALES.ref * 1.1);
  });

  it('au réglage de référence, le net des ventes vaut l’ancienne caisse', () => {
    const s = newEconomy(0);
    const ss = salesOf(s);
    ss.rep = 3.9;
    ss.stock = stockCap(s);
    s.coins = 0;
    const r = accrueSales(s, 0, 2 * HOUR);
    const cost = r.sold * unitCost(s, 0);
    const net = r.gained - cost;
    const old = incomePerSecond(s, 0) * 2 * 3600;
    expect(net / old).toBeGreaterThan(0.95 * popularity(3.9));
    expect(net / old).toBeLessThan(1.05 * popularity(3.9));
  });

  it('plus rien à vendre quand la réserve est vide, et la réputation baisse', () => {
    const s = newEconomy(0);
    const ss = salesOf(s);
    ss.stock = 0;
    ss.rep = 4;
    const r = accrueSales(s, 0, 3 * HOUR);
    expect(r.gained).toBe(0);
    expect(r.emptySeconds).toBeGreaterThan(3 * 3600 - 1);
    expect(ss.rep).toBeLessThan(2.5);
  });

  it('la réserve tient ~4 h de ventes, puis les ventes s’arrêtent', () => {
    const s = newEconomy(0);
    const ss = salesOf(s);
    ss.stock = stockCap(s);
    ss.rep = 3.9;
    const r = accrueSales(s, 0, 12 * HOUR);
    expect(r.sold).toBe(stockCap(s));
    expect(ss.stock).toBe(0);
    expect(r.emptySeconds / 3600).toBeGreaterThan(7);
    expect(r.emptySeconds / 3600).toBeLessThan(9);
  });

  it('réassort : payé au fournisseur, limité par les pièces et la contenance', () => {
    const s = newEconomy(0);
    const ss = salesOf(s);
    ss.stock = 0;
    s.coins = 1e9;
    const cost = restockCost(s, 0);
    expect(restock(s, 0)).toBe(stockCap(s));
    expect(1e9 - s.coins).toBeCloseTo(stockCap(s) * unitCost(s, 0), 3);
    expect(cost).toBeGreaterThanOrEqual(Math.floor(1e9 - s.coins));
    expect(restock(s, 0)).toBe(0); // déjà plein
    ss.stock = 0;
    s.coins = unitCost(s, 0) * 10.5;
    expect(restock(s, 0)).toBe(10);
  });

  it('prix : plus cher par article, la réputation stable baisse', () => {
    const s = newEconomy(0);
    const normal = unitPrice(s, 0);
    setPrice(s, 3);
    expect(unitPrice(s, 0) / normal).toBeCloseTo(1.5, 5);
    const ss = salesOf(s);
    ss.rep = 4;
    ss.stock = 1e6;
    accrueSales(s, 0, 4 * HOUR);
    expect(ss.rep).toBeLessThan(3);
  });

  it('une visite déplace la réputation, bornée entre 1 et 5', () => {
    const s = newEconomy(0);
    for (let i = 0; i < 500; i++) noteVisit(s, 5);
    expect(salesOf(s).rep).toBeCloseTo(5, 1);
    for (let i = 0; i < 500; i++) noteVisit(s, 1);
    expect(salesOf(s).rep).toBeGreaterThanOrEqual(1);
    expect(salesOf(s).rep).toBeLessThan(1.1);
  });

  it('prendre un article vide la réserve, jamais en dessous de zéro', () => {
    const s = newEconomy(0);
    salesOf(s).stock = 1;
    expect(takeStock(s)).toBe(true);
    expect(takeStock(s)).toBe(false);
    expect(salesOf(s).stock).toBe(0);
  });

  it('la sauvegarde garde la réserve, le prix et la réputation', () => {
    const s = newEconomy(0);
    Object.assign(salesOf(s), { stock: 123, price: 2, rep: 4.2 });
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 1000);
    expect(back.sales).toEqual({ stock: 123, price: 2, rep: 4.2 });
  });
});
