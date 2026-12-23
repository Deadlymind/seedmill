import { describe, expect, it } from "vitest";
import { compileSchema } from "./compile";
import { defaultOptions } from "./fields";
import { checkLink, parentsFirst, relationsOf } from "./relations";
import { NO_WEEDS, renameField, renameTable } from "./schema";
import { templateOf } from "./templates";
import type { FieldSpec, Options, SchemaSpec, Value } from "./types";
import { growGarden } from "./weeds";

let n = 0;
const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({ id: `f${++n}`, name, type, blank, options: { ...defaultOptions(type), ...options } });

const shop = (distribution = "uniform", orders = 500, customers = 40): SchemaSpec => ({
  version: 1,
  seed: "links",
  locale: "en-US",
  tables: [
    { id: "o", name: "orders", rows: orders, fields: [field("id", "row_number"), field("customer_id", "foreign_key", { table: "customers", field: "id", distribution }), field("city", "lookup", { via: "customer_id", field: "city" })] },
    { id: "c", name: "customers", rows: customers, fields: [field("id", "uuid_v4"), field("city", "city", {}, 20)] },
  ],
});

const cells = (schema: SchemaSpec, table: number, column: number): Value[] => {
  const compiled = compileSchema(schema).tables[table];
  return Array.from({ length: compiled.rows }, (_, row) => compiled.cell(row, column));
};
const tally = (values: readonly Value[]): Map<Value, number> => values.reduce((all, value) => all.set(value, (all.get(value) ?? 0) + 1), new Map<Value, number>());

describe("how rows are shared out between parents", () => {
  it("evenly: every parent gets some, none gets most", () => {
    const counts = [...tally(cells(shop("uniform"), 0, 1)).values()];
    expect(counts).toHaveLength(40);
    expect(Math.max(...counts)).toBeLessThan(30);
  });

  it("skewed: a few parents get most of them", () => {
    const counts = [...tally(cells(shop("skewed"), 0, 1)).values()].sort((a, b) => b - a);
    expect(counts.slice(0, 8).reduce((a, b) => a + b)).toBeGreaterThan(250);
  });

  it("side by side: the rows of one parent follow each other, and every parent gets some", () => {
    const keys = cells(shop("grouped"), 0, 1);
    const changes = keys.filter((key, i) => i > 0 && key !== keys[i - 1]).length;
    expect(new Set(keys).size).toBe(40);
    expect(changes).toBe(39);
    // In the order of the parents, so a join reads both tables from top to bottom.
    expect([...new Set(keys)]).toEqual(cells(shop("grouped"), 1, 0));
  });

  it("side by side with fewer rows than parents: none twice before all had one", () => {
    const keys = cells(shop("grouped", 25), 0, 1);
    expect(new Set(keys).size).toBe(25);
  });

  it("one each: no parent twice, and more rows than parents is an error, not a wrong table", () => {
    const keys = cells(shop("one", 40), 0, 1);
    expect(new Set(keys).size).toBe(40);
    // Not simply in the order of the parents.
    expect(keys).not.toEqual(cells(shop("one", 40), 1, 0));
    const [table] = compileSchema(shop("one", 41)).tables;
    expect(table.errors[0].message).toBe('One each is not possible: "customers" has only 40 rows.');
    expect(compileSchema(shop("one", 2, 1)).tables[0].errors[0].message).toBe('One each is not possible: "customers" has only one row.');
  });
});

describe("linked values", () => {
  it("take the value from the very row the key points to, blanks too", () => {
    const schema = shop();
    const cities = new Map(cells(schema, 1, 0).map((id, i) => [id, cells(schema, 1, 1)[i]]));
    const { tables } = compileSchema(schema);
    expect(tables[0].errors).toEqual([]);
    let blank = 0;
    for (let row = 0; row < 500; row++) {
      const [, key, city] = tables[0].row(row);
      expect(city).toBe(cities.get(key));
      if (city === null) blank++;
    }
    expect(blank).toBeGreaterThan(20);
    expect(tables[0].columns[2]).toMatchObject({ kind: "string", nullable: true });
  });

  it("follow a chain of keys, and are blank where the key is blank", () => {
    const schema = shop();
    schema.tables[0].fields[1].blank = 50;
    schema.tables.push({ id: "l", name: "lines", rows: 300, fields: [field("order_id", "foreign_key", { table: "orders", field: "id" }), field("ship_to", "lookup", { via: "order_id", field: "city" })] });
    const { tables, ok } = compileSchema(schema);
    expect(ok).toBe(true);
    for (let row = 0; row < 300; row++) {
      const [order, city] = tables[2].row(row);
      const [, key, want] = tables[0].row(Number(order) - 1);
      expect(city).toBe(want);
      if (key === null) expect(city).toBeNull();
    }
  });

  it("say what is missing", () => {
    const errorOf = (options: Options): string => {
      const schema = shop();
      Object.assign(schema.tables[0].fields[2].options, options);
      return compileSchema(schema).tables[0].errors[0]?.message ?? "";
    };
    expect(errorOf({ via: "" })).toBe("Choose a foreign key field of this table.");
    expect(errorOf({ via: "id" })).toBe('"id" is not a foreign key.');
    expect(errorOf({ field: "" })).toBe("Choose the column to take the value from.");
    expect(errorOf({ field: "nope" })).toContain("nope");
  });
});

