import { describe, expect, it } from "vitest";
import { compileSchema } from "./compile";
import { LOCALE_IDS } from "./data/locales";
import { defaultOptions, FIELD_TYPES } from "./fields";
import { cellSeed, hashString, Rng } from "./rng";
import { createField, decodeSchema, encodeSchema, normalizeSchema, renameField, renameTable, schemaToJson } from "./schema";
import { TEMPLATES } from "./templates";
import type { FieldSpec, Options, SchemaSpec, Value } from "./types";

let counter = 0;
const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({
  id: `f${++counter}`,
  name,
  type,
  blank,
  options: { ...defaultOptions(type), ...options },
});

const schemaOf = (fields: FieldSpec[], rows = 200, seed = "test-seed", locale: SchemaSpec["locale"] = "en-US"): SchemaSpec => ({
  version: 1,
  seed,
  locale,
  tables: [{ id: "t1", name: "items", rows, fields }],
});

const column = (schema: SchemaSpec, name: string, tableIndex = 0): Value[] => {
  const table = compileSchema(schema).tables[tableIndex];
  const index = table.columns.findIndex((c) => c.name === name);
  return Array.from({ length: table.rows }, (_, row) => table.cell(row, index));
};

const allRows = (schema: SchemaSpec, tableIndex = 0): Value[][] => {
  const table = compileSchema(schema).tables[tableIndex];
  return Array.from({ length: table.rows }, (_, row) => table.row(row));
};

