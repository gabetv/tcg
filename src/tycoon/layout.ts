// Plan de la boutique de gestion (V3 phase 3) : meubles sur la grille, pose, déplacement, agrandissement.
// Pur et testé. Le comptoir, sa file et la porte sont fixes ; tout le reste se pose où l'on veut,
// tant que chaque meuble reste accessible depuis l'entrée.
import type { Collection } from '../game/collection';
import { FURNITURE, type EconomyState, type GridItem, type GridKind, type GridLayout } from '../game/economy';
import { Grid, type Cell } from './grid';
import { RANKS } from './rank';
import { GOODIE, goodieById } from '../game/goodies';
import type { Fixture, ShopMap } from './sim';

const row = (x0: number, x1: number, z: number) => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, z }));
const col = (x: number, z0: number, z1: number) => Array.from({ length: z1 - z0 + 1 }, (_, i) => ({ x, z: z0 + i }));
const key = (c: Cell) => `${c.x},${c.z}`;

export const DOOR: Cell = { x: 0, z: 6 };
export const COUNTER: Cell[] = row(5, 6, 1);
/** Le personnel se tient derrière le comptoir. */
export const STAFF: Cell[] = COUNTER.map((c) => ({ x: c.x, z: c.z - 1 }));
export const QUEUE: Cell[] = col(5, 2, 6);
/** Un niveau de la boutique : sa taille, son nom, le rang demandé et la durée des travaux. */
export interface LevelDef {
  w: number;
  d: number;
  name: string;
  icon: string;
  /** Rang de la boutique demandé pour lancer les travaux */
  rank: number;
  /** Durée des travaux (minutes, temps réel : ils avancent aussi quand tu n'es pas là) */
  mins: number;
}

/** Niveaux successifs quand on agrandit (on gagne tour à tour deux rangées, puis deux colonnes). */
export const LEVELS: LevelDef[] = [
  { w: 8, d: 10, name: 'Petite boutique', icon: '🏠', rank: 0, mins: 0 },
  { w: 8, d: 12, name: 'Boutique', icon: '🏪', rank: 0, mins: 0.5 },
  { w: 10, d: 12, name: 'Belle boutique', icon: '🛍️', rank: 1, mins: 2 },
  { w: 10, d: 14, name: 'Grande boutique', icon: '🏬', rank: 2, mins: 5 },
  { w: 12, d: 14, name: 'Magasin', icon: '🏢', rank: 3, mins: 10 },
  { w: 12, d: 16, name: 'Grand magasin', icon: '🏛️', rank: 4, mins: 20 },
  { w: 14, d: 16, name: 'Palais des cartes', icon: '🏰', rank: 5, mins: 30 },
];
export const SIZES: [number, number][] = LEVELS.map((l) => [l.w, l.d]);
export const EXPAND_COST: [number, number] = [50000, 2.2];
/** Chaque agrandissement fait venir 5 % de clients en plus (plus de vitrine sur la rue). */
export const EXPAND_CROWD = 0.05;
/** Finir les travaux tout de suite : 30 % du prix pour ce qu'il reste à faire. */
export const RUSH_SHARE = 0.3;

export interface GridDef {
  label: string;
  icon: string;
  desc: string;
  /** L'effet en 3 mots, affiché dans le catalogue */
  short: string;
  len: 1 | 2;
  /** Contre un mur du fond seulement */
  wall?: boolean;
  slots: number;
}

