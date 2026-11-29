import { describe, expect, it } from 'vitest';
import { economyFromJSON, newEconomy } from '../game/economy';
import { RANKS, addPrestige, prestigeOf, rankCrowd, rankPrice, rankProgress, themeUnlocked } from './rank';

describe('rang de la boutique', () => {
  it('le prestige fait monter de rang et verse les cadeaux', () => {
    const s = newEconomy(0);
    const coins = s.coins;
    expect(addPrestige(s, RANKS[1].xp - 1)).toEqual([]);
    expect(rankProgress(s).left).toBe(1);
    const got = addPrestige(s, 1);
    expect(got.map((r) => r.name)).toEqual([RANKS[1].name]);
    expect(s.packs.premium).toBe(RANKS[1].reward.premium);
    expect(s.coins).toBe(coins + RANKS[1].reward.coins);
    expect(rankCrowd(s)).toBeCloseTo(1.06);
    expect(rankPrice(s)).toBeCloseTo(1.03);
  });

  it('plusieurs rangs d’un coup, puis le maximum', () => {
    const s = newEconomy(0);
    expect(addPrestige(s, RANKS[3].xp)).toHaveLength(3);
    addPrestige(s, 1e9);
    expect(prestigeOf(s).level).toBe(RANKS.length - 1);
    expect(rankProgress(s)).toMatchObject({ k: 1, next: null });
  });

  it('les décors réservés s’ouvrent au bon rang ; le rang survit à la sauvegarde', () => {
    const s = newEconomy(0);
    expect(themeUnlocked(s, undefined)).toBe(true);
    expect(themeUnlocked(s, 2)).toBe(false);
    addPrestige(s, RANKS[2].xp);
    expect(themeUnlocked(s, 2)).toBe(true);
    const back = economyFromJSON(JSON.parse(JSON.stringify(s)), 0);
    expect(back.prestige).toEqual({ xp: RANKS[2].xp, level: 2, seen: 0 });
  });
});
