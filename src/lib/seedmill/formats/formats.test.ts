import { strFromU8, unzipSync } from "fflate";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { compileSchema, type Column, type CompiledTable } from "../compile";
import { defaultOptions } from "../fields";
import { TEMPLATES, templateOf } from "../templates";
import type { FieldSpec, Options, SchemaSpec, Value } from "../types";
import { DEFAULT_EXPORT_OPTIONS, estimateSize, exportTables, fileExtension, generateOutput, normalizeExportOptions, renderText, type ExportOptions } from "./index";
import { camelName, codeNames, pascalName, prismaSchema } from "./code";
import { csvField, csvWriter, jsonPaths, sqlCreateTable, sqlIdentifier, sqlString, sqlValue, sqlWriter, xmlName, xmlWriter } from "./text";
import { columnLetters, sheetNames } from "./xlsx";

const col = (name: string, kind: Column["kind"] = "string", extra: Partial<Column> = {}): Column => ({ name, kind, nullable: true, primary: false, ...extra });

const options = (patch: Partial<ExportOptions> = {}): ExportOptions => ({ ...normalizeExportOptions(DEFAULT_EXPORT_OPTIONS), ...patch });

let counter = 0;
const field = (name: string, type: string, o: Options = {}, blank = 0): FieldSpec => ({ id: `f${++counter}`, name, type, blank, options: { ...defaultOptions(type), ...o } });

interface SqliteModule {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): { all(): unknown[]; get(): unknown };
    close(): void;
  };
}

/** Node's built-in SQLite (Node 22.5 and later), or null where it does not exist. */
function loadSqlite(): SqliteModule | null {
  try {
    return createRequire(import.meta.url)("node:sqlite") as SqliteModule;
  } catch {
    return null;
  }
}

/** A table whose cells are given, for testing writers on awkward values. */
function fakeTable(name: string, columns: Column[], data: Value[][]): CompiledTable {
  const reader = { row: (i: number) => data[i], cell: (i: number, c: number) => data[i][c] };
  return { id: name, name, rows: data.length, columns, errors: [], tableErrors: [], notes: [], ...reader, createReader: () => reader };
}

/** RFC 4180 parser, written separately from the writer so the two can disagree. */
function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const NASTY: string[] = [
  'She said "hi"',
  "comma, inside",
  "semi; colon",
  "line\nbreak",
  "carriage\r\nreturn",
  "tab\there",
  "  padded  ",
  "O'Brien",
  "back\\slash",
  "'; DROP TABLE users; --",
  '""',
  "<tag attr=\"x\">&amp;</tag>",
  "日本語 ünïcödé 🎉",
  "",
  "NULL",
  "pipe|value",
  "`backtick`",
  "100%",
];

describe("csv", () => {
  it("quotes only what needs quoting", () => {
    expect(csvField("plain", ",")).toBe("plain");
    expect(csvField("a,b", ",")).toBe('"a,b"');
    expect(csvField("a,b", ";")).toBe("a,b");
    expect(csvField('say "x"', ",")).toBe('"say ""x"""');
    expect(csvField("two\nlines", ",")).toBe('"two\nlines"');
    expect(csvField(" lead", ",")).toBe('" lead"');
    expect(csvField("x", ",", true)).toBe('"x"');
  });

  it.each([",", ";", "|", "\t"])("round-trips awkward text with delimiter %j", (delimiter) => {
    const columns = [col("text"), col("n", "number"), col("flag", "boolean")];
    const data: Value[][] = NASTY.map((s, i) => [s, i * 1.5, i % 2 === 0]);
    for (const quoting of ["minimal", "strings", "all"] as const) {
      for (const lineEnding of ["lf", "crlf"] as const) {
        const writer = csvWriter(columns, { delimiter, quoting, header: true, lineEnding, bom: false, nullText: "" });
        const parsed = parseCsv(writer.head() + writer.rows(data) + writer.tail(), delimiter);
        expect(parsed[0]).toEqual(["text", "n", "flag"]);
        expect(parsed.slice(1)).toEqual(data.map(([s, n, b]) => [s, String(n), String(b)]));
      }
    }
  });

  it("writes blanks, a custom blank marker, a BOM and no header when asked", () => {
    const columns = [col("a"), col("b", "number", { decimals: 2, fixed: true })];
    const writer = csvWriter(columns, { delimiter: ",", quoting: "minimal", header: false, lineEnding: "lf", bom: true, nullText: "NULL" });
    expect(writer.head()).toBe("\uFEFF");
    expect(writer.rows([[null, 1.5], ["NULL", null], ["x", 12]])).toBe('NULL,1.50\n"NULL",NULL\nx,12.00\n');
  });

  it("quotes a header that contains the delimiter", () => {
    const writer = csvWriter([col("last, first"), col('the "id"')], { ...DEFAULT_EXPORT_OPTIONS.csv });
    expect(writer.head()).toBe('"last, first","the ""id"""\n');
  });
});