describe("rng", () => {
  it("gives the same stream for the same state", () => {
    const a = new Rng(12345);
    const b = new Rng(12345);
    expect(Array.from({ length: 20 }, () => a.next())).toEqual(Array.from({ length: 20 }, () => b.next()));
  });

  it("is pinned to known values, so a release cannot silently change everyone's data", () => {
    expect(hashString("seedmill")).toBe(hashString("seedmill"));
    const rng = new Rng(cellSeed(hashString("seedmill\u00000\u0000id"), 0));
    const first = [rng.u32(), rng.u32(), rng.u32()];
    const again = new Rng(cellSeed(hashString("seedmill\u00000\u0000id"), 0));
    expect([again.u32(), again.u32(), again.u32()]).toEqual(first);
    expect(new Rng(1).u32()).toBe(2693262067);
    expect(hashString("abc")).toBe(1792905582);
  });

  it("keeps integers inside the range, including the ends", () => {
    const rng = new Rng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(rng.int(3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it("handles ranges wider than 32 bits", () => {
    const rng = new Rng(9);
    for (let i = 0; i < 500; i++) {
      const v = rng.int(0, 9_000_000_000_000);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(9_000_000_000_000);
    }
  });

  it("produces roughly standard normal values", () => {
    const rng = new Rng(3);
    let sum = 0;
    let squares = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = rng.normal();
      sum += v;
      squares += v * v;
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.05);
    expect(Math.abs(squares / n - 1)).toBeLessThan(0.08);
  });
});

describe("determinism", () => {
  const fields = () => [
    field("id", "row_number"),
    field("uuid", "uuid_v4"),
    field("name", "full_name"),
    field("email", "email"),
    field("amount", "decimal"),
    field("when", "datetime"),
    field("note", "lorem_sentence", {}, 30),
  ];

  it("gives identical data for the same schema and seed", () => {
    expect(allRows(schemaOf(fields()))).toEqual(allRows(schemaOf(fields())));
  });

  it("gives different data for a different seed", () => {
    const a = column(schemaOf(fields(), 50, "one"), "uuid");
    const b = column(schemaOf(fields(), 50, "two"), "uuid");
    expect(a).not.toEqual(b);
  });

  it("can produce any row without producing the rows before it", () => {
    const schema = schemaOf(fields(), 5000);
    const sequential = allRows(schema);
    const table = compileSchema(schema).tables[0];
    for (const row of [4999, 0, 2500, 17, 4998]) expect(table.row(row)).toEqual(sequential[row]);
  });

  it("does not change a column when other columns are added, removed or reordered", () => {
    const before = column(schemaOf(fields()), "amount");
    const reordered = fields().reverse();
    reordered.splice(3, 2);
    reordered.push(field("extra", "integer"));
    expect(column(schemaOf(reordered), "amount")).toEqual(before);
  });

  it("does not change the values that remain when percent blank changes", () => {
    const full = column(schemaOf([field("n", "integer", { min: 0, max: 1_000_000 })], 500), "n");
    const half = column(schemaOf([field("n", "integer", { min: 0, max: 1_000_000 }, 50)], 500), "n");
    const blanks = half.filter((v) => v === null).length;
    expect(blanks).toBeGreaterThan(180);
    expect(blanks).toBeLessThan(320);
    half.forEach((v, i) => {
      if (v !== null) expect(v).toBe(full[i]);
    });
  });

  it("is stable across releases for a pinned schema", () => {
    const rows = allRows(schemaOf([field("id", "row_number"), field("n", "integer", { min: 0, max: 999 }), field("hex", "hex", { length: 8 })], 3, "pinned"));
    expect(rows).toMatchInlineSnapshot(`
      [
        [
          1,
          886,
          "df93640c",
        ],
        [
          2,
          674,
          "cfea040c",
        ],
        [
          3,
          5,
          "d884cda0",
        ],
      ]
    `);
  });
});

describe("field types", () => {
  it("offers no government id, payment card or bank account types", () => {
    for (const type of FIELD_TYPES) expect(`${type.id} ${type.label}`).not.toMatch(/ssn|social|passport|card|iban|bank|routing|licen[cs]e|tax/i);
  });

  it("every type generates values in every locale without errors", () => {
    for (const locale of LOCALE_IDS) {
      // Keys and linked values need a second table. relations.test.ts covers them.
      const fields = FIELD_TYPES.filter((t) => t.id !== "foreign_key" && t.id !== "lookup").map((t) => field(`c_${t.id}`, t.id));
      const compiled = compileSchema(schemaOf(fields, 40, "all-types", locale));
      expect(compiled.tables[0].errors).toEqual([]);
      expect(compiled.ok).toBe(true);
      for (let row = 0; row < 40; row++) {
        compiled.tables[0].row(row).forEach((value, i) => {
          expect(value, `${fields[i].type} in ${locale}`).not.toBeNull();
          expect(value === "" ? fields[i].type : "", `${fields[i].type} in ${locale}`).toBe("");
        });
      }
    }
  });

  it("numbers start where asked", () => {
    const schema = schemaOf([field("a", "row_number", { start: 10 }), field("b", "auto_increment", { start: 5, step: 5, prefix: "INV-", pad: 4 })], 3);
    expect(allRows(schema)).toEqual([
      [10, "INV-0005"],
      [11, "INV-0010"],
      [12, "INV-0015"],
    ]);
  });

  it("makes valid, unique UUIDs", () => {
    const v4 = column(schemaOf([field("u", "uuid_v4")], 500), "u") as string[];
    for (const id of v4) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(v4).size).toBe(500);
    const v7 = column(schemaOf([field("u", "uuid_v7", { start: "2026-01-01T00:00", step: 1000 })], 500), "u") as string[];
    for (const id of v7) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([...v7].sort()).toEqual(v7);
    expect(parseInt(v7[1].replace("-", "").slice(0, 12), 16)).toBe(Date.UTC(2026, 0, 1) + 1000);
  });

  it("keeps the person fields of a row consistent", () => {
    const schema = schemaOf([field("first", "first_name"), field("last", "last_name"), field("full", "full_name"), field("other", "full_name", { person: "2" })], 100);
    let different = 0;
    for (const [first, last, full, other] of allRows(schema)) {
      expect(full).toBe(`${first} ${last}`);
      if (other !== full) different++;
    }
    expect(different).toBeGreaterThan(90);
  });

  it("puts every email on a reserved example domain and keeps them unique", () => {
    for (const locale of LOCALE_IDS) {
      const emails = column(schemaOf([field("email", "email")], 2000, "mail", locale), "email") as string[];
      for (const email of emails) expect(email).toMatch(/^[a-z0-9._]+@example\.(com|org|net)$/);
      expect(new Set(emails).size).toBe(2000);
    }
  });

  it("only makes phone numbers inside ranges reserved for fiction", () => {
    const allowed: Record<string, RegExp> = {
      "en-US": /^\([2-9]\d\d\) 555-01\d\d$/,
      "en-GB": /^(01632 960\d{3}|07700 900\d{3})$/,
      "en-AU": /^\(0[2378]\) 5550 \d{4}$/,
      "de-DE": /^(030 23125|069 90009|040 66969|0221 4710|089 99998) \d{3}$/,
      "fr-FR": /^(01 99 00|02 61 91|03 53 01|04 65 71|05 36 49|06 39 98) \d\d \d\d$/,
      "es-ES": /^\([2-9]\d\d\) 555-01\d\d$/,
    };
    for (const locale of LOCALE_IDS) {
      for (const phone of column(schemaOf([field("p", "phone")], 300, "phones", locale), "p") as string[]) {
        expect(phone).toMatch(allowed[locale]);
        expect(phone).not.toMatch(/^\(\d11\)/);
      }
      for (const phone of column(schemaOf([field("p", "phone", { format: "e164" })], 50, "phones", locale), "p") as string[]) expect(phone).toMatch(/^\+\d{10,13}$/);
    }
  });

  it("uses documentation ranges for network addresses", () => {
    const schema = schemaOf([field("v4", "ipv4"), field("v6", "ipv6"), field("mac", "mac"), field("url", "url"), field("private", "ipv4", { range: "private" })], 300);
    for (const [v4, v6, mac, url, priv] of allRows(schema) as string[][]) {
      expect(v4).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/);
      expect(v6).toMatch(/^2001:db8(:[0-9a-f]{1,4}){6}$/);
      expect(mac).toMatch(/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/);
      expect(parseInt(mac.slice(0, 2), 16) & 0b11).toBe(0b10);
      expect(new URL(url).hostname).toMatch(/\.example\.(com|org|net)$/);
      expect(priv).toMatch(/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/);
    }
  });

  it("keeps integers and decimals in range", () => {
    const schema = schemaOf(
      [
        field("i", "integer", { min: -5, max: 5 }),
        field("d", "decimal", { min: 1.5, max: 2.5, decimals: 3 }),
        field("n", "integer", { min: 0, max: 100, distribution: "normal" }),
        field("pct", "percentage", { min: 0, max: 100, decimals: 0, format: "fraction" }),
      ],
      3000,
    );
    const rows = allRows(schema) as number[][];
    let sum = 0;
    for (const [i, d, n, pct] of rows) {
      expect(Number.isInteger(i) && i >= -5 && i <= 5).toBe(true);
      expect(d).toBeGreaterThanOrEqual(1.5);
      expect(d).toBeLessThanOrEqual(2.5);
      expect(String(d).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(3);
      expect(n >= 0 && n <= 100).toBe(true);
      expect(pct >= 0 && pct <= 1).toBe(true);
      sum += n;
    }
    expect(Math.abs(sum / rows.length - 50)).toBeLessThan(2);
    // A bell curve around 50 with sd 100/6: about two thirds of the values are within one sd.
    const near = rows.filter(([, , n]) => Math.abs(n - 50) <= 17).length / rows.length;
    expect(near).toBeGreaterThan(0.6);
    expect(near).toBeLessThan(0.76);
  });

  it("respects the probability of a boolean", () => {
    const values = column(schemaOf([field("b", "boolean", { probability: 20 })], 5000), "b");
    const share = values.filter(Boolean).length / values.length;
    expect(share).toBeGreaterThan(0.17);
    expect(share).toBeLessThan(0.23);
    expect(column(schemaOf([field("b", "boolean", { format: "yesno" })], 20), "b").every((v) => v === "Yes" || v === "No")).toBe(true);
  });

  it("formats dates and keeps them in range", () => {
    const schema = schemaOf(
      [
        field("d", "date", { from: "2024-02-27", to: "2024-03-02" }),
        field("us", "date", { from: "2024-02-27", to: "2024-03-02", format: "MM/DD/YYYY" }),
        field("custom", "date", { from: "2026-03-09", to: "2026-03-09", format: "custom", custom: "ddd, D MMM YYYY [at] HH:mm" }),
        field("dt", "datetime", { from: "2025-01-01T00:00", to: "2025-01-01T00:10" }),
        field("unix", "datetime", { from: "2025-01-01T00:00", to: "2025-01-01T00:10", format: "X" }),
        field("seq", "datetime", { mode: "sequence", from: "2025-06-01T12:00", step: 90, format: "YYYY-MM-DD[T]HH:mm:ss[Z]" }),
        field("t", "time", { from: "09:00", to: "17:30", format: "HH:mm" }),
      ],
      400,
    );
    const rows = allRows(schema);
    const days = new Set<Value>();
    rows.forEach(([d, us, custom, dt, unix, , t]) => {
      days.add(d);
      expect(us).toMatch(/^0[23]\/\d\d\/2024$/);
      expect(custom).toBe("Mon, 9 Mar 2026 at 00:00");
      expect(dt).toMatch(/^2025-01-01 00:(0\d|10):\d\d$/);
      expect(unix).toBeGreaterThanOrEqual(1735689600);
      expect(unix).toBeLessThanOrEqual(1735689600 + 600);
      expect(t as string >= "09:00" && (t as string) <= "17:30").toBe(true);
    });
    expect([...days].sort()).toEqual(["2024-02-27", "2024-02-28", "2024-02-29", "2024-03-01", "2024-03-02"]);
    expect(rows.slice(0, 3).map((r) => r[5])).toEqual(["2025-06-01T12:00:00Z", "2025-06-01T12:01:30Z", "2025-06-01T12:03:00Z"]);
  });

  it("picks from a custom list by weight, or in order", () => {
    const weighted = column(schemaOf([field("c", "custom_list", { values: "a | 9\nb | 1\nc | 0" })], 5000), "c");
    const share = weighted.filter((v) => v === "a").length / weighted.length;
    expect(share).toBeGreaterThan(0.87);
    expect(share).toBeLessThan(0.93);
    expect(weighted).not.toContain("c");
    expect(column(schemaOf([field("c", "custom_list", { values: "x\ny\nz", mode: "sequence" })], 5), "c")).toEqual(["x", "y", "z", "x", "y"]);
    expect(column(schemaOf([field("c", "custom_list", { values: "10\n20" })], 30), "c").every((v) => v === 10 || v === 20)).toBe(true);
  });

  it("generates strings that match a regex pattern", () => {
    const patterns = ["[A-Z]{3}-\\d{4}", "(foo|bar|baz)_[a-f0-9]{2,6}", "\\w+@test\\.(io|dev)", "[^a-z\\s]{5}", "a?b*c+", "#[0-9A-F]{6}", "(?:x|y){2}\\.\\d"];
    for (const pattern of patterns) {
      const re = new RegExp(`^(?:${pattern})$`);
      for (const value of column(schemaOf([field("r", "regex", { pattern })], 200), "r") as string[]) expect(value).toMatch(re);
    }
  });

  it("reports a bad regex, formula or list on the field", () => {
    const compiled = compileSchema(
      schemaOf([
        field("a", "regex", { pattern: "(?=x)y" }),
        field("b", "regex", { pattern: "[a-" }),
        field("c", "formula", { formula: "missing + 1" }),
        field("d", "formula", { formula: "round(" }),
        field("e", "custom_list", { values: "   " }),
        field("f", "template", { template: "{{nope}}" }),
        field("g", "nonsense_type"),
      ]),
    );
    expect(compiled.ok).toBe(false);
    expect(compiled.tables[0].errors).toHaveLength(7);
    expect(compiled.tables[0].errors[2].message).toContain("missing");
    expect(compiled.tables[0].row(0)).toEqual([null, null, null, null, null, null, null]);
  });
});

describe("derived fields", () => {
  it("builds templates from other fields, in any column order", () => {
    const schema = schemaOf([
      field("email", "template", { template: "{{first|lower}}.{{last|slug}}{{row}}@example.com" }),
      field("first", "first_name"),
      field("last", "last_name"),
    ]);
    for (const [index, [email, first, last]] of (allRows(schema) as string[][]).entries()) {
      expect(email.startsWith(first.toLowerCase() + ".")).toBe(true);
      expect(email.endsWith(`${index + 1}@example.com`)).toBe(true);
      expect(last.length).toBeGreaterThan(0);
    }
  });

  it("evaluates formulas over other fields", () => {
    const schema = schemaOf([
      field("price", "currency", { min: 1, max: 100 }),
      field("qty", "integer", { min: 1, max: 9 }),
      field("total", "formula", { formula: "round(price * qty, 2)" }),
      field("size", "formula", { formula: 'if(qty >= 5, "bulk", "single")' }),
      field("label", "formula", { formula: 'upper(size) + " #" + row' }),
      field("chain", "formula", { formula: "total * 2" }),
    ]);
    const compiled = compileSchema(schema);
    expect(compiled.tables[0].errors).toEqual([]);
    expect(compiled.tables[0].columns.map((c) => c.kind)).toEqual(["number", "integer", "number", "string", "string", "number"]);
    for (const [index, [price, qty, total, size, label, chain]] of (allRows(schema) as [number, number, number, string, string, number][]).entries()) {
      expect(total).toBeCloseTo(price * qty, 2);
      expect(size).toBe(qty >= 5 ? "bulk" : "single");
      expect(label).toBe(`${size.toUpperCase()} #${index + 1}`);
      expect(chain).toBeCloseTo(total * 2, 6);
    }
  });

  it("gives a blank when a formula uses a blank value", () => {
    const schema = schemaOf([field("n", "integer", {}, 100), field("double", "formula", { formula: "n * 2" }), field("safe", "formula", { formula: "coalesce(n, 0) + 1" })], 5);
    expect(allRows(schema)[0]).toEqual([null, null, 1]);
  });

  it("refuses fields that refer to each other in a circle", () => {
    const compiled = compileSchema(schemaOf([field("a", "formula", { formula: "b + 1" }), field("b", "formula", { formula: "a + 1" }), field("c", "integer")]));
    expect(compiled.tables[0].errors.map((e) => e.message)).toEqual(expect.arrayContaining([expect.stringContaining("circle")]));
    expect(compiled.tables[0].errors).toHaveLength(2);
    expect(compiled.tables[0].row(0)[2]).not.toBeNull();
  });

  it("flags duplicate and empty field names", () => {
    const compiled = compileSchema(schemaOf([field("a", "integer"), field("A", "integer"), field(" ", "integer")]));
    expect(compiled.tables[0].errors).toHaveLength(2);
  });
});

describe("relationships", () => {
  const linked = (): SchemaSpec => ({
    version: 1,
    seed: "rel",
    locale: "en-US",
    tables: [
      { id: "u", name: "users", rows: 40, fields: [field("id", "uuid_v4"), field("name", "full_name")] },
      {
        id: "o",
        name: "orders",
        rows: 600,
        fields: [field("id", "row_number"), field("user_id", "foreign_key", { table: "users", field: "id" }), field("skewed", "foreign_key", { table: "users", field: "id", distribution: "skewed" })],
      },
    ],
  });

  it("only uses keys that exist in the other table", () => {
    const schema = linked();
    const ids = new Set(column(schema, "id", 0));
    const keys = column(schema, "user_id", 1);
    for (const key of keys) expect(ids.has(key)).toBe(true);
    expect(new Set(keys).size).toBe(40);
    const counts = new Map<Value, number>();
    for (const key of column(schema, "skewed", 1)) {
      expect(ids.has(key)).toBe(true);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeGreaterThan(60);
    expect(compileSchema(schema).tables[1].columns[1].kind).toBe("uuid");
  });

  it("works whichever table comes first", () => {
    const schema = linked();
    schema.tables.reverse();
    const compiled = compileSchema(schema);
    expect(compiled.ok).toBe(true);
    const ids = new Set(column(schema, "id", 1));
    for (const key of column(schema, "user_id", 0)) expect(ids.has(key)).toBe(true);
  });

  it("supports a key into the same table", () => {
    const schema = schemaOf([field("id", "auto_increment", { prefix: "E", pad: 3, start: 1 }), field("manager", "foreign_key", { table: "items", field: "id" }, 10)], 80);
    const compiled = compileSchema(schema);
    expect(compiled.tables[0].errors).toEqual([]);
    const ids = new Set(column(schema, "id"));
    for (const key of column(schema, "manager")) if (key !== null) expect(ids.has(key)).toBe(true);
  });

  it("reports a key that points nowhere, and tables that point at each other", () => {
    const broken = linked();
    broken.tables[1].fields[1].options.table = "nope";
    expect(compileSchema(broken).tables[1].errors[0].message).toContain("nope");
    const circular = linked();
    circular.tables[0].fields.push(field("last_order", "foreign_key", { table: "orders", field: "id" }));
    expect(compileSchema(circular).ok).toBe(false);
  });

  it("keeps keys working when a table or field is renamed", () => {
    let schema = linked();
    schema = renameField(schema, "u", schema.tables[0].fields[0].id, "user_uuid");
    schema = renameTable(schema, "u", "people");
    expect(schema.tables[1].fields[1].options).toMatchObject({ table: "people", field: "user_uuid" });
    expect(compileSchema(schema).ok).toBe(true);
  });
});

describe("schemas", () => {
  it("every template compiles and generates", () => {
    for (const template of TEMPLATES) {
      const schema: SchemaSpec = { version: 1, seed: "tpl", locale: "en-US", tables: template.build() };
      const compiled = compileSchema(schema);
      expect(compiled.tables.flatMap((t) => [...t.errors.map((e) => e.message), ...t.tableErrors]), template.id).toEqual([]);
      for (const table of compiled.tables) expect(table.row(table.rows - 1)).toHaveLength(table.columns.length);
    }
  });

  it("survives a round trip through a share link and a JSON file", () => {
    for (const template of TEMPLATES) {
      const schema: SchemaSpec = { version: 1, seed: "share me", locale: "fr-FR", tables: template.build() };
      const expected = compileSchema(schema).tables.map((t) => [0, 1, t.rows - 1].map((r) => t.row(r)));
      for (const copy of [decodeSchema(encodeSchema(schema)), normalizeSchema(JSON.parse(schemaToJson(schema)))]) {
        expect(copy.seed).toBe("share me");
        expect(copy.locale).toBe("fr-FR");
        expect(compileSchema(copy).tables.map((t) => [0, 1, t.rows - 1].map((r) => t.row(r)))).toEqual(expected);
      }
      expect(encodeSchema(schema)).toMatch(/^[12]\.[A-Za-z0-9_-]+$/);
    }
  });

  // The number in front of a link decides which design opens it. The classic design knows 1 only.
  it("marks the links that the classic design cannot open", () => {
    const number = (tables: SchemaSpec["tables"]) => encodeSchema({ version: 1, seed: "s", locale: "en-US", tables })[0];
    const marked = (wanted: string) => TEMPLATES.filter((template) => number(template.build()) === wanted).map((template) => template.id);
    expect(marked("1")).toEqual(["users", "orders", "products", "blog", "sensors", "employees", "users-orders"]);
    expect(marked("2")).toEqual(["shop", "school", "clinic", "stations"]);
    const [users, orders] = TEMPLATES.find((template) => template.id === "users-orders")!.build();
    const key = orders.fields.findIndex((field) => field.type === "foreign_key");
    const spread = (distribution: string) => ({ ...orders, fields: orders.fields.map((field, index) => (index === key ? { ...field, options: { ...field.options, distribution } } : field)) });
    expect(["uniform", "skewed", "grouped", "one"].map((kind) => number([users, spread(kind)]))).toEqual(["1", "1", "2", "2"]);
    const none = { missing: 0, doubled: 0, misspelt: 0, range: 0, broken: 0 };
    expect(number([{ ...users, weeds: { ...none, missing: 2 } }])).toBe("2");
    expect(number([{ ...users, weeds: none }])).toBe("1");
    expect(number([{ ...users, fields: users.fields.map((field) => ({ ...field, clean: true })) }])).toBe("2");
    // Links from before there were two designs still open.
    expect(decodeSchema(`1.${encodeSchema({ version: 1, seed: "s", locale: "en-US", tables: [users] }).slice(2)}`).tables[0].name).toBe(users.name);
    expect(() => decodeSchema("3.abc")).toThrow("This link does not contain a SeedMill schema.");
  });

  it("repairs odd input and rejects things that are not schemas", () => {
    const repaired = normalizeSchema({ seed: 42, locale: "xx", tables: [{ rows: 1e12, fields: [{ name: "a", type: "integer", blank: 250, options: { min: "x", max: 5, evil: { nested: true } } }] }] });
    expect(repaired.seed).toBe("42");
    expect(repaired.locale).toBe("en-US");
    expect(repaired.tables[0].rows).toBe(10_000_000);
    expect(repaired.tables[0].fields[0].blank).toBe(100);
    expect(repaired.tables[0].fields[0].options).not.toHaveProperty("evil");
    expect(compileSchema(repaired).tables[0].errors).toEqual([]);
    expect(normalizeSchema({ fields: [{ name: "a", type: "integer" }] }).tables).toHaveLength(1);
    expect(() => normalizeSchema(null)).toThrow();
    expect(() => normalizeSchema({ tables: [] })).toThrow();
    expect(() => decodeSchema("1.not-valid-data")).toThrow();
    expect(() => decodeSchema("garbage")).toThrow();
  });

  it("suggests names that are not taken", () => {
    expect(createField("email", ["email", "Email_2"]).name).toBe("email_3");
  });
});
