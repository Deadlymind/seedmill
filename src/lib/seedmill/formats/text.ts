import type { Column } from "../compile";
import type { Value } from "../types";
import type { CsvOptions, JsonOptions, SqlDialect, SqlOptions, XmlOptions } from "./options";

/**
 * Writers for the text formats. A writer is created per table and called with batches of
 * rows, so a million rows never have to exist as one string.
 */
export interface TableWriter {
  head(): string;
  rows(rows: Value[][]): string;
  tail(): string;
}

/** Numbers as text. Columns marked `fixed` keep their trailing zeros (12.50). */
export function formatNumber(value: number, column: Column): string {
  if (column.fixed && column.decimals !== undefined) return value.toFixed(column.decimals);
  return String(value);
}

// ---------------------------------------------------------------- CSV and TSV

export function csvField(text: string, delimiter: string, force = false): string {
  if (force || text.includes('"') || text.includes(delimiter) || text.includes("\n") || text.includes("\r") || text !== text.trim()) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function csvWriter(columns: Column[], o: CsvOptions): TableWriter {
  const delimiter = o.delimiter || ",";
  const eol = o.lineEnding === "crlf" ? "\r\n" : "\n";
  const all = o.quoting === "all";
  const strings = o.quoting === "strings";
  const nullText = o.nullText;
  const count = columns.length;

  const cell = (value: Value, column: Column): string => {
    if (value === null) return nullText;
    if (typeof value === "number") return all ? `"${formatNumber(value, column)}"` : formatNumber(value, column);
    if (typeof value === "boolean") return all ? `"${value}"` : String(value);
    // Text that looks like the blank marker is quoted, so it can be told apart from a blank.
    return csvField(value, delimiter, all || strings || (nullText !== "" && value === nullText));
  };

  return {
    head() {
      const bom = o.bom ? "\uFEFF" : "";
      if (!o.header) return bom;
      return bom + columns.map((c) => csvField(c.name, delimiter, all || strings)).join(delimiter) + eol;
    },
    rows(rows) {
      let out = "";
      for (const row of rows) {
        for (let i = 0; i < count; i++) out += (i ? delimiter : "") + cell(row[i], columns[i]);
        out += eol;
      }
      return out;
    },
    tail: () => "",
  };
}

// ---------------------------------------------------------------- JSON

type JsonObject = { [key: string]: Value | JsonObject };

/**
 * Where each column goes in the row object. `user.address.city` becomes nested objects,
 * unless that would collide with another column (a column called `user` next to `user.name`),
 * in which case the dotted name is kept as a plain key.
 */
export function jsonPaths(columns: Column[], nested: boolean): string[][] {
  const split = columns.map((c) => {
    const parts = c.name.split(".");
    return nested && parts.length > 1 && parts.every((p) => p !== "") ? parts : [c.name];
  });
  const leaves = new Set<string>();
  const branches = new Set<string>();
  for (const path of split) {
    leaves.add(path.join("\u0000"));
    for (let i = 1; i < path.length; i++) branches.add(path.slice(0, i).join("\u0000"));
  }
  return split.map((path, index) => {
    if (path.length === 1) return path;
    const collides = path.some((_, i) => i > 0 && leaves.has(path.slice(0, i).join("\u0000"))) || branches.has(path.join("\u0000"));
    return collides ? [columns[index].name] : path;
  });
}

export function jsonWriter(columns: Column[], o: JsonOptions, wrap: { key?: string; last?: boolean } = {}): TableWriter {
  const paths = jsonPaths(columns, o.nested);
  const flat = paths.every((p) => p.length === 1);
  const lines = o.layout === "ndjson";
  const indent = o.pretty && !lines ? 2 : 0;
  // Inside a { "table": [...] } wrapper everything sits one level deeper.
  const depth = wrap.key === undefined ? 0 : 1;
  const pad = " ".repeat(indent * (depth + 1));
  let first = true;

  const build = (row: Value[]): JsonObject => {
    const out: JsonObject = {};
    for (let i = 0; i < row.length; i++) {
      const value = row[i];
      if (value === null && o.omitNull) continue;
      const path = paths[i];
      if (flat || path.length === 1) {
        out[path[0]] = value;
        continue;
      }
      let node = out;
      for (let k = 0; k < path.length - 1; k++) {
        const next = node[path[k]];
        if (next !== null && typeof next === "object") node = next;
        else node = node[path[k]] = {};
      }
      node[path[path.length - 1]] = value;
    }
    return out;
  };

  const render = (row: Value[]): string => {
    if (!indent) return JSON.stringify(build(row));
    return JSON.stringify(build(row), null, indent).replace(/\n/g, "\n" + pad);
  };

  return {
    head() {
      if (lines) return "";
      const open = wrap.key === undefined ? "" : `${" ".repeat(indent)}${JSON.stringify(wrap.key)}:${indent ? " " : ""}`;
      return open + "[";
    },
    rows(rows) {
      let out = "";
      for (const row of rows) {
        if (lines) out += render(row) + "\n";
        else {
          out += (first ? "\n" : ",\n") + pad + render(row);
          first = false;
        }
      }
      return out;
    },
    tail() {
      if (lines) return "";
      const close = first ? "]" : "\n" + " ".repeat(indent * depth) + "]";
      if (wrap.key === undefined) return close + "\n";
      return close + (wrap.last ? "\n" : ",\n");
    },
  };
}

// ---------------------------------------------------------------- SQL

export function sqlIdentifier(name: string, dialect: SqlDialect): string {
  if (dialect === "mysql") return "`" + name.replaceAll("`", "``") + "`";
  return '"' + name.replaceAll('"', '""') + '"';
}

/** A string literal. Quotes are doubled; MySQL also treats the backslash as an escape character, so it is doubled there. */
export function sqlString(text: string, dialect: SqlDialect): string {
  let out = text.replaceAll("\0", "").replaceAll("'", "''");
  if (dialect === "mysql") out = out.replaceAll("\\", "\\\\");
  return `'${out}'`;
}

export function sqlValue(value: Value, column: Column, dialect: SqlDialect): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? formatNumber(value, column) : "NULL";
  if (typeof value === "boolean") return dialect === "sqlite" ? (value ? "1" : "0") : value ? "TRUE" : "FALSE";
  return sqlString(value, dialect);
}

