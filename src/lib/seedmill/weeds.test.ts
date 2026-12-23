import { describe, expect, it } from "vitest";
import { compileSchema } from "./compile";
import { defaultOptions, FIELD_TYPES } from "./fields";
import { Rng } from "./rng";
import { NO_WEEDS, normalizeSchema, portableSchema } from "./schema";
import { templateOf } from "./templates";
import type { FieldSpec, Options, SchemaSpec, Value, WeedDoses } from "./types";
import { countWeeds, growGarden, misspell, weedsOf } from "./weeds";

let n = 0;
const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({ id: `f${++n}`, name, type, blank, options: { ...defaultOptions(type), ...options } });

const people = (weeds: Partial<WeedDoses>, rows = 1000, seed = "weeds"): SchemaSpec => ({
  version: 1,
  seed,
  locale: "en-US",
  tables: [
    {
      id: "p",
      name: "people",
      rows,
      weeds: { ...NO_WEEDS, ...weeds },
      fields: [
        field("id", "row_number"),
        field("name", "full_name"),
        field("age", "integer", { min: 18, max: 90 }),
        field("joined", "date", { from: "2024-01-01", to: "2025-12-31" }),
        field("team_id", "foreign_key", { table: "teams", field: "id" }),
        { ...field("email", "email"), clean: true },
      ],
    },
    { id: "t", name: "teams", rows: 12, fields: [field("id", "row_number")] },
  ],
});

const rowsOf = (schema: SchemaSpec, table = 0): Value[][] => {
  const grown = growGarden(schema).tables[table];
  return Array.from({ length: grown.rows }, (_, row) => grown.row(row));
};

