import { describe, expect, it } from "vitest";
import { faultOf, isNameFault } from "./faults";
import { compileSchema } from "./seedmill/compile";
import { FIELD_TYPES, getFieldType } from "./seedmill/fields";
import { createField } from "./seedmill/schema";
import type { FieldSpec, Options, TableSpec } from "./seedmill/types";

const field = (type: string, name: string, options: Options = {}): FieldSpec => createField(type, [], name, options);
const table = (name: string, fields: FieldSpec[], rows = 10): TableSpec => ({ id: name, name, rows, fields });
const errorOf = (tables: TableSpec[], name: string) => {
  const grown = compileSchema({ version: 1, seed: "faults", locale: "en-US", tables });
  const spec = tables[0].fields.find((one) => one.name === name);
  return grown.tables[0].errors.find((one) => one.fieldId === spec?.id)?.message ?? "";
};

describe("where an error belongs", () => {
  const id = field("row_number", "id");
  const parent = table("parent", [field("row_number", "id")], 5);
  const cases: [what: string, field: FieldSpec, place: string | null][] = [
    ["a table that is gone", field("foreign_key", "called", { table: "customers", field: "id" }), "table"],
    ["a column that is gone", field("foreign_key", "key", { table: "parent", field: "name" }), "table"],
    ["one each for more rows than there are", field("foreign_key", "key", { table: "parent", field: "id", distribution: "one" }), "distribution"],
    ["a pattern", field("regex", "code", { pattern: "[" }), "pattern"],
    ["a template", field("template", "text", { template: "{{nobody}}" }), "template"],
    ["a formula", field("formula", "sum", { formula: "1 +" }), "formula"],
    ["a list with nothing in it", field("custom_list", "state", { values: " " }), "values"],
    ["a linked value without a key", field("lookup", "copy", { via: "", field: "" }), "via"],
    ["the end of a time", field("datetime", "at", { to: "someday" }), "to"],
    ["the start of a time", field("datetime", "at", { from: "someday" }), "from"],
    ["a kind that nobody knows", { ...field("integer", "what"), type: "no_such_type" }, null],
  ];
  it.each(cases)("%s", (_, wrong, place) => {
    const message = errorOf([table("t", [id, wrong]), parent], wrong.name);
    expect(message).not.toBe("");
    expect(faultOf(wrong.type, message), message).toBe(place);
    // The place is a setting that the packet really shows.
    if (place) expect(getFieldType(wrong.type)?.options.some((option) => option.key === place && (!option.showIf || option.showIf(wrong.options)))).toBe(true);
  });
  it("a name that is missing or there twice", () => {
    const [first, second, empty] = [field("integer", "a"), field("integer", "A"), field("integer", "")];
    const { errors } = compileSchema({ version: 1, seed: "x", locale: "en-US", tables: [table("t", [first, second, { ...empty, name: "" }])] }).tables[0];
    expect(errors.map((one) => faultOf("integer", one.message))).toEqual(["name", "name"]);
  });
  it("the name of a table, and not its rows", () => {
    const [first, second] = compileSchema({ version: 1, seed: "x", locale: "en-US", tables: [table("", [id]), table("t", [id], -1)] }).tables;
    expect(first.tableErrors.map(isNameFault)).toEqual([true]);
    expect(second.tableErrors.map(isNameFault)).toEqual([false]);
  });
  it("knows only kinds that exist", () => {
    for (const { id: type, options } of FIELD_TYPES) {
      const place = faultOf(type, "Something");
      expect(place === null || options.some((option) => option.key === place), type).toBe(true);
    }
  });
});
