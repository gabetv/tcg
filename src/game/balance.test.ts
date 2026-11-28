import { describe, expect, it } from 'vitest';
import { PROFILES, simulatePlayer, type DayStats } from './sim';

// Cibles d'équilibrage (voir PLAN-V2.md) — moyenne sur plusieurs graines pour lisser le hasard
const SEEDS = [1, 2, 3, 4, 5];
const avg = (runs: DayStats[][], day: number, f: (d: DayStats) => number) => runs.reduce((s, r) => s + f(r[day - 1]), 0) / runs.length;

describe('équilibrage sur 14 jours', () => {
  const runs = Object.fromEntries(PROFILES.map((p) => [p.name, SEEDS.map((sd) => simulatePlayer(p, 14, sd))]));

  it('assidu : un jour 1 généreux sans tout donner, collection complète en une semaine', () => {
    const r = runs.assidu;
    expect(avg(r, 1, (d) => d.packsOpened)).toBeGreaterThanOrEqual(8);
    expect(avg(r, 1, (d) => d.owned)).toBeLessThan(45);
    expect(avg(r, 3, (d) => d.owned)).toBeLessThan(59); // pas fini en 3 jours
    expect(avg(r, 7, (d) => d.owned)).toBeGreaterThanOrEqual(55);
  });

  it('assidu : l’arène progresse sans être finie en deux semaines', () => {
    const r = runs.assidu;
    expect(avg(r, 1, (d) => d.stage)).toBeGreaterThanOrEqual(3);
    expect(avg(r, 7, (d) => d.stage)).toBeGreaterThanOrEqual(12);
    expect(avg(r, 14, (d) => d.stage)).toBeLessThan(30);
  });

  it('occasionnel : progresse chaque jour, 2/3 de la collection en une semaine', () => {
    const r = runs.occasionnel;
    for (let d = 2; d <= 7; d++) expect(avg(r, d, (x) => x.owned)).toBeGreaterThan(avg(r, d - 1, (x) => x.owned));
    expect(avg(r, 7, (d) => d.owned)).toBeGreaterThanOrEqual(40);
    expect(avg(r, 14, (d) => d.owned)).toBeGreaterThanOrEqual(50);
  });

  it('presque jamais une session « vide » (rien à acheter ni ouvrir)', () => {
    for (const p of PROFILES) {
      const total = p.sessionsPerDay * 14;
      expect(avg(runs[p.name], 14, (d) => d.emptySessions)).toBeLessThanOrEqual(total * 0.15);
    }
  });
});