export const GRID_DEFS: Record<GridKind, GridDef> = {
  rayon: { label: 'Rayon', icon: '🗄️', short: '+8 % de clients', desc: 'des articles à vendre · +8 % de clients au-delà de 4', len: 2, slots: 0 },
  plante: { label: 'Plante', icon: '🪴', short: '+3 % de clients', desc: 'jolie, et +3 % de clients (5 au plus)', len: 1, slots: 0 },
  stand: { label: FURNITURE.stand.label, icon: '🏆', short: `${FURNITURE.stand.slots} carte · revenu ×${FURNITURE.stand.mult}`, desc: `${FURNITURE.stand.slots} carte mise en valeur (revenu ×${FURNITURE.stand.mult})`, len: 1, slots: FURNITURE.stand.slots },
  cabinet: { label: 'Vitrine', icon: '🗃️', short: `${FURNITURE.cabinet.slots} cartes · ×${String(FURNITURE.cabinet.mult).replace('.', ',')}`, desc: `${FURNITURE.cabinet.slots} cartes sous verre (revenu ×${FURNITURE.cabinet.mult})`, len: 2, slots: FURNITURE.cabinet.slots },
  trophy: { label: 'Vitrine aux trésors', icon: '💎', short: '3 objets · +clients', desc: '3 objets de collection sous verre : chacun fait venir des clients (plus il est rare, plus il attire)', len: 1, slots: 0 },
  shelf: { label: 'Étagère', icon: '🖼️', short: `${FURNITURE.shelf.slots} cartes au mur`, desc: `${FURNITURE.shelf.slots} cartes au mur, contre un mur du fond`, len: 1, wall: true, slots: FURNITURE.shelf.slots },
};

export const PLANTS_MAX = 5;

const count = (g: GridLayout, kind: GridKind) => g.items.filter((it) => it.kind === kind).length;

/** Prix du prochain meuble de ce type : les 4 premiers rayons sont fournis, puis ils coûtent de plus en plus. */
export function itemCost(g: GridLayout, kind: GridKind) {
  if (kind === 'rayon') {
    const n = count(g, 'rayon');
    return n < 4 ? 0 : Math.round(20000 * 1.5 ** (n - 4));
  }
  if (kind === 'plante') return count(g, 'plante') >= PLANTS_MAX ? Infinity : 8000;
  if (kind === 'trophy') return Math.round(25000 * 1.6 ** count(g, 'trophy'));
  return FURNITURE[kind].cost;
}

export function footprint(it: { kind: GridKind; x: number; z: number; rot: 0 | 1 }): Cell[] {
  if (GRID_DEFS[it.kind].len === 1) return [{ x: it.x, z: it.z }];
  return it.rot === 0 ? [{ x: it.x, z: it.z }, { x: it.x + 1, z: it.z }] : [{ x: it.x, z: it.z }, { x: it.x, z: it.z + 1 }];
}

/** Ce qui n'est jamais posable : comptoir, personnel, file, porte et la case devant la porte. */
function fixedCells() {
  return new Set([...COUNTER, ...STAFF, ...QUEUE, DOOR, { x: DOOR.x + 1, z: DOOR.z }].map(key));
}

export function defaultGrid(): GridLayout {
  const it = (id: number, kind: GridKind, x: number, z: number, rot: 0 | 1): GridItem => ({ id: `g${id}`, kind, x, z, rot, cards: [], paid: 0 });
  return {
    w: SIZES[0][0],
    d: SIZES[0][1],
    next: 6,
    items: [it(1, 'rayon', 1, 0, 0), it(2, 'rayon', 0, 2, 1), it(3, 'rayon', 2, 4, 1), it(4, 'rayon', 3, 8, 0), it(5, 'cabinet', 7, 4, 1)],
  };
}

/** La grille de marche : meubles, comptoir et personnel bloqués. */
export function walkGrid(g: GridLayout, exceptId?: string, extra: Cell[] = []) {
  const grid = new Grid(g.w, g.d);
  for (const c of [...COUNTER, ...STAFF, ...extra]) grid.setBlocked(c.x, c.z);
  for (const it of g.items) if (it.id !== exceptId) for (const c of footprint(it)) grid.setBlocked(c.x, c.z);
  return grid;
}

export type PlaceResult = { ok: true } | { ok: false; why: string };

