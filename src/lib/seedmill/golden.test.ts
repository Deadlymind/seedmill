import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type CompiledTable, compileSchema } from "./compile";
import { LOCALE_IDS } from "./data/locales";
import { defaultOptions } from "./fields";
import golden from "./golden.json";
import { TEMPLATES } from "./templates";
import type { FieldSpec, Options, TableSpec } from "./types";

/**
 * The hashes were taken from the first released version. People keep their seeds and share them,
 * so the same schema has to give the same rows in every later version. Never "repair" golden.json.
 */
const hash = (table: CompiledTable, most: number): string =>
  createHash("sha256")
    .update(JSON.stringify(Array.from({ length: Math.min(table.rows, most) }, (_, i) => table.row(i))))
    .digest("hex")
    .slice(0, 16);

const field = (name: string, type: string, options: Options = {}, blank = 0): FieldSpec => ({ id: `${type}-${name}`, name, type, blank, options: { ...defaultOptions(type), ...options } });

describe("the same seed gives the same data as in the first version", () => {
  it.each(Object.entries(golden.fields))("%s", (type, hashes) => {
    const found = LOCALE_IDS.map((locale) => {
      const tables: TableSpec[] = [{ id: "t0", name: "items", rows: 300, fields: [field("value", type, type === "foreign_key" ? { table: "groups", field: "id" } : {}, 10)] }];
      if (type === "foreign_key") tables.push({ id: "t1", name: "groups", rows: 20, fields: [field("id", "auto_increment")] });
      return hash(compileSchema({ version: 1, seed: "golden-1", locale, tables }).tables[0], 300);
    });
    expect(found).toEqual(hashes);
  });

  it.each(Object.entries(golden.templates))("template %s", (id, hashes) => {
    const template = TEMPLATES.find((one) => one.id === id);
    const { tables } = compileSchema({ version: 1, seed: "golden-1", locale: "en-US", tables: template?.build() ?? [] });
    expect(tables.map((table) => hash(table, 500))).toEqual(hashes);
  });
});
