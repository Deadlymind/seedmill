import type { Column, CompiledTable } from "./compile";
import { parseDateInput } from "./datefmt";
import type { Value } from "./types";

/** How the values of a column are spread, as far as a sample can tell. */
export interface ColumnStats {
  /** Rows that were looked at, evenly spread over the table. */
  looked: number;
  rows: number;
  blank: number;
  /** Different values among those that were looked at. */
  different: number;
  /** No value comes twice in the whole column. */
  unique: boolean;
  /** What is said here holds for every row: all were looked at, or the values leave no other way. */
  sure: boolean;
  form:
    | { is: "empty" }
    /** A few values that come again and again, the most frequent one first. */
    | { is: "values"; values: { value: Value; count: number }[]; others: number }
    /** Numbers and dates on a scale from low to high. */
    | { is: "scale"; of: "number" | "date" | "datetime" | "time"; low: number; high: number; middle: number; bins: number[]; /** Digits after the decimal sign, and whether zeros at the end are written. */ decimals?: number; fixed?: boolean }
    /** Texts, by their length. */
    | { is: "lengths"; low: number; high: number; bins: number[] };
}

/** Enough for most tables of a test, and still only a few milliseconds for a column. */
export const LOOKED_ROWS = 3000;
const BINS = 24;
/** Up to this many different values are shown one by one. */
const FEW = 12;

const timeOf = (text: string): number => {
  const parts = text.split(":").map(Number);
  return ((parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0)) * 1000;
};

/** The place of a value on a scale, or NaN when it has none. */
function placeOf(value: Value, kind: Column["kind"]): number {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  if (kind === "date" || kind === "datetime" || kind === "datetimetz") return parseDateInput(value);
  return kind === "time" ? timeOf(value) : NaN;
}

function binsOf(sorted: number[], whole: boolean): number[] {
  const low = sorted[0];
  const high = sorted[sorted.length - 1];
  // Whole numbers on a short scale get a bar each, so that no bar stands for more of them than its neighbour.
  const count = whole && high - low < BINS ? high - low + 1 : BINS;
  const bins = new Array<number>(count).fill(0);
  const width = whole && count === high - low + 1 ? count : high - low;
  for (const value of sorted) bins[width === 0 ? 0 : Math.min(count - 1, Math.floor(((value - low) / width) * count))]++;
  return bins;
}

export function columnStats(table: CompiledTable, index: number, limit = LOOKED_ROWS, reader = table.createReader()): ColumnStats {
  const column = table.columns[index];
  const { rows } = table;
  const looked = Math.min(rows, limit);
  const values: Value[] = [];
  const counts = new Map<Value, number>();
  let blank = 0;
  for (let k = 0; k < looked; k++) {
    // The first and the last row are always among them, so a column that counts up shows both of its ends.
    const value = reader.cell(looked < 2 ? 0 : Math.round((k * (rows - 1)) / (looked - 1)), index);
    if (value === null) {
      blank++;
      continue;
    }
    values.push(value);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const whole = looked === rows;
  const base = { looked, rows, blank, different: counts.size, unique: column.unique === true || (whole && counts.size === values.length), sure: whole };
  if (!values.length) return { ...base, form: { is: "empty" } };
  /** Nothing else can come up in the rows that were not looked at. */
  const known = whole || counts.size === (column.kind === "boolean" ? 2 : column.choices?.length);

  const scale = column.kind === "date" || column.kind === "datetime" || column.kind === "time" ? column.kind : column.kind === "datetimetz" ? "datetime" : ["integer", "bigint", "number"].includes(column.kind) ? "number" : null;
  // Things like "free, pro, team" and yes or no. Numbers belong on a scale, unless there are only a few of them.
  if (counts.size <= (scale ? 6 : FEW) && values.length >= counts.size * 2) {
    const sorted = [...counts].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
    return { ...base, sure: known, form: { is: "values", values: scale === "number" ? sorted.sort((a, b) => Number(a.value) - Number(b.value)) : sorted, others: 0 } };
  }
  if (scale) {
    const places = values.map((value) => placeOf(value, column.kind)).filter((place) => !Number.isNaN(place));
    if (places.length) {
      // A column that only counts up or down has its ends in the first and the last row.
      const sure = whole || (blank === 0 && (places.every((place, at) => !at || place >= places[at - 1]) || places.every((place, at) => !at || place <= places[at - 1])));
      places.sort((a, b) => a - b);
      const middle = places.length % 2 ? places[(places.length - 1) / 2] : (places[places.length / 2 - 1] + places[places.length / 2]) / 2;
      const decimals = scale === "number" && column.decimals !== undefined && column.decimals <= 3 ? column.decimals : undefined;
      return { ...base, sure, form: { is: "scale", of: scale, low: places[0], high: places[places.length - 1], middle, bins: binsOf(places, scale === "number" && places.every(Number.isInteger)), decimals, fixed: column.fixed } };
    }
  }
  const most = [...counts].sort((a, b) => b[1] - a[1]);
  // A long list with favourites: the first twelve, and the rest together.
  if (counts.size <= 60 && values.length >= counts.size * 4) {
    const shown = most.slice(0, FEW);
    return { ...base, sure: known, form: { is: "values", values: shown.map(([value, count]) => ({ value, count })), others: values.length - shown.reduce((sum, [, count]) => sum + count, 0) } };
  }
  const lengths = values.map((value) => String(value).length).sort((a, b) => a - b);
  return { ...base, form: { is: "lengths", low: lengths[0], high: lengths[lengths.length - 1], bins: binsOf(lengths, true) } };
}
