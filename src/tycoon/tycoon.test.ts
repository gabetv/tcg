import { describe, expect, it } from 'vitest';
import { economyFromJSON, incomePerSecond, newEconomy } from '../game/economy';
import { mulberry32 } from '../game/rng';
import { Grid } from './grid';
import { PRODUCTS, SALES, accrueSales, productLocked, buyChanceAt, fillAll, fillAllCost, fillRayon, noteVisit, popularity, rayonCap, rayons, salesOf, sellOne, setProduct, setRayonPrice, takeStock, unitCost, unitPrice } from './sales';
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

  /** Remplit chaque rayon à la part f de sa contenance. */
  const fillTo = (s: ReturnType<typeof newEconomy>, f: number) => {
    salesOf(s);
    for (const r of rayons(s)) r.stock = Math.round(rayonCap(s, r) * f);
  };
  const totalCap = (s: ReturnType<typeof newEconomy>) => rayons(s).reduce((a, r) => a + rayonCap(s, r), 0);

  it('au prix conseillé, le net des ventes de boosters vaut ×6 l’ancienne caisse', () => {
    const s = newEconomy(0);
    salesOf(s).rep = 3.9;
    fillTo(s, 1);
    s.coins = 0;
    const r = accrueSales(s, 0, 2 * HOUR);
    const cost = r.sold * unitCost(s, 0, rayons(s)[0]);
    const net = r.gained - cost;
    const old = SALES.boost * incomePerSecond(s, 0) * 2 * 3600;
    expect(net / old).toBeGreaterThan(0.95 * popularity(3.9));
    expect(net / old).toBeLessThan(1.05 * popularity(3.9));
  });

  it('plus rien à vendre quand les rayons sont vides, et la réputation baisse', () => {
    const s = newEconomy(0);
    fillTo(s, 0);
    const ss = salesOf(s);
    ss.rep = 4;
    const r = accrueSales(s, 0, 3 * HOUR);
    expect(r.gained).toBe(0);
    expect(r.emptySeconds).toBeGreaterThan(3 * 3600 - 1);
    expect(ss.rep).toBeLessThan(2.5);
  });

  it('les 4 rayons de départ tiennent ~4 h de ventes, puis les ventes s’arrêtent', () => {
    const s = newEconomy(0);
    fillTo(s, 1);
    salesOf(s).rep = 3.9;
    const cap = totalCap(s);
    const r = accrueSales(s, 0, 12 * HOUR);
    expect(r.sold).toBe(cap);
    expect(rayons(s).every((x) => x.stock === 0)).toBe(true);
    expect(r.emptySeconds / 3600).toBeGreaterThan(7);
    expect(r.emptySeconds / 3600).toBeLessThan(9);
  });

  it('carton : payé au fournisseur, limité par les pièces et la contenance du rayon', () => {
    const s = newEconomy(0);
    fillTo(s, 0);
    s.coins = 1e9;
    const cost = fillAllCost(s, 0);
    expect(fillAll(s, 0)).toBe(totalCap(s));
    expect(1e9 - s.coins).toBeCloseTo(totalCap(s) * unitCost(s, 0, rayons(s)[0]), 3);
    expect(cost).toBeGreaterThanOrEqual(Math.floor(1e9 - s.coins));
    expect(fillAll(s, 0)).toBe(0); // déjà plein
    const r = rayons(s)[0];
    r.stock = 0;
    s.coins = unitCost(s, 0, r) * 10.5;
    expect(fillRayon(s, 0, r)).toBe(10);
  });

  it('prix par rayon : plus cher par article, moins d’acheteurs, la réputation stable baisse', () => {
    const s = newEconomy(0);
    salesOf(s);
    const r = rayons(s)[0];
    const normal = unitPrice(s, 0, r);
    for (const x of rayons(s)) setRayonPrice(x, 1.5);
    expect(unitPrice(s, 0, r) / normal).toBeCloseTo(1.5, 5);
    expect(buyChanceAt(1.5)).toBeLessThan(buyChanceAt(1));
    expect(buyChanceAt(0.8)).toBeGreaterThan(buyChanceAt(1));
    setRayonPrice(r, 9);
    expect(r.price).toBe(SALES.priceMax);
    for (const x of rayons(s)) setRayonPrice(x, 1.5);
    const ss = salesOf(s);
    ss.rep = 4;
    for (const x of rayons(s)) x.stock = 1e6;
    accrueSales(s, 0, 4 * HOUR);
    expect(ss.rep).toBeLessThan(3);
  });

  it('changer de produit : le reste est repris, les coffrets valent 3 boosters', () => {
    const s = newEconomy(0);
    fillTo(s, 1);
    const r = rayons(s)[0];
    const booster = unitPrice(s, 0, r);
    const coins = s.coins;
    const back = setProduct(s, 0, r, 'coffret');
    expect(back).toBeGreaterThan(0);
    expect(s.coins).toBeCloseTo(coins + back, 5);
    expect(r.stock).toBe(0);
    expect(unitPrice(s, 0, r) / booster).toBeCloseTo(PRODUCTS.coffret.price, 5);
    expect(rayonCap(s, r)).toBeLessThan(rayonCap(s, rayons(s)[1]));
  });

  it('bundles et peluches se débloquent avec le rang ; les goodies survivent à la sauvegarde', () => {
    const s = newEconomy(0);
    fillTo(s, 1);
    const r = rayons(s)[0];
    expect(productLocked(s, 'classeur')).toBe(false);
    expect(productLocked(s, 'bundle')).toBe(true);
    expect(setProduct(s, 0, r, 'bundle')).toBe(0);
    expect(r.product ?? 'booster').toBe('booster');
    s.prestige = { xp: 450, level: 2, seen: 2 };
    setProduct(s, 0, r, 'peluche');
    expect(r.product).toBe('peluche');
    setProduct(s, 0, rayons(s)[1], 'bundle');
    // Revenu par visite (prix × envie) du même ordre qu'un booster : aucun produit n'écrase les autres
    for (const p of Object.values(PRODUCTS)) expect(p.price * p.demand).toBeGreaterThan(0.6), expect(p.price * p.demand).toBeLessThan(1.2);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 0);
    expect(rayons(back)[0].product).toBe('peluche');
    expect(rayons(back)[1].product).toBe('bundle');
  });

  it('une visite déplace la réputation, bornée entre 1 et 5', () => {
    const s = newEconomy(0);
    for (let i = 0; i < 500; i++) noteVisit(s, 5);
    expect(salesOf(s).rep).toBeCloseTo(5, 1);
    for (let i = 0; i < 500; i++) noteVisit(s, 1);
    expect(salesOf(s).rep).toBeGreaterThanOrEqual(1);
    expect(salesOf(s).rep).toBeLessThan(1.1);
  });

  it('prendre un article vide le rayon regardé ; devant une vitrine, le mieux garni', () => {
    const s = newEconomy(0);
    fillTo(s, 0);
    const [a, b] = rayons(s);
    a.stock = 1;
    b.stock = 5;
    expect(takeStock(s, a.id)).toBe(a.id);
    expect(takeStock(s, a.id)).toBe(null);
    expect(a.stock).toBe(0);
    expect(takeStock(s, 'vitrine-x')).toBe(b.id);
    expect(b.stock).toBe(4);
    const before = s.coins;
    expect(sellOne(s, 0, b.id)).toBeCloseTo(s.coins - before, 6);
  });

  it('ancienne sauvegarde : la réserve et le prix globaux passent dans les rayons', () => {
    const s = newEconomy(0);
    s.sales = { rep: 4.2, stock: 600, price: 2 };
    salesOf(s);
    expect(rayons(s).reduce((a, r) => a + (r.stock ?? 0), 0)).toBeGreaterThan(590);
    expect(rayons(s).every((r) => r.price === 1.25 && r.product === 'booster')).toBe(true);
    expect(s.sales.stock).toBeUndefined();
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 1000);
    expect(back.sales).toEqual({ rep: 4.2, v4: true });
    expect(rayons(back).map((r) => [r.product, r.price, r.stock])).toEqual(rayons(s).map((r) => [r.product, r.price, r.stock]));
  });
});
