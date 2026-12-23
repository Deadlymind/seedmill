import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";
import type { CompiledSchema, CompiledTable } from "../compile";
import { parentsFirst } from "../relations";
import type { Value } from "../types";
import { codeNames, PRISMA_TAIL, prismaHead, prismaModels, prismaWriter, typescriptWriter } from "./code";
import { type ExportOptions, formatOf, isPacked, tableExtension } from "./options";
import { ParquetStream } from "./parquet";
import { csvWriter, jsonWriter, sqlDrops, sqlTransaction, sqlWriter, xmlWriter, type TableWriter } from "./text";
import { sheetNames, TOO_LARGE, XLSX_MAX_ROWS, XlsxStream, ZIP_DATE, ZIP_LIMIT, type SheetPlan } from "./xlsx";

export * from "./options";
export { parquetSchema } from "./parquet";
export { XLSX_MAX_ROWS } from "./xlsx";

export interface OutputPiece {
  data: string | Uint8Array;
  /** Rows written so far, over all tables. */
  rowsDone: number;
}

/** What did not make it into the file as it was. */
export interface OutputReport {
  /** Texts that Excel cannot hold in full. */
  cut: number;
  /** Values of a formula that do not fit the type of their column, and are blank in the file. */
  unfit: number;
}

export interface OutputSettings {
  /** Rows generated per piece. */
  chunkRows?: number;
  /** Stop each table after this many rows (used for previews and size estimates). */
  rowLimit?: number;
}

type Output = Generator<OutputPiece, OutputReport, void>;

const NOTHING_LOST: OutputReport = { cut: 0, unfit: 0 };

/** The tables an export covers: all of them when asked, otherwise the active one. */
export function exportTables(compiled: CompiledSchema, activeIndex: number, o: ExportOptions): CompiledTable[] {
  if (o.allTables && compiled.tables.length > 1) return compiled.tables;
  const active = compiled.tables[activeIndex] ?? compiled.tables[0];
  return active ? [active] : [];
}

function* batches(table: CompiledTable, rows: number, chunkRows: number, from = 0): Generator<Value[][]> {
  for (let start = 0; start < rows; start += chunkRows) {
    const end = Math.min(rows, start + chunkRows);
    const batch: Value[][] = new Array(end - start);
    for (let r = start; r < end; r++) batch[r - start] = table.row(from + r);
    yield batch;
  }
}

