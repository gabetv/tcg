export const PER_PAGE = 9;
export const pageOf = (num: number) => Math.floor((num - 1) / PER_PAGE);
export const slotOf = (num: number) => (num - 1) % PER_PAGE;
export const pageCount = (size: number) => Math.ceil(size / PER_PAGE);

export interface AddResult {
  num: number;
  isNew: boolean;
  count: number;
}

export class Collection {
  private counts = new Map<number, number>();

  constructor(readonly size: number) {}

  add(nums: number[]): AddResult[] {
    return nums.map((num) => {
      const before = this.counts.get(num) ?? 0;
      this.counts.set(num, before + 1);
      return { num, isNew: before === 0, count: before + 1 };
    });
  }

  clear() {
    this.counts.clear();
  }

  /** Retire n exemplaires (vente). Renvoie le nombre réellement retiré. */
  remove(num: number, n = 1): number {
    const have = this.count(num);
    const taken = Math.max(0, Math.min(have, n));
    if (have - taken > 0) this.counts.set(num, have - taken);
    else this.counts.delete(num);
    return taken;
  }

  /** Numéros possédés, triés. */
  nums(): number[] {
    return [...this.counts.keys()].sort((a, b) => a - b);
  }

  count(num: number): number {
    return this.counts.get(num) ?? 0;
  }

  get owned(): number {
    return this.counts.size;
  }

  get complete(): boolean {
    return this.owned === this.size;
  }

  toJSON(): Record<string, number> {
    return Object.fromEntries(this.counts);
  }

  /** Relit une sauvegarde ; ignore toute entrée invalide plutôt que de planter. */
  static fromJSON(size: number, data: unknown): Collection {
    const c = new Collection(size);
    if (data && typeof data === 'object') {
      for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
        const num = Number(k);
        if (Number.isInteger(num) && num >= 1 && num <= size && typeof v === 'number' && Number.isInteger(v) && v > 0) {
          c.counts.set(num, v);
        }
      }
    }
    return c;
  }
}
