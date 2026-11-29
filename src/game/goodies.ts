// Objets de collection (en plus des cartes) : figurines des créatures, boîtes de boosters scellées et
// goodies. On en trouve parfois dans un booster, ou dans la capsule mystère ; on les expose dans la
// vitrine aux trésors de la boutique (plus de clients). Une famille complète : +5 % de clients pour
// toujours. Pur et testé.
import type { EconomyState } from './economy';

export type GoodieFamily = 'figurine' | 'box' | 'misc';
export type GoodieKind = 'figurine' | 'box' | 'pin' | 'keychain' | 'dice' | 'mug' | 'playmat' | 'jumbo';

export interface GoodieDef {
  id: string;
  family: GoodieFamily;
  kind: GoodieKind;
  name: string;
  /** 0 commun, 1 rare, 2 épique, 3 légendaire */
  rarity: number;
  /** Couleur principale (modèle 3D) */
  color: number;
  /** Élément de la créature (figurines, boîtes) */
  element?: 'braise' | 'maree' | 'feuille' | 'holo' | 'or';
  /** Carte de la créature représentée */
  card?: number;
}

export const RARITY_NAMES = ['Commun', 'Rare', 'Épique', 'Légendaire'];
export const FAMILIES: Record<GoodieFamily, { label: string; icon: string }> = {
  figurine: { label: 'Figurines', icon: '🐉' },
  box: { label: 'Boîtes scellées', icon: '📦' },
  misc: { label: 'Goodies', icon: '🎀' },
};
export const FAMILY_IDS = Object.keys(FAMILIES) as GoodieFamily[];

const BRAISE = 0xf08a3c;
const MAREE = 0x6fb0e8;
const FEUILLE = 0x7cc68f;
const GOLD = 0xf6c24a;

export const GOODIES: GoodieDef[] = [
  // Figurines des créatures (le numéro de carte donne le nom)
  { id: 'fig-mochilapin', family: 'figurine', kind: 'figurine', name: 'Figurine Mochilapin', rarity: 0, color: FEUILLE, element: 'feuille', card: 1 },
  { id: 'fig-poussibraise', family: 'figurine', kind: 'figurine', name: 'Figurine Poussibraise', rarity: 0, color: BRAISE, element: 'braise', card: 4 },
  { id: 'fig-baleinuage', family: 'figurine', kind: 'figurine', name: 'Figurine Baleinuage', rarity: 1, color: MAREE, element: 'maree', card: 2 },
  { id: 'fig-brasaurus', family: 'figurine', kind: 'figurine', name: 'Figurine Brasaurus', rarity: 1, color: BRAISE, element: 'braise', card: 55 },
  { id: 'fig-leviathou', family: 'figurine', kind: 'figurine', name: 'Figurine Léviathou', rarity: 2, color: MAREE, element: 'maree', card: 56 },
  { id: 'fig-couronne', family: 'figurine', kind: 'figurine', name: 'Figurine Mochilapin couronné (or)', rarity: 3, color: GOLD, element: 'or', card: 60 },
  // Boîtes de boosters scellées
  { id: 'box-braise', family: 'box', kind: 'box', name: 'Boîte scellée Braise', rarity: 0, color: BRAISE, element: 'braise' },
  { id: 'box-maree', family: 'box', kind: 'box', name: 'Boîte scellée Marée', rarity: 0, color: MAREE, element: 'maree' },
  { id: 'box-feuille', family: 'box', kind: 'box', name: 'Boîte scellée Feuille', rarity: 1, color: FEUILLE, element: 'feuille' },
  { id: 'box-holo', family: 'box', kind: 'box', name: 'Boîte scellée Arc-en-ciel holo', rarity: 2, color: 0xb9a8ff, element: 'holo' },
  { id: 'box-premiere', family: 'box', kind: 'box', name: 'Boîte scellée Première édition', rarity: 3, color: GOLD, element: 'or' },
  // Goodies
  { id: 'pin', family: 'misc', kind: 'pin', name: 'Pin’s Poche douce', rarity: 0, color: 0xf29bb4 },
  { id: 'keychain', family: 'misc', kind: 'keychain', name: 'Porte-clés Mochilapin', rarity: 0, color: FEUILLE },
  { id: 'mug', family: 'misc', kind: 'mug', name: 'Mug Baleinuage', rarity: 0, color: MAREE },
  { id: 'dice', family: 'misc', kind: 'dice', name: 'Dé à 20 faces doré', rarity: 1, color: GOLD },
  { id: 'playmat', family: 'misc', kind: 'playmat', name: 'Tapis de jeu Océanara', rarity: 2, color: 0x5a8fd0, card: 59 },
  { id: 'jumbo', family: 'misc', kind: 'jumbo', name: 'Carte géante Solarion', rarity: 3, color: BRAISE, card: 58 },
];
export const goodieById = (id: string) => GOODIES.find((g) => g.id === id);

