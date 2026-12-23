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
    if (value === null) {
      // A line with nothing on it is no row for most readers.
      if (nullText === "") return count === 1 ? '""' : "";
      return csvField(nullText, delimiter);
    }
    // A number can hold the delimiter too: -12.5 with a point or a hyphen between the values.
    if (typeof value !== "string") return csvField(typeof value === "number" ? formatNumber(value, column) : String(value), delimiter, all);
    // Text that looks like a blank is quoted, so the two can be told apart. With no marker that is the empty text.
    return csvField(value, delimiter, all || strings || value === nullText);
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
    // Without a prototype, so that a column called __proto__ is a column like any other.
    const out = Object.create(null) as JsonObject;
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
        else node = node[path[k]] = Object.create(null) as JsonObject;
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

/** How many digits a NUMERIC column needs: at least 18, and more when the numbers are longer. */
function precision(column: Column, decimals: number): number {
  const largest = Math.max(Math.abs(column.low ?? 0), Math.abs(column.high ?? 0));
  const whole = Number.isFinite(largest) && largest >= 1 ? Math.floor(Math.log10(largest)) + 1 : 1;
  return Math.max(18, whole + decimals);
}

/** `keyed`: the column is part of a key, and MySQL cannot index an unbounded text. */
export function sqlType(column: Column, dialect: SqlDialect, keyed = column.primary): string {
  const pick = (postgres: string, mysql: string, sqlite: string) => (dialect === "postgres" ? postgres : dialect === "mysql" ? mysql : sqlite);
  switch (column.kind) {
    case "integer": return pick("INTEGER", "INT", "INTEGER");
    case "bigint": return pick("BIGINT", "BIGINT", "INTEGER");
    case "number": {
      const wide = column.decimals === undefined ? Infinity : precision(column, column.decimals);
      // MySQL counts to 65 digits. Longer numbers do not fit in there exactly, so they are not declared as if they did.
      return wide <= (dialect === "mysql" ? 65 : 1000)
        ? pick(`NUMERIC(${wide}, ${column.decimals})`, `DECIMAL(${wide}, ${column.decimals})`, "REAL")
        : pick("DOUBLE PRECISION", "DOUBLE", "REAL");
    }
    case "boolean": return pick("BOOLEAN", "TINYINT(1)", "INTEGER");
    case "date": return pick("DATE", "DATE", "TEXT");
    case "datetime": return pick("TIMESTAMP", "DATETIME", "TEXT");
    case "datetimetz": return pick("TIMESTAMPTZ", "VARCHAR(32)", "TEXT");
    case "time": return pick("TIME", "TIME", "TEXT");
    case "uuid": return pick("UUID", "CHAR(36)", "TEXT");
    case "text": return keyed ? pick("TEXT", "VARCHAR(191)", "TEXT") : "TEXT";
    default: return pick("TEXT", keyed ? "VARCHAR(191)" : "VARCHAR(255)", "TEXT");
  }
}

export interface SqlTable {
  name: string;
  columns: Column[];
}

/** The keys of a table whose other end is in the same file, and unique there. A database refuses the rest. */
export function sqlForeignKeys(table: SqlTable, all: readonly SqlTable[]): { column: string; table: string; target: string; self: boolean }[] {
  return table.columns.flatMap(({ name, references }) => {
    const parent = references && all.find((other) => other.name === references.table);
    const target = parent?.columns.find((column) => column.name === references?.column);
    return parent && target?.primary ? [{ column: name, table: parent.name, target: target.name, self: parent === table || parent.name === table.name }] : [];
  });
}

/**
 * The definition of a table. `all` are the tables of the file: with them the keys between tables are declared.
 * A key into the table itself waits until its rows are in, see sqlLaterKeys.
 */
