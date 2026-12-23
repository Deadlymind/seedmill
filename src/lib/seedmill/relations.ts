import type { Column, CompiledTable } from "./compile";
import type { Value } from "./types";

/** A foreign key: a column of one table whose values come from a column of another table, or of the same one. */
export interface Relation {
  /** Place of the table with the key, and of the key in it. */
  child: number;
  key: number;
  /** Place of the table it points to, and of the column in it. */
  parent: number;
  column: number;
}

type Named = { name: string; columns: readonly Column[] };

/** Weeds take the rule off a column that breaks it. What the key was meant to point to is still there, in the clean table. */
export function relationsOf(tables: readonly (Named & Pick<Partial<CompiledTable>, "planted">)[]): Relation[] {
  return tables.flatMap((table, child) =>
    (table.planted?.clean ?? table).columns.flatMap(({ references }, key) => {
      if (!references) return [];
      const parent = tables.findIndex((other) => other.name === references.table);
      const column = parent < 0 ? -1 : tables[parent].columns.findIndex((other) => other.name === references.column);
      return column < 0 ? [] : [{ child, key, parent, column }];
    }),
  );
}

/** Tables in an order in which every key finds its row: what is pointed to comes first. The rest stays as it is. */
export function parentsFirst<T extends Named>(tables: readonly T[]): T[] {
  const out: T[] = [];
  const seen = new Set<T>();
  const visit = (table: T) => {
    if (seen.has(table)) return;
    seen.add(table);
    for (const { references } of table.columns) {
      const parent = references && tables.find((other) => other.name === references.table);
      if (parent && parent !== table) visit(parent);
    }
    out.push(table);
  };
  tables.forEach(visit);
  return out;
}

/** What counting the rows of a relation found. */
export interface LinkReport {
  /** Rows with a key: how many there are, and how many were looked at. */
  rows: number;
  checked: number;
  blank: number;
  /** Keys that lead to no row, and the first of them. */
  lost: number;
  firstLost: { row: number; value: Value } | null;
  /** Rows of the other table, and how many of them nobody points to. */
  parents: number;
  childless: number;
  /** Rows per row of the other table. */
  least: number;
  most: number;
  average: number;
  /** How many rows of the other table have none, one, two … of them. A bar counts `width` numbers together. */
  spread: { width: number; counts: number[] };
}
const BARS = 24;

/** More would not fit into the memory of a phone. Whoever shows the report has to say so. */
export const CHECK_LIMIT = 1_000_000;

/** Looks up every key in the finished table it points to. */
export function checkLink(tables: readonly CompiledTable[], { child, key, parent, column }: Relation, limit = CHECK_LIMIT): LinkReport {
  const from = tables[child].createReader();
  const to = tables[parent].createReader();
  const rows = tables[child].rows;
  const parents = Math.min(tables[parent].rows, limit);
  const children = new Map<Value, number>();
  for (let row = 0; row < parents; row++) {
    const value = to.cell(row, column);
    if (value !== null) children.set(value, 0);
  }
  const checked = Math.min(rows, limit);
  let blank = 0;
  let lost = 0;
  let firstLost: LinkReport["firstLost"] = null;
  for (let row = 0; row < checked; row++) {
    const value = from.cell(row, key);
    if (value === null) {
      blank++;
      continue;
    }
    const count = children.get(value);
    if (count === undefined) {
      lost++;
      firstLost ??= { row, value };
    } else children.set(value, count + 1);
  }
  let childless = 0;
  let least = Infinity;
  let most = 0;
  for (const count of children.values()) {
    if (count === 0) childless++;
    if (count < least) least = count;
    if (count > most) most = count;
  }
  const width = Math.ceil((most + 1) / BARS);
  const counts = new Array<number>(Math.floor(most / width) + 1).fill(0);
  for (const count of children.values()) counts[Math.floor(count / width)]++;
  const found = checked - blank - lost;
  return { rows, checked, blank, lost, firstLost, parents: tables[parent].rows, childless, least: children.size ? least : 0, most, average: children.size ? found / children.size : 0, spread: { width, counts } };
}