/** Peut-on poser (ou déplacer, `exceptId`) ce meuble ici ? */
export function canPlace(g: GridLayout, cand: { kind: GridKind; x: number; z: number; rot: 0 | 1 }, exceptId?: string): PlaceResult {
  const cells = footprint(cand);
  if (cells.some((c) => c.x < 0 || c.z < 0 || c.x >= g.w || c.z >= g.d)) return { ok: false, why: 'Hors de la boutique' };
  if (GRID_DEFS[cand.kind].wall && cells.some((c) => c.x !== 0 && c.z !== 0)) return { ok: false, why: 'Contre un mur du fond seulement' };
  const fixed = fixedCells();
  if (cells.some((c) => fixed.has(key(c)))) return { ok: false, why: 'Laisse libres la porte, la caisse et la file' };
  const taken = new Set(g.items.filter((it) => it.id !== exceptId).flatMap((it) => footprint(it).map(key)));
  if (cells.some((c) => taken.has(key(c)))) return { ok: false, why: 'Place déjà prise' };
  // Tout doit rester accessible depuis la porte : la file, et au moins une case devant chaque meuble
  const grid = walkGrid(g, exceptId, cells);
  const reach = reachable(grid, DOOR);
  if (QUEUE.some((c) => !reach.has(key(c)))) return { ok: false, why: 'Ça bloquerait le chemin de la caisse' };
  const queue = new Set(QUEUE.map(key));
  const others = g.items.filter((it) => it.id !== exceptId && it.kind !== 'plante').map((it) => footprint(it));
  if (cand.kind !== 'plante') others.push(cells);
  for (const fp of others) {
    const ok = fp.some((c) => grid.freeNeighbours(c).some((n) => reach.has(key(n)) && !queue.has(key(n))));
    if (!ok) return { ok: false, why: 'Un meuble ne serait plus accessible' };
  }
  return { ok: true };
}

function reachable(grid: Grid, from: Cell) {
  const seen = new Set<string>([key(from)]);
  const todo = [from];
  while (todo.length) {
    const c = todo.pop()!;
    for (const n of grid.freeNeighbours(c)) {
      if (seen.has(key(n))) continue;
      seen.add(key(n));
      todo.push(n);
    }
  }
  return seen;
}

/** Plan pour la simulation des clients. */
export function mapFromGrid(g: GridLayout): ShopMap {
  const fixtures: Fixture[] = g.items.map((it) => ({
    id: it.id,
    kind: it.kind === 'rayon' ? 'shelf' : it.kind === 'plante' ? 'deco' : 'showcase',
    cells: footprint(it),
  }));
  fixtures.push({ id: 'comptoir', kind: 'counter', cells: COUNTER });
  return { w: g.w, d: g.d, door: DOOR, fixtures, queue: QUEUE };
}

export function layoutOf(s: EconomyState): GridLayout {
  if (!s.grid) s.grid = defaultGrid();
  return s.grid;
}

/** Pose un meuble neuf (payé). */
export function placeItem(s: EconomyState, kind: GridKind, x: number, z: number, rot: 0 | 1): PlaceResult & { item?: GridItem } {
  const g = layoutOf(s);
  const cost = itemCost(g, kind);
  if (!Number.isFinite(cost)) return { ok: false, why: `${PLANTS_MAX} plantes au plus` };
  if (s.coins < cost) return { ok: false, why: 'Pas assez de pièces' };
  const r = canPlace(g, { kind, x, z, rot });
  if (!r.ok) return r;
  s.coins -= cost;
  const item: GridItem = { id: `g${g.next++}`, kind, x, z, rot, cards: Array(GRID_DEFS[kind].slots).fill(0), paid: cost, ...(kind === 'trophy' ? { goods: ['', '', ''] } : {}) };
  g.items.push(item);
  return { ok: true, item };
}

/** Déplace ou tourne un meuble (gratuit). */
export function moveItem(s: EconomyState, id: string, x: number, z: number, rot: 0 | 1): PlaceResult {
  const g = layoutOf(s);
  const it = g.items.find((i) => i.id === id);
  if (!it) return { ok: false, why: 'Meuble introuvable' };
  const r = canPlace(g, { kind: it.kind, x, z, rot }, id);
  if (!r.ok) return r;
  Object.assign(it, { x, z, rot });
  return { ok: true };
}