describe("sql", () => {
  it("escapes string literals per dialect", () => {
    expect(sqlString("O'Brien", "postgres")).toBe("'O''Brien'");
    expect(sqlString("it's 'quoted'", "sqlite")).toBe("'it''s ''quoted'''");
    expect(sqlString("back\\slash", "postgres")).toBe("'back\\slash'");
    expect(sqlString("back\\slash", "mysql")).toBe("'back\\\\slash'");
    expect(sqlString("trailing\\", "mysql")).toBe("'trailing\\\\'");
    expect(sqlString("\\' OR 1=1 --", "mysql")).toBe("'\\\\'' OR 1=1 --'");
    expect(sqlString("nul\0byte", "postgres")).toBe("'nulbyte'");
    expect(sqlString("'; DROP TABLE users; --", "postgres")).toBe("'''; DROP TABLE users; --'");
  });

  it("quotes identifiers per dialect", () => {
    expect(sqlIdentifier("order", "postgres")).toBe('"order"');
    expect(sqlIdentifier('we"ird', "sqlite")).toBe('"we""ird"');
    expect(sqlIdentifier("order", "mysql")).toBe("`order`");
    expect(sqlIdentifier("we`ird", "mysql")).toBe("`we``ird`");
  });

  it("writes values by type", () => {
    expect(sqlValue(null, col("a"), "postgres")).toBe("NULL");
    expect(sqlValue(12.5, col("a", "number"), "mysql")).toBe("12.5");
    expect(sqlValue(12.5, col("a", "number", { decimals: 2, fixed: true }), "mysql")).toBe("12.50");
    expect(sqlValue(NaN, col("a", "number"), "sqlite")).toBe("NULL");
    expect(sqlValue(true, col("a", "boolean"), "postgres")).toBe("TRUE");
    expect(sqlValue(false, col("a", "boolean"), "mysql")).toBe("FALSE");
    expect(sqlValue(true, col("a", "boolean"), "sqlite")).toBe("1");
    expect(sqlValue("1", col("a"), "postgres")).toBe("'1'");
  });

  it("groups rows into batches and closes the last statement", () => {
    const columns = [col("id", "integer"), col("name")];
    const o = { ...DEFAULT_EXPORT_OPTIONS.sql, batch: 2, createTable: false };
    const writer = sqlWriter("people", columns, o);
    const sql = writer.head() + writer.rows([[1, "a"], [2, "b"]]) + writer.rows([[3, "c"]]) + writer.tail();
    expect(sql).toBe('INSERT INTO "people" ("id", "name") VALUES\n  (1, \'a\'),\n  (2, \'b\');\nINSERT INTO "people" ("id", "name") VALUES\n  (3, \'c\');\n');
    const single = sqlWriter("people", columns, { ...o, batch: 1, dialect: "mysql" });
    expect(single.rows([[1, "a"]]) + single.tail()).toBe("INSERT INTO `people` (`id`, `name`) VALUES (1, 'a');\n");
  });

  it("writes CREATE TABLE with dialect types", () => {
    const columns = [
      col("id", "integer", { primary: true, nullable: false }),
      col("email", "string", { nullable: false }),
      col("price", "number", { decimals: 2 }),
      col("active", "boolean"),
      col("born", "date"),
      col("seen", "datetime"),
      col("uid", "uuid"),
      col("bio", "text"),
    ];
    const pg = sqlCreateTable("users", columns, { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "postgres" });
    expect(pg).toBe(
      'CREATE TABLE "users" (\n  "id" INTEGER PRIMARY KEY,\n  "email" TEXT NOT NULL,\n  "price" NUMERIC(18, 2),\n  "active" BOOLEAN,\n  "born" DATE,\n  "seen" TIMESTAMP,\n  "uid" UUID,\n  "bio" TEXT\n);\n',
    );
    const my = sqlCreateTable("users", columns, { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "mysql" });
    expect(my).toContain("`id` INT PRIMARY KEY");
    expect(my).toContain("`email` VARCHAR(255) NOT NULL");
    expect(my).toContain("`active` TINYINT(1)");
    expect(my).toContain("`seen` DATETIME");
    expect(my).toContain("`uid` CHAR(36)");
    const lite = sqlCreateTable("users", columns, { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite" });
    expect(lite).toContain('"price" REAL');
    expect(lite).toContain('"active" INTEGER');
  });

  it("loads into a real SQLite database with every value intact", () => {
    const sqlite = loadSqlite();
    if (!sqlite) throw new Error("This Node has no SQLite, so nothing was read back.");
    const columns = [col("id", "integer", { primary: true, nullable: false }), col('odd "name"'), col("amount", "number", { decimals: 2, fixed: true }), col("ok", "boolean")];
    const data: Value[][] = NASTY.map((s, i) => [i + 1, s, i * 1.25, i % 3 === 0]);
    data.push([NASTY.length + 1, null, null, null]);
    const table = fakeTable("we'ird \"table\"", columns, data);
    const sql = renderText([table], options({ format: "sql", sql: { dialect: "sqlite", batch: 4, createTable: true, dropTable: true, transaction: true, foreignKeys: true } }));
    const db = new sqlite.DatabaseSync(":memory:");
    db.exec(sql);
    const rows = db.prepare(`SELECT * FROM ${sqlIdentifier(table.name, "sqlite")} ORDER BY id`).all() as Record<string, unknown>[];
    expect(rows).toHaveLength(data.length);
    rows.forEach((row, i) => {
      expect(row.id).toBe(data[i][0]);
      expect(row['odd "name"']).toBe(typeof data[i][1] === "string" ? (data[i][1] as string).replaceAll("\0", "") : null);
      expect(row.amount).toBe(data[i][2]);
      expect(row.ok).toBe(data[i][3] === null ? null : data[i][3] ? 1 : 0);
    });
    // The injection attempt in the data must have stayed data.
    expect(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get()).toEqual({ n: 1 });
    db.close();
  });

  it("loads every template into SQLite", () => {
    const sqlite = loadSqlite();
    if (!sqlite) throw new Error("This Node has no SQLite, so nothing was read back.");
    for (const template of TEMPLATES) {
      for (const locale of ["en-GB", "fr-FR"] as const) {
        const schema: SchemaSpec = { version: 1, seed: "sql", locale, tables: template.build().map((t) => ({ ...t, rows: 300 })) };
        const compiled = compileSchema(schema);
        const sql = renderText(compiled.tables, options({ format: "sql", allTables: true, sql: { dialect: "sqlite", batch: 50, createTable: true, dropTable: false, transaction: true, foreignKeys: true } }));
        const db = new sqlite.DatabaseSync(":memory:");
        db.exec(sql);
        for (const table of compiled.tables) {
          const { n } = db.prepare(`SELECT count(*) AS n FROM ${sqlIdentifier(table.name, "sqlite")}`).get() as { n: number };
          expect(n, `${template.id} ${table.name}`).toBe(300);
          const first = db.prepare(`SELECT * FROM ${sqlIdentifier(table.name, "sqlite")} LIMIT 1`).get() as Record<string, unknown>;
          const expected = table.row(0);
          table.columns.forEach((c, i) => {
            const want = typeof expected[i] === "boolean" ? Number(expected[i]) : expected[i];
            expect(first[c.name], `${template.id} ${c.name}`).toBe(want);
          });
        }
        db.close();
      }
    }
  });
});

describe("json", () => {
  const columns = [col("id", "integer"), col("name"), col("address.city"), col("address.geo.lat", "number"), col("tags")];
  const data: Value[][] = [
    [1, 'Quote " and \\ and \n newline', "Paris", 48.85, null],
    [2, "日本語 🎉", null, null, "a"],
  ];

  it("nests dotted names and parses back", () => {
    const table = fakeTable("t", columns, data);
    for (const pretty of [false, true]) {
      const parsed = JSON.parse(renderText([table], options({ format: "json", json: { layout: "array", pretty, nested: true, omitNull: false } })));
      expect(parsed).toEqual([
        { id: 1, name: data[0][1], address: { city: "Paris", geo: { lat: 48.85 } }, tags: null },
        { id: 2, name: "日本語 🎉", address: { city: null, geo: { lat: null } }, tags: "a" },
      ]);
    }
  });

  it("can keep names flat and leave blanks out", () => {
    const table = fakeTable("t", columns, data);
    const parsed = JSON.parse(renderText([table], options({ format: "json", json: { layout: "array", pretty: false, nested: false, omitNull: true } })));
    expect(parsed[1]).toEqual({ id: 2, name: "日本語 🎉", tags: "a" });
    expect(parsed[0]["address.city"]).toBe("Paris");
  });

  it("writes one object per line as NDJSON", () => {
    const table = fakeTable("t", columns, data);
    const text = renderText([table], options({ format: "json", json: { layout: "ndjson", pretty: true, nested: true, omitNull: false } }));
    const lines = text.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe("");
    expect(JSON.parse(lines[0]).address.geo.lat).toBe(48.85);
    expect(JSON.parse(lines[1]).name).toBe("日本語 🎉");
  });

  it("keeps a dotted name flat when it would collide with another column", () => {
    expect(jsonPaths([col("user"), col("user.name"), col("a.b"), col("a.b.c"), col("x.y"), col("x.z"), col("bad..name")], true)).toEqual([
      ["user"],
      ["user.name"],
      ["a.b"],
      ["a.b.c"],
      ["x", "y"],
      ["x", "z"],
      ["bad..name"],
    ]);
  });

  it("writes an empty table and several tables as valid JSON", () => {
    const empty = fakeTable("none", columns, []);
    const full = fakeTable("some", columns, data);
    for (const pretty of [false, true]) {
      const json = { layout: "array" as const, pretty, nested: true, omitNull: false };
      expect(JSON.parse(renderText([empty], options({ format: "json", json })))).toEqual([]);
      const both = JSON.parse(renderText([full, empty], options({ format: "json", allTables: true, json })));
      expect(Object.keys(both)).toEqual(["some", "none"]);
      expect(both.some).toHaveLength(2);
      expect(both.none).toEqual([]);
    }
  });

  it("is the same whatever the chunk size", () => {
    const schema: SchemaSpec = { version: 1, seed: "chunks", locale: "en-US", tables: (templateOf("users")?.build() ?? []).map((t) => ({ ...t, rows: 137 })) };
    const tables = compileSchema(schema).tables;
    for (const format of ["csv", "tsv", "json", "sql", "xml", "typescript", "prisma"] as const) {
      const whole = renderText(tables, options({ format }), { chunkRows: 1000 });
      expect(whole.length, format).toBeGreaterThan(10_000);
      expect(renderText(tables, options({ format }), { chunkRows: 7 }), format).toBe(whole);
      expect(renderText(tables, options({ format }), { chunkRows: 1 }), format).toBe(whole);
    }
  });
});

describe("xml", () => {
  it("escapes text and makes element names valid", () => {
    expect(xmlName("first name")).toBe("first_name");
    expect(xmlName("1st")).toBe("_1st");
    expect(xmlName("xmlThing")).toBe("_xmlThing");
    expect(xmlName("price.usd")).toBe("price.usd");
    expect(xmlName("")).toBe("field");
    const writer = xmlWriter("my table", [col("a & b"), col("n", "number"), col("empty")], { root: "", row: "item", declaration: true, indent: false });
    const xml = writer.head() + writer.rows([["<b>Tom & \"Jerry\"</b>\u0001", 5, null]]) + writer.tail();
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<my_table><item><a___b>&lt;b&gt;Tom &amp; "Jerry"&lt;/b&gt;</a___b><n>5</n><empty/></item></my_table>\n');
  });

  it("has balanced tags for generated data", () => {
    const schema: SchemaSpec = { version: 1, seed: "xml", locale: "fr-FR", tables: (templateOf("orders")?.build() ?? []).map((t) => ({ ...t, rows: 50 })) };
    const xml = renderText(compileSchema(schema).tables, options({ format: "xml" }));
    expect(xml.match(/<row>/g)).toHaveLength(50);
    expect(xml.match(/<\/row>/g)).toHaveLength(50);
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;)/);
  });
});

