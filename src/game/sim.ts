// Simulation de joueurs pour l'équilibrage : on rejoue des jours de jeu avec les vraies règles
// (économie, tirages, combats) et on mesure la progression.
import { SET_SIZE } from '../config';
import { ARENA_STAGES, arenaReward, makeFighter, opponent, simulate, statsOf } from './battle';
import { CATALOG, cardByNum } from './catalog';
import { Collection } from './collection';
import {
  ECO,
  accrue,
  boosterPrice,
  boxPrice,
  buyBooster,
  buyBox,
  buyUpgrade,
  collect,
  incomePerSecond,
  newEconomy,
  registerCapSeconds,
  sellValue,
  takePack,
  upgradeCost,
  useTicket,
  FURNITURE,
  SPOTS,
  cardDisplayIncome,
  isShown,
  placeFurniture,
  showCard,
  type FurnitureKind,
  type UpgradeId,
} from './economy';
import { drawPack } from './packs';
import { accrueSales, fillAll, salesOf } from '../tycoon/sales';
import { mulberry32 } from './rng';

export interface Profile {
  name: string;
  sessionsPerDay: number;
  firstHour: number;
  lastHour: number;
  sessionMinutes: number;
  fightsPerSession: number;
  /** Aménage la boutique et expose ses meilleures cartes. */
  decorates?: boolean;
}

export const PROFILES: Profile[] = [
  { name: 'assidu', sessionsPerDay: 6, firstHour: 8, lastHour: 23, sessionMinutes: 10, fightsPerSession: 6, decorates: true },
  { name: 'occasionnel', sessionsPerDay: 2, firstHour: 8, lastHour: 20, sessionMinutes: 8, fightsPerSession: 4 },
];

export interface DayStats {
  day: number;
  owned: number;
  legendaries: number;
  stage: number;
  packsOpened: number;
  earned: { register: number; arena: number; sales: number };
  upgrades: Record<UpgradeId, number>;
  income: number;
  /** Sessions où le joueur n'a rien pu acheter ni ouvrir. */
  emptySessions: number;
}

const HOUR = 3600 * 1000;
const UPGRADE_ORDER: UpgradeId[] = ['counter', 'vault', 'showcase', 'supplier'];

