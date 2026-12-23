import { type Column, type CompiledSchema, type CompiledTable, compileSchema, MAX_ROWS, type RowReader, type Weed } from "./compile";
import { parseDateInput } from "./datefmt";
import { cellRoll, cellSeed, hashString, Rng } from "./rng";
import { hasWeeds } from "./schema";
import type { SchemaSpec, TableSpec, Value, WeedDoses } from "./types";

/**
 * Errors on purpose, to see whether an import or a clean-up finds them.
 *
 * Like every other value a weed is decided by the seed, the column and the row alone. So any row can be
 * made without the ones before it, and the page, the copy and the file always hold the same weeds.
 */
export type WeedKind = keyof WeedDoses;

export const WEED_KINDS: readonly WeedKind[] = ["missing", "doubled", "misspelt", "range", "broken"];

const isText = (column: Column): boolean => column.kind === "string" || column.kind === "text";
const isNumber = (column: Column): boolean => column.kind === "integer" || column.kind === "bigint" || column.kind === "number";
const isDate = (column: Column): boolean => column.kind === "date" || column.kind === "datetime" || column.kind === "datetimetz";

/** What can grow in a column. Primary keys stay clean: without them nobody could say which row is wrong. */
export function weedsFor(column: Column, clean = false): WeedKind[] {
  if (clean || column.primary) return [];
  if (column.references) return ["missing", "broken"];
  if (isText(column)) return ["missing", "misspelt"];
  if (isNumber(column) || isDate(column)) return ["missing", "range"];
  return ["missing"];
}

const NEIGHBOURS: Record<string, string> = { a: "sq", b: "vn", c: "xv", d: "sf", e: "wr", f: "dg", g: "fh", h: "gj", i: "uo", j: "hk", k: "jl", l: "k", m: "n", n: "bm", o: "ip", p: "o", q: "w", r: "et", s: "ad", t: "ry", u: "yi", v: "cb", w: "qe", x: "zc", y: "tu", z: "x", 0: "9", 1: "2", 2: "13", 3: "24", 4: "35", 5: "46", 6: "57", 7: "68", 8: "79", 9: "80" };

/** The text with one mistake, as people and careless exports make them. Never the same text. */
export function misspell(text: string, rng: Rng): string {
  const signs = Array.from(text);
  const places = signs.flatMap((sign, at) => (/[\p{L}\p{N}]/u.test(sign) ? [at] : []));
  if (!places.length) return `${text} `;
  const accent = signs.findIndex((sign) => /[\u00C0-\u00FF]/.test(sign));
  for (let attempt = 0; attempt < 8; attempt++) {
    const at = rng.pick(places);
    const sign = signs[at];
    const put = (...now: string[]): string => [...signs.slice(0, at), ...now, ...signs.slice(at + 1)].join("");
    let out = text;
    switch (rng.int(0, 9)) {
      case 0:
      case 1:
        // Two neighbours in the wrong order.
        if (places.includes(at + 1)) out = [...signs.slice(0, at), signs[at + 1], sign, ...signs.slice(at + 2)].join("");
        break;
      case 2:
      case 3:
        if (signs.length > 1) out = put();
        break;
      case 4:
        out = put(sign, sign);
        break;
      case 5: {
        const near = NEIGHBOURS[sign.toLowerCase()];
        if (near) out = put(sign === sign.toLowerCase() ? rng.pick([...near]) : rng.pick([...near]).toUpperCase());
        break;
      }
      case 6:
        out = text === text.toUpperCase() ? text.toLowerCase() : text.toUpperCase();
        break;
      case 7:
        out = `${text} `;
        break;
      case 8:
        out = ` ${text}`;
        break;
      default:
        // What becomes of an umlaut when a file is read with the wrong encoding.
        if (accent >= 0) out = [...signs.slice(0, accent), "\u00C3", String.fromCharCode(signs[accent].charCodeAt(0) - 0x40), ...signs.slice(accent + 1)].join("");
    }
    if (out !== text) return out;
  }
  return `${text} `;
}

