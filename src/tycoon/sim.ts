/** Clients de la boutique : entrer, chercher, flâner, faire la queue, payer, sortir. Pur et déterministe. */
import type { Rng } from '../game/rng';
import { Grid, type Cell } from './grid';
import { defaultGrid, mapFromGrid } from './layout';

/** shelf = rayon d'articles, showcase = meuble à cartes, deco = plante (on ne s'y arrête pas), counter = caisse */
export type FixtureKind = 'shelf' | 'showcase' | 'counter' | 'deco';

export interface Fixture {
  id: string;
  kind: FixtureKind;
  cells: Cell[];
}

/** Plan de la boutique. La porte est dans le mur x = 0, à la hauteur door.z. */
export interface ShopMap {
  w: number;
  d: number;
  door: Cell;
  fixtures: Fixture[];
  /** queue[0] = case où l'on paie, puis la file qui s'allonge */
  queue: Cell[];
}

export interface Pt {
  x: number;
  z: number;
}

export type CState = 'enter' | 'toShelf' | 'browse' | 'toQueue' | 'queue' | 'pay' | 'leave' | 'wait';

/** Ce qui marche sur la grille (clients et employés). */
export interface Walker {
  x: number;
  z: number;
  heading: number;
  moving: boolean;
  path: Pt[];
  pathI: number;
  speed: number;
}

export type WorkerRole = 'cleaner' | 'stocker';

/** Un employé qui circule (le vendeur, lui, reste derrière le comptoir). */
export interface Worker extends Walker {
  role: WorkerRole;
  timer: number;
  /** Papier visé (agent d'entretien) */
  goal: Cell | null;
  /** En train de travailler sur place (ramasser, ranger) */
  busy: boolean;
}

export interface Customer {
  id: number;
  x: number;
  z: number;
  heading: number;
  moving: boolean;
  state: CState;
  timer: number;
  path: Pt[];
  pathI: number;
  target: Fixture | null;
  spot: Cell | null;
  slot: number;
  look: number;
  speed: number;
  age: number;
  visits: number;
  /** Satisfaction de 1 à 5 (part de 3,5) ; elle fait la réputation quand le client sort. */
  sat: number;
  /** Le collectionneur : il n'achète pas, il attend qu'on lui parle */
  vip?: boolean;
  /** Rayon d'où vient l'article acheté */
  item?: string;
}

/** Ce que pense un client (bulle au-dessus de sa tête). */
export type Thought = 'rupture' | 'cher' | 'file' | 'content' | 'bonplan' | 'vitrine' | 'sale' | 'collection';

/** Ce que la boutique dit à la simulation (branché sur l'économie ; valeurs neutres par défaut). */
export interface SimHooks {
  /** Multiplicateur d'affluence (réputation). */
  popularity(): number;
  /** Prix vu par les clients devant ce meuble (ou cet article) : 0 = bon plan, 1 = normal, 3 = très cher. */
  price(id?: string): number;
  /** Multiplicateur de l'envie d'acheter devant ce meuble (prix, produit). */
  buyMult(id?: string): number;
  /** Prend un article (devant ce meuble) : l'id du rayon servi, ou vrai ; faux / null = rupture. */
  takeStock(id?: string): string | boolean | null;
  /** Satisfaction en plus pour l'article acheté (produit). */
  paidSat?(item?: string): number;
  /** Durée d'un paiement (s) : le vendeur la raccourcit. */
  payTime?(): number;
  /** Employés embauchés */
  cleaner?(): boolean;
  stocker?(): boolean;
  /** Vrai quand le collectionneur doit passer. */
  vipDue?(): boolean;
}

const NEUTRAL: SimHooks = { popularity: () => 1, price: () => 1, buyMult: () => 1, takeStock: () => true };

