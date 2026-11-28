import { describe, expect, it } from 'vitest';
import { Collection } from './collection';
import {
  ECO,
  FURNITURE,
  cardDisplayIncome,
  displayIncome,
  economyFromJSON,
  hideCard,
  incomePerSecond,
  isShown,
  newEconomy,
  placeFurniture,
  removeFurniture,
  showCard,
} from './economy';

const T0 = 1_700_000_000_000;
const rich = () => {
  const s = newEconomy(T0);
  s.coins = 1e7;
  return s;
};

describe('aménagement de la boutique', () => {
  it('un meuble se pose seulement sur un emplacement libre du bon type, et se paie', () => {
    const s = rich();
    expect(placeFurniture(s, 'w1', 'stand')).toBe(false); // présentoir = au sol
    expect(placeFurniture(s, 'w1', 'shelf')).toBe(true);
    expect(s.coins).toBe(1e7 - FURNITURE.shelf.cost);
    expect(placeFurniture(s, 'w1', 'shelf')).toBe(false); // déjà occupé
    expect(placeFurniture(s, 'zz', 'shelf')).toBe(false); // inconnu
    const poor = newEconomy(T0);
    poor.coins = FURNITURE.cabinet.cost - 1;
    expect(placeFurniture(poor, 'f1', 'cabinet')).toBe(false);
  });

  it('une carte exposée rapporte selon sa rareté et le meuble', () => {
    const s = rich();
    const c = new Collection(60);
    c.add([1, 60]);
    placeFurniture(s, 'w1', 'shelf');
    placeFurniture(s, 'f1', 'stand');
    const before = incomePerSecond(s, c.owned);
    expect(showCard(s, c, 'w1', 0, 1)).toBe(true);
    expect(showCard(s, c, 'f1', 0, 60)).toBe(true);
    const expected = ECO.displayIncome[0] * 1 + ECO.displayIncome[4] * FURNITURE.stand.mult;
    expect(displayIncome(s)).toBeCloseTo(expected);
    expect(incomePerSecond(s, c.owned)).toBeCloseTo(before + expected);
    expect(cardDisplayIncome(60, 'stand')).toBeCloseTo(ECO.displayIncome[4] * FURNITURE.stand.mult);
  });

  it('refuse une carte non possédée, une case hors meuble, ou une carte déjà exposée ailleurs', () => {
    const s = rich();
    const c = new Collection(60);
    c.add([5]);
    placeFurniture(s, 'w1', 'shelf');
    placeFurniture(s, 'w2', 'shelf');
    expect(showCard(s, c, 'w1', 0, 6)).toBe(false); // pas possédée
    expect(showCard(s, c, 'w1', 3, 5)).toBe(false); // l'étagère a 3 cases
    expect(showCard(s, c, 'w9', 0, 5)).toBe(false); // pas de meuble
    expect(showCard(s, c, 'w1', 0, 5)).toBe(true);
    expect(showCard(s, c, 'w2', 0, 5)).toBe(false); // déjà exposée
    expect(showCard(s, c, 'w1', 0, 5)).toBe(true); // même case : OK
    expect(isShown(s, 5)).toBe(true);
    hideCard(s, 'w1', 0);
    expect(isShown(s, 5)).toBe(false);
  });

  it('retirer un meuble rembourse la moitié et libère ses cartes', () => {
    const s = rich();
    const c = new Collection(60);
    c.add([1, 2]);
    placeFurniture(s, 'f2', 'cabinet');
    showCard(s, c, 'f2', 0, 1);
    showCard(s, c, 'f2', 3, 2);
    const coins = s.coins;
    expect(removeFurniture(s, 'f2')).toBe(FURNITURE.cabinet.cost * ECO.furnitureRefund);
    expect(s.coins).toBe(coins + FURNITURE.cabinet.cost * ECO.furnitureRefund);
    expect(s.shop.shown).toEqual({});
    expect(displayIncome(s)).toBe(0);
    expect(removeFurniture(s, 'f2')).toBe(0);
  });

  it('la sauvegarde garde l’aménagement et rejette l’incohérent', () => {
    const s = rich();
    const c = new Collection(60);
    c.add([3]);
    placeFurniture(s, 'w3', 'shelf');
    showCard(s, c, 'w3', 1, 3);
    s.shop.wall = 2;
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), T0);
    expect(back.shop).toEqual(s.shop);
    const bad = economyFromJSON(
      { econ: 2, shop: { pieces: { w1: 'stand', f1: 'cabinet', nope: 'shelf' }, shown: { 'f1:9': 4, 'f1:0': 4, 'f1:1': 4, 'w1:0': 7 }, wall: 99 } },
      T0,
    );
    expect(bad.shop.pieces).toEqual({ f1: 'cabinet' }); // présentoir au mur refusé, emplacement inconnu refusé
    expect(bad.shop.shown).toEqual({ 'f1:0': 4 }); // case hors meuble et doublon refusés
    expect(bad.shop.wall).toBeLessThan(5);
  });
});
