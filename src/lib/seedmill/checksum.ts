import type { CompiledTable } from "./compile";

/** 53 bits from any amount of text (cyrb53). Enough to tell two sets of data apart, not for secrets. */
export class Checksum {
  private a = 0xdeadbeef;
  private b = 0x41c6ce57;

  add(text: string): this {
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      this.a = Math.imul(this.a ^ code, 2654435761);
      this.b = Math.imul(this.b ^ code, 1597334677);
    }
    return this;
  }

  value(): number {
    let { a, b } = this;
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 4294967296 * (2097151 & b) + (a >>> 0);
  }
}

/** Rows of each table that go into the checksum of a garden. More rows of the same garden keep the same one. */
export const CHECKED_ROWS = 1000;

/** A number that changes with any value in the first thousand rows of any table. */
export function gardenChecksum(tables: readonly CompiledTable[], rows = CHECKED_ROWS): number {
  const sum = new Checksum();
  for (const table of tables) {
    sum.add(`${table.name}\u0000${table.columns.map((column) => column.name).join("\u0000")}\n`);
    const reader = table.createReader();
    for (let row = 0; row < Math.min(rows, table.rows); row++) sum.add(JSON.stringify(reader.row(row)));
  }
  return sum.value();
}

const letters = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** The checksum in letters that nobody mixes up, in two groups of four: "7K2M-Q9XA". */
export function checksumCode(sum: number): string {
  let out = "";
  for (let i = 0, rest = sum; i < 8; i++, rest = Math.floor(rest / 32)) out += (i === 4 ? "-" : "") + letters[rest % 32];
  return out;
}