/** Retire un meuble : moitié du prix remboursée, les cartes restent au classeur. Il faut garder au moins un rayon. */
export function removeItem(s: EconomyState, id: string): PlaceResult & { refund?: number } {
  const g = layoutOf(s);
  const it = g.items.find((i) => i.id === id);
  if (!it) return { ok: false, why: 'Meuble introuvable' };
  if (it.kind === 'rayon' && count(g, 'rayon') <= 1) return { ok: false, why: 'Garde au moins un rayon pour vendre' };
  g.items = g.items.filter((i) => i !== it);
  const refund = Math.round(it.paid * 0.5);
  s.coins += refund;
  return { ok: true, refund };
}

/** Niveau actuel de la boutique (0 = taille de départ). */
export function sizeLevel(g: GridLayout) {
  return Math.max(0, SIZES.findIndex(([w, d]) => w === g.w && d === g.d));
}

export function expandCost(g: GridLayout) {
  const i = SIZES.findIndex(([w, d]) => w === g.w && d === g.d);
  if (i < 0 || i >= SIZES.length - 1) return Infinity;
  return Math.round(EXPAND_COST[0] * EXPAND_COST[1] ** i);
}

/** Pourquoi on ne peut pas lancer l'agrandissement suivant (null : on peut). */
export function expandBlock(s: EconomyState): string | null {
  const g = layoutOf(s);
  if (g.build) return 'Travaux déjà en cours';
  const cost = expandCost(g);
  if (!Number.isFinite(cost)) return 'Taille maximum';
  const next = LEVELS[sizeLevel(g) + 1];
  if ((s.prestige?.level ?? 0) < next.rank) return `Rang « ${RANKS[next.rank].name} » requis`;
  if (s.coins < cost) return 'Pas assez de pièces';
  return null;
}

/** Les cases que gagnera (ou que vient de gagner) la boutique en passant de `from` à `to`. */
export function newCells(from: { w: number; d: number }, to: { w: number; d: number }): Cell[] {
  const out: Cell[] = [];
  for (let z = 0; z < to.d; z++) for (let x = 0; x < to.w; x++) if (x >= from.w || z >= from.d) out.push({ x, z });
  return out;
}

/** Lance les travaux du niveau suivant (payés tout de suite). La boutique reste ouverte pendant ce temps. */
export function startExpand(s: EconomyState, now: number): PlaceResult {
  const why = expandBlock(s);
  if (why) return { ok: false, why };
  const g = layoutOf(s);
  const to = sizeLevel(g) + 1;
  s.coins -= expandCost(g);
  g.build = { to, start: now, end: now + LEVELS[to].mins * 60000 };
  return { ok: true };
}

/** Avancée des travaux (0..1), null s'il n'y en a pas. */
export function buildProgress(g: GridLayout, now: number) {
  const b = g.build;
  if (!b) return null;
  return b.end <= b.start ? 1 : Math.min(1, Math.max(0, (now - b.start) / (b.end - b.start)));
}

/** Les travaux sont finis : la boutique prend sa nouvelle taille. Renvoie true si c'est le cas maintenant. */
export function finishBuild(s: EconomyState, now: number): boolean {
  const g = layoutOf(s);
  if (!g.build || now < g.build.end) return false;
  [g.w, g.d] = SIZES[Math.min(SIZES.length - 1, g.build.to)];
  delete g.build;
  return true;
}

/** Prix pour finir les travaux tout de suite (proportionnel à ce qu'il reste). */
export function rushCost(g: GridLayout, now: number) {
  const p = buildProgress(g, now);
  if (p === null || p >= 1) return 0;
  const paid = Math.round(EXPAND_COST[0] * EXPAND_COST[1] ** (g.build!.to - 1));
  return Math.max(100, Math.ceil((paid * RUSH_SHARE * (1 - p)) / 100) * 100);
}

export function rushBuild(s: EconomyState, now: number): boolean {
  const g = layoutOf(s);
  const cost = rushCost(g, now);
  if (!g.build || s.coins < cost) return false;
  s.coins -= cost;
  g.build.end = now;
  return finishBuild(s, now);
}

/** Agrandit d'un cran tout de suite, sans rang ni travaux (tests, outils). */
export function expand(s: EconomyState): boolean {
  const g = layoutOf(s);
  const cost = expandCost(g);
  if (!Number.isFinite(cost) || s.coins < cost || g.build) return false;
  s.coins -= cost;
  [g.w, g.d] = SIZES[sizeLevel(g) + 1];
  return true;
}

