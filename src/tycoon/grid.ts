/** Grille de la boutique et recherche de chemin (A*, 8 directions, sans couper les coins). Pur et testé. */

export interface Cell {
  x: number;
  z: number;
}

export class Grid {
  private readonly blocked: Uint8Array;

  constructor(
    readonly w: number,
    readonly d: number,
  ) {
    this.blocked = new Uint8Array(w * d);
  }

  inside(x: number, z: number) {
    return x >= 0 && z >= 0 && x < this.w && z < this.d;
  }

  isFree(x: number, z: number) {
    return this.inside(x, z) && !this.blocked[z * this.w + x];
  }

  setBlocked(x: number, z: number, on = true) {
    if (this.inside(x, z)) this.blocked[z * this.w + x] = on ? 1 : 0;
  }

  /** Cases libres autour d'une case (4 voisins), pour se placer devant un meuble. */
  freeNeighbours(c: Cell): Cell[] {
    return [
      { x: c.x + 1, z: c.z },
      { x: c.x - 1, z: c.z },
      { x: c.x, z: c.z + 1 },
      { x: c.x, z: c.z - 1 },
    ].filter((n) => this.isFree(n.x, n.z));
  }

  /** Chemin de a à b (cases comprises), ou null s'il n'y en a pas. */
  path(a: Cell, b: Cell): Cell[] | null {
    if (!this.isFree(a.x, a.z) || !this.isFree(b.x, b.z)) return null;
    const { w } = this;
    const n = this.w * this.d;
    const g = new Float32Array(n).fill(Infinity);
    const f = new Float32Array(n).fill(Infinity);
    const from = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const start = a.z * w + a.x;
    const goal = b.z * w + b.x;
    const h = (i: number) => {
      const dx = Math.abs((i % w) - b.x);
      const dz = Math.abs(Math.floor(i / w) - b.z);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    g[start] = 0;
    f[start] = h(start);
    const open: number[] = [start];
    while (open.length) {
      // Petite grille : une recherche linéaire du meilleur suffit
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const cur = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      if (cur === goal) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % w;
      const cz = Math.floor(cur / w);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.isFree(nx, nz)) continue;
          // En diagonale, les deux cases d'angle doivent être libres : on ne frôle pas les meubles
          if (dx && dz && (!this.isFree(cx + dx, cz) || !this.isFree(cx, cz + dz))) continue;
          const ni = nz * w + nx;
          if (closed[ni]) continue;
          const ng = g[cur] + (dx && dz ? Math.SQRT2 : 1);
          if (ng < g[ni]) {
            g[ni] = ng;
            f[ni] = ng + h(ni);
            from[ni] = cur;
            open.push(ni);
          }
        }
    }
    if (start !== goal && from[goal] < 0) return null;
    const out: Cell[] = [];
    for (let i = goal; i !== -1; i = i === start ? -1 : from[i]) out.push({ x: i % w, z: Math.floor(i / w) });
    return out.reverse();
  }
}