/** mode 'ventes' = boutique de gestion V3 : les ventes remplacent la caisse, on réassortit à chaque passage. */
export function simulatePlayer(p: Profile, days: number, seed: number, mode: 'caisse' | 'ventes' = 'caisse'): DayStats[] {
  const rng = mulberry32(seed);
  const t0 = 0;
  const s = newEconomy(t0);
  const c = new Collection(SET_SIZE);
  const out: DayStats[] = [];
  let packsOpened = 0;
  const earned = { register: 0, arena: 0, sales: 0 };
  let emptySessions = 0;

  const bestTeam = () =>
    c
      .nums()
      .map((n) => ({ n, p: statsOf(cardByNum(n), c.count(n)) }))
      .sort((a, b) => b.p.hp * b.p.atk - a.p.hp * a.p.atk)
      .slice(0, 3)
      .map((x, i) => makeFighter(cardByNum(x.n), c.count(x.n), 0, i));

  for (let day = 0; day < days; day++) {
    for (let k = 0; k < p.sessionsPerDay; k++) {
      const hour = p.sessionsPerDay === 1 ? p.firstHour : p.firstHour + ((p.lastHour - p.firstHour) * k) / (p.sessionsPerDay - 1);
      let now = t0 + day * 24 * HOUR + hour * HOUR;
      const earn = () => {
        if (mode === 'ventes') {
          const before = s.coins;
          accrueSales(s, c.owned, now);
          earned.register += s.coins - before;
        } else {
          accrue(s, c.owned, now);
          earned.register += collect(s);
        }
      };
      earn();
      let acted = false;
      // Ventes : le réassort passe avant tout (sans stock, plus de revenu)
      if (mode === 'ventes') {
        salesOf(s);
        const before = s.coins;
        if (fillAll(s, c.owned) > 0) acted = true;
        earned.register -= before - s.coins;
      }

      // Améliorations : le comptoir dès qu'il est rentabilisé en moins de 2 jours, le coffre si on
      // s'absente plus longtemps que la caisse ne tient, les autres avec au plus 35 % de ses pièces
      const gap = (24 / p.sessionsPerDay) * 3600;
      for (let n = 0; n < 50; n++) {
        const gainPerDay = ECO.incomePerLevel * (1 + c.owned * ECO.collectionBonus * (1 + 0.5 * s.upgrades.showcase)) * Math.min(86400, (registerCapSeconds(s) * 86400) / gap);
        if (upgradeCost(s, 'counter') / gainPerDay < 2 && buyUpgrade(s, 'counter')) acted = true;
        else break;
      }
      if (gap > registerCapSeconds(s) && upgradeCost(s, 'vault') <= s.coins * 0.5 && buyUpgrade(s, 'vault')) acted = true;
      for (const id of UPGRADE_ORDER.slice(2)) {
        for (let n = 0; n < 50 && upgradeCost(s, id) <= s.coins * 0.35 && buyUpgrade(s, id); n++) acted = true;
      }
      // Aménagement : un meuble quand on a deux fois son prix, puis on expose les meilleures cartes
      if (p.decorates) {
        for (const kind of ['stand', 'cabinet', 'shelf'] as FurnitureKind[]) {
          const spot = SPOTS.find((x) => x.place === FURNITURE[kind].place && !s.shop.pieces[x.id]);
          if (spot && c.owned >= 30 && s.coins >= FURNITURE[kind].cost && placeFurniture(s, spot.id, kind)) acted = true;
        }
        const slots = Object.entries(s.shop.pieces)
          .flatMap(([spot, kind]) => Array.from({ length: FURNITURE[kind].slots }, (_, i) => ({ spot, i, kind })))
          .filter((x) => s.shop.shown[`${x.spot}:${x.i}`] === undefined)
          .sort((a, b) => FURNITURE[b.kind].mult - FURNITURE[a.kind].mult);
        for (const slot of slots) {
          const best = c
            .nums()
            .filter((n) => !isShown(s, n))
            .sort((a, b) => cardDisplayIncome(b, slot.kind) - cardDisplayIncome(a, slot.kind))[0];
          if (best !== undefined) showCard(s, c, slot.spot, slot.i, best);
        }
      }
      // Achats : boîte si on a de la marge, sinon boosters à l'unité
      // (garde-fou : 60 achats max par session, pour que la simulation reste rapide si l'économie déborde)
      let buys = 0;
      while (buys < 60 && s.coins >= boxPrice(s) * 1.1 && buyBox(s)) (acted = true), buys++;
      while (buys < 60 && s.coins >= boosterPrice(s) && buyBooster(s)) (acted = true), buys++;
      // Ouvertures
      while (s.packs.premium + s.packs.standard > 0) {
        const premium = s.packs.premium > 0;
        takePack(s, premium);
        c.add(drawPack(rng, CATALOG, undefined, premium).map((d) => d.num));
        packsOpened++;
        acted = true;
      }
      // Revente : on garde jusqu'à 6 exemplaires des 3 cartes de l'équipe (ils la renforcent)
      const keep = new Set(bestTeam().map((f) => f.num));
      for (const n of c.nums()) {
        const extra = c.count(n) - (keep.has(n) ? 6 : 1);
        if (extra > 0) {
          c.remove(n, extra);
          const v = extra * sellValue(n);
          s.coins += v;
          earned.sales += v;
        }
      }

      // Arène : on enchaîne tant qu'on gagne (2 défaites = on arrête)
      let losses = 0;
      for (let f = 0; f < p.fightsPerSession && losses < 2 && c.owned > 0 && useTicket(s); f++) {
        const stage = Math.min(s.arena.cleared, ARENA_STAGES - 1);
        const first = s.arena.cleared < ARENA_STAGES && stage === s.arena.cleared;
        const r = simulate(bestTeam(), opponent(stage), Math.floor(rng() * 1e9));
        if (r.winner === 0) {
          const rw = arenaReward(stage, first);
          s.coins += rw.coins;
          s.packs.standard += rw.boosters;
          earned.arena += rw.coins;
          if (first) s.arena.cleared++;
        } else losses++;
      }

      now += p.sessionMinutes * 60 * 1000;
      earn();
      if (!acted) emptySessions++;
    }
    out.push({
      day: day + 1,
      owned: c.owned,
      legendaries: c.nums().filter((n) => cardByNum(n).rarity === 4).length,
      stage: s.arena.cleared,
      packsOpened,
      earned: { ...earned },
      upgrades: { ...s.upgrades },
      income: incomePerSecond(s, c.owned),
      emptySessions,
    });
  }
  return out;
}

/** Tableau lisible pour la console. */
export function report(p: Profile, days: DayStats[]) {
  const rows = days.map(
    (d) =>
      `J${String(d.day).padStart(2)} | cartes ${String(d.owned).padStart(2)}/60 | lég. ${d.legendaries} | arène ${String(d.stage).padStart(2)} | boosters ${String(d.packsOpened).padStart(4)} | caisse ${String(Math.round(d.earned.register)).padStart(8)} | arène ${String(d.earned.arena).padStart(7)} | ventes ${String(d.earned.sales).padStart(7)} | comptoir ${d.upgrades.counter} | ${d.income.toFixed(1)}/s | vides ${d.emptySessions}`,
  );
  return [`— ${p.name} (${p.sessionsPerDay} sessions/jour) —`, ...rows].join('\n');
}
