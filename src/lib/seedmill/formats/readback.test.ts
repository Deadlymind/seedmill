import { unzipSync, strFromU8 } from "fflate";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { describe, expect, it } from "vitest";
import { type Column, type CompiledTable, compileSchema } from "../compile";
import { defaultOptions, FIELD_TYPES } from "../fields";
import { readSchema } from "../read";
import { GARDENS, TEMPLATES, templateOf } from "../templates";
import type { FieldSpec, Options, SchemaSpec, Value } from "../types";
import { DEFAULT_EXPORT_OPTIONS, estimateSize, type ExportOptions, fileExtension, type FormatId, generateOutput, normalizeExportOptions, type OutputReport } from "./index";
import { checkTypeScript, excelText, joinBytes, readCsvCells, readCsvText, readXlsx, readXml, runTypeScript } from "./readers";
import { xmlNames } from "./text";

/** Every format is written and read back with a reader that knows nothing of the writer. */

let n = 0;
const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({ id: `f${++n}`, name, type, blank, options: { ...defaultOptions(type), ...options } });

const col = (name: string, kind: Column["kind"] = "string", extra: Partial<Column> = {}): Column => ({ name, kind, nullable: true, primary: false, ...extra });

function tableOf(name: string, columns: Column[], data: Value[][]): CompiledTable {
  const reader = { row: (i: number) => data[i], cell: (i: number, c: number) => data[i][c] };
  return { id: name, name, rows: data.length, columns, errors: [], tableErrors: [], notes: [], ...reader, createReader: () => reader };
}

const TEXTS = [
  'She said "hi"', '"', '""', "comma, inside", "semi; colon", "pipe|value", "tab\there", "line\nbreak", "carriage\r\nreturn", "lone\rreturn", "\nstarts with a break", "ends with a break\n",
  "  padded  ", "O'Brien", "''", "back\\slash", "ends with \\", "'; DROP TABLE users; --", "<tag attr=\"x\">&amp;</tag>", "]]>", "_x000D_", "Ünïcödé ßtraße", "日本語 🎉", "عربي", "", " ", "NULL", "null", "true", "007", "1e5", "=1+1", "-", "`tick`", "${name}", "*/", "\u2028",
];

const COLUMNS = [col("id", "integer", { primary: true, nullable: false }), col("text"), col("amount", "number", { decimals: 2 }), col("ok", "boolean"), col("day", "date"), col("at", "datetime"), col("clock", "time"), col("big", "bigint"), col("umlaut ä, \"q\"")];

/** One row for each awkward text, then rows that are blank as far as they may be. */
const DATA: Value[][] = [
  ...TEXTS.map((text, i): Value[] => [i + 1, text, (i - 9) * 12.25, i % 2 === 0, `2024-02-${String((i % 28) + 1).padStart(2, "0")}`, `2023-12-31 23:${String(i).padStart(2, "0")}:59`, `${String(i % 24).padStart(2, "0")}:30:00`, 9_007_199_254_740_991 - i, TEXTS[TEXTS.length - 1 - i]]),
  [TEXTS.length + 1, null, null, null, null, null, null, null, null],
  [TEXTS.length + 2, "last", 0, false, "1999-12-31", "2000-01-01 00:00:00", "23:59:59", 0, null],
];
const awkward = (): CompiledTable => tableOf("awk'ward \"table\"", COLUMNS, DATA);

const optionsFor = (format: FormatId, patch: Partial<ExportOptions> = {}): ExportOptions => ({ ...normalizeExportOptions(DEFAULT_EXPORT_OPTIONS), format, ...patch });

function write(tables: CompiledTable[], o: ExportOptions): { bytes: Uint8Array<ArrayBuffer>; report: OutputReport } {
  const parts: Uint8Array[] = [];
  const output = generateOutput(tables, o);
  let step = output.next();
  for (; !step.done; step = output.next()) parts.push(typeof step.value.data === "string" ? new TextEncoder().encode(step.value.data) : step.value.data);
  return { bytes: joinBytes(parts), report: step.value };
}
const writeText = (tables: CompiledTable[], o: ExportOptions): string => new TextDecoder("utf-8", { ignoreBOM: true, fatal: true }).decode(write(tables, o).bytes);