export function sqlCreateTable(name: string, columns: Column[], o: SqlOptions, all: readonly SqlTable[] = []): string {
  const q = (text: string) => sqlIdentifier(text, o.dialect);
  const keys = o.foreignKeys ? sqlForeignKeys({ name, columns }, all) : [];
  const primary = columns.findIndex((c) => c.primary);
  const pointedTo = (column: Column): boolean => o.foreignKeys && all.some((table) => table.columns.some(({ references }) => references?.table === name && references.column === column.name));
  const lines = columns.map((c, i) => {
    const foreign = keys.some((key) => key.column === c.name);
    // Only one column can be the primary key. Another one without doubles can still be pointed to, or allow one row each.
    const unique = i !== primary && c.unique === true && (foreign || pointedTo(c));
    const rule = i === primary ? " PRIMARY KEY" : (c.nullable ? "" : " NOT NULL") + (unique ? " UNIQUE" : "");
    return `  ${q(c.name)} ${sqlType(c, o.dialect, i === primary || foreign || unique)}${rule}`;
  });
  for (const key of keys) {
    if (key.self && o.dialect !== "sqlite") continue;
    lines.push(`  FOREIGN KEY (${q(key.column)}) REFERENCES ${q(key.table)} (${q(key.target)})${key.self ? " DEFERRABLE INITIALLY DEFERRED" : ""}`);
  }
  return `CREATE TABLE ${q(name)} (\n${lines.join(",\n")}\n);\n`;
}

/** Keys into the same table. While the rows go in, one can point to a row that comes later. SQLite has them in the definition. */
export function sqlLaterKeys(table: SqlTable, o: SqlOptions, all: readonly SqlTable[]): string {
  if (!o.foreignKeys || !o.createTable || o.dialect === "sqlite") return "";
  const q = (text: string) => sqlIdentifier(text, o.dialect);
  return sqlForeignKeys(table, all)
    .filter((key) => key.self)
    .map((key) => `\nALTER TABLE ${q(table.name)} ADD FOREIGN KEY (${q(key.column)}) REFERENCES ${q(key.table)} (${q(key.target)});\n`)
    .join("");
}

/** With `all` given, dropping the tables is up to the caller: it has to happen in another order than filling them. */
export function sqlWriter(table: string, columns: Column[], o: SqlOptions, all?: readonly SqlTable[]): TableWriter {
  const dialect = o.dialect;
  const q = (name: string) => sqlIdentifier(name, dialect);
  const batch = Math.max(1, Math.min(10000, Math.trunc(o.batch) || 1));
  const insert = `INSERT INTO ${q(table)} (${columns.map((c) => q(c.name)).join(", ")}) VALUES`;
  const count = columns.length;
  let inBatch = 0;

  return {
    head() {
      let out = "";
      if (o.dropTable && !all) out += `DROP TABLE IF EXISTS ${q(table)};\n`;
      if (o.createTable) out += sqlCreateTable(table, columns, o, all ?? [{ name: table, columns }]) + "\n";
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
      const end = inBatch === 0 ? "" : ";\n";
      inBatch = 0;
      return end + sqlLaterKeys({ name: table, columns }, o, all ?? [{ name: table, columns }]);
    },
  };
}

/** Removes the tables, those first that point to others. */
export function sqlDrops(tables: readonly SqlTable[], dialect: SqlDialect): string {
  return [...tables].reverse().map((table) => `DROP TABLE IF EXISTS ${sqlIdentifier(table.name, dialect)};\n`).join("") + "\n";
}

export function sqlTransaction(dialect: SqlDialect): { begin: string; commit: string } {
  return { begin: dialect === "mysql" ? "START TRANSACTION;\n\n" : "BEGIN;\n\n", commit: "\nCOMMIT;\n" };
}

// ---------------------------------------------------------------- XML

/** Characters XML 1.0 does not allow at all, even escaped. */
const XML_INVALID = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

export function xmlEscape(text: string): string {
  // Written as it is, a carriage return becomes a line feed when the file is read.
  return text.replace(XML_INVALID, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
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

/** Element names for all columns. Two names that become the same are told apart by a number. */
export function xmlNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, i) => {
    const base = xmlName(raw, `field_${i + 1}`);
    let name = base;
    for (let k = 2; used.has(name); k++) name = `${base}_${k}`;
    used.add(name);
    return name;
  });
}

export function xmlWriter(table: string, columns: Column[], o: XmlOptions): TableWriter {
  const root = xmlName(o.root || table, "rows");
  const rowName = xmlName(o.row || "row", "row");
  const names = xmlNames(columns.map((c) => c.name));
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