export function sqlType(column: Column, dialect: SqlDialect): string {
  const pick = (postgres: string, mysql: string, sqlite: string) => (dialect === "postgres" ? postgres : dialect === "mysql" ? mysql : sqlite);
  switch (column.kind) {
    case "integer": return pick("INTEGER", "INT", "INTEGER");
    case "bigint": return pick("BIGINT", "BIGINT", "INTEGER");
    case "number":
      return column.decimals !== undefined
        ? pick(`NUMERIC(18, ${column.decimals})`, `DECIMAL(18, ${column.decimals})`, "REAL")
        : pick("DOUBLE PRECISION", "DOUBLE", "REAL");
    case "boolean": return pick("BOOLEAN", "TINYINT(1)", "INTEGER");
    case "date": return pick("DATE", "DATE", "TEXT");
    case "datetime": return pick("TIMESTAMP", "DATETIME", "TEXT");
    case "datetimetz": return pick("TIMESTAMPTZ", "VARCHAR(32)", "TEXT");
    case "time": return pick("TIME", "TIME", "TEXT");
    case "uuid": return pick("UUID", "CHAR(36)", "TEXT");
    case "text": return "TEXT";
    // MySQL cannot index an unbounded TEXT column, so a text primary key gets a length.
    default: return pick("TEXT", column.primary ? "VARCHAR(191)" : "VARCHAR(255)", "TEXT");
  }
}