export type SimEvent =
  | { t: 'spawn'; id: number }
  | { t: 'pay'; id: number; kind: FixtureKind; x: number; z: number; item?: string }
  | { t: 'thought'; id: number; kind: Thought }
  | { t: 'gone'; id: number; sat: number; bought: boolean }
  | { t: 'litter'; x: number; z: number }
  | { t: 'cleaned'; x: number; z: number }
  | { t: 'vip'; id: number };

export const SIM = {
  speed: 1.4, // cases par seconde
  speedJitter: 0.2,
  spawnEvery: 2.6, // s, en moyenne, à popularité 1
  maxCustomers: 20,
  browse: [2.5, 4.5] as [number, number],
  pay: 1.6,
  buyChance: 0.72,
  secondLook: 0.3,
  /** Satisfaction : point de départ, puis effets (prix 0..3 au paiement, refus pour le prix, rupture, file pleine, vitrine, papiers). */
  sat: { start: 3.5, paid: [1, 0.5, -0.4, -1.2], tooExpensive: -1, rupture: -2, lineFull: -1.5, showcase: 0.4, litter: -0.6 },
  /** Chance qu'un client jette un papier en partant, et nombre maximum de papiers par terre */
  litter: 0.12,
  litterMax: 14,
  /** Le collectionneur attend (s) */
  vipWait: 40,
  /** Chance d'afficher la bulle (pour ne pas noyer l'écran). */
  say: { paid: [0.6, 0.35, 0.4, 0.7], tooExpensive: 0.8, showcase: 0.5 },
};

/** Plan de départ : celui de la grille par défaut (4 rayons, une vitrine, le comptoir). */
export function defaultMap(): ShopMap {
  return mapFromGrid(defaultGrid());
}

const center = (c: Cell): Pt => ({ x: c.x + 0.5, z: c.z + 0.5 });

export class ShopSim {
  grid: Grid;
  readonly customers: Customer[] = [];
  readonly events: SimEvent[] = [];
  private readonly line: Customer[] = [];
  private readonly reserved = new Set<string>();
  private spawnIn = 1;
  private nextId = 1;
  private readonly outside: Pt;
  /** Papiers par terre */
  readonly litter: Cell[] = [];
  readonly workers: Worker[] = [];

  constructor(
    public map: ShopMap,
    private rng: Rng,
    public hooks: SimHooks = NEUTRAL,
  ) {
    this.grid = ShopSim.gridOf(map);
    this.outside = { x: -1.4, z: map.door.z + 0.5 };
  }

  private static gridOf(map: ShopMap) {
    const grid = new Grid(map.w, map.d);
    for (const f of map.fixtures) for (const c of f.cells) grid.setBlocked(c.x, c.z);
    // Le personnel se tient derrière le comptoir
    for (const c of map.fixtures.find((f) => f.kind === 'counter')?.cells ?? []) grid.setBlocked(c.x, c.z - 1);
    return grid;
  }

  /** Le plan change (meuble posé, déplacé, retiré, boutique agrandie) : chacun recalcule son chemin. */
  setMap(map: ShopMap) {
    this.map = map;
    this.grid = ShopSim.gridOf(map);
    this.reserved.clear();
    // Papiers sous un meuble : ramassés d'office ; employés : nouveau départ
    for (let i = this.litter.length - 1; i >= 0; i--) if (!this.grid.isFree(this.litter[i].x, this.litter[i].z)) this.litter.splice(i, 1);
    for (const w of this.workers) {
      if (!this.grid.isFree(Math.floor(w.x), Math.floor(w.z))) {
        const n = this.grid.freeNeighbours(this.cellOf(w))[0] ?? this.map.door;
        w.x = n.x + 0.5;
        w.z = n.z + 0.5;
      }
      w.path = [];
      w.pathI = 0;
      w.goal = null;
      w.busy = false;
    }
    for (const c of this.customers) {
      // Un meuble posé sous ses pieds : il fait un pas de côté
      if (c.x >= 0 && !this.grid.isFree(Math.floor(c.x), Math.floor(c.z))) {
        const here = this.cellOf(c);
        const n = this.grid.freeNeighbours(here)[0] ?? this.map.door;
        c.x = n.x + 0.5;
        c.z = n.z + 0.5;
      }
      const target = c.target ? map.fixtures.find((f) => f.id === c.target!.id) : undefined;
      if (c.state === 'toShelf' || c.state === 'browse') {
        c.spot = null;
        if (target && this.pickSpotAt(c, target)) continue;
        if (!this.pickFixture(c)) this.leave(c);
      } else if (c.state === 'toQueue' || c.state === 'queue' || c.state === 'pay') {
        if (c.state === 'toQueue') this.goTo(c, this.map.queue[c.slot]);
      } else if (c.state === 'leave' && c.x >= 0) {
        this.leave(c);
      } else if (c.state === 'enter') {
        c.path = [center(this.map.door)];
        c.pathI = 0;
      }
    }
  }

