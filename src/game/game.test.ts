import { describe, expect, it } from 'vitest';
import { CATALOG, rarityOfNum } from './catalog';
import { Collection, pageCount, pageOf, slotOf } from './collection';
import { drawPack, pickWeighted } from './packs';
import { mulberry32 } from './rng';

describe('rng', () => {
  it('est déterministe pour une même graine', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('catalogue', () => {
  it('contient 60 cartes réparties 30/15/9/4/2', () => {
    expect(CATALOG).toHaveLength(60);
    const counts = [0, 0, 0, 0, 0];
    CATALOG.forEach((c) => counts[c.rarity]++);
    expect(counts).toEqual([30, 15, 9, 4, 2]);
  });
  it('toutes les cartes ont un nom, un texte, un élément et une illustration', () => {
    for (const c of CATALOG) {
      expect(c.art, `n°${c.num}`).toMatch(/^\/cards\/.+\.jpg$/);
      expect(c.name).not.toMatch(/^Créature/);
      expect(c.text).not.toBe('Illustration à venir.');
      expect(['braise', 'maree', 'feuille']).toContain(c.element);
    }
    expect(new Set(CATALOG.map((c) => c.name)).size).toBe(60);
    expect(CATALOG[59].rarity).toBe(4);
  });
  it('les éléments sont à peu près équilibrés (au moins 15 cartes de chaque)', () => {
    for (const e of ['braise', 'maree', 'feuille']) expect(CATALOG.filter((c) => c.element === e).length).toBeGreaterThanOrEqual(15);
  });
  it('refuse un numéro hors extension', () => {
    expect(() => rarityOfNum(61)).toThrow();
  });
});

describe('tirage', () => {
  it('pickWeighted ignore les poids nuls', () => {
    expect(pickWeighted([0, 0, 0.7, 0.3, 0], 0.0)).toBe(2);
    expect(pickWeighted([0, 0, 0.7, 0.3, 0], 0.9999)).toBe(3);
  });
  it('donne 5 cartes uniques, triées, la meilleure en dernier et au moins rare', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 3000; i++) {
      const p = drawPack(rng);
      expect(p).toHaveLength(5);
      expect(new Set(p.map((c) => c.num)).size).toBe(5);
      for (let k = 1; k < 5; k++) expect(p[k].rarity).toBeGreaterThanOrEqual(p[k - 1].rarity);
      expect(p[4].rarity).toBeGreaterThanOrEqual(2);
    }
  });
  it('sort une légendaire dans environ 8 % des boosters', () => {
    const rng = mulberry32(7);
    const n = 20000;
    let leg = 0;
    for (let i = 0; i < n; i++) if (drawPack(rng)[4].rarity === 4) leg++;
    expect(leg / n).toBeGreaterThan(0.065);
    expect(leg / n).toBeLessThan(0.095);
  });
});

describe('collection', () => {
  it('distingue nouvelles cartes et doublons', () => {
    const c = new Collection(60);
    expect(c.add([3, 7])).toEqual([
      { num: 3, isNew: true, count: 1 },
      { num: 7, isNew: true, count: 1 },
    ]);
    expect(c.add([3])[0]).toEqual({ num: 3, isNew: false, count: 2 });
    expect(c.owned).toBe(2);
    expect(c.count(3)).toBe(2);
    expect(c.complete).toBe(false);
  });
  it('se sauvegarde et se relit, en ignorant les entrées invalides', () => {
    const c = new Collection(60);
    c.add([1, 1, 60]);
    const back = Collection.fromJSON(60, { ...c.toJSON(), 99: 1, abc: 2, 5: -1, 6: 'x' });
    expect(back.toJSON()).toEqual({ 1: 2, 60: 1 });
    expect(Collection.fromJSON(60, null).owned).toBe(0);
  });
  it('se termine quand les 60 sont là', () => {
    const c = new Collection(60);
    c.add(CATALOG.map((x) => x.num));
    expect(c.complete).toBe(true);
  });
});

describe('classeur', () => {
  it('range 9 cartes par page, 7 pages pour 60', () => {
    expect([pageOf(1), slotOf(1)]).toEqual([0, 0]);
    expect([pageOf(9), slotOf(9)]).toEqual([0, 8]);
    expect([pageOf(10), slotOf(10)]).toEqual([1, 0]);
    expect([pageOf(60), slotOf(60)]).toEqual([6, 5]);
    expect(pageCount(60)).toBe(7);
  });
});