describe("xlsx", () => {
  it("names columns and sheets the way Excel expects", () => {
    expect([0, 25, 26, 27, 701, 702, 16383].map(columnLetters)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA", "XFD"]);
    expect(sheetNames(["users", "Users", "a/b:c*d?[e]", "", "x".repeat(40)])).toEqual(["users", "Users (2)", "a b c d  e", "Sheet4", "x".repeat(31)]);
  });

  it("writes a workbook whose parts unzip and hold the data", () => {
    const columns = [col("id", "integer"), col("text"), col("ok", "boolean"), col("n", "number")];
    const data: Value[][] = [
      [1, "<Tom & Jerry> \"quoted\"", true, 1.5],
      [2, "line\nbreak", false, null],
      [3, null, null, -0.25],
    ];
    const bytes: Uint8Array[] = [];
    for (const piece of generateOutput([fakeTable("People", columns, data), fakeTable("Empty", columns, [])], options({ format: "xlsx", allTables: true }))) {
      expect(piece.data).toBeInstanceOf(Uint8Array);
      bytes.push(piece.data as Uint8Array);
    }
    const all = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
    let offset = 0;
    for (const b of bytes) {
      all.set(b, offset);
      offset += b.length;
    }
    const files = unzipSync(all);
    expect(Object.keys(files).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]);
    expect(strFromU8(files["xl/workbook.xml"])).toContain('<sheet name="People" sheetId="1" r:id="rId1"/><sheet name="Empty" sheetId="2" r:id="rId2"/>');
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain('<row r="1"><c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">id</t></is></c>');
    expect(sheet).toContain('<row r="2"><c r="A2"><v>1</v></c><c r="B2" t="inlineStr"><is><t xml:space="preserve">&lt;Tom &amp; Jerry&gt; "quoted"</t></is></c><c r="C2" t="b"><v>1</v></c><c r="D2"><v>1.5</v></c></row>');
    expect(sheet).toContain('<row r="4"><c r="A4"><v>3</v></c><c r="D4"><v>-0.25</v></c></row>');
    expect(sheet.endsWith("</sheetData></worksheet>")).toBe(true);
  });
});