/** Expose une carte possédée sur un meuble à cartes. Une carte n'est exposée qu'à un seul endroit. */
export function showCardOn(s: EconomyState, c: Collection, id: string, slot: number, num: number): boolean {
  const g = layoutOf(s);
  const it = g.items.find((i) => i.id === id);
  if (!it || slot < 0 || slot >= GRID_DEFS[it.kind].slots || c.count(num) < 1) return false;
  if (g.items.some((o) => o.cards.some((n, k) => n === num && !(o === it && k === slot)))) return false;
  while (it.cards.length < GRID_DEFS[it.kind].slots) it.cards.push(0);
  it.cards[slot] = num;
  return true;
}

export function hideCardOn(s: EconomyState, id: string, slot: number) {
  const it = layoutOf(s).items.find((i) => i.id === id);
  if (it && it.cards[slot]) it.cards[slot] = 0;
}

export const isShownOnGrid = (s: EconomyState, num: number) => layoutOf(s).items.some((it) => it.cards.includes(num));

/** Attrait du plan : plus de rayons et quelques plantes font venir plus de monde. */
export function attraction(g: GridLayout) {
  const r = count(g, 'rayon');
  const rayons = r >= 4 ? 1 + 0.08 * (r - 4) : 1 - 0.12 * (4 - r);
  // Objets de collection exposés dans les vitrines aux trésors
  const shown = g.items.flatMap((it) => it.goods ?? []).reduce((a, id) => a + (goodieById(id) ? GOODIE.showCrowd[goodieById(id)!.rarity] : 0), 0);
  return rayons + 0.03 * Math.min(PLANTS_MAX, count(g, 'plante')) + EXPAND_CROWD * sizeLevel(g) + shown;
}

/** Recharge un plan sauvegardé : on repose les meubles un par un, ceux qui ne tiennent plus sont rendus (remboursés). */
export function validateGrid(s: EconomyState) {
  const g = layoutOf(s);
  const items = g.items;
  g.items = [];
  for (const it of items) {
    if (canPlace(g, it).ok) g.items.push(it);
    else s.coins += it.paid;
  }
  if (!g.items.some((it) => it.kind === 'rayon')) g.items.push(...defaultGrid().items.filter((it) => it.kind === 'rayon' && canPlace(g, it).ok).slice(0, 1));
  g.next = Math.max(g.next, ...g.items.map((it) => Number(it.id.slice(1)) + 1));
}

/** Première visite de la boutique de gestion : les meubles de la boutique classique y sont reposés, avec leurs cartes. */
export function migrateClassic(s: EconomyState) {
  if (s.grid) return;
  const g = layoutOf(s);
  for (const [spot, kind] of Object.entries(s.shop.pieces)) {
    const cards = Array.from({ length: FURNITURE[kind].slots }, (_, i) => s.shop.shown[`${spot}:${i}`] ?? 0);
    const spotFound = findSpot(g, kind);
    if (!spotFound) continue;
    g.items.push({ id: `g${g.next++}`, kind, ...spotFound, cards, paid: FURNITURE[kind].cost });
  }
}

/** Place libre pour ce meuble : la plus proche de `near` (par défaut, du fond vers l'avant). */
export function findSpot(g: GridLayout, kind: GridKind, near?: Cell): { x: number; z: number; rot: 0 | 1 } | null {
  const all: { x: number; z: number; rot: 0 | 1 }[] = [];
  for (let z = 0; z < g.d; z++)
    for (let x = 0; x < g.w; x++)
      for (const rot of [0, 1] as const) {
        if (!canPlace(g, { kind, x, z, rot }).ok) continue;
        if (!near) return { x, z, rot };
        all.push({ x, z, rot });
      }
  all.sort((a, b) => Math.hypot(a.x - near!.x, a.z - near!.z) - Math.hypot(b.x - near!.x, b.z - near!.z));
  return all[0] ?? null;
}