  /** Nettoie un papier à la main (toucher). Vrai s'il y en avait un. */
  cleanAt(cell: Cell) {
    const i = this.litter.findIndex((l) => l.x === cell.x && l.z === cell.z);
    if (i < 0) return false;
    this.litter.splice(i, 1);
    this.events.push({ t: 'cleaned', x: cell.x, z: cell.z });
    return true;
  }

  /** Le collectionneur repart : content (on a vendu) ou non. */
  dismissVip(id: number, happy: boolean) {
    const c = this.customers.find((x) => x.id === id && x.vip);
    if (!c || c.state === 'leave') return;
    c.sat = happy ? 5 : 3;
    if (happy) this.say(c, 'bonplan');
    this.leave(c);
  }

  /** Reprend une place devant ce meuble (après un changement de plan). */
  private pickSpotAt(c: Customer, f: Fixture) {
    const s = this.spotsOf(f).find((p) => !this.reserved.has(`${p.x},${p.z}`));
    if (!s) return false;
    const browsing = c.state === 'browse';
    c.target = f;
    c.spot = s;
    this.reserved.add(`${s.x},${s.z}`);
    this.goTo(c, s);
    c.state = 'toShelf';
    if (browsing) c.visits--; // il reprend sa visite là où il en était
    return true;
  }

  /** Cases d'où l'on regarde un meuble (hors file d'attente). */
  spotsOf(f: Fixture): Cell[] {
    const q = new Set(this.map.queue.map((c) => `${c.x},${c.z}`));
    const seen = new Set<string>();
    const out: Cell[] = [];
    for (const c of f.cells)
      for (const n of this.grid.freeNeighbours(c)) {
        const k = `${n.x},${n.z}`;
        if (q.has(k) || seen.has(k)) continue;
        seen.add(k);
        out.push(n);
      }
    return out;
  }