export const GOODIE = {
  /** Chance de trouver un objet en ouvrant un booster (normal, premium) */
  drop: [0.06, 0.18] as [number, number],
  /** Chances relatives par rareté */
  weights: [60, 27, 10, 3],
  /** Capsule mystère : minutes de revenu, au moins `floor` pièces */
  capsuleMins: 6,
  capsuleFloor: 1500,
  /** Revente d'un double, par rareté */
  dupeValue: [400, 1500, 6000, 25000],
  /** Clients en plus par objet exposé, par rareté */
  showCrowd: [0.02, 0.035, 0.06, 0.1],
  /** Clients en plus par famille complète */
  familyCrowd: 0.05,
};

export function goodiesOf(s: EconomyState) {
  if (!s.goodies) s.goodies = {};
  return s.goodies;
}

/** Tire un objet au hasard (selon la rareté). */
export function rollGoodie(rng: () => number): GoodieDef {
  const total = GOODIES.reduce((a, g) => a + GOODIE.weights[g.rarity], 0);
  let r = rng() * total;
  for (const g of GOODIES) {
    r -= GOODIE.weights[g.rarity];
    if (r <= 0) return g;
  }
  return GOODIES[GOODIES.length - 1];
}

export function addGoodie(s: EconomyState, id: string) {
  const o = goodiesOf(s);
  const before = o[id] ?? 0;
  o[id] = before + 1;
  return { isNew: before === 0, count: before + 1 };
}

/** En ouvrant un booster : parfois un objet en prime. */
export function packGoodie(s: EconomyState, rng: () => number, premium: boolean) {
  if (rng() >= GOODIE.drop[premium ? 1 : 0]) return null;
  const g = rollGoodie(rng);
  return { def: g, ...addGoodie(s, g.id) };
}

export const capsuleCost = (incomePerSecond: number) => Math.max(GOODIE.capsuleFloor, Math.round(incomePerSecond * 60 * GOODIE.capsuleMins));

/** Capsule mystère : un objet au hasard contre des pièces. */
export function buyCapsule(s: EconomyState, rng: () => number, incomePerSecond: number) {
  const cost = capsuleCost(incomePerSecond);
  if (s.coins < cost) return null;
  s.coins -= cost;
  const g = rollGoodie(rng);
  return { def: g, ...addGoodie(s, g.id) };
}

/** Combien d'exemplaires sont exposés dans la boutique. */
export function shownCount(s: EconomyState, id: string) {
  return (s.grid?.items ?? []).reduce((a, it) => a + (it.goods ?? []).filter((x) => x === id).length, 0);
}

/** Revend les doubles (on garde un exemplaire, et ceux qui sont exposés). Renvoie les pièces gagnées. */
export function sellGoodieDupes(s: EconomyState) {
  const o = goodiesOf(s);
  let coins = 0;
  for (const g of GOODIES) {
    const keep = Math.max(1, shownCount(s, g.id));
    const extra = (o[g.id] ?? 0) - keep;
    if (extra > 0) {
      coins += extra * GOODIE.dupeValue[g.rarity];
      o[g.id] = keep;
    }
  }
  s.coins += coins;
  return coins;
}

export const familyComplete = (s: EconomyState, f: GoodieFamily) => GOODIES.filter((g) => g.family === f).every((g) => (s.goodies?.[g.id] ?? 0) > 0);

/** × clients des familles complètes. */
export const goodieFamilyCrowd = (s: EconomyState) => 1 + GOODIE.familyCrowd * FAMILY_IDS.filter((f) => familyComplete(s, f)).length;

export const ownedGoodies = (s: EconomyState) => GOODIES.filter((g) => (s.goodies?.[g.id] ?? 0) > 0).length;
