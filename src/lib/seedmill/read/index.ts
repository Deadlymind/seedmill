import { MAX_FIELDS, MAX_ROWS, MAX_TABLES } from "../compile";
import { defaultOptions } from "../fields";
import { newId, normalizeSchema, uniqueName } from "../schema";
import type { SchemaSpec, TableSpec } from "../types";
import { readPrisma, readTypeScript } from "./code";
import { type FactTable, ReadError, type ReadTable, type Said } from "./facts";
import { connect, guessColumns, untangle } from "./guess";
import { isJsonSchema, readJsonSchema } from "./json-schema";
import { parseLines, readCsv, readJson } from "./sample";
import { readSql } from "./sql";

export { type ReadColumn, type ReadTable, ReadError, type Said } from "./facts";

export type ReadKind = "sql" | "json" | "csv" | "typescript" | "prisma" | "jsonschema" | "seedmill";

export interface ReadResult {
  kind: ReadKind;
  tables: ReadTable[];
  notes: Said[];
  /** For a schema of this app: it needs no guessing. */
  schema?: SchemaSpec;
}

/** Texts beyond this are cut: a schema is small, and of a sample the beginning is enough. */
export const READ_LIMIT = 5_000_000;

/** Rows for a table without a sample. Tables that point to others are usually longer. */
const rowsFor = (table: FactTable): number => (table.sampled >= 100 ? Math.min(MAX_ROWS, table.sampled) : table.facts.some((fact) => fact.references) ? 300 : 100);

/** A table with at most one row for each row of another table cannot be longer than that one. */
function shortened(tables: ReadTable[]): ReadTable[] {
  const rows = new Map(tables.map((table) => [table.name, table.rows]));
  // One table can follow the other, so what is known is passed on until nothing changes.
  for (let again = tables.length; again > 0; again--) {
    for (const { name, columns } of tables) for (const { type, options } of columns) if (type === "foreign_key" && options.distribution === "one" && options.table !== name) rows.set(name, Math.min(rows.get(name) ?? 0, rows.get(String(options.table)) ?? 0));
  }
  return tables.map((table) => ({ ...table, rows: rows.get(table.name) ?? table.rows }));
}

function understand(raw: string, name: string): { kind: ReadKind; tables: FactTable[]; notes: Said[]; schema?: SchemaSpec } {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) throw new ReadError("There is nothing to read in this text.");
  if (text.startsWith("{") || text.startsWith("[")) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      const rows = parseLines(text);
      // A type without its name, or the middle of a file.
      if (!rows) throw new ReadError("This looks like JSON, but it is not complete.");
      json = rows;
    }
    if (json && typeof json === "object" && !Array.isArray(json) && ("tables" in json || "fields" in json)) {
      const source = json as { tables?: unknown; fields?: unknown };
      const list = Array.isArray(source.tables) ? source.tables : [json];
      const ours = list.some((table) => Array.isArray((table as { fields?: unknown } | null)?.fields) && ((table as { fields: unknown[] }).fields).some((field) => typeof (field as { type?: unknown } | null)?.type === "string"));
      if (ours) return { kind: "seedmill", tables: [], notes: [], schema: normalizeSchema(json) };
    }
    if (isJsonSchema(json)) return { kind: "jsonschema", ...readJsonSchema(json, name) };
    return { kind: "json", ...readJson(json, name) };
  }
  if (/\bcreate\s+(?:\w+\s+){0,3}table\b/i.test(text)) return { kind: "sql", ...readSql(text) };
  if (/^\s*(model|enum)\s+\w+\s*\{/m.test(text) && /^\s*model\s+\w+\s*\{\s*\n/m.test(text)) return { kind: "prisma", ...readPrisma(text) };
  if (/\b(interface|class)\s+[A-Za-z_$][\w$]*[^\n{]*\{|\btype\s+[A-Za-z_$][\w$]*[^=\n]*=\s*\{/.test(text)) return { kind: "typescript", ...readTypeScript(text) };
  return { kind: "csv", ...readCsv(text, name) };
}

/** Reads a definition or a sample and proposes a field for every column. Throws a ReadError when there is nothing in it. */
export function readSchema(raw: string, name = "rows"): ReadResult {
  const text = raw.slice(0, READ_LIMIT);
  const { kind, tables, notes, schema } = understand(text, name);
  const all = [...notes];
  if (raw.length > text.length) all.push({ text: "The text was very long. Only its beginning was read." });
  if (schema) return { kind, tables: [], notes: all, schema };
  const full = tables.filter((table) => table.facts.length);
  if (!full.length) throw new ReadError("There is no table with columns in this text.");
  if (full.length > MAX_TABLES) all.push({ text: "Only the first {count} tables were read.", values: { count: MAX_TABLES } });
  const kept = full.slice(0, MAX_TABLES);
  if (kept.some((table) => table.facts.length > MAX_FIELDS)) all.push({ text: "Only the first {count} columns of a table were read.", values: { count: MAX_FIELDS } });
  const free = untangle(connect(kept.map((table) => ({ ...table, facts: table.facts.slice(0, MAX_FIELDS) }))));
  const read = shortened(free.tables.map((table) => ({ name: table.name, rows: rowsFor(table), columns: guessColumns(table) })));
  const loose = read.flatMap((table) => table.columns.filter((column) => column.loose).map((column) => `${table.name}.${column.name}`));
  if (loose.length) free.notes.push({ text: "These columns do not follow every rule of the definition: {names}.", values: { names: loose.join(", ") } });
  return { kind, notes: [...all, ...free.notes], tables: read };
}

/** The tables as a schema can hold them. Names that differ only in their case would be the same column. */
export function tablesFrom(read: readonly ReadTable[]): TableSpec[] {
  const taken: string[] = [];
  return read.map((table) => {
    const name = uniqueName(table.name.trim().slice(0, 64) || "table", taken);
    taken.push(name);
    const fields: string[] = [];
    return {
      id: newId("t"),
      name,
      rows: table.rows,
      fields: table.columns.map((column) => {
        const own = uniqueName(column.name.trim().slice(0, 100) || "column", fields);
        fields.push(own);
        return { id: newId("f"), name: own, type: column.type, blank: column.blank, options: { ...defaultOptions(column.type), ...column.options } };
      }),
    };
  });
}
