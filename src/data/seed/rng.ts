/** Deterministic PRNG so every reset produces the same demo dataset. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private r: () => number;
  constructor(seed: number) {
    this.r = mulberry32(seed);
  }
  next() {
    return this.r();
  }
  float(min: number, max: number) {
    return min + (max - min) * this.r();
  }
  int(min: number, max: number) {
    return Math.floor(min + (max - min + 1) * this.r());
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.r() * arr.length)];
  }
  chance(p: number) {
    return this.r() < p;
  }
  weighted<T>(items: readonly [T, number][]): T {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let x = this.r() * total;
    for (const [v, w] of items) {
      x -= w;
      if (x <= 0) return v;
    }
    return items[items.length - 1][0];
  }
  shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** Approximately normal (Irwin–Hall) */
  normal(mean: number, sd: number) {
    let s = 0;
    for (let i = 0; i < 6; i++) s += this.r();
    return mean + (s - 3) * sd * Math.SQRT2;
  }
}

/** Valid-format IMO number (7 digits, check digit) — simulated, not a real ship lookup. */
export function imoWithCheck(six: number) {
  const digits = String(six).padStart(6, '0').split('').map(Number);
  const sum = digits.reduce((s, d, i) => s + d * (7 - i), 0);
  return `${digits.join('')}${sum % 10}`;
}
