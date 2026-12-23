export type FormatId = "csv" | "tsv" | "json" | "sql" | "xml" | "xlsx" | "typescript" | "prisma" | "parquet";
export type SqlDialect = "postgres" | "mysql" | "sqlite";

export interface CsvOptions {
  delimiter: string;
  /** minimal: only when needed. strings: every text value. all: every value. */
  quoting: "minimal" | "strings" | "all";
  header: boolean;
  lineEnding: "lf" | "crlf";
  /** Byte order mark, so Excel reads the file as UTF-8. */
  bom: boolean;
  /** What a blank is written as. */
  nullText: string;
}

export interface JsonOptions {
  layout: "array" | "ndjson";
  pretty: boolean;
  /** Turn dotted field names (address.city) into nested objects. */
  nested: boolean;
  /** Leave blank values out instead of writing null. */
  omitNull: boolean;
}

export interface SqlOptions {
  dialect: SqlDialect;
  /** Rows per INSERT statement. */
  batch: number;
  createTable: boolean;
  dropTable: boolean;
  transaction: boolean;
  /** Declare the keys between tables, when both of them are in the file. */
  foreignKeys: boolean;
}

export interface XmlOptions {
  /** Root element. Empty uses the table name. */
  root: string;
  row: string;
  declaration: boolean;
  indent: boolean;
}

export interface XlsxOptions {
  /** Write dates as dates that Excel can sort and count with, not as text. */
  dates: boolean;
}

export interface TypeScriptOptions {
  /** The rows as well, not only the types. */
  values: boolean;
  /** Dates as Date objects instead of text. */
  dates: boolean;
}

export interface PrismaOptions {
  /** Put the models for schema.prisma into the file, as a comment. */
  models: boolean;
  /** Empty the tables before the rows go in. */
  empty: boolean;
  /** Where the seed script takes PrismaClient from. */
  client: string;
}

export interface ParquetOptions {
  compress: boolean;
}

export interface ExportOptions {
  format: FormatId;
  /** Export every table. Formats that hold one table per file come as a ZIP with a file for each. */
  allTables: boolean;
  csv: CsvOptions;
  json: JsonOptions;
  sql: SqlOptions;
  xml: XmlOptions;
  xlsx: XlsxOptions;
  typescript: TypeScriptOptions;
  prisma: PrismaOptions;
  parquet: ParquetOptions;
}

/** Above this many rows the clipboard is the wrong tool. */
export const COPY_ROWS = 5000;

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "csv",
  allTables: false,
  csv: { delimiter: ",", quoting: "minimal", header: true, lineEnding: "lf", bom: false, nullText: "" },
  json: { layout: "array", pretty: false, nested: true, omitNull: false },
  sql: { dialect: "postgres", batch: 500, createTable: true, dropTable: false, transaction: false, foreignKeys: true },
  xml: { root: "", row: "row", declaration: true, indent: true },
  xlsx: { dates: true },
  typescript: { values: true, dates: false },
  prisma: { models: true, empty: false, client: "@prisma/client" },
  parquet: { compress: true },
};

export interface Format {
  id: FormatId;
  label: string;
  extension: string;
  mime: string;
  binary?: boolean;
}

export const FORMATS: readonly Format[] = [
  { id: "csv", label: "CSV", extension: "csv", mime: "text/csv;charset=utf-8" },
  { id: "tsv", label: "TSV", extension: "tsv", mime: "text/tab-separated-values;charset=utf-8" },
  { id: "json", label: "JSON", extension: "json", mime: "application/json" },
  { id: "sql", label: "SQL", extension: "sql", mime: "application/sql" },
  { id: "xlsx", label: "Excel", extension: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", binary: true },
  { id: "xml", label: "XML", extension: "xml", mime: "application/xml" },
  { id: "typescript", label: "TypeScript", extension: "ts", mime: "application/typescript" },
  { id: "prisma", label: "Prisma seed", extension: "ts", mime: "application/typescript" },
  { id: "parquet", label: "Parquet", extension: "parquet", mime: "application/vnd.apache.parquet", binary: true },
];

const ZIP = "application/zip";

export const formatOf = (id: FormatId): Format => FORMATS.find((format) => format.id === id) ?? FORMATS[0];

/** Whether the format can put several tables into one file with these options. */
export function supportsAllTables(o: ExportOptions): boolean {
  return o.format === "sql" || o.format === "xlsx" || o.format === "typescript" || o.format === "prisma" || (o.format === "json" && o.json.layout === "array");
}

/** Whether this many tables leave as a ZIP with one file for each. */
export const isPacked = (o: ExportOptions, tables: number): boolean => tables > 1 && !supportsAllTables(o);

/** The ending of a file with one table. */
export function tableExtension(o: ExportOptions): string {
  return o.format === "json" && o.json.layout === "ndjson" ? "ndjson" : formatOf(o.format).extension;
}

export function fileExtension(o: ExportOptions, tables = 1): string {
  if (isPacked(o, tables)) return "zip";
  // So that it does not get the name of the TypeScript file with the same rows.
  return o.format === "prisma" ? "seed.ts" : tableExtension(o);
}

export const fileMime = (o: ExportOptions, tables = 1): string => (isPacked(o, tables) ? ZIP : formatOf(o.format).mime);

/** Fills in anything missing from stored options, so old saved settings keep working. */
export function normalizeExportOptions(input: unknown): ExportOptions {
  const d = DEFAULT_EXPORT_OPTIONS;
  const src = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof ExportOptions, unknown>>;
  const merge = <T extends object>(defaults: T, value: unknown): T => {
    const out = { ...defaults };
    if (value && typeof value === "object") {
      for (const key of Object.keys(defaults) as (keyof T)[]) {
        const v = (value as Record<string, unknown>)[key as string];
        if (typeof v === typeof defaults[key]) out[key] = v as T[keyof T];
      }
    }
    return out;
  };
  const out: ExportOptions = {
    format: FORMATS.some((f) => f.id === src.format) ? (src.format as FormatId) : d.format,
    allTables: typeof src.allTables === "boolean" ? src.allTables : d.allTables,
    csv: merge(d.csv, src.csv),
    json: merge(d.json, src.json),
    sql: merge(d.sql, src.sql),
    xml: merge(d.xml, src.xml),
    xlsx: merge(d.xlsx, src.xlsx),
    typescript: merge(d.typescript, src.typescript),
    prisma: merge(d.prisma, src.prisma),
    parquet: merge(d.parquet, src.parquet),
  };
  if (!["minimal", "strings", "all"].includes(out.csv.quoting)) out.csv.quoting = d.csv.quoting;
  if (out.csv.lineEnding !== "crlf") out.csv.lineEnding = "lf";
  if (!out.csv.delimiter || /["\r\n]/.test(out.csv.delimiter)) out.csv.delimiter = ",";
  if (out.json.layout !== "ndjson") out.json.layout = "array";
  if (!["postgres", "mysql", "sqlite"].includes(out.sql.dialect)) out.sql.dialect = d.sql.dialect;
  out.sql.batch = Math.max(1, Math.min(10000, Math.trunc(out.sql.batch) || d.sql.batch));
  return out;
}