describe("export plumbing", () => {
  const schema: SchemaSpec = {
    version: 1,
    seed: "plumbing",
    locale: "en-US",
    tables: [
      { id: "a", name: "a", rows: 25, fields: [field("id", "row_number"), field("name", "full_name")] },
      { id: "b", name: "b", rows: 10, fields: [field("id", "row_number"), field("a_id", "foreign_key", { table: "a", field: "id" })] },
    ],
  };

  it("exports the active table, or all tables when asked", () => {
    const compiled = compileSchema(schema);
    expect(exportTables(compiled, 1, options({ format: "csv" })).map((t) => t.name)).toEqual(["b"]);
    expect(exportTables(compiled, 1, options({ format: "csv", allTables: true })).map((t) => t.name)).toEqual(["a", "b"]);
    expect(exportTables(compiled, 1, options({ format: "sql", allTables: true })).map((t) => t.name)).toEqual(["a", "b"]);
    expect(exportTables(compiled, 0, options({ format: "sql" })).map((t) => t.name)).toEqual(["a"]);
    // The table that is open can be gone when an old draft is opened.
    expect(exportTables(compiled, 7, options({ format: "sql" })).map((t) => t.name)).toEqual(["a"]);
  });

  it("reports progress in rows and honours a row limit", () => {
    const tables = compileSchema(schema).tables;
    const pieces = [...generateOutput(tables, options({ format: "sql", allTables: true }), { chunkRows: 10 })];
    expect(pieces.at(-1)?.rowsDone).toBe(35);
    expect(pieces.map((p) => p.rowsDone)).toEqual([...pieces.map((p) => p.rowsDone)].sort((x, y) => x - y));
    const limited = renderText(tables.slice(0, 1), options({ format: "csv" }), { rowLimit: 3 });
    expect(limited.trimEnd().split("\n")).toHaveLength(4);
  });

  it("estimates the size of a file within reason", () => {
    const big: SchemaSpec = { ...schema, tables: [{ ...schema.tables[0], rows: 5000 }] };
    const tables = compileSchema(big).tables;
    const actual = new TextEncoder().encode(renderText(tables, options({ format: "csv" }))).length;
    const { bytes, exact } = estimateSize(tables, options({ format: "csv" }));
    expect(exact).toBe(false);
    expect(Math.abs(bytes - actual) / actual).toBeLessThan(0.02);
    // A small file is not estimated but counted.
    const small = compileSchema(schema).tables;
    expect(estimateSize(small, options({ format: "sql", allTables: true }))).toEqual({ bytes: new TextEncoder().encode(renderText(small, options({ format: "sql", allTables: true }))).length, exact: true });
  });

  it("names files by format and repairs stored options", () => {
    expect(fileExtension(options({ format: "json" }))).toBe("json");
    const lines = options({ format: "json", json: { ...DEFAULT_EXPORT_OPTIONS.json, layout: "ndjson" } });
    expect(fileExtension(lines)).toBe("ndjson");
    // One file for all tables where the format has a place for them, otherwise a ZIP.
    expect(fileExtension(options({ format: "json" }), 2)).toBe("json");
    expect(fileExtension(options({ format: "xlsx" }), 2)).toBe("xlsx");
    expect(fileExtension(lines, 2)).toBe("zip");
    expect(fileExtension(options({ format: "csv" }), 2)).toBe("zip");
    expect(fileExtension(options({ format: "typescript" }))).toBe("ts");
    expect(fileExtension(options({ format: "prisma" }))).toBe("seed.ts");
    const repaired = normalizeExportOptions({ format: "nope", csv: { delimiter: "\n", quoting: "weird", header: "yes" }, sql: { batch: -4, dialect: "oracle" } });
    expect(repaired.format).toBe("csv");
    expect(repaired.csv).toEqual(DEFAULT_EXPORT_OPTIONS.csv);
    expect(repaired.sql.batch).toBe(1);
    expect(repaired.sql.dialect).toBe("postgres");
  });
});

