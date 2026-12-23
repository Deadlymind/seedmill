import type { Value } from "../types";
import { type Fact, type FactTable, ReadError, type Said } from "./facts";

/** Reads rows: CSV in its many kinds, JSON, and JSON with one object per line. */

/** Rows that are looked at. More would not change the picture. */
export const SAMPLE_ROWS = 2000;

const factsOf = (columns: Map<string, Value[]>, rows: number): Fact[] =>
  [...columns].map(([name, values]) => {
    const all = values.length < rows ? [...values, ...new Array<null>(rows - values.length).fill(null)] : values;
    return { name, kind: "unknown", nullable: all.some((value) => value === null), values: all };
  });

/** Splits CSV by RFC 4180, and forgives what is common: other delimiters, blank lines, quotes in the middle. */
export function parseTable(text: string, delimiter: string, limit = SAMPLE_ROWS + 1): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let wasQuoted = false;
  const endCell = () => {
    row.push(wasQuoted ? cell : cell.trim());
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length && rows.length < limit; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === "" && !wasQuoted) {
      quoted = wasQuoted = true;
      cell = "";
    } else if (c === delimiter) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (rows.length < limit && (cell !== "" || row.length || wasQuoted)) endRow();
  return rows;
}

/** The delimiter that splits the first lines into the same number of cells, and into the most of them. */
export function findDelimiter(text: string): string {
  let best = ",";
  let most = 1;
  for (const delimiter of ["\t", ";", ",", "|"]) {
    const rows = parseTable(text, delimiter, 20);
    const width = rows[0]?.length ?? 1;
    const even = rows.filter((row) => row.length === width).length / Math.max(1, rows.length);
    if (width > most && even >= 0.8) {
      best = delimiter;
      most = width;
    }
  }
  return best;
}

export function readCsv(text: string, name: string): { tables: FactTable[]; notes: Said[] } {
  // Excel writes the delimiter into the first line when it is asked to: "sep=;".
  const plain = text.replace(/^\uFEFF/, "").replace(/^sep=.\r?\n/i, "");
  const rows = parseTable(plain, findDelimiter(plain));
  if (!rows.length) throw new ReadError("There is nothing to read in this text.");
  const width = Math.max(...rows.map((row) => row.length));
  if (rows.length < 2 && width < 2) throw new ReadError("This is no table, no JSON and no definition that can be read.");
  const notes: Said[] = [];
  // A first line with numbers or blanks in it is a row, not a header.
  const header = rows[0].length === width && rows[0].every((cell) => cell !== "" && !/^-?\d+([.,]\d+)?$/.test(cell)) && new Set(rows[0]).size === width;
  if (!header) notes.push({ text: "The first line looks like data, so the columns are numbered." });
  const body = header ? rows.slice(1) : rows;
  const columns = new Map<string, Value[]>();
  for (let i = 0; i < width; i++) columns.set(header ? rows[0][i] : `column_${i + 1}`, body.map((row) => (row[i] === undefined || row[i] === "" || /^(null|n\/a|\\N)$/i.test(row[i]) ? null : row[i])));
  return { tables: [{ name, facts: factsOf(columns, body.length), sampled: body.length }], notes };
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);

function readRows(name: string, rows: readonly Row[], left: Set<string>): FactTable {
  const columns = new Map<string, Value[]>();
  const looked = rows.slice(0, SAMPLE_ROWS);
  looked.forEach((row, at) => {
    const put = (path: string, value: unknown, depth: number) => {
      if (isRow(value) && depth < 5) {
        for (const [key, inner] of Object.entries(value)) put(`${path}.${key}`, inner, depth + 1);
        return;
      }
      if (typeof value === "object" && value !== null) {
        left.add(path);
        return;
      }
      const values = columns.get(path) ?? [];
      // Rows before this one that did not have the key are blank there.
      while (values.length < at) values.push(null);
      values.push(value as Value);
      columns.set(path, values);
    };
    for (const [key, value] of Object.entries(row)) put(key, value, 0);
  });
  // { "address": null } next to { "address": { "city": … } } is the same column seen twice.
  for (const path of [...columns.keys()]) if ([...columns.keys()].some((other) => other.startsWith(`${path}.`)) && columns.get(path)?.every((value) => value === null)) columns.delete(path);
  return { name, facts: factsOf(columns, looked.length), sampled: looked.length };
}

export function readJson(json: unknown, name: string): { tables: FactTable[]; notes: Said[] } {
  const left = new Set<string>();
  const tables: FactTable[] = [];
  if (Array.isArray(json)) {
    const rows = json.filter(isRow);
    if (!rows.length) throw new ReadError("A list needs objects in it, one for each row.");
    tables.push(readRows(name, rows, left));
  } else if (isRow(json)) {
    const lists = Object.entries(json).filter(([, value]) => Array.isArray(value) && value.some(isRow)) as [string, unknown[]][];
    // { "users": [...], "orders": [...] } holds tables. A single object with a list somewhere in it is one row.
    const rest = Object.entries(json).filter(([key]) => !lists.some(([list]) => list === key));
    if (lists.length && (lists.length > 1 || rest.length <= 4)) for (const [key, rows] of lists) tables.push(readRows(key, rows.filter(isRow), left));
    else tables.push(readRows(name, [json], left));
  }
  const found = tables.filter((table) => table.facts.length);
  if (!found.length) throw new ReadError("There are no rows with values in this JSON.");
  return { tables: found, notes: left.size ? [{ text: "Lists have no place in a table. Left out: {names}.", values: { names: [...left].join(", ") } }] : [] };
}

/** One object per line, or null when that is not what the text is. */
export function parseLines(text: string): Row[] | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length || !lines.every((line) => line.trim().startsWith("{"))) return null;
  try {
    const rows = lines.slice(0, SAMPLE_ROWS).map((line) => JSON.parse(line) as unknown);
    return rows.every(isRow) ? rows : null;
  } catch {
    return null;
  }
}
