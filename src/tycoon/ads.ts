// Campagnes de pub : on paie, et pendant un temps plus de clients viennent (aussi pendant ton absence).
// Une seule campagne à la fois ; les plus fortes demandent un rang de la boutique. Pur et testé.
import type { EconomyState } from '../game/economy';

export type AdId = 'affiches' | 'radio' | 'tele';

export interface AdDef {
  label: string;
  icon: string;
  /** × clients pendant la campagne */
  mult: number;
  /** Durée (minutes, temps réel) */
  mins: number;
  /** Prix : minutes de revenu, au moins `floor` pièces */
  costMins: number;
  floor: number;
  /** Rang de la boutique demandé */
  rank: number;
}

export const ADS: Record<AdId, AdDef> = {
  affiches: { label: 'Affiches en ville', icon: '🪧', mult: 1.3, mins: 20, costMins: 8, floor: 2000, rank: 0 },
  radio: { label: 'Spot à la radio', icon: '📻', mult: 1.6, mins: 30, costMins: 20, floor: 8000, rank: 1 },
  tele: { label: 'Pub à la télé', icon: '📺', mult: 2, mins: 45, costMins: 45, floor: 30000, rank: 3 },
};
export const AD_IDS = Object.keys(ADS) as AdId[];

export const adCost = (id: AdId, incomePerSecond: number) => Math.max(ADS[id].floor, Math.round(incomePerSecond * 60 * ADS[id].costMins));

/** La campagne en cours (ou null). */
export const activeAd = (s: EconomyState, now: number) => (s.ad && now < s.ad.until ? s.ad : null);

/** × clients en ce moment. */
export const adMult = (s: EconomyState, now: number) => activeAd(s, now)?.mult ?? 1;

/** Pourquoi on ne peut pas lancer cette campagne (null : on peut). */
export function adBlock(s: EconomyState, id: AdId, now: number, incomePerSecond: number): string | null {
  if (activeAd(s, now)) return 'Une campagne est déjà en cours';
  if ((s.prestige?.level ?? 0) < ADS[id].rank) return 'Rang de la boutique trop bas';
  if (s.coins < adCost(id, incomePerSecond)) return 'Pas assez de pièces';
  return null;
}

export function startAd(s: EconomyState, id: AdId, now: number, incomePerSecond: number): boolean {
  if (adBlock(s, id, now, incomePerSecond)) return false;
  s.coins -= adCost(id, incomePerSecond);
  s.ad = { id, mult: ADS[id].mult, until: now + ADS[id].mins * 60_000 };
  return true;
}

/** × clients moyen sur une période (pour les ventes pendant l'absence). */
export function adBoostOver(s: EconomyState, from: number, to: number) {
  if (!s.ad || to <= from) return 1;
  const covered = Math.max(0, Math.min(to, s.ad.until) - from);
  return 1 + (s.ad.mult - 1) * (covered / (to - from));
}
