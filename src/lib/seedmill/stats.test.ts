import { describe, expect, it } from "vitest";
import { checksumCode, gardenChecksum } from "./checksum";
import { compileSchema } from "./compile";
import { defaultOptions } from "./fields";
import { columnStats } from "./stats";
import type { FieldSpec, Options, SchemaSpec, Value } from "./types";
import { growGarden } from "./weeds";

let n = 0;
const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({ id: `f${++n}`, name, type, blank, options: { ...defaultOptions(type), ...options } });
const garden = (fields: FieldSpec[], rows = 1000, seed = "stats"): SchemaSpec => ({ version: 1, seed, locale: "en-US", tables: [{ id: "t", name: "t", rows, fields }] });

describe("the distribution of a column", () => {
  it("counts numbers into bins, and every value falls into one", () => {
    const table = compileSchema(garden([field("n", "integer", { min: 0, max: 100, distribution: "normal", mean: 50, stddev: 10 }, 10)])).tables[0];
    const { form, rows, blank, looked } = columnStats(table, 0);
    const values = Array.from({ length: 1000 }, (_, row) => table.cell(row, 0));
    expect(looked).toBe(1000);
    expect(rows).toBe(1000);
    expect(blank).toBe(values.filter((value) => value === null).length);
    if (form.is !== "scale") throw new Error(form.is);
    const numbers = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
    expect([form.low, form.high]).toEqual([numbers[0], numbers[numbers.length - 1]]);
    expect(form.bins.reduce((a, b) => a + b)).toBe(numbers.length);
    // A bell: the middle is fuller than both ends.
    const most = form.bins.indexOf(Math.max(...form.bins));
    expect(most).toBeGreaterThan(form.bins.length * 0.25);
    expect(most).toBeLessThan(form.bins.length * 0.75);
  });

  it("names the values of a list with their count, the most frequent first", () => {
    const table = compileSchema(garden([field("status", "custom_list", { values: "open | 6\nclosed | 3\nlost | 1" })])).tables[0];
    const stats = columnStats(table, 0);
    if (stats.form.is !== "values") throw new Error(stats.form.is);
    const values = Array.from({ length: 1000 }, (_, row) => table.cell(row, 0));
    const count = (value: Value): number => values.filter((one) => one === value).length;
    expect(stats.form.values).toEqual(["open", "closed", "lost"].map((value) => ({ value, count: count(value) })));
    expect(stats.different).toBe(3);
  });

  it("puts dates and times on a scale and texts by their length", () => {
    const table = compileSchema(garden([field("day", "date"), field("at", "datetime"), field("clock", "time"), field("text", "lorem_sentence")])).tables[0];
    const kinds = [0, 1, 2, 3].map((index) => columnStats(table, index).form.is);
    expect(kinds).toEqual(["scale", "scale", "scale", "lengths"]);
  });

  it("sees both ends of a column that counts up, also in a large table", () => {
    for (const rows of [2, 999, 1000, 1001, 100_000, 10_000_000]) {
      const { form, looked } = columnStats(compileSchema(garden([field("id", "row_number")], rows)).tables[0], 0);
      expect(looked).toBe(Math.min(rows, 1000));
      if (form.is !== "scale") throw new Error(form.is);
      expect([form.low, form.high]).toEqual([1, rows]);
    }
  });

  it("has an answer for a column without values and for a table without many rows", () => {
    expect(columnStats(compileSchema(garden([field("a", "integer", {}, 100)])).tables[0], 0)).toMatchObject({ blank: 1000, different: 0, form: { is: "empty" } });
    const one = columnStats(compileSchema(garden([field("a", "integer", { min: 7, max: 7 })], 1)).tables[0], 0);
    expect(one.rows).toBe(1);
    expect(one.form.is).not.toBe("empty");
  });
});

describe("the checksum of a garden", () => {
  const fields = [field("id", "row_number"), field("name", "full_name"), field("price", "currency", {}, 10)];
  const code = (schema: SchemaSpec): string => checksumCode(gardenChecksum(growGarden(schema).tables));

  it("is the same for the same garden, whoever grows it", () => {
    expect(code(garden(fields))).toBe(code(JSON.parse(JSON.stringify(garden(fields))) as SchemaSpec));
    expect(code(garden(fields))).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  });

  it("is another one after any change of the data", () => {
    const base = code(garden(fields));
    expect(code(garden(fields, 1000, "stats2"))).not.toBe(base);
    expect(code(garden(fields, 999))).not.toBe(base);
    expect(code(garden(fields.slice(0, 2)))).not.toBe(base);
    expect(code(garden([fields[0], fields[1], { ...fields[2], blank: 11 }]))).not.toBe(base);
    // A new name for a column gives new values: the name is part of the seed.
    expect(code(garden([fields[0], { ...fields[1], name: "person" }, fields[2]]))).not.toBe(base);
  });
});
