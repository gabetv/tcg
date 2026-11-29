// Cadeau du jour : un cadeau par jour (jour du calendrier, heure locale), de plus en plus beau sur une
// série de 7 jours ; un jour manqué, la série repart à 1. Pur et testé.
import type { EconomyState } from '../game/economy';

export interface DailyGift {
  /** Minutes de revenu offertes (pièces), au moins `floor` */
  coinMins: number;
  floor: number;
  boosters: number;
  premium: number;
}

export const DAILY: DailyGift[] = [
  { coinMins: 10, floor: 500, boosters: 0, premium: 0 },
  { coinMins: 0, floor: 0, boosters: 1, premium: 0 },
  { coinMins: 20, floor: 1000, boosters: 0, premium: 0 },
  { coinMins: 0, floor: 0, boosters: 2, premium: 0 },
  { coinMins: 40, floor: 2000, boosters: 0, premium: 0 },
  { coinMins: 0, floor: 0, boosters: 3, premium: 0 },
  { coinMins: 60, floor: 5000, boosters: 0, premium: 1 },
];

/** Le jour du calendrier (heure locale), ex. « 2026-11-29 ». */
export function dayKey(t: number) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** La veille (heure locale ; midi pour éviter les changements d'heure). */
function yesterdayKey(t: number) {
  const d = new Date(t);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12).getTime());
}

export const dailyReady = (s: EconomyState, now: number) => s.daily?.last !== dayKey(now);

/** Le jour de la série qu'on ouvrirait maintenant (1 à 7). */
export function dailyDay(s: EconomyState, now: number) {
  const d = s.daily;
  if (!d || d.last !== yesterdayKey(now)) return dailyReady(s, now) ? 1 : (d?.streak ?? 1);
  return (d.streak % DAILY.length) + 1;
}

/** Ce que donne le cadeau du jour `day` (pièces calculées sur le revenu du moment). */
export function giftOf(day: number, incomePerSecond: number) {
  const g = DAILY[day - 1];
  return { coins: g.coinMins ? Math.max(g.floor, Math.round(incomePerSecond * 60 * g.coinMins)) : 0, boosters: g.boosters, premium: g.premium };
}

/** Ouvre le cadeau du jour. Renvoie le jour de la série et ce qu'il contenait, ou null (déjà ouvert). */
export function claimDaily(s: EconomyState, now: number, incomePerSecond: number) {
  if (!dailyReady(s, now)) return null;
  const day = dailyDay(s, now);
  const gift = giftOf(day, incomePerSecond);
  s.coins += gift.coins;
  s.packs.standard += gift.boosters;
  s.packs.premium += gift.premium;
  s.daily = { last: dayKey(now), streak: day };
  return { day, gift };
}
