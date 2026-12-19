/**
 * Seeded randomness.
 *
 * Every cell gets its own short random stream, derived from (seed, table, field name, row).
 * That makes generation random-access: row 900,000 can be produced without producing the
 * rows before it, a column does not change when another column is added or removed, and the
 * preview always matches the exported file.
 */

/** 32-bit string hash (xmur3 style). */
export function hashString(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** MurmurHash3 finaliser: spreads the bits of a 32-bit integer. */
export function mix32(n: number): number {
  let h = n | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** State for the stream of one cell: a field's base hash combined with the row index. */
export function cellSeed(base: number, row: number): number {
  return mix32(base ^ Math.imul(row + 1, 0x9e3779b1));
}

/** A number in [0, 1) for (base, row) without creating a generator. Used for "percent blank". */
export function cellRoll(base: number, row: number): number {
  return mix32(cellSeed(base, row) ^ 0x51ed270b) / 4294967296;
}

/** mulberry32. Small, fast and good enough for mock data. Not for cryptography. */
export class Rng {
  private s = 0;

  constructor(state = 0) {
    this.s = state | 0;
  }

  reseed(state: number): this {
    this.s = state | 0;
    return this;
  }

  /** Unsigned 32-bit integer. */
  u32(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Float in [0, 1). */
  next(): number {
    return this.u32() / 4294967296;
  }

  /** Float in [0, 1) with 53 random bits, for ranges wider than 2^32. */
  next53(): number {
    const hi = this.u32() >>> 5;
    const lo = this.u32() >>> 6;
    return (hi * 67108864 + lo) / 9007199254740992;
  }

  /** Integer in [min, max], both inclusive. */
  int(min: number, max: number): number {
    if (max < min) [min, max] = [max, min];
    const span = max - min + 1;
    const r = span > 4294967296 ? this.next53() : this.next();
    return Math.min(max, min + Math.floor(r * span));
  }

  /** Float in [min, max). */
  float(min: number, max: number): number {
    if (max < min) [min, max] = [max, min];
    return min + this.next53() * (max - min);
  }

  bool(probability = 0.5): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Standard normal value (Box-Muller). */
  normal(): number {
    const u1 = this.next() || 1e-12;
    const u2 = this.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /** `count` lowercase hex digits. */
  hex(count: number): string {
    let out = "";
    while (out.length < count) out += this.u32().toString(16).padStart(8, "0");
    return out.slice(0, count);
  }
}

/** A random seed for the "new seed" button. This one is not seeded, on purpose. */
export function randomSeed(): string {
  const words = ["amber", "barley", "cedar", "delta", "ember", "fennel", "grain", "hazel", "iris", "juniper", "kernel", "linden", "millet", "nettle", "oat", "poppy", "quinoa", "rye", "sorrel", "thistle", "umber", "vetch", "wheat", "yarrow"];
  const cryptoObj = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;
  const pair = new Uint32Array(2);
  if (cryptoObj?.getRandomValues) cryptoObj.getRandomValues(pair);
  else {
    pair[0] = Math.floor(Math.random() * 4294967296);
    pair[1] = Math.floor(Math.random() * 4294967296);
  }
  return `${words[pair[0] % words.length]}-${(pair[1] % 9000) + 1000}`;
}
