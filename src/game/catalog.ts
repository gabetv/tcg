import { CREATURES, SET_SIZE } from '../config';
import creatures from './creatures.json';

export type ElementId = 'braise' | 'maree' | 'feuille';

export interface CardDef {
  num: number;
  name: string;
  rarity: number; // index dans RARITIES
  art: string | null; // null = illustration à venir
  text: string;
  element: ElementId;
}

/** Répartition des 60 cartes : [premier n°, dernier n°, rareté] */
export const RARITY_RANGES: [number, number, number][] = [
  [1, 30, 0], // 30 communes
  [31, 45, 1], // 15 peu communes
  [46, 54, 2], // 9 rares
  [55, 58, 3], // 4 épiques
  [59, 60, 4], // 2 légendaires
];

export function rarityOfNum(num: number): number {
  const r = RARITY_RANGES.find(([a, b]) => num >= a && num <= b);
  if (!r) throw new Error(`Numéro hors extension : ${num}`);
  return r[2];
}

interface CreatureData {
  num: number;
  name: string;
  element: string;
  text: string;
  subject?: string;
  art?: string;
}

// Illustrations d'origine (tests visuels de la phase 0)
const FIRST_ART: Record<number, string> = {
  1: CREATURES[0].art,
  2: CREATURES[1].art,
  3: CREATURES[2].art,
  4: CREATURES[3].art,
  60: CREATURES[4].art,
};

const DATA = new Map((creatures as CreatureData[]).map((c) => [c.num, c]));

export const CATALOG: CardDef[] = Array.from({ length: SET_SIZE }, (_, i) => {
  const num = i + 1;
  const d = DATA.get(num);
  return {
    num,
    rarity: rarityOfNum(num),
    name: d?.name ?? `Créature ${String(num).padStart(3, '0')}`,
    art: FIRST_ART[num] ?? d?.art ?? null,
    text: d?.text ?? 'Illustration à venir.',
    element: (d?.element as ElementId) ?? (['braise', 'maree', 'feuille'] as const)[num % 3],
  };
});

export const cardByNum = (num: number): CardDef => CATALOG[num - 1];