export function sqlCreateTable(table: string, columns: Column[], o: SqlOptions): string {
  const q = (name: string) => sqlIdentifier(name, o.dialect);
  const primary = columns.findIndex((c) => c.primary);
  const lines = columns.map((c, i) => `  ${q(c.name)} ${sqlType(c, o.dialect)}${i === primary ? " PRIMARY KEY" : c.nullable ? "" : " NOT NULL"}`);
  return `CREATE TABLE ${q(table)} (\n${lines.join(",\n")}\n);\n`;
}

export function sqlWriter(table: string, columns: Column[], o: SqlOptions): TableWriter {
  const dialect = o.dialect;
  const q = (name: string) => sqlIdentifier(name, dialect);
  const batch = Math.max(1, Math.min(10000, Math.trunc(o.batch) || 1));
  const insert = `INSERT INTO ${q(table)} (${columns.map((c) => q(c.name)).join(", ")}) VALUES`;
  const count = columns.length;
  let inBatch = 0;

  return {
    head() {
      let out = "";
      if (o.dropTable) out += `DROP TABLE IF EXISTS ${q(table)};\n`;
      if (o.createTable) out += sqlCreateTable(table, columns, o) + "\n";
      return out;
    },
    rows(rows) {
      let out = "";
      for (const row of rows) {
        let tuple = "(";
        for (let i = 0; i < count; i++) tuple += (i ? ", " : "") + sqlValue(row[i], columns[i], dialect);
        tuple += ")";
        if (batch === 1) out += `${insert} ${tuple};\n`;
        else {
          out += inBatch === 0 ? `${insert}\n  ${tuple}` : `,\n  ${tuple}`;
          if (++inBatch === batch) {
            out += ";\n";
            inBatch = 0;
          }
        }
      }
      return out;
    },
    tail() {
      if (inBatch === 0) return "";
      inBatch = 0;
      return ";\n";
    },
  };
}

export function sqlTransaction(dialect: SqlDialect): { begin: string; commit: string } {
  return { begin: dialect === "mysql" ? "START TRANSACTION;\n\n" : "BEGIN;\n\n", commit: "\nCOMMIT;\n" };
}

// ---------------------------------------------------------------- XML

/** Characters XML 1.0 does not allow at all, even escaped. */
const XML_INVALID = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

export function xmlEscape(text: string): string {
  return text.replace(XML_INVALID, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function xmlAttribute(text: string): string {
  return xmlEscape(text).replaceAll('"', "&quot;");
}

/** Turns any text into a valid element name. */
export function xmlName(name: string, fallback = "field"): string {
  let out = name.trim().replace(/[^\p{L}\p{N}_.\-]/gu, "_");
  if (!out) out = fallback;
  if (!/^[\p{L}_]/u.test(out) || /^xml/i.test(out)) out = "_" + out;
  return out;
}

export function xmlWriter(table: string, columns: Column[], o: XmlOptions): TableWriter {
  const root = xmlName(o.root || table, "rows");
  const rowName = xmlName(o.row || "row", "row");
  const names = columns.map((c, i) => xmlName(c.name, `field_${i + 1}`));
  const nl = o.indent ? "\n" : "";
  const pad1 = o.indent ? "  " : "";
  const pad2 = o.indent ? "    " : "";
  const count = columns.length;

  return {
    head: () => (o.declaration ? '<?xml version="1.0" encoding="UTF-8"?>\n' : "") + `<${root}>${nl}`,
    rows(rows) {
      let out = "";
      for (const row of rows) {
        out += `${pad1}<${rowName}>${nl}`;
        for (let i = 0; i < count; i++) {
          const value = row[i];
          if (value === null) out += `${pad2}<${names[i]}/>${nl}`;
          else {
            const text = typeof value === "number" ? formatNumber(value, columns[i]) : typeof value === "boolean" ? String(value) : xmlEscape(value);
            out += `${pad2}<${names[i]}>${text}</${names[i]}>${nl}`;
          }
        }
        out += `${pad1}</${rowName}>${nl}`;
      }
      return out;
    },
    tail: () => `</${root}>\n`,
  };
}
