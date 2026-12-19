export type FormatId = "csv" | "tsv" | "json" | "sql" | "xml" | "xlsx";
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
}

export interface XmlOptions {
  /** Root element. Empty uses the table name. */
  root: string;
  row: string;
  declaration: boolean;
  indent: boolean;
}

export interface ExportOptions {
  format: FormatId;
  /** Export every table into one file. Only SQL, XLSX and JSON arrays can hold several tables. */
  allTables: boolean;
  csv: CsvOptions;
  json: JsonOptions;
  sql: SqlOptions;
  xml: XmlOptions;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "csv",
  allTables: false,
  csv: { delimiter: ",", quoting: "minimal", header: true, lineEnding: "lf", bom: false, nullText: "" },
  json: { layout: "array", pretty: false, nested: true, omitNull: false },
  sql: { dialect: "postgres", batch: 500, createTable: true, dropTable: false, transaction: false },
  xml: { root: "", row: "row", declaration: true, indent: true },
};

export const FORMATS: { id: FormatId; label: string; extension: string; mime: string; binary?: boolean }[] = [
  { id: "csv", label: "CSV", extension: "csv", mime: "text/csv;charset=utf-8" },
  { id: "tsv", label: "TSV", extension: "tsv", mime: "text/tab-separated-values;charset=utf-8" },
  { id: "json", label: "JSON", extension: "json", mime: "application/json" },
  { id: "sql", label: "SQL", extension: "sql", mime: "application/sql" },
  { id: "xml", label: "XML", extension: "xml", mime: "application/xml" },
  { id: "xlsx", label: "Excel", extension: "xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", binary: true },
];

/** Whether the format can put several tables into one file with these options. */
export function supportsAllTables(o: ExportOptions): boolean {
  return o.format === "sql" || o.format === "xlsx" || (o.format === "json" && o.json.layout === "array");
}

export function fileExtension(o: ExportOptions): string {
  if (o.format === "json" && o.json.layout === "ndjson") return "ndjson";
  return FORMATS.find((f) => f.id === o.format)?.extension ?? "txt";
}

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
  };
  if (!["minimal", "strings", "all"].includes(out.csv.quoting)) out.csv.quoting = d.csv.quoting;
  if (out.csv.lineEnding !== "crlf") out.csv.lineEnding = "lf";
  if (!out.csv.delimiter || /["\r\n]/.test(out.csv.delimiter)) out.csv.delimiter = ",";
  if (out.json.layout !== "ndjson") out.json.layout = "array";
  if (!["postgres", "mysql", "sqlite"].includes(out.sql.dialect)) out.sql.dialect = d.sql.dialect;
  out.sql.batch = Math.max(1, Math.min(10000, Math.trunc(out.sql.batch) || d.sql.batch));
  return out;
}