  step(dt: number) {
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnIn = (SIM.spawnEvery * (0.5 + this.rng())) / Math.max(0.1, this.hooks.popularity());
      if (this.customers.length < SIM.maxCustomers) this.spawn();
    }
    if (this.hooks.vipDue?.() && !this.customers.some((c) => c.vip)) this.spawn(true);
    this.stepWorkers(dt);
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      c.age += dt;
      // On ne sort que si l'on marchait déjà vers la sortie : un client qui vient de décider de partir doit d'abord y aller
      const leaving = c.state === 'leave';
      const arrived = this.walk(c, dt);
      this.think(c, dt, arrived);
      if (leaving && arrived) {
        this.customers.splice(i, 1);
        this.events.push({ t: 'gone', id: c.id, sat: Math.min(5, Math.max(1, c.sat)), bought: c.slot === -2 });
      }
    }
  }

  private spawn(vip = false) {
    const c: Customer = {
      id: this.nextId++,
      x: this.outside.x,
      z: this.outside.z,
      heading: Math.PI / 2,
      moving: true,
      state: 'enter',
      timer: 0,
      path: [center(this.map.door)],
      pathI: 0,
      target: null,
      spot: null,
      slot: -1,
      look: this.rng(),
      speed: SIM.speed * (1 - SIM.speedJitter / 2 + this.rng() * SIM.speedJitter),
      age: 0,
      visits: 0,
      sat: SIM.sat.start,
      vip,
    };
    this.customers.push(c);
    this.events.push({ t: 'spawn', id: c.id });
  }

  /** Avance sur le chemin ; vrai quand le bout est atteint. */
  private walk(c: Walker, dt: number) {
    let budget = c.speed * dt;
    while (c.pathI < c.path.length && budget > 0) {
      const p = c.path[c.pathI];
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1e-4) {
        c.pathI++;
        continue;
      }
      c.heading = Math.atan2(dx, dz);
      const s = Math.min(dist, budget);
      c.x += (dx / dist) * s;
      c.z += (dz / dist) * s;
      budget -= s;
      if (s === dist) c.pathI++;
    }
    c.moving = c.pathI < c.path.length;
    return !c.moving;
  }

  private cellOf(c: { x: number; z: number }): Cell {
    return { x: Math.floor(c.x), z: Math.floor(c.z) };
  }

  private goTo(c: Walker, to: Cell) {
    const p = this.grid.path(this.cellOf(c), to);
    c.path = (p ?? [to]).map(center);
    c.pathI = 0;
  }

  private release(c: Customer) {
    if (c.spot) this.reserved.delete(`${c.spot.x},${c.spot.z}`);
    c.spot = null;
  }

  /** Choisit un meuble à regarder (avec une place libre devant) ; faux s'il n'y en a pas. */
  private pickFixture(c: Customer) {
    const options = this.map.fixtures
      .filter((f) => (f.kind === 'shelf' || f.kind === 'showcase') && f.id !== c.target?.id)
      .flatMap((f) => this.spotsOf(f).filter((s) => !this.reserved.has(`${s.x},${s.z}`)).map((s) => ({ f, s })));
    if (!options.length) return false;
    const { f, s } = options[Math.floor(this.rng() * options.length)];
    c.target = f;
    c.spot = s;
    this.reserved.add(`${s.x},${s.z}`);
    this.goTo(c, s);
    c.state = 'toShelf';
    return true;
  }

  private leave(c: Customer) {
    this.release(c);
    const p = this.grid.path(this.cellOf(c), this.map.door) ?? [this.map.door];
    // De temps en temps, un papier tombe sur le chemin de la sortie (jamais dans la file ni sur la porte)
    if (c.x >= 0 && !c.vip && this.litter.length < SIM.litterMax && this.rng() < SIM.litter) {
      const isQueue = (q: Cell) => this.map.queue.some((x) => x.x === q.x && x.z === q.z);
      const drop = p.slice(0, 3).find((q) => !isQueue(q) && !(q.x === this.map.door.x && q.z === this.map.door.z));
      if (drop && !this.litter.some((l) => l.x === drop.x && l.z === drop.z)) {
        this.litter.push({ x: drop.x, z: drop.z });
        this.events.push({ t: 'litter', x: drop.x, z: drop.z });
      }
    }
    c.path = [...p.map(center), this.outside];
    c.pathI = 0;
    c.state = 'leave';
  }

  // ---------- Employés ----------
  private ensureWorker(role: WorkerRole, on: boolean) {
    const i = this.workers.findIndex((w) => w.role === role);
    if (on && i < 0) {
      const start = this.map.door;
      this.workers.push({ role, x: start.x + 0.5, z: start.z + 0.5, heading: Math.PI / 2, moving: false, path: [], pathI: 0, speed: SIM.speed * 1.1, timer: 0, goal: null, busy: false });
    } else if (!on && i >= 0) this.workers.splice(i, 1);
  }

  private randomFree(): Cell {
    for (let k = 0; k < 40; k++) {
      const c = { x: Math.floor(this.rng() * this.map.w), z: Math.floor(this.rng() * this.map.d) };
      if (this.grid.isFree(c.x, c.z) && !this.map.queue.some((q) => q.x === c.x && q.z === c.z)) return c;
    }
    return this.map.door;
  }

  private stepWorkers(dt: number) {
    this.ensureWorker('cleaner', !!this.hooks.cleaner?.());
    this.ensureWorker('stocker', !!this.hooks.stocker?.());
    for (const w of this.workers) {
      const arrived = this.walk(w, dt);
      if (w.busy) {
        w.timer -= dt;
        if (w.timer > 0) continue;
        w.busy = false;
        if (w.role === 'cleaner' && w.goal) this.cleanAt(w.goal);
        w.goal = null;
      }
      if (!arrived) continue;
      if (w.role === 'cleaner') {
        // Le papier visé est arrivé : on le ramasse ; sinon on part vers le plus proche
        if (w.goal && Math.abs(w.goal.x + 0.5 - w.x) < 0.1 && Math.abs(w.goal.z + 0.5 - w.z) < 0.1) {
          w.busy = true;
          w.timer = 1.2;
          continue;
        }
        const next = [...this.litter].sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
        if (next) {
          w.goal = next;
          this.goTo(w, next);
          continue;
        }
      } else {
        // Le magasinier passe d'un rayon à l'autre et range quelques secondes
        const shelves = this.map.fixtures.filter((f) => f.kind === 'shelf');
        const f = shelves[Math.floor(this.rng() * shelves.length)];
        const spot = f ? this.spotsOf(f)[0] : undefined;
        if (spot && (Math.floor(w.x) !== spot.x || Math.floor(w.z) !== spot.z)) {
          this.goTo(w, spot);
          continue;
        }
        if (spot) {
          const cell = f!.cells[0];
          w.heading = Math.atan2(cell.x + 0.5 - w.x, cell.z + 0.5 - w.z);
          w.busy = true;
          w.timer = 2.5;
          continue;
        }
      }
      // Rien à faire : petite promenade
      w.timer -= dt;
      if (w.timer <= 0) {
        w.timer = 3 + this.rng() * 3;
        this.goTo(w, this.randomFree());
      }
    }
  }

  /** Le joueur encaisse à la main : le paiement en cours se termine tout de suite. */
  serveNow() {
    const c = this.customers.find((x) => x.state === 'pay' && x.timer > 0.05);
    if (!c) return false;
    c.timer = 0;
    return true;
  }

  private say(c: Customer, kind: Thought, chance = 1) {
    if (this.rng() < chance) this.events.push({ t: 'thought', id: c.id, kind });
  }

  private joinLine(c: Customer) {
    this.release(c);
    this.line.push(c);
    c.slot = this.line.length - 1;
    this.goTo(c, this.map.queue[c.slot]);
    c.state = 'toQueue';
  }

  private think(c: Customer, dt: number, arrived: boolean) {
    switch (c.state) {
      case 'enter':
        if (!arrived) break;
        if (c.vip) {
          // Il va attendre près d'une vitrine (ou au milieu de la boutique)
          const show = this.map.fixtures.filter((f) => f.kind === 'showcase');
          const spots = (show.length ? show : this.map.fixtures.filter((f) => f.kind === 'shelf')).flatMap((f) => this.spotsOf(f)).filter((p) => !this.reserved.has(`${p.x},${p.z}`));
          const spot = spots[Math.floor(this.rng() * spots.length)];
          if (!spot) {
            this.leave(c);
            break;
          }
          c.spot = spot;
          this.reserved.add(`${spot.x},${spot.z}`);
          this.goTo(c, spot);
          c.state = 'wait';
          c.timer = SIM.vipWait;
          c.visits = 0;
          break;
        }
        if (!this.pickFixture(c)) this.leave(c);
        break;
      case 'wait':
        if (!arrived) break;
        if (c.visits === 0) {
          c.visits = 1;
          this.say(c, 'collection');
          this.events.push({ t: 'vip', id: c.id });
        }
        c.timer -= dt;
        if (c.timer <= 0) this.leave(c);
        break;
      case 'toShelf':
        if (arrived) {
          c.state = 'browse';
          c.visits++;
          // Des papiers par terre tout près : ça agace
          if (this.litter.some((l) => Math.abs(l.x + 0.5 - c.x) <= 1.5 && Math.abs(l.z + 0.5 - c.z) <= 1.5)) {
            c.sat += SIM.sat.litter;
            this.say(c, 'sale', 0.7);
          }
          c.timer = SIM.browse[0] + this.rng() * (SIM.browse[1] - SIM.browse[0]);
          // Se tourner vers le meuble
          const f = c.target!.cells.reduce((a, b) => (Math.hypot(b.x + 0.5 - c.x, b.z + 0.5 - c.z) < Math.hypot(a.x + 0.5 - c.x, a.z + 0.5 - c.z) ? b : a));
          c.heading = Math.atan2(f.x + 0.5 - c.x, f.z + 0.5 - c.z);
        }
        break;
      case 'browse': {
        c.timer -= dt;
        if (c.timer > 0) break;
        if (c.target?.kind === 'showcase') {
          c.sat += SIM.sat.showcase;
          this.say(c, 'vitrine', SIM.say.showcase);
        }
        const fid = c.target?.id;
        const price = this.hooks.price(fid);
        if (this.rng() < Math.min(0.95, SIM.buyChance * this.hooks.buyMult(fid))) {
          // File pleine : il repart sans rien prendre ; rayon vide : rupture
          if (this.line.length >= this.map.queue.length) {
            c.sat += SIM.sat.lineFull;
            this.say(c, 'file');
            this.leave(c);
          } else {
            const got = this.hooks.takeStock(fid);
            if (!got) {
              c.sat += SIM.sat.rupture;
              this.say(c, 'rupture');
              this.leave(c);
            } else {
              c.item = typeof got === 'string' ? got : undefined;
              this.joinLine(c);
            }
          }
          break;
        }
        if (price >= 2 && this.rng() < 0.6) {
          c.sat += SIM.sat.tooExpensive;
          this.say(c, 'cher', SIM.say.tooExpensive);
        }
        if (c.visits < 2 && this.rng() < SIM.secondLook) {
          this.release(c);
          if (!this.pickFixture(c)) this.leave(c);
        } else this.leave(c);
        break;
      }
      case 'toQueue':
        if (arrived) {
          c.state = c.slot === 0 ? 'pay' : 'queue';
          if (c.slot === 0) c.timer = this.hooks.payTime?.() ?? SIM.pay;
          const counter = this.map.fixtures.find((f) => f.kind === 'counter')!.cells[0];
          if (c.slot === 0) c.heading = Math.atan2(0, counter.z + 0.5 - c.z);
          else {
            const ahead = this.map.queue[c.slot - 1];
            c.heading = Math.atan2(ahead.x - Math.floor(c.x), ahead.z - Math.floor(c.z));
          }
        }
        break;
      case 'pay':
        c.timer -= dt;
        if (c.timer > 0) break;
        this.events.push({ t: 'pay', id: c.id, kind: c.target?.kind ?? 'shelf', x: c.x, z: c.z, item: c.item });
        {
          const p = Math.min(3, Math.max(0, Math.round(this.hooks.price(c.item ?? c.target?.id))));
          c.sat += SIM.sat.paid[p] + (this.hooks.paidSat?.(c.item) ?? 0);
          this.say(c, p === 0 ? 'bonplan' : p === 1 ? 'content' : 'cher', SIM.say.paid[p]);
        }
        this.line.shift();
        this.line.forEach((o, i) => {
          o.slot = i;
          this.goTo(o, this.map.queue[i]);
          o.state = 'toQueue';
        });
        c.slot = -2; // -2 = a acheté
        this.leave(c);
        break;
      case 'queue':
      case 'leave':
        break;
    }
  }
}
