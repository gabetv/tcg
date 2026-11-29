// Missions du jour : trois objectifs tirés chaque jour (les mêmes toute la journée), une récompense
// à récupérer pour chacun. Elles donnent un but et font essayer les actions de la boutique.
// Pur et déterministe (la journée choisit les missions).
import { boosterPrice, incomePerSecond, type EconomyState, type MissionKind } from '../game/economy';
import { mulberry32 } from '../game/rng';
import { rayons, salesOf } from './sales';
import { dayKey } from './staff';

export interface MissionDef {
  icon: string;
  /** Texte de l'objectif (le nombre à atteindre est donné) */
  text: (goal: number) => string;
  goals: number[];
  /** Récompense : des pièces (minutes de revenu de la boutique) ou des boosters */
  reward: { minutes?: number; packs?: number };
}

export const MISSIONS: Record<MissionKind, MissionDef> = {
  sell: { icon: '🛍️', text: (g) => `Vendre ${g} articles`, goals: [40, 70, 110], reward: { minutes: 20 } },
  serve: { icon: '🤝', text: (g) => `Encaisser ${g} clients à la main (touche le comptoir)`, goals: [5, 8], reward: { minutes: 15 } },
  carton: { icon: '📦', text: (g) => `Ouvrir ${g} cartons toi-même`, goals: [3, 5], reward: { packs: 1 } },
  clean: { icon: '🧹', text: (g) => `Ramasser ${g} papiers`, goals: [3, 5], reward: { minutes: 12 } },
  happy: { icon: '😍', text: (g) => `Rendre ${g} clients ravis (5 étoiles)`, goals: [12, 20], reward: { minutes: 20 } },
  open: { icon: '🎴', text: (g) => `Ouvrir ${g} boosters`, goals: [3, 5], reward: { minutes: 15 } },
  coffret: { icon: '🎁', text: (g) => `Vendre ${g} coffrets`, goals: [4, 8], reward: { packs: 1 } },
  etuis: { icon: '🛡️', text: (g) => `Vendre ${g} protège-cartes`, goals: [12, 20], reward: { minutes: 15 } },
  rep: { icon: '⭐', text: (g) => `Atteindre ${(g / 10).toFixed(1).replace('.', ',')} étoiles de réputation`, goals: [42, 45], reward: { packs: 1 } },
};

export interface Mission {
  kind: MissionKind;
  goal: number;
  progress: number;
  claimed: boolean;
}

/** Graine d'une journée (« 2026-11-29 » → nombre). */
const seedOf = (day: string) => [...day].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

/** Les missions du jour (tirées au premier appel de la journée). */
export function missionsOf(s: EconomyState, now: number): Mission[] {
  const day = dayKey(now);
  if (s.missions?.day === day) return s.missions.list;
  const rng = mulberry32(seedOf(day));
  // Les missions d'un produit seulement si un rayon le vend
  const sold = new Set(rayons(s).map((r) => r.product ?? 'booster'));
  const pool = (Object.keys(MISSIONS) as MissionKind[]).filter((k) => (k !== 'coffret' || sold.has('coffret')) && (k !== 'etuis' || sold.has('etuis')));
  // « Vendre » est toujours là ; deux autres au hasard
  const list: Mission[] = [{ kind: 'sell', goal: pick(MISSIONS.sell.goals, rng), progress: 0, claimed: false }];
  const rest = pool.filter((k) => k !== 'sell');
  while (list.length < 3 && rest.length) {
    const k = rest.splice(Math.floor(rng() * rest.length), 1)[0];
    list.push({ kind: k, goal: pick(MISSIONS[k].goals, rng), progress: 0, claimed: false });
  }
  s.missions = { day, list };
  noteRep(s, now);
  return list;
}

const pick = (xs: number[], rng: () => number) => xs[Math.floor(rng() * xs.length)];

/** Une action compte pour les missions du jour. Renvoie les missions qui viennent d'être accomplies. */
export function noteMission(s: EconomyState, now: number, kind: MissionKind, n = 1): Mission[] {
  const done: Mission[] = [];
  for (const m of missionsOf(s, now)) {
    if (m.kind !== kind || m.progress >= m.goal) continue;
    m.progress = Math.min(m.goal, m.progress + n);
    if (m.progress >= m.goal) done.push(m);
  }
  return done;
}

/** La réputation est un palier (on garde le meilleur du jour). */
export function noteRep(s: EconomyState, now: number): Mission[] {
  const done: Mission[] = [];
  const r = Math.floor(salesOf(s).rep * 10 + 1e-6);
  for (const m of s.missions?.day === dayKey(now) ? s.missions.list : []) {
    if (m.kind !== 'rep' || m.progress >= m.goal) continue;
    m.progress = Math.max(m.progress, Math.min(m.goal, r));
    if (m.progress >= m.goal) done.push(m);
  }
  return done;
}

/** Ce que rapporte une mission (pièces calculées sur le revenu actuel, au moins le prix d'un booster). */
export function rewardOf(s: EconomyState, owned: number, m: Mission) {
  const r = MISSIONS[m.kind].reward;
  return r.packs ? { coins: 0, packs: r.packs } : { coins: Math.max(boosterPrice(s), Math.round(incomePerSecond(s, owned) * 60 * (r.minutes ?? 0))), packs: 0 };
}

/** Récupère la récompense d'une mission accomplie. */
export function claimMission(s: EconomyState, owned: number, now: number, i: number) {
  const m = missionsOf(s, now)[i];
  if (!m || m.claimed || m.progress < m.goal) return null;
  const r = rewardOf(s, owned, m);
  m.claimed = true;
  s.coins += r.coins;
  s.packs.standard += r.packs;
  return r;
}

/** Missions accomplies dont la récompense attend. */
export const claimable = (s: EconomyState, now: number) => missionsOf(s, now).filter((m) => !m.claimed && m.progress >= m.goal).length;
