import type { CompiledSchema, CompiledTable } from "../compile";
import type { Value } from "../types";
import { supportsAllTables, type ExportOptions } from "./options";
import { csvWriter, jsonWriter, sqlTransaction, sqlWriter, xmlWriter, type TableWriter } from "./text";
import { sheetNames, XLSX_MAX_ROWS, XlsxStream, type SheetPlan } from "./xlsx";

export * from "./options";
export { XLSX_MAX_ROWS } from "./xlsx";

export interface OutputPiece {
  data: string | Uint8Array;
  /** Rows written so far, over all tables. */
  rowsDone: number;
}

export interface OutputSettings {
  /** Rows generated per piece. */
  chunkRows?: number;
  /** Stop each table after this many rows (used for previews and size estimates). */
  rowLimit?: number;
}

/** The tables an export covers: all of them when the format can hold several, otherwise the active one. */
export function exportTables(compiled: CompiledSchema, activeIndex: number, o: ExportOptions): CompiledTable[] {
  if (o.allTables && supportsAllTables(o) && compiled.tables.length > 1) return compiled.tables;
  const active = compiled.tables[activeIndex] ?? compiled.tables[0];
  return active ? [active] : [];
}

function* batches(table: CompiledTable, rows: number, chunkRows: number): Generator<Value[][]> {
  for (let start = 0; start < rows; start += chunkRows) {
    const end = Math.min(rows, start + chunkRows);
    const batch: Value[][] = new Array(end - start);
    for (let r = start; r < end; r++) batch[r - start] = table.row(r);
    yield batch;
  }
}

/**
 * Produces the export piece by piece. Text formats yield strings, XLSX yields bytes.
 * The same function drives the live preview, the copy button and the download.
 */
export function* generateOutput(tables: CompiledTable[], o: ExportOptions, settings: OutputSettings = {}): Generator<OutputPiece, void, void> {
  const chunkRows = Math.max(1, settings.chunkRows ?? 2000);
  const limit = settings.rowLimit ?? Infinity;
  const rowsOf = (t: CompiledTable) => Math.min(t.rows, limit);
  let done = 0;

  if (o.format === "xlsx") {
    // A table with more rows than a sheet can hold continues on further sheets.
    const perSheet = XLSX_MAX_ROWS - 1;
    const parts: { table: CompiledTable; start: number; count: number }[] = [];
    for (const table of tables) {
      const rows = rowsOf(table);
      for (let start = 0; start === 0 || start < rows; start += perSheet) parts.push({ table, start, count: Math.min(perSheet, rows - start) });
    }
    const names = sheetNames(parts.map((p) => (p.start === 0 ? p.table.name : `${p.table.name} ${Math.floor(p.start / perSheet) + 1}`)));
    const plan: SheetPlan[] = parts.map((p, i) => ({ name: names[i], columns: p.table.columns }));
    const stream = new XlsxStream(plan);
    for (let i = 0; i < parts.length; i++) {
      const { table, start, count } = parts[i];
      stream.beginSheet(i, true);
      for (let offset = 0; offset < count; offset += chunkRows) {
        const size = Math.min(chunkRows, count - offset);
        const batch: Value[][] = new Array(size);
        for (let r = 0; r < size; r++) batch[r] = table.row(start + offset + r);
        stream.writeRows(batch);
        done += size;
        for (const data of stream.take()) yield { data, rowsDone: done };
      }
      stream.endSheet();
    }
    stream.end();
    for (const data of stream.take()) yield { data, rowsDone: done };
    return;
  }

  const many = tables.length > 1;
  const transaction = o.format === "sql" && o.sql.transaction ? sqlTransaction(o.sql.dialect) : null;
  if (transaction) yield { data: transaction.begin, rowsDone: 0 };
  if (o.format === "json" && many) yield { data: "{\n", rowsDone: 0 };

  for (let index = 0; index < tables.length; index++) {
    const table = tables[index];
    let writer: TableWriter;
    switch (o.format) {
      case "tsv":
        writer = csvWriter(table.columns, { ...o.csv, delimiter: "\t" });
        break;
      case "json":
        writer = jsonWriter(table.columns, o.json, many ? { key: table.name, last: index === tables.length - 1 } : {});
        break;
      case "sql":
        writer = sqlWriter(table.name, table.columns, o.sql);
        break;
      case "xml":
        writer = xmlWriter(table.name, table.columns, o.xml);
        break;
      default:
        writer = csvWriter(table.columns, o.csv);
    }
    const head = writer.head();
    if (head) yield { data: head, rowsDone: done };
    for (const batch of batches(table, rowsOf(table), chunkRows)) {
      done += batch.length;
      yield { data: writer.rows(batch), rowsDone: done };
    }
    const tail = writer.tail() + (o.format === "sql" && index < tables.length - 1 ? "\n" : "");
    if (tail) yield { data: tail, rowsDone: done };
  }

  if (o.format === "json" && many) yield { data: "}\n", rowsDone: done };
  if (transaction) yield { data: transaction.commit, rowsDone: done };
}

/** The whole output of a text format as one string. Only for small row counts. */
export function renderText(tables: CompiledTable[], o: ExportOptions, settings: OutputSettings = {}): string {
  let out = "";
  for (const piece of generateOutput(tables, o, settings)) {
    if (typeof piece.data === "string") out += piece.data;
  }
  return out;
}

const encoder = new TextEncoder();

/** A rough size for the finished file, from a sample of the first rows. */
export function estimateBytes(tables: CompiledTable[], o: ExportOptions, sampleRows = 200): number {
  let total = 0;
  for (const table of tables) {
    if (table.rows === 0) continue;
    const sample = Math.min(sampleRows, table.rows);
    let bytes = 0;
    for (const piece of generateOutput([table], o, { rowLimit: sample, chunkRows: sample })) {
      bytes += typeof piece.data === "string" ? encoder.encode(piece.data).length : piece.data.length;
    }
    total += (bytes / sample) * table.rows;
  }
  return Math.round(total);
}