const INT32 = 2147483647;

/** A number that cannot be right: the wrong sign, a slipped decimal point, or a row of nines. */
export function numberOutside(value: number, column: Column, low: number, high: number, rng: Rng): number {
  const digits = Math.max(1, String(Math.ceil(Math.max(Math.abs(low), Math.abs(high)))).length);
  const tries = [() => -value, () => value * 100, () => value * 1000, () => 10 ** (digits + rng.int(1, 2)) - 1, () => high + (high - low + 1) * rng.int(2, 9), () => low - (high - low + 1) * rng.int(2, 9)];
  const fits = (n: number): boolean => (n < low || n > high) && Math.abs(n) <= (column.kind === "integer" ? INT32 : Number.MAX_SAFE_INTEGER);
  const start = rng.int(0, tries.length - 1);
  for (let k = 0; k < tries.length; k++) {
    const raw = tries[(start + k) % tries.length]();
    const n = column.kind === "number" ? Number(raw.toFixed(column.decimals ?? 2)) : Math.round(raw);
    if (fits(n)) return n;
  }
  // The range fills all that a column of this kind can hold. One of its ends is as far out as it gets.
  return column.kind === "integer" ? (high < INT32 ? INT32 : -INT32) : high * 10 + 1;
}

const DAY = 86_400_000;

/** A date that cannot be right: a century off, or one of the dates that stand for "unknown". The time of day stays. */
export function dateOutside(value: string, low: number, high: number, rng: Rng): string {
  const year = Number(value.slice(0, 4));
  const rest = value.slice(10);
  // The 29th of February does not exist in every century.
  const day = value.slice(4, 10) === "-02-29" ? "-02-28" : value.slice(4, 10);
  const dates = [`${String(year + 100).padStart(4, "0")}${day}`, `${String(Math.max(1, year - 100)).padStart(4, "0")}${day}`, "1900-01-01", "1970-01-01", "9999-12-31", `${String(year + 1000).padStart(4, "0")}${day}`];
  const start = rng.int(0, dates.length - 1);
  for (let k = 0; k < dates.length; k++) {
    const date = dates[(start + k) % dates.length];
    const at = parseDateInput(date);
    if (date.length === 10 && (at < low - DAY || at > high + DAY)) return date + rest;
  }
  return `9999-12-31${rest}`;
}

/** The smallest and the largest value of a column, from its options or else from a sample. */
function rangeOf(table: CompiledTable, index: number): { low: number; high: number } {
  const column = table.columns[index];
  if (column.low !== undefined && column.high !== undefined) return { low: column.low, high: column.high };
  let low = Infinity;
  let high = -Infinity;
  const looked = Math.min(200, table.rows);
  const reader = table.createReader();
  for (let k = 0; k < looked; k++) {
    const value = reader.cell(Math.floor((k * table.rows) / looked), index);
    const place = typeof value === "number" ? value : typeof value === "string" && isDate(column) ? parseDateInput(value) : NaN;
    if (Number.isNaN(place)) continue;
    low = Math.min(low, place);
    high = Math.max(high, place);
  }
  if (low > high) return { low: 0, high: 0 };
  // A sample does not see the ends. So a value only counts as outside when it is far away.
  return { low: low - (high - low), high: high + (high - low) };
}