describe("SQL for several tables", () => {
  const garden = (): CompiledTable[] => compileSchema({ version: 1, seed: "keys", locale: "en-US", tables: (templateOf("clinic")?.build() ?? []).reverse() }).tables;
  const sql = (patch: Partial<ExportOptions["sql"]> = {}): string => renderText(garden(), options({ format: "sql", allTables: true, sql: { ...DEFAULT_EXPORT_OPTIONS.sql, ...patch } }), { rowLimit: 2 });
  const places = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map((m) => m[1]);

  it("creates and fills a table before the ones that point to it, and drops them the other way round", () => {
    const text = sql({ dropTable: true });
    const created = places(text, /^CREATE TABLE "(\w+)"/gm);
    expect(created.indexOf("appointments")).toBeGreaterThan(Math.max(created.indexOf("patients"), created.indexOf("doctors")));
    expect(created.indexOf("prescriptions")).toBeGreaterThan(created.indexOf("appointments"));
    expect(places(text, /^DROP TABLE IF EXISTS "(\w+)"/gm)).toEqual([...created].reverse());
    expect(text.lastIndexOf("DROP TABLE")).toBeLessThan(text.indexOf("CREATE TABLE"));
  });

  it("declares the keys between the tables, and leaves them out when asked", () => {
    expect(sql()).toContain('"patient_id" UUID');
    expect(sql()).toMatch(/FOREIGN KEY \("patient_id"\) REFERENCES "patients" \("id"\)/);
    expect(sql({ foreignKeys: false })).not.toContain("REFERENCES");
    // A table that leaves alone has nothing to point to.
    const [one] = garden();
    expect(renderText([one], options({ format: "sql" }), { rowLimit: 1 })).not.toContain("REFERENCES");
  });

  it("gives numbers the room they need", () => {
    const wide = [col("a", "number", { decimals: 2, low: 0, high: 12_345_678_901_234_567 })];
    expect(sqlCreateTable("t", wide, DEFAULT_EXPORT_OPTIONS.sql)).toContain("NUMERIC(19, 2)");
    expect(sqlCreateTable("t", [col("a", "number", { decimals: 2, low: 0, high: 99 })], DEFAULT_EXPORT_OPTIONS.sql)).toContain("NUMERIC(18, 2)");
  });
});

