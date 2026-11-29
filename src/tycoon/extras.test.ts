import { describe, expect, it } from 'vitest';
import { Collection } from '../game/collection';
import { economyFromJSON, newEconomy, sellValue } from '../game/economy';
import { mulberry32 } from '../game/rng';
import { ADS, adBlock, adBoostOver, adCost, adMult, startAd } from './ads';
import { DAILY, claimDaily, dailyDay, dailyReady, dayKey } from './daily';
import { ORDERS, canDeliver, deliverOrder, deliverable, dropOrder, orderBook, refreshOrders } from './orders';
import { accrueSales, rayons } from './sales';

const H = 3600_000;

describe('commandes spéciales', () => {
  it('une commande tout de suite, puis une toutes les 2 h, 3 au plus ; elles partent après 24 h', () => {
    const s = newEconomy(0);
    const rng = mulberry32(3);
    expect(refreshOrders(s, 0, rng)).toHaveLength(1);
    expect(refreshOrders(s, H, rng)).toHaveLength(0);
    expect(refreshOrders(s, 2 * H, rng)).toHaveLength(1);
    expect(refreshOrders(s, 30 * H, rng).length).toBeLessThanOrEqual(ORDERS.max);
    const b = orderBook(s);
    expect(b.list.length).toBeLessThanOrEqual(ORDERS.max);
    expect(new Set(b.list.map((o) => o.num)).size).toBe(b.list.length); // jamais deux fois la même carte
    // Plus rien qui dépasse 24 h
    refreshOrders(s, 100 * H, rng);
    for (const o of b.list) expect(o.until).toBeGreaterThan(100 * H);
  });

  it('on livre un doublon : on garde son exemplaire, le client paie 8× le rachat (+ bonus)', () => {
    const s = newEconomy(0);
    const c = new Collection(60);
    refreshOrders(s, 0, mulberry32(1), 100);
    const o = orderBook(s).list[0];
    expect(o.reward).toBe(Math.round(sellValue(o.num) * ORDERS.mult + 100));
    c.add([o.num]);
    expect(canDeliver(c, o)).toBe(false);
    expect(deliverOrder(s, c, o.id)).toBe(0);
    c.add([o.num]);
    expect(deliverable(s, c)).toHaveLength(1);
    const coins = s.coins;
    expect(deliverOrder(s, c, o.id)).toBe(o.reward);
    expect(s.coins).toBe(coins + o.reward);
    expect(c.count(o.num)).toBe(1);
    expect(s.prestige!.xp).toBe(ORDERS.xp);
    expect(orderBook(s).list).toHaveLength(0);
  });

  it('refuser libère la place ; le carnet survit à la sauvegarde', () => {
    const s = newEconomy(0);
    refreshOrders(s, 0, mulberry32(2));
    refreshOrders(s, 2 * H, mulberry32(2));
    const [a, b] = orderBook(s).list;
    dropOrder(s, a.id);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 2 * H);
    expect(back.orders!.list).toEqual([b]);
    expect(back.orders!.next).toBe(s.orders!.next);
  });
});

describe('cadeau du jour', () => {
  const at = (d: number, h = 10) => new Date(2026, 10, d, h).getTime();

  it('un cadeau par jour, une série de 7 qui recommence', () => {
    const s = newEconomy(0);
    const packs = s.packs.standard;
    const r1 = claimDaily(s, at(1), 1)!;
    expect(r1.day).toBe(1);
    expect(r1.gift.coins).toBe(Math.max(DAILY[0].floor, 600));
    expect(claimDaily(s, at(1, 22), 1)).toBeNull(); // déjà ouvert aujourd'hui
    expect(dailyReady(s, at(2, 0) + 60_000)).toBe(true); // minuit passé
    for (let d = 2; d <= 7; d++) expect(claimDaily(s, at(d), 1)!.day).toBe(d);
    expect(s.packs.standard).toBe(packs + 1 + 2 + 3);
    expect(s.packs.premium).toBe(1);
    expect(claimDaily(s, at(8), 1)!.day).toBe(1); // la série reboucle
    expect(dayKey(at(8))).toBe('2026-11-08');
  });

  it('un jour manqué : la série repart à 1', () => {
    const s = newEconomy(0);
    claimDaily(s, at(1), 1);
    claimDaily(s, at(2), 1);
    expect(dailyDay(s, at(3))).toBe(3);
    expect(dailyDay(s, at(4))).toBe(1);
    expect(claimDaily(s, at(4), 1)!.day).toBe(1);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), at(4));
    expect(back.daily).toEqual({ last: '2026-11-04', streak: 1 });
  });
});

describe('campagnes de pub', () => {
  it('prix, rang, une à la fois, × clients pendant la durée', () => {
    const s = newEconomy(0);
    s.coins = 1e6;
    expect(adCost('affiches', 1)).toBe(ADS.affiches.floor);
    expect(adCost('affiches', 100)).toBe(100 * 60 * ADS.affiches.costMins);
    expect(adBlock(s, 'radio', 0, 1)).toMatch(/Rang/);
    expect(startAd(s, 'affiches', 0, 1)).toBe(true);
    expect(s.coins).toBe(1e6 - ADS.affiches.floor);
    expect(adMult(s, 60_000)).toBe(ADS.affiches.mult);
    expect(adBlock(s, 'affiches', 60_000, 1)).toMatch(/déjà/);
    expect(adMult(s, ADS.affiches.mins * 60_000 + 1)).toBe(1);
    // Absence de 40 min dont 20 sous pub : la moitié du bonus
    expect(adBoostOver(s, 0, 40 * 60_000)).toBeCloseTo(1 + (ADS.affiches.mult - 1) / 2, 5);
  });

  it('pendant l’absence, la pub fait vendre plus', () => {
    const run = (withAd: boolean) => {
      const s = newEconomy(0);
      s.mode = 'tycoon';
      for (const r of rayons(s)) r.stock = 1e6;
      s.coins = 1e6;
      if (withAd) startAd(s, 'affiches', 0, 0);
      return accrueSales(s, 0, ADS.affiches.mins * 60_000).sold;
    };
    expect(run(true) / run(false)).toBeCloseTo(ADS.affiches.mult, 1);
  });
});