/** Makes keys that lead to no row of the table they point to. */
function keysToNowhere(parent: CompiledTable, index: number): (value: Value, rng: Rng) => Value {
  const column = parent.columns[index];
  const reader = parent.createReader();
  const ends = [reader.cell(0, index), reader.cell(parent.rows - 1, index)];
  if (isNumber(column)) {
    const { low, high } = column.primary ? { low: Math.min(...ends.map(Number)), high: Math.max(...ends.map(Number)) } : rangeOf(parent, index);
    return (_, rng) => {
      const above = Math.floor(high) + 1 + rng.int(0, 899);
      return column.kind === "integer" && above > INT32 ? Math.ceil(low) - 1 - rng.int(0, 899) : above;
    };
  }
  if (column.kind === "uuid") {
    return (value, rng) => {
      const hex = rng.hex(31);
      const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(12, 15)}-a${hex.slice(15, 18)}-${hex.slice(18, 30)}`;
      return typeof value === "string" && value !== value.toLowerCase() ? uuid.toUpperCase() : uuid;
    };
  }
  // Numbered keys such as INV-00042 go on after the last one. Any other text gets an end that no generator makes.
  const numbers = ends.map((end) => /^(.*?)(\d+)$/.exec(String(end)));
  const [first, last] = numbers;
  if (column.primary && first && last && first[1] === last[1]) {
    const top = Math.max(Number(first[2]), Number(last[2]));
    return (_, rng) => last[1] + String(top + 1 + rng.int(0, 899)).padStart(last[2].length, "0");
  }
  return (value, rng) => `${value}-x${rng.int(100, 999)}`;
}

interface Doubles {
  /** Rows of the finished table. */
  total: number;
  added: number;
  /** The row of the clean table that stands at this place. */
  origin(row: number): { row: number; doubled: boolean };
  /** The place where a row of the clean table stands. */
  place(row: number): number;
}

/** Spreads the doubled rows over the table: every stretch of it holds exactly one, somewhere. */
function doublesOf(rows: number, dose: number, base: number): Doubles {
  const added = Math.min(Math.max(0, MAX_ROWS - rows), Math.round((rows * dose) / 100));
  const total = rows + added;
  if (!added) return { total, added, origin: (row) => ({ row, doubled: false }), place: (row) => row };
  const begin = (k: number): number => Math.floor((k * total) / added);
  const at = (k: number): number => begin(k) + Math.floor(cellRoll(base, k) * (begin(k + 1) - begin(k)));
  const stretch = (row: number): number => {
    let k = Math.min(added - 1, Math.floor((row * added) / total));
    while (k + 1 < added && begin(k + 1) <= row) k++;
    while (begin(k) > row) k--;
    return k;
  };
  return {
    total,
    added,
    origin(row) {
      const k = stretch(row);
      const double = at(k);
      if (row !== double) return { row: row - k - (double < row ? 1 : 0), doubled: false };
      // It repeats one of the rows above it. At the very top there is none, so it goes before the first one.
      return { row: Math.floor(cellRoll(base ^ 0x5bd1e995, k) * (row - k)), doubled: true };
    },
    place(row) {
      let now = row;
      for (;;) {
        const k = stretch(now);
        const next = row + k + (at(k) <= now ? 1 : 0);
        if (next === now) return now;
        now = next;
      }
    },
  };
}

function plant(schema: SchemaSpec, index: number, spec: TableSpec, clean: CompiledTable, all: readonly CompiledTable[]): CompiledTable {
  const doses = spec.weeds as WeedDoses;
  const base = (name: string): number => hashString(`${schema.seed}\u0000${index}\u0002weed\u0000${name}`);
  const doubles = doublesOf(clean.rows, doses.doubled, base("doubled"));

  const plans = clean.columns.map((column, i) => {
    const kinds = weedsFor(column, spec.fields[i]?.clean).filter((kind) => doses[kind] > 0);
    const target = column.references && all.find((other) => other.name === column.references?.table);
    const wanted = target ? target.columns.findIndex((other) => other.name === column.references?.column) : -1;
    const possible = kinds.filter((kind) => kind !== "broken" || (target !== undefined && wanted >= 0 && target.rows > 0));
    return {
      base: base(`column\u0000${column.name}`),
      kinds: possible,
      share: possible.reduce((sum, kind) => sum + doses[kind], 0) / 100,
      range: possible.includes("range") ? rangeOf(clean, i) : { low: 0, high: 0 },
      nowhere: possible.includes("broken") && target ? keysToNowhere(target, wanted) : null,
    };
  });

  const columns = clean.columns.map((column, i) => ({
    ...column,
    // A weed can be a thousand times as large as the largest value, so a NUMERIC column needs the room.
    ...(plans[i].kinds.includes("range") && isNumber(column) ? { low: undefined, high: Math.max(1, Math.abs(plans[i].range.low), Math.abs(plans[i].range.high)) * 1000 } : {}),
    choices: plans[i].kinds.includes("misspelt") ? undefined : column.choices,
    nullable: column.nullable || plans[i].kinds.includes("missing"),
    primary: column.primary && !doubles.added,
    unique: column.unique && !doubles.added && !plans[i].kinds.includes("broken"),
    references: plans[i].kinds.includes("broken") ? undefined : column.references,
  }));

  const createWeeder = (): { cell(origin: number, i: number, value: Value): { kind: WeedKind; value: Value } | null } => {
    const rng = new Rng();
    return {
      cell(origin, i, value) {
        const plan = plans[i];
        if (!plan.share || value === null) return null;
        let roll = cellRoll(plan.base, origin);
        if (roll >= plan.share) return null;
        const kind = plan.kinds.find((one) => (roll -= doses[one] / 100) < 0) ?? plan.kinds[plan.kinds.length - 1];
        rng.reseed(cellSeed(plan.base ^ 0x2545f491, origin));
        switch (kind) {
          case "misspelt":
            return { kind, value: misspell(String(value), rng) };
          case "range":
            return { kind, value: typeof value === "number" ? numberOutside(value, clean.columns[i], plan.range.low, plan.range.high, rng) : dateOutside(String(value), plan.range.low, plan.range.high, rng) };
          case "broken":
            return { kind, value: plan.nowhere ? plan.nowhere(value, rng) : value };
          default:
            return { kind: "missing", value: null };
        }
      },
    };
  };

  const createReader = (): RowReader => {
    const from = clean.createReader();
    const weeder = createWeeder();
    return {
      row(at) {
        const { row } = doubles.origin(at);
        const values = from.row(row);
        for (let i = 0; i < values.length; i++) {
          const weed = weeder.cell(row, i, values[i]);
          if (weed) values[i] = weed.value;
        }
        return values;
      },
      cell(at, i) {
        const { row } = doubles.origin(at);
        const value = from.cell(row, i);
        const weed = weeder.cell(row, i, value);
        return weed ? weed.value : value;
      },
    };
  };
  const main = createReader();
  const cleanReader = clean.createReader();
  const weeder = createWeeder();

  return {
    ...clean,
    rows: doubles.total,
    columns,
    row: main.row,
    cell: main.cell,
    createReader,
    planted: {
      clean,
      doubled: doubles.added,
      inRow(at) {
        const { row, doubled } = doubles.origin(at);
        // What is wrong with the row it repeats is told there.
        if (doubled) return [{ kind: "doubled", row: at, column: -1, before: null, after: null, of: doubles.place(row) }];
        return cleanReader.row(row).flatMap((before, column): Weed[] => {
          const weed = weeder.cell(row, column, before);
          return weed ? [{ kind: weed.kind, row: at, column, before, after: weed.value }] : [];
        });
      },
    },
  };
}

/** The tables of a schema as they are shown, copied and exported: with the weeds, if there are any. */
export function growGarden(schema: SchemaSpec): CompiledSchema {
  const { tables, ok } = compileSchema(schema);
  if (!schema.tables.some((table) => hasWeeds(table.weeds))) return { tables, ok };
  return { tables: tables.map((table, i) => (hasWeeds(schema.tables[i].weeds) ? plant(schema, i, schema.tables[i], table, tables) : table)), ok };
}

/** What was planted, row by row. */
export function* weedsOf(table: CompiledTable, from = 0, to = table.rows): Generator<Weed> {
  if (!table.planted) return;
  for (let row = from; row < Math.min(to, table.rows); row++) yield* table.planted.inRow(row);
}

export type WeedCounts = Record<WeedKind, number>;

export function countWeeds(table: CompiledTable, to = table.rows): WeedCounts {
  const counts: WeedCounts = { missing: 0, doubled: 0, misspelt: 0, range: 0, broken: 0 };
  for (const { kind } of weedsOf(table, 0, to)) counts[kind]++;
  return counts;
}
