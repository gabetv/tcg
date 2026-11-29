import { describe, expect, it } from 'vitest';
import { Collection } from '../game/collection';
import { displayIncome, economyFromJSON, newEconomy, placeFurniture, showCard } from '../game/economy';
import { mulberry32 } from '../game/rng';
import {
  DOOR,
  QUEUE,
  SIZES,
  attraction,
  canPlace,
  LEVELS,
  buildProgress,
  defaultGrid,
  expand,
  expandBlock,
  finishBuild,
  newCells,
  rushBuild,
  rushCost,
  startExpand,
  expandCost,
  findSpot,
  footprint,
  itemCost,
  layoutOf,
  mapFromGrid,
  migrateClassic,
  moveItem,
  placeItem,
  removeItem,
  showCardOn,
  validateGrid,
} from './layout';
import { ShopSim } from './sim';

const rich = () => {
  const s = newEconomy(0);
  s.coins = 1e9;
  return s;
};

describe('plan de la boutique', () => {
  it('le plan par défaut est valide : chaque meuble se repose à sa place', () => {
    const g = defaultGrid();
    const items = g.items;
    g.items = [];
    for (const it of items) {
      expect(canPlace(g, it)).toEqual({ ok: true });
      g.items.push(it);
    }
  });

  it('refuse : hors de la boutique, sur la file, sur la porte, sur un autre meuble', () => {
    const g = defaultGrid();
    expect(canPlace(g, { kind: 'plante', x: 8, z: 0, rot: 0 }).ok).toBe(false);
    expect(canPlace(g, { kind: 'plante', x: QUEUE[2].x, z: QUEUE[2].z, rot: 0 }).ok).toBe(false);
    expect(canPlace(g, { kind: 'plante', x: DOOR.x, z: DOOR.z, rot: 0 }).ok).toBe(false);
    expect(canPlace(g, { kind: 'plante', x: 1, z: 0, rot: 0 }).ok).toBe(false);
    expect(canPlace(g, { kind: 'plante', x: 7, z: 9, rot: 0 })).toEqual({ ok: true });
  });

  it('l’étagère murale va contre un mur du fond seulement', () => {
    const g = defaultGrid();
    expect(canPlace(g, { kind: 'shelf', x: 4, z: 0, rot: 0 }).ok).toBe(true);
    expect(canPlace(g, { kind: 'shelf', x: 4, z: 4, rot: 0 })).toEqual({ ok: false, why: 'Contre un mur du fond seulement' });
  });

  it('refuse ce qui enfermerait un meuble ou couperait la caisse', () => {
    // Le rayon du fond (cases 1–2, ligne 0) : deux plantes devant lui passent, la troisième l'enfermerait
    const s = Object.assign(rich(), { grid: defaultGrid() });
    expect(placeItem(s, 'plante', 1, 1, 0).ok).toBe(true);
    expect(placeItem(s, 'plante', 2, 1, 0).ok).toBe(true);
    expect(placeItem(s, 'plante', 3, 0, 0)).toEqual({ ok: false, why: 'Un meuble ne serait plus accessible' });
    // Des plantes tout autour de l'entrée : la dernière enfermerait la porte, plus personne n'irait à la caisse
    const g = defaultGrid();
    for (const [x, z] of [[1, 5], [1, 7], [2, 6], [0, 5]]) g.items.push({ id: `p${x}${z}`, kind: 'plante', x, z, rot: 0, cards: [], paid: 0 });
    expect(canPlace(g, { kind: 'plante', x: 0, z: 7, rot: 0 })).toEqual({ ok: false, why: 'Ça bloquerait le chemin de la caisse' });
  });

  it('poser coûte, déplacer est gratuit, retirer rembourse la moitié', () => {
    const s = rich();
    const g = layoutOf(s);
    expect(itemCost(g, 'rayon')).toBe(20000); // le 5e rayon
    const before = s.coins;
    const r = placeItem(s, 'cabinet', 6, 8, 0);
    expect(r.ok).toBe(true);
    expect(before - s.coins).toBe(itemCost({ ...g, items: [] }, 'cabinet'));
    const id = r.item!.id;
    expect(moveItem(s, id, 6, 9, 0).ok).toBe(true);
    expect(s.coins).toBe(before - r.item!.paid);
    const back = removeItem(s, id);
    expect(back.refund).toBe(Math.round(r.item!.paid / 2));
  });

  it('les rayons coûtent de plus en plus, et il en faut toujours un', () => {
    const s = rich();
    const g = layoutOf(s);
    const p1 = itemCost(g, 'rayon');
    const spot = findSpot(g, 'rayon')!;
    placeItem(s, 'rayon', spot.x, spot.z, spot.rot);
    expect(itemCost(g, 'rayon')).toBeGreaterThan(p1);
    for (const it of g.items.filter((i) => i.kind === 'rayon').slice(1)) removeItem(s, it.id);
    const last = g.items.find((i) => i.kind === 'rayon')!;
    expect(removeItem(s, last.id)).toEqual({ ok: false, why: 'Garde au moins un rayon pour vendre' });
  });

  it('5 plantes au plus', () => {
    const s = rich();
    for (let i = 0; i < 5; i++) {
      const p = findSpot(layoutOf(s), 'plante')!;
      expect(placeItem(s, 'plante', p.x, p.z, 0).ok).toBe(true);
    }
    expect(Number.isFinite(itemCost(layoutOf(s), 'plante'))).toBe(false);
  });

  it('agrandir : vers l’avant, par crans, jusqu’à 14 × 16', () => {
    const s = rich();
    for (let i = 1; i < SIZES.length; i++) {
      expect(expand(s)).toBe(true);
      expect([s.grid!.w, s.grid!.d]).toEqual(SIZES[i]);
    }
    expect(expandCost(s.grid!)).toBe(Infinity);
    expect(expand(s)).toBe(false);
  });

  it('plus de rayons et des plantes attirent plus de monde', () => {
    const g = defaultGrid();
    expect(attraction(g)).toBeCloseTo(1, 5);
    g.items.push({ id: 'x', kind: 'rayon', x: 6, z: 8, rot: 0, cards: [], paid: 0 });
    g.items.push({ id: 'y', kind: 'plante', x: 7, z: 9, rot: 0, cards: [], paid: 0 });
    expect(attraction(g)).toBeCloseTo(1.11, 5);
  });

  it('cartes exposées : une carte à un seul endroit, et le revenu compte en mode gestion', () => {
    const s = rich();
    s.mode = 'tycoon';
    const c = new Collection(60);
    c.add([60, 59]);
    const vit = layoutOf(s).items.find((i) => i.kind === 'cabinet')!;
    expect(showCardOn(s, c, vit.id, 0, 60)).toBe(true);
    expect(showCardOn(s, c, vit.id, 1, 60)).toBe(false); // déjà exposée
    expect(showCardOn(s, c, vit.id, 1, 1)).toBe(false); // pas possédée
    expect(displayIncome(s)).toBeGreaterThan(0);
    s.mode = 'classic';
    expect(displayIncome(s)).toBe(0);
  });

  it('reprise de la boutique classique : ses meubles et ses cartes sont reposés sur la grille', () => {
    const s = rich();
    const c = new Collection(60);
    c.add([60]);
    expect(placeFurniture(s, 'f1', 'stand')).toBe(true);
    expect(showCard(s, c, 'f1', 0, 60)).toBe(true);
    migrateClassic(s);
    const stand = s.grid!.items.find((i) => i.kind === 'stand')!;
    expect(stand.cards).toEqual([60]);
    expect(canPlace({ ...s.grid!, items: s.grid!.items.filter((i) => i !== stand) }, stand).ok).toBe(true);
  });

  it('sauvegarde : le plan revient, un meuble devenu invalide est remboursé', () => {
    const s = rich();
    placeItem(s, 'plante', 7, 9, 0);
    const data = JSON.parse(JSON.stringify(s));
    data.grid.items.push({ id: 'g99', kind: 'plante', x: QUEUE[0].x, z: QUEUE[0].z, rot: 0, cards: [], paid: 8000 });
    const back = economyFromJSON(data, 1000);
    const coins = back.coins;
    validateGrid(back);
    expect(back.grid!.items.some((i) => i.id === 'g99')).toBe(false);
    expect(back.coins).toBe(coins + 8000);
    expect(back.grid!.items.length).toBe(s.grid!.items.length);
  });

  it('les clients circulent dans un plan modifié en route, sans traverser les meubles', () => {
    const s = rich();
    const sim = new ShopSim(mapFromGrid(layoutOf(s)), mulberry32(4));
    let pays = 0;
    for (let t = 0; t < 900; t += 0.05) {
      if (Math.abs(t - 200) < 0.01) {
        const p = findSpot(layoutOf(s), 'cabinet')!;
        placeItem(s, 'cabinet', p.x, p.z, p.rot);
        expand(s);
        sim.setMap(mapFromGrid(layoutOf(s)));
      }
      if (Math.abs(t - 500) < 0.01) {
        const rayon = layoutOf(s).items.find((i) => i.kind === 'rayon')!;
        removeItem(s, rayon.id);
        sim.setMap(mapFromGrid(layoutOf(s)));
      }
      sim.step(0.05);
      for (const e of sim.events) if (e.t === 'pay') pays++;
      sim.events.length = 0;
      for (const c of sim.customers) {
        if (c.x < 0) continue;
        expect(sim.grid.isFree(Math.floor(c.x), Math.floor(c.z))).toBe(true);
        expect(c.age).toBeLessThan(150);
      }
    }
    expect(pays).toBeGreaterThan(100);
    expect(footprint({ kind: 'cabinet', x: 1, z: 1, rot: 1 })).toEqual([
      { x: 1, z: 1 },
      { x: 1, z: 2 },
    ]);
  });

  it('les travaux d’agrandissement : rang demandé, durée en temps réel, finir plus tôt', () => {
    const s = rich();
    const t0 = 1_000_000;
    // Niveau 1 : pas de rang demandé, 30 s de travaux ; la boutique garde sa taille pendant ce temps
    expect(startExpand(s, t0)).toEqual({ ok: true });
    expect(s.coins).toBe(1e9 - 50000);
    expect([s.grid!.w, s.grid!.d]).toEqual([8, 10]);
    expect(expandBlock(s)).toBe('Travaux déjà en cours');
    expect(buildProgress(s.grid!, t0 + 15000)).toBeCloseTo(0.5, 5);
    expect(finishBuild(s, t0 + 29000)).toBe(false);
    expect(finishBuild(s, t0 + 30000)).toBe(true);
    expect([s.grid!.w, s.grid!.d]).toEqual([LEVELS[1].w, LEVELS[1].d]);
    expect(s.grid!.build).toBeUndefined();
    // Niveau 2 : il faut le rang 1
    expect(expandBlock(s)).toMatch(/Rang .* requis/);
    expect(startExpand(s, t0).ok).toBe(false);
    s.prestige = { xp: 120, level: 1, seen: 1 };
    expect(startExpand(s, t0)).toEqual({ ok: true });
    // Finir tout de suite : 30 % du prix pour ce qu'il reste (ici la moitié)
    const half = t0 + LEVELS[2].mins * 30000;
    expect(rushCost(s.grid!, half)).toBe(16500);
    const before = s.coins;
    expect(rushBuild(s, half)).toBe(true);
    expect(s.coins).toBe(before - 16500);
    expect([s.grid!.w, s.grid!.d]).toEqual([10, 12]);
    // Les cases gagnées : deux colonnes à droite
    expect(newCells({ w: 8, d: 12 }, { w: 10, d: 12 })).toHaveLength(24);
  });

  it('chaque agrandissement fait venir un peu plus de monde, et les travaux survivent à la sauvegarde', () => {
    const s = rich();
    const a0 = attraction(layoutOf(s));
    expand(s);
    expect(attraction(layoutOf(s))).toBeCloseTo(a0 + 0.05, 5);
    s.prestige = { xp: 120, level: 1, seen: 1 };
    expect(startExpand(s, 1000).ok).toBe(true);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 2000);
    expect(back.grid!.build).toEqual({ to: 2, start: 1000, end: 1000 + 120000 });
    expect(finishBuild(back, 1000 + 120000)).toBe(true);
    expect([back.grid!.w, back.grid!.d]).toEqual([10, 12]);
  });
});