describe("names in programs", () => {
  it("turn table names into names that a language accepts", () => {
    expect(["order_lines", "categories", "addresses", "news", "2024 sales", "Blog posts", "class", "date", "Größen", "statuses"].map(pascalName)).toEqual(["OrderLine", "Category", "Address", "News", "T2024Sale", "BlogPost", "Class", "DateRow", "Grossen", "Status"]);
    expect(["order_lines", "URL", "class", "2024 sales"].map(camelName)).toEqual(["orderLines", "url", "classRows", "t2024Sales"]);
  });

  it("two tables with the same name in code stay apart", () => {
    const { types, values } = codeNames([{ name: "user", columns: [] }, { name: "users", columns: [] }, { name: "User", columns: [] }]);
    expect(new Set(types.map((name) => name.toLowerCase())).size).toBe(3);
    expect(new Set(values.map((name) => name.toLowerCase())).size).toBe(3);
  });

  it("the models for Prisma name both ends of every relation", () => {
    const schema = prismaSchema(compileSchema({ version: 1, seed: "p", locale: "en-US", tables: templateOf("shop")?.build() ?? [] }).tables);
    expect(schema).toContain("model OrderLine {");
    expect(schema).toContain("  id Int @id");
    expect(schema).toContain("  customer Customer @relation(fields: [customer_id], references: [id])");
    expect(schema).toContain("  orders Order[]");
    expect(schema).toContain('  @@map("order_lines")');
    const clinic = prismaSchema(compileSchema({ version: 1, seed: "p", locale: "en-US", tables: templateOf("clinic")?.build() ?? [] }).tables);
    // One each: the other end is a single row, and the key is unique.
    expect(clinic).toMatch(/appointment_id Int @unique/);
    expect(clinic).toMatch(/ {2}prescriptions Prescription\?/);
  });
});
