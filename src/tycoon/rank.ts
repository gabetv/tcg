// Rang de la boutique : un objectif sur des semaines. On gagne des points de prestige en vendant,
// en rendant les clients heureux et en finissant ses missions ; chaque rang donne une récompense,
// un bonus permanent et un nouveau décor. Pur et testé.
import type { EconomyState } from '../game/economy';

export interface RankDef {
  name: string;
  icon: string;
  /** Prestige total pour atteindre ce rang */
  xp: number;
  /** Récompense à l'arrivée */
  reward: { premium: number; coins: number };
  /** Ce que débloque ce rang (texte) */
  unlock: string;
}

export const RANKS: RankDef[] = [
  { name: 'Petite échoppe', icon: '🏠', xp: 0, reward: { premium: 0, coins: 0 }, unlock: '' },
  { name: 'Boutique de quartier', icon: '🏪', xp: 120, reward: { premium: 1, coins: 20000 }, unlock: 'papier peint Citron, bundles 📦' },
  { name: 'Boutique réputée', icon: '⭐', xp: 450, reward: { premium: 1, coins: 60000 }, unlock: 'sol Marbre, peluches 🧸' },
  { name: 'Repaire des joueurs', icon: '🎮', xp: 1200, reward: { premium: 2, coins: 150000 }, unlock: 'papier peint Or royal' },
  { name: 'Temple des collectionneurs', icon: '🏛️', xp: 3000, reward: { premium: 2, coins: 400000 }, unlock: 'sol Damier menthe' },
  { name: 'Légende de la ville', icon: '👑', xp: 7000, reward: { premium: 3, coins: 1000000 }, unlock: 'papier peint Ciel étoilé' },
];

/** Prestige gagné par action. Les ventes faites pendant ton absence comptent pour un quart. */
export const XP = { sale: 1, happy: 2, mission: 15, awayShare: 0.25 };

/** Bonus par rang : plus de clients, et ils acceptent de payer un peu plus. */
export const RANK_BONUS = { crowd: 0.06, price: 0.03 };

export function prestigeOf(s: EconomyState) {
  if (!s.prestige) s.prestige = { xp: 0, level: 0, seen: 0 };
  return s.prestige;
}

export const rankOf = (s: EconomyState) => RANKS[prestigeOf(s).level];

/** Avancée vers le rang suivant (0..1), et ce qu'il manque. 1 au rang maximum. */
export function rankProgress(s: EconomyState) {
  const p = prestigeOf(s);
  const next = RANKS[p.level + 1];
  if (!next) return { k: 1, left: 0, next: null };
  const from = RANKS[p.level].xp;
  return { k: Math.min(1, (p.xp - from) / (next.xp - from)), left: Math.max(0, Math.ceil(next.xp - p.xp)), next };
}

/**
 * Ajoute du prestige. Renvoie les rangs atteints (souvent aucun) ; leurs récompenses sont déjà versées.
 */
export function addPrestige(s: EconomyState, n: number): RankDef[] {
  const p = prestigeOf(s);
  p.xp += Math.max(0, n);
  const reached: RankDef[] = [];
  while (RANKS[p.level + 1] && p.xp >= RANKS[p.level + 1].xp) {
    p.level++;
    const r = RANKS[p.level];
    s.packs.premium += r.reward.premium;
    s.coins += r.reward.coins;
    reached.push(r);
  }
  return reached;
}

export const rankCrowd = (s: EconomyState) => 1 + RANK_BONUS.crowd * prestigeOf(s).level;
export const rankPrice = (s: EconomyState) => 1 + RANK_BONUS.price * prestigeOf(s).level;

/** Un décor réservé à un rang est-il débloqué ? */
export const themeUnlocked = (s: EconomyState, rank?: number) => !rank || prestigeOf(s).level >= rank;
