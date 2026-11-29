import { describe, expect, it } from 'vitest';
import { economyFromJSON, newEconomy } from './economy';
import { mulberry32 } from './rng';
import { GOODIE, GOODIES, addGoodie, buyCapsule, capsuleCost, familyComplete, goodieFamilyCrowd, packGoodie, rollGoodie, sellGoodieDupes } from './goodies';
import { attraction, findSpot, layoutOf, placeItem } from '../tycoon/layout';

describe('objets de collection', () => {
  it('le tirage suit les raretés : surtout des communs, rarement des légendaires', () => {
    const rng = mulberry32(7);
    const n = [0, 0, 0, 0];
    for (let i = 0; i < 20000; i++) n[rollGoodie(rng).rarity]++;
    expect(n[0]).toBeGreaterThan(n[1]);
    expect(n[1]).toBeGreaterThan(n[2]);
    expect(n[2]).toBeGreaterThan(n[3]);
    expect(n[3]).toBeGreaterThan(0);
    expect(new Set(GOODIES.map((g) => g.id)).size).toBe(GOODIES.length);
  });

  it('booster : un objet de temps en temps, plus souvent dans un premium', () => {
    const count = (premium: boolean) => {
      const s = newEconomy(0);
      const rng = mulberry32(5);
      let n = 0;
      for (let i = 0; i < 5000; i++) if (packGoodie(s, rng, premium)) n++;
      return n / 5000;
    };
    expect(count(false)).toBeCloseTo(GOODIE.drop[0], 1);
    expect(count(true)).toBeCloseTo(GOODIE.drop[1], 1);
  });

  it('capsule mystère, revente des doubles (on garde un exemplaire et ceux exposés), famille complète', () => {
    const s = newEconomy(0);
    s.coins = 10000;
    expect(capsuleCost(1)).toBe(GOODIE.capsuleFloor);
    const r = buyCapsule(s, mulberry32(1), 1)!;
    expect(s.coins).toBe(10000 - GOODIE.capsuleFloor);
    expect(r.isNew).toBe(true);
    addGoodie(s, r.def.id);
    addGoodie(s, r.def.id);
    const coins = s.coins;
    expect(sellGoodieDupes(s)).toBe(2 * GOODIE.dupeValue[r.def.rarity]);
    expect(s.coins).toBe(coins + 2 * GOODIE.dupeValue[r.def.rarity]);
    expect(s.goodies![r.def.id]).toBe(1);
    expect(goodieFamilyCrowd(s)).toBe(1);
    for (const g of GOODIES.filter((x) => x.family === 'box')) addGoodie(s, g.id);
    expect(familyComplete(s, 'box')).toBe(true);
    expect(goodieFamilyCrowd(s)).toBeCloseTo(1 + GOODIE.familyCrowd, 5);
  });

  it('vitrine aux trésors : les objets exposés attirent des clients et survivent à la sauvegarde', () => {
    const s = newEconomy(0);
    s.coins = 1e6;
    const g = layoutOf(s);
    const spot = findSpot(g, 'trophy')!;
    const r = placeItem(s, 'trophy', spot.x, spot.z, spot.rot);
    expect(r.ok).toBe(true);
    expect(r.item!.goods).toEqual(['', '', '']);
    const a0 = attraction(g);
    addGoodie(s, 'fig-couronne');
    r.item!.goods![0] = 'fig-couronne';
    expect(attraction(g)).toBeCloseTo(a0 + GOODIE.showCrowd[3], 5);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 0);
    expect(back.grid!.items.find((i) => i.kind === 'trophy')!.goods).toEqual(['fig-couronne', '', '']);
    expect(back.goodies).toEqual({ 'fig-couronne': 1 });
  });
});