describe("checking a link", () => {
  it("counts rows per parent and finds no lost key in a clean garden", () => {
    const { tables } = growGarden(shop());
    const [relation] = relationsOf(tables);
    expect(relation).toEqual({ child: 0, key: 1, parent: 1, column: 0 });
    const report = checkLink(tables, relation);
    const counts = [...tally(cells(shop(), 0, 1)).values()];
    expect(report).toMatchObject({ rows: 500, checked: 500, blank: 0, lost: 0, parents: 40, childless: 0, least: Math.min(...counts), most: Math.max(...counts), average: 12.5 });
  });

  it("counts how many rows of the other table have few and how many have many", () => {
    for (const [distribution, orders] of [["uniform", 500], ["skewed", 5000], ["one", 30]] as const) {
      const schema = shop(distribution, orders);
      const { spread, most, childless } = checkLink(growGarden(schema).tables, relationsOf(growGarden(schema).tables)[0]);
      const tallies = tally(cells(schema, 0, 1));
      const wanted: number[] = new Array(Math.floor(most / spread.width) + 1).fill(0);
      for (const id of cells(schema, 1, 0)) wanted[Math.floor((tallies.get(id) ?? 0) / spread.width)]++;
      expect(spread.counts, distribution).toEqual(wanted);
      expect(spread.counts.reduce((a, b) => a + b)).toBe(40);
      expect(spread.counts.length).toBeLessThanOrEqual(24);
      if (spread.width === 1) expect(spread.counts[0]).toBe(childless);
    }
  });

  it("finds every key that points nowhere", () => {
    const schema = shop();
    schema.tables[0].weeds = { ...NO_WEEDS, broken: 5 };
    const { tables } = growGarden(schema);
    const parents = new Set(Array.from({ length: 40 }, (_, row) => tables[1].cell(row, 0)));
    const wrong = Array.from({ length: 500 }, (_, row) => row).filter((row) => !parents.has(tables[0].cell(row, 1)));
    const report = checkLink(tables, relationsOf(tables)[0]);
    expect(wrong.length).toBeGreaterThan(10);
    expect(report.lost).toBe(wrong.length);
    expect(report.firstLost).toEqual({ row: wrong[0], value: tables[0].cell(wrong[0], 1) });
  });

  it("puts parents before the tables that point to them, and keeps the rest in order", () => {
    const { tables } = compileSchema({ version: 1, seed: "a", locale: "en-US", tables: (templateOf("shop")?.build() ?? []).reverse() });
    const order = parentsFirst(tables).map((table) => table.name);
    expect(order.indexOf("customers")).toBeLessThan(order.indexOf("orders"));
    expect(order.indexOf("orders")).toBeLessThan(order.indexOf("order_lines"));
    expect(order.indexOf("products")).toBeLessThan(order.indexOf("order_lines"));
    expect([...order].sort()).toEqual(["customers", "order_lines", "orders", "products"]);
  });
});

describe("renaming", () => {
  const schema = (): SchemaSpec => ({
    version: 1,
    seed: "names",
    locale: "en-US",
    tables: [
      {
        id: "p",
        name: "people",
        rows: 20,
        fields: [
          { ...field("first", "first_name"), id: "first" },
          { ...field("born", "integer", { min: 1950, max: 2005 }), id: "born" },
          field("age", "formula", { formula: '2026 - born + if(first == "first", 0, 0)', result: "number" }),
          field("tag", "template", { template: "{{first|lower}}-{{born}} first" }),
        ],
      },
      { id: "v", name: "visits", rows: 60, fields: [field("person", "foreign_key", { table: "people", field: "first" }), field("year", "lookup", { via: "person", field: "born" })] },
    ],
  });
  const all = (one: SchemaSpec): Value[][][] => compileSchema(one).tables.map((table) => Array.from({ length: table.rows }, (_, row) => table.row(row)));

  it("follows a field into formulas, templates, keys and linked values, but not into texts", () => {
    let next = renameField(schema(), "p", "born", "birth year");
    next = renameField(next, "p", "first", "given_name");
    const [people, visits] = next.tables;
    expect(people.fields[2].options.formula).toBe('2026 - [birth year] + if(given_name == "first", 0, 0)');
    expect(people.fields[3].options.template).toBe("{{given_name|lower}}-{{birth year}} first");
    expect(visits.fields[0].options.field).toBe("given_name");
    expect(visits.fields[1].options.field).toBe("birth year");
    expect(compileSchema(next).ok).toBe(true);
  });

  it("follows a table into keys", () => {
    const next = renameTable(schema(), "p", "guests");
    expect(next.tables[1].fields[0].options.table).toBe("guests");
    expect(all(next)[1]).toHaveLength(60);
    expect(compileSchema(next).ok).toBe(true);
  });

  it("leaves other fields alone while a name is empty or used twice", () => {
    const empty = renameField(schema(), "p", "born", "");
    expect(empty.tables[0].fields[2].options.formula).toBe('2026 - born + if(first == "first", 0, 0)');
    const twice = renameField(schema(), "p", "born", "first");
    expect(twice.tables[0].fields[3].options.template).toBe("{{first|lower}}-{{born}} first");
  });
});