describe("weeds", () => {
  it("are not there unless somebody asks for them", () => {
    const clean = compileSchema(people({})).tables[0];
    const grown = growGarden(people({})).tables[0];
    expect(grown.planted).toBeUndefined();
    expect(Array.from({ length: 200 }, (_, row) => grown.row(row))).toEqual(Array.from({ length: 200 }, (_, row) => clean.row(row)));
  });

  it("come back in the same places with the same seed, and in others with another seed", () => {
    const doses = { missing: 5, misspelt: 5, range: 5, doubled: 3, broken: 5 };
    expect(rowsOf(people(doses))).toEqual(rowsOf(people(doses)));
    const list = (seed: string): string => JSON.stringify([...weedsOf(growGarden(people(doses, 1000, seed)).tables[0], 0, 1000)].map(({ row, column, kind }) => [row, column, kind]));
    expect(list("weeds")).toBe(list("weeds"));
    expect(list("weeds")).not.toBe(list("other"));
  });

  it("the list names every changed value, and nothing else is changed", () => {
    const schema = people({ missing: 4, misspelt: 6, range: 5, broken: 3 });
    const clean = compileSchema(schema).tables[0];
    const grown = growGarden(schema).tables[0];
    const found = new Map([...weedsOf(grown, 0, grown.rows)].map((weed) => [`${weed.row}/${weed.column}`, weed]));
    let changed = 0;
    for (let row = 0; row < grown.rows; row++) {
      const before = clean.row(row);
      grown.row(row).forEach((value, column) => {
        const weed = found.get(`${row}/${column}`);
        if (value === before[column]) {
          expect(weed).toBeUndefined();
          return;
        }
        changed++;
        expect(weed).toMatchObject({ before: before[column], after: value });
      });
    }
    expect(changed).toBe(found.size);
    expect(changed).toBeGreaterThan(100);
    // One cell and a whole row show the same.
    expect(Array.from({ length: 300 }, (_, row) => grown.cell(row, 1))).toEqual(rowsOf(schema).slice(0, 300).map((row) => row[1]));
  });

  it("keep to the dose, column by column", () => {
    const schema = people({ missing: 10, misspelt: 20 }, 4000);
    const counts = new Map<string, number>();
    for (const { kind, column } of weedsOf(growGarden(schema).tables[0], 0, 4000)) counts.set(`${kind} ${column}`, (counts.get(`${kind} ${column}`) ?? 0) + 1);
    expect(counts.get("missing 1")).toBeGreaterThan(330);
    expect(counts.get("missing 1")).toBeLessThan(470);
    expect(counts.get("misspelt 1")).toBeGreaterThan(600);
    expect(counts.get("misspelt 1")).toBeLessThan(900);
  });

  it("leave the primary key and columns that are to stay clean alone", () => {
    const schema = people({ missing: 50, misspelt: 50, range: 50, broken: 50 }, 400);
    const clean = compileSchema(schema).tables[0];
    rowsOf(schema).forEach((row, i) => {
      expect(row[0]).toBe(i + 1);
      expect(row[5]).toBe(clean.cell(i, 5));
    });
  });

  it("numbers and dates out of range really are outside", () => {
    const schema = people({ range: 30 }, 1500);
    const grown = growGarden(schema).tables[0];
    const seen = { age: 0, joined: 0 };
    for (const { kind, column, after } of weedsOf(grown, 0, grown.rows)) {
      expect(kind).toBe("range");
      if (column === 2) {
        seen.age++;
        expect(Number(after) < 18 || Number(after) > 90).toBe(true);
      } else if (column === 3) {
        seen.joined++;
        expect(String(after)).toMatch(/^\d{4}-\d\d-\d\d$/);
        expect(String(after) < "2024-01-01" || String(after) > "2025-12-31").toBe(true);
      }
    }
    expect(seen.age).toBeGreaterThan(300);
    expect(seen.joined).toBeGreaterThan(300);
  });

  it("broken links point to no row of the other table", () => {
    const schema = people({ broken: 25 }, 800);
    const weeds = [...weedsOf(growGarden(schema).tables[0], 0, 800)];
    expect(weeds.length).toBeGreaterThan(120);
    for (const { column, after } of weeds) {
      expect(column).toBe(4);
      expect(after !== null && Number(after) >= 1 && Number(after) <= 12).toBe(false);
    }
  });

  it("doubled rows are added at places in between, and equal the row they repeat", () => {
    const schema = people({ doubled: 5 }, 1000);
    const rows = rowsOf(schema);
    expect(rows).toHaveLength(1050);
    const twins = [...weedsOf(growGarden(schema).tables[0], 0, 1050)];
    expect(twins).toHaveLength(50);
    for (const { kind, row, of } of twins) {
      expect(kind).toBe("doubled");
      expect(rows[row]).toEqual(rows[of ?? -1]);
      expect(row).not.toBe(of);
    }
    const plain = compileSchema(schema).tables[0];
    const repeated = new Set(twins.map(({ row }) => row));
    expect(rows.filter((_, row) => !repeated.has(row))).toEqual(Array.from({ length: 1000 }, (_, row) => plain.row(row)));
  });

  it("counting says the same as listing", () => {
    const grown = growGarden(people({ missing: 3, misspelt: 4, range: 5, doubled: 6, broken: 7 })).tables[0];
    const listed: Record<string, number> = {};
    for (const { kind } of weedsOf(grown, 0, grown.rows)) listed[kind] = (listed[kind] ?? 0) + 1;
    const counted = countWeeds(grown, grown.rows);
    for (const [kind, count] of Object.entries(listed)) expect(counted[kind as keyof typeof counted], kind).toBe(count);
  });

  it("take the rules off a column that no longer keeps them", () => {
    const { columns } = growGarden(people({ missing: 5, doubled: 5, broken: 5 })).tables[0];
    expect(columns[1].nullable).toBe(true);
    expect(columns[4].references).toBeUndefined();
    expect(columns[0].primary).toBe(false);
    const same = compileSchema(people({})).tables[0].columns;
    expect(same[4].references).toEqual({ table: "teams", column: "id" });
    expect(same[0].primary).toBe(true);
  });

  it("work for every field type in every garden", () => {
    const doses = { missing: 20, misspelt: 20, range: 20, doubled: 10, broken: 20 };
    const all: SchemaSpec = { version: 1, seed: "all", locale: "de-DE", tables: [{ id: "a", name: "all", rows: 200, weeds: doses, fields: FIELD_TYPES.filter(({ id }) => id !== "foreign_key" && id !== "lookup").map(({ id }) => field(`c_${id}`, id)) }] };
    for (const schema of [all, ...["shop", "school", "clinic", "stations", "users-orders"].map((id): SchemaSpec => ({ version: 1, seed: "w", locale: "en-US", tables: (templateOf(id)?.build() ?? []).map((table) => ({ ...table, rows: 150, weeds: doses })) }))]) {
      const grown = growGarden(schema);
      expect(grown.ok).toBe(true);
      for (const table of grown.tables) for (let row = 0; row < table.rows; row++) for (const value of table.row(row)) expect(value === undefined || (typeof value === "number" && !Number.isFinite(value))).toBe(false);
    }
  });

  it("travel with the schema, and odd doses are put right", () => {
    const schema = people({ missing: 3 });
    const copy = normalizeSchema(JSON.parse(JSON.stringify(portableSchema(schema))));
    expect(copy.tables[0].weeds).toEqual({ ...NO_WEEDS, missing: 3 });
    expect(copy.tables[0].fields[5].clean).toBe(true);
    expect(rowsOf(copy)).toEqual(rowsOf(schema));
    const odd = normalizeSchema({ tables: [{ name: "a", fields: [{ name: "a", type: "integer" }], weeds: { missing: 900, misspelt: -4, range: "x" } }] });
    expect(odd.tables[0].weeds).toEqual({ ...NO_WEEDS, missing: 50 });
  });
});

describe("misspelling", () => {
  it("always changes the word and never makes it longer than one letter more", () => {
    for (const word of ["Ada Lovelace", "Zoë", "AB", "naïve café", "x", "2024", "ab-12"]) {
      for (let seed = 0; seed < 200; seed++) {
        const typo = misspell(word, new Rng(seed * 7919));
        expect(typo).not.toBe(word);
        expect(Math.abs([...typo].length - [...word].length)).toBeLessThanOrEqual(1);
      }
    }
  });
});