/** Names for the files of a ZIP: no signs that Windows refuses, and no two alike. */
export function packedNames(tables: readonly { name: string }[], extension: string): string[] {
  const used = new Set<string>();
  return tables.map((table, i) => {
    const base = table.name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-").replace(/^[ .-]+|[ .]+$/g, "") || `table-${i + 1}`;
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}-${k}`;
    used.add(name.toLowerCase());
    return `${name}.${extension}`;
  });
}

/** One file per table, in a ZIP. */
function* packed(tables: CompiledTable[], o: ExportOptions, settings: OutputSettings): Output {
  const names = packedNames(tables, tableExtension(o));
  const report = { ...NOTHING_LOST };
  let pending: Uint8Array[] = [];
  let size = 0;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    size += chunk.length;
    if (size > ZIP_LIMIT) throw new Error(TOO_LARGE);
    pending.push(chunk);
  });
  const take = (): Uint8Array[] => {
    const out = pending;
    pending = [];
    return out;
  };
  let done = 0;
  for (let i = 0; i < tables.length; i++) {
    // Parquet is compressed already.
    const entry = o.format === "parquet" ? new ZipPassThrough(names[i]) : new ZipDeflate(names[i], { level: 6 });
    entry.mtime = ZIP_DATE;
    zip.add(entry);
    const output = generateOutput([tables[i]], o, settings);
    let written = 0;
    let rows = 0;
    let step = output.next();
    for (; !step.done; step = output.next()) {
      const { data, rowsDone } = step.value;
      const bytes = typeof data === "string" ? strToU8(data) : data;
      written += bytes.length;
      if (written > ZIP_LIMIT) throw new Error(TOO_LARGE);
      rows = rowsDone;
      entry.push(bytes);
      for (const chunk of take()) yield { data: chunk, rowsDone: done + rows };
    }
    report.cut += step.value.cut;
    report.unfit += step.value.unfit;
    entry.push(new Uint8Array(0), true);
    done += rows;
  }
  zip.end();
  for (const chunk of take()) yield { data: chunk, rowsDone: done };
  return report;
}

function* excel(tables: CompiledTable[], o: ExportOptions, rowsOf: (t: CompiledTable) => number, chunkRows: number): Output {
  // A table with more rows than a sheet can hold continues on further sheets.
  const perSheet = XLSX_MAX_ROWS - 1;
  const parts: { table: CompiledTable; start: number; count: number }[] = [];
  for (const table of tables) {
    const rows = rowsOf(table);
    for (let start = 0; start === 0 || start < rows; start += perSheet) parts.push({ table, start, count: Math.min(perSheet, rows - start) });
  }
  const names = sheetNames(parts.map((p) => (p.start === 0 ? p.table.name : `${p.table.name} ${Math.floor(p.start / perSheet) + 1}`)));
  const plan: SheetPlan[] = parts.map((p, i) => ({ name: names[i], columns: p.table.columns }));
  const stream = new XlsxStream(plan, o.xlsx.dates);
  let done = 0;
  for (let i = 0; i < parts.length; i++) {
    const { table, start, count } = parts[i];
    stream.beginSheet(i, true);
    for (const batch of batches(table, count, chunkRows, start)) {
      stream.writeRows(batch);
      done += batch.length;
      for (const data of stream.take()) yield { data, rowsDone: done };
    }
    stream.endSheet();
  }
  stream.end();
  for (const data of stream.take()) yield { data, rowsDone: done };
  return { cut: stream.cut, unfit: 0 };
}

function* parquet(table: CompiledTable, o: ExportOptions, rows: number, chunkRows: number): Output {
  const stream = new ParquetStream(table.columns, o.parquet.compress);
  let done = 0;
  for (const batch of batches(table, rows, chunkRows)) {
    stream.writeRows(batch);
    done += batch.length;
    const pieces = stream.take();
    // Rows are collected until a group is full. Without a piece nobody would hear how far it is.
    if (!pieces.length) yield { data: "", rowsDone: done };
    for (const data of pieces) yield { data, rowsDone: done };
  }
  stream.end();
  for (const data of stream.take()) yield { data, rowsDone: done };
  return { cut: 0, unfit: stream.unfit };
}

/**
 * Produces the export piece by piece. Text formats yield strings, the others bytes.
 * The same function drives the preview, the copy button and the download.
 */
export function* generateOutput(tables: CompiledTable[], o: ExportOptions, settings: OutputSettings = {}): Output {
  const chunkRows = Math.max(1, settings.chunkRows ?? 2000);
  const limit = settings.rowLimit ?? Infinity;
  const rowsOf = (t: CompiledTable) => Math.min(t.rows, limit);

  if (!tables.length) return NOTHING_LOST;
  if (isPacked(o, tables.length)) return yield* packed(tables, o, settings);
  if (o.format === "xlsx") return yield* excel(tables, o, rowsOf, chunkRows);
  if (o.format === "parquet") return yield* parquet(tables[0], o, rowsOf(tables[0]), chunkRows);

  const many = tables.length > 1;
  // Rows that others point to have to be there first.
  const ordered = o.format === "sql" || o.format === "prisma" ? parentsFirst(tables) : tables;
  const transaction = o.format === "sql" && o.sql.transaction ? sqlTransaction(o.sql.dialect) : null;
  const names = codeNames(ordered);
  const models = prismaModels(ordered);
  let head = transaction?.begin ?? "";
  if (o.format === "sql" && o.sql.dropTable && many) head += sqlDrops(ordered, o.sql.dialect);
  if (o.format === "json" && many) head += "{\n";
  if (o.format === "prisma") head += prismaHead(ordered, o.prisma);
  if (head) yield { data: head, rowsDone: 0 };

  const writerOf = (table: CompiledTable, index: number): TableWriter => {
    switch (o.format) {
      case "tsv":
        return csvWriter(table.columns, { ...o.csv, delimiter: "\t" });
      case "json":
        return jsonWriter(table.columns, o.json, many ? { key: table.name, last: index === ordered.length - 1 } : {});
      case "sql":
        return sqlWriter(table.name, table.columns, o.sql, many ? ordered : undefined);
      case "xml":
        return xmlWriter(table.name, table.columns, o.xml);
      case "typescript":
        return typescriptWriter(table.columns, o.typescript, { type: names.types[index], value: names.values[index] });
      case "prisma":
        return prismaWriter(table.columns, models[index]);
      default:
        return csvWriter(table.columns, o.csv);
    }
  };

  // Types without rows need no rows made.
  const rowless = o.format === "typescript" && !o.typescript.values;
  let done = 0;
  for (let index = 0; index < ordered.length; index++) {
    const table = ordered[index];
    const writer = writerOf(table, index);
    const start = writer.head();
    if (start) yield { data: start, rowsDone: done };
    if (rowless) done += rowsOf(table);
    else {
      for (const batch of batches(table, rowsOf(table), chunkRows)) {
        done += batch.length;
        yield { data: writer.rows(batch), rowsDone: done };
      }
    }
    const gap = (o.format === "sql" || o.format === "typescript") && index < ordered.length - 1 ? "\n" : "";
    const tail = writer.tail() + gap;
    if (tail) yield { data: tail, rowsDone: done };
  }

  const end = (o.format === "json" && many ? "}\n" : "") + (o.format === "prisma" ? PRISMA_TAIL : "") + (transaction?.commit ?? "");
  if (end) yield { data: end, rowsDone: done };
  return NOTHING_LOST;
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

function bytesOf(output: Output): number {
  let bytes = 0;
  for (const { data } of output) bytes += typeof data === "string" ? encoder.encode(data).length : data.length;
  return bytes;
}

/** Some rows from every part of a table. Row numbers get longer towards its end, so the first rows alone would mislead. */
function thinned(table: CompiledTable, rows: number): CompiledTable {
  if (table.rows <= rows) return table;
  const reader = table.createReader();
  const at = (row: number): number => Math.floor((row * table.rows) / rows);
  const thin = { row: (row: number) => reader.row(at(row)), cell: (row: number, column: number) => reader.cell(at(row), column) };
  return { ...table, ...thin, rows, createReader: () => thin };
}

/** Rows that follow each other, from the middle of a table. Neighbours are alike, and that decides how small they get packed. */
function block(table: CompiledTable, rows: number, size = rows): CompiledTable {
  if (table.rows <= rows) return table;
  const reader = table.createReader();
  const start = Math.floor((table.rows - Math.min(size, table.rows)) / 2);
  const part = { row: (row: number) => reader.row(start + row), cell: (row: number, column: number) => reader.cell(start + row, column) };
  return { ...table, ...part, rows, createReader: () => part };
}

export interface SizeEstimate {
  bytes: number;
  /** The size was counted, not estimated. */
  exact: boolean;
}

/** How much of every table is packed to see how large the whole gets. */
const DENSE_ROWS = 4000;
const DENSE_CELLS = 30_000;

/** How large the finished file gets: counted for small ones, estimated from a sample for others. */
export function estimateSize(tables: CompiledTable[], o: ExportOptions, sample = 1000): SizeEstimate {
  const rows = tables.reduce((sum, table) => sum + table.rows, 0);
  if (rows <= sample) return { bytes: bytesOf(generateOutput(tables, o)), exact: true };
  const pack = isPacked(o, tables.length);
  // What is packed gets denser the more has come before, so it takes a larger sample.
  const dense = pack || formatOf(o.format).binary;
  const columns = tables.reduce((sum, table) => sum + table.columns.length, 0);
  const share = Math.max(50, dense ? Math.min(DENSE_ROWS, Math.floor(DENSE_CELLS / columns)) : Math.floor(sample / tables.length));
  const one = (table: CompiledTable, settings: OutputSettings = {}): number => bytesOf(pack ? packed([table], o, settings) : generateOutput([table], o, settings));
  // What is there without a single row: headers, definitions, the frame of a workbook.
  let bytes = bytesOf(generateOutput(tables, o, { rowLimit: 0 }));
  for (const table of tables) {
    if (!table.rows) continue;
    const thin = dense ? block(table, share) : thinned(table, share);
    const all = one(thin) - one(thin, { rowLimit: 0 });
    bytes += all;
    const left = table.rows - thin.rows;
    if (!left) continue;
    if (dense) {
      // A dictionary stands in the file once. The difference between two samples is what more rows really take.
      const half = block(table, Math.floor(share / 2), share);
      bytes += ((all - (one(half) - one(half, { rowLimit: 0 }))) / (thin.rows - half.rows)) * left;
    } else bytes += (all / thin.rows) * left;
  }
  return { bytes: Math.round(bytes), exact: false };
}
