import { describe, expect, it } from 'vitest';
import { economyFromJSON, newEconomy } from '../game/economy';
import { claimMission, claimable, missionsOf, noteMission, noteRep, rewardOf } from './missions';
import { rayons, salesOf } from './sales';

const DAY = new Date(2026, 10, 29, 10).getTime();
const NEXT = new Date(2026, 10, 30, 9).getTime();

describe('missions du jour', () => {
  it('trois missions, « vendre » toujours, les mêmes toute la journée, d’autres le lendemain', () => {
    const s = newEconomy(0);
    const a = missionsOf(s, DAY);
    expect(a).toHaveLength(3);
    expect(a[0].kind).toBe('sell');
    expect(new Set(a.map((m) => m.kind)).size).toBe(3);
    expect(missionsOf(s, DAY + 3600_000)).toBe(a);
    const days = new Set<string>();
    for (let d = 0; d < 10; d++) days.add(missionsOf(s, NEXT + d * 86400_000).map((m) => m.kind).join());
    expect(days.size).toBeGreaterThan(1);
  });

  it('pas de mission de coffrets si aucun rayon n’en vend', () => {
    for (let d = 0; d < 30; d++) {
      const s = newEconomy(0);
      expect(missionsOf(s, DAY + d * 86400_000).some((m) => m.kind === 'coffret' || m.kind === 'etuis')).toBe(false);
    }
  });

  it('progresse, s’accomplit une fois, se récupère une fois', () => {
    const s = newEconomy(0);
    const m = missionsOf(s, DAY)[0];
    expect(noteMission(s, DAY, 'sell', m.goal - 1)).toEqual([]);
    expect(claimMission(s, 0, DAY, 0)).toBeNull();
    expect(noteMission(s, DAY, 'sell', 5)).toEqual([m]);
    expect(m.progress).toBe(m.goal);
    expect(claimable(s, DAY)).toBe(1);
    const coins = s.coins;
    const r = claimMission(s, 0, DAY, 0)!;
    expect(r.coins).toBe(rewardOf(s, 0, m).coins);
    expect(s.coins).toBe(coins + r.coins);
    expect(claimMission(s, 0, DAY, 0)).toBeNull();
    expect(claimable(s, DAY)).toBe(0);
  });

  it('réputation : un palier atteint reste acquis', () => {
    const s = newEconomy(0);
    salesOf(s);
    s.missions = { day: '', list: [] };
    missionsOf(s, DAY);
    s.missions!.list[1] = { kind: 'rep', goal: 42, progress: 0, claimed: false };
    salesOf(s).rep = 4.25;
    expect(noteRep(s, DAY)).toHaveLength(1);
    salesOf(s).rep = 3;
    noteRep(s, DAY);
    expect(s.missions!.list[1].progress).toBe(42);
  });

  it('la sauvegarde garde les missions', () => {
    const s = newEconomy(0);
    rayons(s)[0].product = 'coffret';
    missionsOf(s, DAY);
    noteMission(s, DAY, 'sell', 3);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), DAY);
    expect(back.missions).toEqual(s.missions);
  });
});