const rowsOf = (table: CompiledTable): Value[][] => Array.from({ length: table.rows }, (_, row) => table.row(row));

interface Database {
  exec(sql: string): void;
  prepare(sql: string): { all(): Record<string, unknown>[]; get(): Record<string, unknown> };
  close(): void;
}
/** Node's own SQLite. The checks run on a Node that has it. */
const database = (sql: string): Database => {
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => Database };
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(sql);
  return db;
};
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

describe("CSV and TSV", () => {
  const same = (text: string, delimiter: string, nullText: string) => {
    const rows = readCsvCells(text, delimiter);
    expect(rows).toHaveLength(DATA.length);
    rows.forEach((row, r) => {
      expect(row).toHaveLength(COLUMNS.length);
      row.forEach((cell, c) => {
        const value = DATA[r][c];
        // Without quotes, the marker is a blank. In quotes it is the text that looks like it.
        if (value === null) expect(cell).toEqual({ text: nullText, quoted: false });
        else {
          expect(cell.text).toBe(String(value));
          if (cell.text === nullText) expect(cell.quoted).toBe(true);
        }
      });
    });
  };

  for (const delimiter of [",", ";", "|", "\t"]) {
    for (const quoting of ["minimal", "strings", "all"] as const) {
      it(`every value comes back with ${JSON.stringify(delimiter)} and quotes: ${quoting}`, () => {
        for (const nullText of ["", "NULL", "\\N"]) {
          for (const lineEnding of ["lf", "crlf"] as const) {
            const csv = { ...DEFAULT_EXPORT_OPTIONS.csv, delimiter, quoting, nullText, lineEnding, header: false };
            same(writeText([awkward()], optionsFor("csv", { csv })), delimiter, nullText);
          }
        }
      });
    }
  }

  it("a header with quotes, a comma and an umlaut comes back, behind the byte order mark", () => {
    const text = writeText([awkward()], optionsFor("csv", { csv: { ...DEFAULT_EXPORT_OPTIONS.csv, bom: true } }));
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(readCsvText(text.slice(1))[0]).toEqual(COLUMNS.map((column) => column.name));
  });

  it("a TSV is split by tabs, whatever the delimiter of the CSV is", () => {
    const text = writeText([awkward()], optionsFor("tsv", { csv: { ...DEFAULT_EXPORT_OPTIONS.csv, delimiter: ";" } }));
    const [head, ...rows] = readCsvText(text, "\t");
    expect(head).toEqual(COLUMNS.map((column) => column.name));
    expect(rows.map((row) => row[1])).toEqual(DATA.map((row) => row[1] ?? ""));
  });

  it("a table with one column keeps its blank rows", () => {
    const text = writeText([tableOf("one", [col("a")], [["x"], [null], ["y"]])], optionsFor("csv"));
    expect(readCsvText(text)).toEqual([["a"], ["x"], [""], ["y"]]);
    // A line with nothing on it would be skipped.
    expect(text.trimEnd().split("\n")).toEqual(["a", "x", '""', "y"]);
  });
});

describe("JSON", () => {
  const objects = DATA.map((row) => Object.fromEntries(row.map((value, c) => [COLUMNS[c].name, value])));

  it("every value comes back with its type", () => {
    for (const pretty of [false, true]) expect(JSON.parse(writeText([awkward()], optionsFor("json", { json: { layout: "array", pretty, nested: true, omitNull: false } })))).toEqual(objects);
  });

  it("one object per line stays one object per line, whatever the texts hold", () => {
    const lines = writeText([awkward()], optionsFor("json", { json: { layout: "ndjson", pretty: false, nested: false, omitNull: false } })).trimEnd().split("\n");
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual(objects);
  });

  it("names that mean something in JavaScript stay names", () => {
    const text = writeText([tableOf("t", [col("__proto__"), col("constructor"), col("toString.x")], [["a", "b", "c"]])], optionsFor("json"));
    const [row] = JSON.parse(text) as Record<string, unknown>[];
    expect(Object.entries(row)).toEqual([["__proto__", "a"], ["constructor", "b"], ["toString", { x: "c" }]]);
  });
});

describe("SQL", () => {
  it("every value comes back out of a real SQLite database", () => {
    const db = database(writeText([awkward()], optionsFor("sql", { sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite", batch: 7, transaction: true } })));
    const rows = db.prepare(`SELECT * FROM ${quoted('awk\'ward "table"')} ORDER BY id`).all();
    // SQLite has no booleans. The largest whole numbers are safe in JavaScript, so they come back as they are.
    expect(rows.map((row) => COLUMNS.map((column) => row[column.name]))).toEqual(DATA.map((row) => row.map((value) => (typeof value === "boolean" ? Number(value) : value))));
    db.close();
  });

  it.each(["postgres", "mysql"] as const)("a reader that follows the rules of %s finds every value", (dialect) => {
    const named = tableOf("things", COLUMNS.map((column, i) => ({ ...column, name: `c${i}` })), DATA);
    const sql = writeText([named], optionsFor("sql", { sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect, batch: 5 } }));
    // The reader of this app reads CREATE TABLE and INSERT. It looks at texts in the same way as the database.
    const { tables } = readSchema(sql);
    expect(tables[0].columns.map((column) => column.name)).toEqual(COLUMNS.map((_, i) => `c${i}`));
    const values = [...sql.matchAll(/^ {2}\((\d+), (NULL|'(?:[^'\\]|''|\\.)*'|'(?:[^']|'')*'),/gms)].map(([, , text]) => text);
    const plain = (text: string): string | null => (text === "NULL" ? null : dialect === "mysql" ? text.slice(1, -1).replace(/''|\\(.)/gs, (all, c: string | undefined) => (c === undefined ? "'" : c)) : text.slice(1, -1).replaceAll("''", "'"));
    if (dialect === "postgres") expect(values.map(plain)).toEqual(DATA.map((row) => row[1]));
    else expect(values.map(plain).filter((value) => value !== null && !value.includes("\\"))).toEqual(DATA.map((row) => row[1]).filter((value) => value !== null && !String(value).includes("\\")));
  });

  it("the tables of every garden go into a database that checks the keys", () => {
    for (const template of TEMPLATES) {
      const tables = compileSchema({ version: 1, seed: "sql", locale: "de-DE", tables: template.build().map((table) => ({ ...table, rows: Math.min(table.rows, 400) })) }).tables;
      const db = database(writeText(tables, optionsFor("sql", { allTables: true, sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite" } })));
      expect(db.prepare("PRAGMA foreign_key_check").all(), template.id).toEqual([]);
      for (const table of tables) {
        const rows = db.prepare(`SELECT * FROM ${quoted(table.name)}`).all().map((row) => Object.values(row));
        expect(rows, `${template.id} ${table.name}`).toEqual(rowsOf(table).map((row) => row.map((value) => (typeof value === "boolean" ? Number(value) : value))));
      }
      db.close();
    }
  });

  it("a key into the same table is declared once all rows are there", () => {
    const schema: SchemaSpec = { version: 1, seed: "boss", locale: "en-US", tables: [{ id: "s", name: "staff", rows: 200, fields: [field("id", "row_number"), field("boss", "foreign_key", { table: "staff", field: "id" }, 10)] }] };
    const { tables } = compileSchema(schema);
    const lite = database(writeText(tables, optionsFor("sql", { sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite", transaction: true } })));
    expect(lite.prepare("SELECT count(*) AS n FROM staff").get().n).toBe(200);
    expect(lite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    lite.close();
    const pg = writeText(tables, optionsFor("sql"));
    expect(pg.indexOf("ALTER TABLE")).toBeGreaterThan(pg.lastIndexOf("INSERT INTO"));
  });
});

describe("Excel", () => {
  it("texts, numbers, booleans, dates and blanks come back from the workbook", () => {
    const { bytes, report } = write([awkward()], optionsFor("xlsx"));
    const [sheet] = readXlsx(bytes);
    expect(sheet.rows[0]).toEqual(COLUMNS.map((column) => column.name));
    const back = sheet.rows.slice(1).map((row, r) => COLUMNS.map((_, c) => {
      const value = row[c] ?? null;
      const format = sheet.formats[r + 1][c] ?? "";
      return typeof value === "number" && format ? excelText(value, format) : value;
    }));
    expect(back).toEqual(DATA);
    expect(report.cut).toBe(0);
  });

  it("can keep dates as text", () => {
    const [sheet] = readXlsx(write([awkward()], optionsFor("xlsx", { xlsx: { dates: false } })).bytes);
    expect(sheet.rows[1][4]).toBe(DATA[0][4]);
  });

  it("says how many texts it had to cut, and never cuts a sign in half", () => {
    const long = "x".repeat(32766) + "🎉 and more";
    const { bytes, report } = write([tableOf("long", [col("a")], [[long], ["short"], [long]])], optionsFor("xlsx"));
    expect(report.cut).toBe(2);
    expect(readXlsx(bytes)[0].rows.slice(1).map(([text]) => String(text).length)).toEqual([32766, 5, 32766]);
  });

  it("the same rows give the same file, byte for byte", async () => {
    const once = write([awkward()], optionsFor("xlsx")).bytes;
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect(Buffer.compare(once, write([awkward()], optionsFor("xlsx")).bytes)).toBe(0);
  }, 20_000);
});

describe("XML", () => {
  it("every value comes back, and names that fall together stay apart", () => {
    const columns = [col("id", "integer"), col("a b"), col("a_b"), col("Ä"), col("1st")];
    const data = TEXTS.map((text, i): Value[] => [i, text, null, text, "x"]);
    for (const indent of [true, false]) {
      const root = readXml(writeText([tableOf("my table", columns, data)], optionsFor("xml", { xml: { ...DEFAULT_EXPORT_OPTIONS.xml, indent } })));
      expect(root.name).toBe("my_table");
      expect(root.children).toHaveLength(TEXTS.length);
      root.children.forEach((row, r) => {
        expect(row.children.map((node) => node.name)).toEqual(xmlNames(columns.map((column) => column.name)));
        expect(new Set(row.children.map((node) => node.name)).size).toBe(5);
        expect(row.children[1].text).toBe(TEXTS[r]);
        expect(row.children[3].text).toBe(TEXTS[r]);
      });
    }
  });
});

describe("TypeScript", () => {
  const names = (row: Value[]): Record<string, Value> => Object.fromEntries(row.map((value, c) => [COLUMNS[c].name, value]));

  it("the file runs and holds every value", () => {
    const out = runTypeScript(writeText([awkward()], optionsFor("typescript")));
    expect(Object.values(out)).toEqual([DATA.map(names)]);
  });

  it("dates can be real dates, in UTC", () => {
    const [rows] = Object.values(runTypeScript(writeText([awkward()], optionsFor("typescript", { typescript: { values: true, dates: true } })))) as Record<string, unknown>[][];
    expect(rows[0].day).toEqual(new Date(`${DATA[0][4]}T00:00:00Z`));
    expect(rows[0].at).toEqual(new Date(String(DATA[0][5]).replace(" ", "T") + "Z"));
    expect(rows[TEXTS.length].at).toBeNull();
  });

  it("the compiler accepts the types together with the rows of every garden", () => {
    const source = ["shop", "school", "clinic", "stations", "blog"]
      .map((id) => compileSchema({ version: 1, seed: "types", locale: "fr-FR", tables: (templateOf(id)?.build() ?? []).map((table) => ({ ...table, name: `${id} ${table.name}`, rows: 60, fields: table.fields.map((one) => ({ ...one, options: { ...one.options, ...(one.type === "foreign_key" ? { table: `${id} ${one.options.table as string}` } : {}) } })) })) }).tables)
      .map((tables) => [false, true].map((dates) => writeText(tables, optionsFor("typescript", { allTables: true, typescript: { values: true, dates } })).replace(/(interface |const )(\w+)|: (\w+)\[\]/g, (all, word: string | undefined, name: string, type: string) => (word ? `${word}${name}${dates ? "D" : ""}` : `: ${type}${dates ? "D" : ""}[]`))).join("\n"))
      .join("\n");
    expect(checkTypeScript(source)).toEqual([]);
    // And it is not blind: a wrong value is found.
    expect(checkTypeScript(source.replace(/: \d+/, ": \"seven\""))).toHaveLength(1);
  }, 60_000);
});

describe("Prisma", () => {
  it("the seed script fills every model with all rows, parents first", async () => {
    const { tables } = compileSchema({ version: 1, seed: "prisma", locale: "en-US", tables: templateOf("shop")?.build() ?? [] });
    const calls: { model: string; what: string; data: Record<string, unknown>[] }[] = [];
    let closed = 0;
    class PrismaClient {
      constructor() {
        return new Proxy(this, {
          get: (_, model) =>
            model === "$disconnect"
              ? () => void closed++
              : new Proxy({}, { get: (__, what) => (input?: { data: Record<string, unknown>[] }) => (calls.push({ model: String(model), what: String(what), data: input?.data ?? [] }), Promise.resolve()) }),
        });
      }
    }
    runTypeScript(writeText([...tables].reverse(), optionsFor("prisma", { allTables: true, prisma: { ...DEFAULT_EXPORT_OPTIONS.prisma, empty: true } })), { "@prisma/client": { PrismaClient } });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(closed).toBe(1);
    expect(calls.filter((call) => call.what === "deleteMany").map((call) => call.model)).toEqual([...new Set(calls.filter((call) => call.what === "createMany").map((call) => call.model))].reverse());
    for (const table of tables) {
      const model = { customers: "customer", products: "product", orders: "order", order_lines: "orderLine" }[table.name];
      const rows = calls.filter((call) => call.model === model && call.what === "createMany").flatMap((call) => call.data);
      expect(rows.map((row) => Object.values(row).map((value) => (value instanceof Date ? value.getTime() : value)))).toEqual(rowsOf(table).map((row) => row.map((value, c) => (value !== null && /^date/.test(table.columns[c].kind) ? Date.parse(`${String(value).replace(" ", "T")}${String(value).length > 10 ? "Z" : ""}`) : value))));
      for (const call of calls) expect(call.data.length).toBeLessThanOrEqual(1000);
    }
    const order = calls.filter((call) => call.what === "createMany").map((call) => call.model);
    expect(order.indexOf("customer")).toBeLessThan(order.indexOf("order"));
    expect(order.indexOf("product")).toBeLessThan(order.indexOf("orderLine"));
  });
});

describe("Parquet", () => {
  const compressors = { GZIP: (input: Uint8Array) => new Uint8Array(gunzipSync(input)) };
  const read = (bytes: Uint8Array<ArrayBuffer>): Promise<Record<string, unknown>[]> => parquetReadObjects({ file: bytes.buffer, compressors }) as Promise<Record<string, unknown>[]>;
  /** The reader gives dates as Date, 64-bit numbers as bigint and times as milliseconds. */
  const plain = (value: unknown, kind: Column["kind"]): Value => {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return kind === "date" ? value.toISOString().slice(0, 10) : value.toISOString().slice(0, 19).replace("T", " ");
    if (kind === "time") return new Date(Number(value)).toISOString().slice(11, 19);
    return typeof value === "bigint" ? Number(value) : (value as Value);
  };

  it.each([true, false])("another program's reader finds every value (compressed: %s)", async (compress) => {
    const rows = await read(write([awkward()], optionsFor("parquet", { parquet: { compress } })).bytes);
    expect(rows).toHaveLength(DATA.length);
    expect(rows.map((row) => COLUMNS.map((column) => plain(row[column.name], column.kind)))).toEqual(DATA);
  });

  it("the file says what its columns are", () => {
    const { schema, num_rows, created_by } = parquetMetadata(write([awkward()], optionsFor("parquet")).bytes.buffer);
    expect(Number(num_rows)).toBe(DATA.length);
    expect(created_by).toBe("SeedMill");
    expect(schema.slice(1).map(({ name, type, repetition_type, logical_type }) => [name, type, repetition_type, logical_type?.type])).toEqual([
      ["id", "INT32", "REQUIRED", undefined],
      ["text", "BYTE_ARRAY", "OPTIONAL", "STRING"],
      ["amount", "DOUBLE", "OPTIONAL", undefined],
      ["ok", "BOOLEAN", "OPTIONAL", undefined],
      ["day", "INT32", "OPTIONAL", "DATE"],
      ["at", "INT64", "OPTIONAL", "TIMESTAMP"],
      ["clock", "INT32", "OPTIONAL", "TIME"],
      ["big", "INT64", "OPTIONAL", undefined],
      ["umlaut ä, \"q\"", "BYTE_ARRAY", "OPTIONAL", "STRING"],
    ]);
  });

  it("a formula that changes its mind leaves blanks, and the report counts them", async () => {
    const { bytes, report } = write([tableOf("f", [col("a", "boolean", { loose: true })], [[true], ["yes"], [null], [false]])], optionsFor("parquet"));
    expect((await read(bytes)).map(({ a }) => a ?? null)).toEqual([true, null, null, false]);
    expect(report.unfit).toBe(1);
  });
});

describe("several tables", () => {
  it.each(["csv", "tsv", "json", "xml", "parquet"] as const)("%s comes as a ZIP with one file for each", (format) => {
    const tables = compileSchema({ version: 1, seed: "zip", locale: "en-US", tables: templateOf("users-orders")?.build() ?? [] }).tables;
    const o = optionsFor(format, { allTables: true, json: { ...DEFAULT_EXPORT_OPTIONS.json, layout: "ndjson" } });
    expect(fileExtension(o, tables.length)).toBe("zip");
    const files = unzipSync(write(tables, o).bytes);
    const ending = format === "json" ? "ndjson" : format;
    expect(Object.keys(files)).toEqual(tables.map((table) => `${table.name}.${ending}`));
    for (const table of tables) expect(Buffer.compare(files[`${table.name}.${ending}`], write([table], o).bytes)).toBe(0);
    if (format === "csv") expect(readCsvText(strFromU8(files["orders.csv"]))).toHaveLength(tables[1].rows + 1);
  });

  it("names that no file system takes, or that are the same, get names that work", () => {
    const tables = ["a/b", "a:b", "A-B", "..", ""].map((name) => tableOf(name, [col("x")], [["1"]]));
    const names = Object.keys(unzipSync(write(tables, optionsFor("csv", { allTables: true })).bytes));
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(5);
    for (const name of names) expect(name).toMatch(/^[^<>:"/\\|?*]+\.csv$/);
  });
});

describe("a large garden", () => {
  const ROWS = 100_000;
  const fields = [field("id", "row_number"), field("name", "full_name"), field("note", "lorem_sentence", {}, 20), field("price", "currency", { min: 0, max: 900 }), field("ok", "boolean", { probability: 40 }), field("day", "date"), field("at", "datetime")];
  const [table] = compileSchema({ version: 1, seed: "large", locale: "de-DE", tables: [{ id: "l", name: "large", rows: ROWS, fields }] }).tables;
  const total = (() => {
    let cents = 0;
    let blank = 0;
    for (let row = 0; row < ROWS; row++) {
      cents += Math.round(Number(table.cell(row, 3)) * 100);
      if (table.cell(row, 2) === null) blank++;
    }
    return { cents, blank };
  })();
  /** Number of rows, the sum of a column, blanks, and rows from three places. */
  const check = (rows: { length: number; at(row: number): Value[] }) => {
    expect(rows.length).toBe(ROWS);
    let cents = 0;
    let blank = 0;
    for (let row = 0; row < ROWS; row++) {
      const values = rows.at(row);
      cents += Math.round(Number(values[3]) * 100);
      if (values[2] === null) blank++;
    }
    expect({ cents, blank }).toEqual(total);
    for (const row of [0, 49_999, 50_000, ROWS - 1]) expect(rows.at(row)).toEqual(table.row(row));
  };

  it("CSV", () => {
    const [, ...cells] = readCsvCells(writeText([table], optionsFor("csv")));
    check({ length: cells.length, at: (row) => cells[row].map(({ text, quoted: inQuotes }, c) => (text === "" && !inQuotes ? null : c === 0 || c === 3 ? Number(text) : c === 4 ? text === "true" : text)) });
  }, 60_000);

  it("JSON", () => {
    const rows = JSON.parse(writeText([table], optionsFor("json"))) as Record<string, Value>[];
    check({ length: rows.length, at: (row) => Object.values(rows[row]) });
  }, 60_000);

  it("SQL", () => {
    const db = database(writeText([table], optionsFor("sql", { sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite", transaction: true } })));
    const rows = db.prepare("SELECT * FROM large ORDER BY id").all();
    check({ length: rows.length, at: (row) => Object.values(rows[row]).map((value, c) => (c === 4 ? value === 1 : (value as Value))) });
    db.close();
  }, 60_000);

  it("Excel", () => {
    const [sheet] = readXlsx(write([table], optionsFor("xlsx")).bytes);
    check({ length: sheet.rows.length - 1, at: (row) => sheet.rows[row + 1].map((value, c) => (typeof value === "number" && sheet.formats[row + 1][c] ? excelText(value, sheet.formats[row + 1][c]) : value)) });
  }, 120_000);

  it("Parquet, in two groups of rows", async () => {
    const { bytes } = write([table], optionsFor("parquet"));
    expect(parquetMetadata(bytes.buffer).row_groups).toHaveLength(2);
    const rows = (await parquetReadObjects({ file: bytes.buffer, compressors: { GZIP: (input: Uint8Array) => new Uint8Array(gunzipSync(input)) } })) as Record<string, unknown>[];
    check({ length: rows.length, at: (row) => Object.values(rows[row]).map((value, c) => (value instanceof Date ? (c === 5 ? value.toISOString().slice(0, 10) : value.toISOString().slice(0, 19).replace("T", " ")) : ((value ?? null) as Value))) });
  }, 60_000);

  it("the size said beforehand is close for packed files too, with all tables in them", () => {
    for (const { id, build } of GARDENS) {
      const { tables } = compileSchema({ version: 1, seed: "size", locale: "en-US", tables: build().map((one) => ({ ...one, rows: one.rows * 5 })) });
      for (const format of ["csv", "xlsx", "parquet"] as const) {
        const options = { ...optionsFor(format), allTables: true };
        const { bytes: said, exact } = estimateSize(tables, options);
        expect(exact).toBe(false);
        const real = write(tables, options).bytes.length;
        expect(Math.abs(said - real) / real, `${id}, ${format}: ${said} for ${real}`).toBeLessThan(0.04);
      }
    }
  }, 120_000);

  it("the size said beforehand is close to the size of the file", () => {
    for (const format of ["csv", "json", "sql", "xml", "typescript", "xlsx"] as const) {
      const { bytes: said, exact } = estimateSize([table], optionsFor(format));
      expect(exact).toBe(false);
      const real = write([table], optionsFor(format)).bytes.length;
      expect(Math.abs(said - real) / real, `${format}: ${said} for ${real}`).toBeLessThan(0.08);
    }
  }, 120_000);
});

describe("every kind of field in every format", () => {
  const fields = FIELD_TYPES.filter(({ id }) => id !== "foreign_key" && id !== "lookup").map(({ id }) => field(`c_${id}`, id, {}, 15));
  const [table] = compileSchema({ version: 1, seed: "all", locale: "es-ES", tables: [{ id: "a", name: "everything", rows: 120, fields }] }).tables;
  const data = rowsOf(table);

  it("CSV, JSON, SQL, Excel and TypeScript agree", () => {
    const csv = readCsvCells(writeText([table], optionsFor("csv"))).slice(1);
    csv.forEach((row, r) => row.forEach(({ text }, c) => expect(text === "" ? null : table.columns[c].kind === "string" ? text : text, `${table.columns[c].name} ${r}`).toBe(data[r][c] === null ? null : typeof data[r][c] === "number" && table.columns[c].fixed ? Number(data[r][c]).toFixed(table.columns[c].decimals) : String(data[r][c]))));
    expect((JSON.parse(writeText([table], optionsFor("json"))) as Record<string, Value>[]).map((row) => Object.values(row))).toEqual(data);
    const db = database(writeText([table], optionsFor("sql", { sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite" } })));
    expect(db.prepare("SELECT * FROM everything").all().map((row) => Object.values(row))).toEqual(data.map((row) => row.map((value) => (typeof value === "boolean" ? Number(value) : value))));
    db.close();
    const [sheet] = readXlsx(write([table], optionsFor("xlsx", { xlsx: { dates: false } })).bytes);
    expect(sheet.rows.slice(1).map((row) => table.columns.map((_, c) => row[c] ?? null))).toEqual(data);
    expect((Object.values(runTypeScript(writeText([table], optionsFor("typescript"))))[0] as Record<string, Value>[]).map((row) => Object.values(row))).toEqual(data);
  });
});
