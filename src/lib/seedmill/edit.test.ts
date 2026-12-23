import { describe, expect, it } from "vitest";
import { compileSchema, MAX_TABLES } from "./compile";
import { addField, addTable, addTables, changeType, duplicateField, duplicateTable, moveField, patchOptions, removeField, removeTable } from "./edit";
import { keyName, keyOf, likelyParent, linkProblem, linkTables, needs } from "./links";
import { checkLink, relationsOf } from "./relations";
import { createField, createTable } from "./schema";
import { templateOf } from "./templates";
import type { SchemaSpec, TableSpec } from "./types";

const table = (name: string, fields: [name: string, type: string][], rows = 50): TableSpec => ({ ...createTable(name, []), rows, fields: fields.map(([field, type]) => createField(type, [], field)) });
const schemaOf = (...tables: TableSpec[]): SchemaSpec => ({ version: 1, seed: "edit", locale: "en-US", tables });
const shop = (): SchemaSpec => schemaOf(...(templateOf("shop")?.build() ?? []));
const problems = (schema: SchemaSpec) => compileSchema(schema).tables.flatMap((one) => [...one.tableErrors, ...one.errors.map((error) => error.message)]);

describe("fields", () => {
  it("adds, copies, moves and removes, and leaves the schema it was given alone", () => {
    const before = schemaOf(table("people", [["id", "row_number"], ["name", "full_name"]]));
    const text = JSON.stringify(before);
    const id = before.tables[0].id;
    const added = addField(before, id, "email");
    const names = (schema?: SchemaSpec | null) => schema?.tables[0].fields.map((field) => field.name);
    expect(names(added?.schema)).toEqual(["id", "name", "email"]);
    const twice = addField(added?.schema as SchemaSpec, id, "email");
    expect(names(twice?.schema)).toEqual(["id", "name", "email", "email_2"]);
    const copied = duplicateField(before, id, before.tables[0].fields[0].id);
    expect(names(copied?.schema)).toEqual(["id", "id_2", "name"]);
    expect(names(moveField(before, id, before.tables[0].fields[0].id, 9))).toEqual(["name", "id"]);
    expect(moveField(before, id, before.tables[0].fields[0].id, 0)).toBe(before);
    const less = removeField(before, id, before.tables[0].fields[0].id);
    expect(names(less)).toEqual(["name"]);
    expect(removeField(less as SchemaSpec, id, (less as SchemaSpec).tables[0].fields[0].id)).toBeNull();
    expect(JSON.stringify(before)).toBe(text);
  });

  it("lets a suggested name follow the type and keeps a chosen one", () => {
    const schema = schemaOf(table("t", [["city", "city"], ["home town", "city"], ["country", "city"]]));
    const [{ id, fields }] = schema.tables;
    expect(changeType(schema, id, fields[0].id, "email").tables[0].fields[0].name).toBe("email");
    expect(changeType(schema, id, fields[1].id, "email").tables[0].fields[1].name).toBe("home town");
    // The suggestion is taken already.
    expect(changeType(schema, id, fields[0].id, "country").tables[0].fields[0].name).toBe("country_2");
  });

  it("carries a changed range over to another kind of number, and nothing that would not fit", () => {
    let schema = schemaOf(table("t", [["n", "integer"]]));
    const id = schema.tables[0].id;
    const field = schema.tables[0].fields[0].id;
    schema = patchOptions(schema, id, field, { min: 7, max: 9 });
    expect(changeType(schema, id, field, "decimal").tables[0].fields[0].options).toMatchObject({ min: 7, max: 9 });
    expect(changeType(schema, id, field, "lorem_words").tables[0].fields[0].options).not.toMatchObject({ min: 7 });
    const far = patchOptions(schema, id, field, { min: -5000, max: 5000 });
    expect(problems(changeType(far, id, field, "latitude"))).toEqual([]);
  });

  it("gives a new key and a new linked value something to point to", () => {
    const schema = shop();
    const orders = schema.tables.find((one) => one.name === "orders") as TableSpec;
    const products = schema.tables.find((one) => one.name === "products") as TableSpec;
    const key = addField(schema, orders.id, "foreign_key");
    const made = key?.schema.tables.find((one) => one.id === orders.id)?.fields.at(-1);
    expect(made).toMatchObject({ name: "product_id", options: { table: "products", field: keyOf(products)?.name } });
    expect(problems(key?.schema as SchemaSpec)).toEqual([]);
    const linked = addField(schema, orders.id, "lookup");
    expect(problems(linked?.schema as SchemaSpec)).toEqual([]);
    // Alone there is nothing to point to, and the page says so.
    const alone = addField(schemaOf(table("one", [["id", "row_number"]])), "x", "foreign_key");
    expect(alone).toBeNull();
  });
});

describe("tables", () => {
  it("adds up to the limit, copies with keys into itself, and keeps the last one", () => {
    let schema = schemaOf(table("staff", [["id", "row_number"], ["boss", "foreign_key"]]));
    const staff = schema.tables[0];
    schema = patchOptions(schema, staff.id, staff.fields[1].id, { table: "staff", field: "id" });
    const copied = duplicateTable(schema, staff.id)?.schema as SchemaSpec;
    expect(copied.tables[1].name).toBe("staff_2");
    expect(copied.tables[1].fields[1].options.table).toBe("staff_2");
    expect(problems(copied)).toEqual([]);
    expect(removeTable(schema, staff.id)).toBeNull();
    for (let count = 1; count < MAX_TABLES; count++) schema = addTable(schema)?.schema as SchemaSpec;
    expect(schema.tables).toHaveLength(MAX_TABLES);
    expect(addTable(schema)).toBeNull();
    expect(new Set(schema.tables.map((one) => one.name)).size).toBe(MAX_TABLES);
  });

  it("adds read tables next to others of the same name, with their keys", () => {
    const both = addTables(shop(), shop().tables);
    expect(both.tables.map((one) => one.name)).toHaveLength(shop().tables.length * 2);
    expect(problems(both)).toEqual([]);
    const { tables } = compileSchema(both);
    const half = tables.length / 2;
    for (const relation of relationsOf(tables)) expect(relation.child < half).toBe(relation.parent < half);
  });
});

describe("links", () => {
  it("names a key after the table it leads to", () => {
    const id = createField("row_number", [], "id");
    expect(keyName(table("customers", []), id)).toBe("customer_id");
    expect(keyName(table("Order Lines", []), id)).toBe("Order_Line_id");
    expect(keyName(table("companies", []), createField("uuid_v4", [], "company_uuid"))).toBe("company_uuid");
    expect(keyName(table("customers", []), id, [createField("full_name", [], "fullName")])).toBe("customerId");
  });

  it("links one to many, one to one and many to many, and every key finds its row", () => {
    const base = schemaOf(table("authors", [["id", "row_number"], ["name", "full_name"]], 40), table("books", [["title", "lorem_words"]], 90));
    const [authors, books] = base.tables;
    for (const kind of ["many", "one", "both"] as const) {
      const made = linkTables(base, books.id, authors.id, kind);
      expect(made, kind).not.toBeNull();
      const { schema, table: where, field } = made as NonNullable<typeof made>;
      expect(problems(schema), kind).toEqual([]);
      const { tables } = compileSchema(schema);
      const relations = relationsOf(tables);
      expect(relations).toHaveLength(kind === "both" ? 2 : 1);
      for (const relation of relations) {
        const report = checkLink(tables, relation);
        expect(report.lost).toBe(0);
        if (kind === "one") expect(report.most).toBe(1);
      }
      expect(schema.tables.find((one) => one.id === where)?.fields.some((one) => one.id === field)).toBe(true);
      if (kind === "both") {
        expect(schema.tables[2]).toMatchObject({ name: "book_authors", rows: 180 });
        // Books had no column to point to. Now they have one, in front.
        expect(schema.tables[1].fields[0]).toMatchObject({ name: "id", type: "row_number" });
      }
      if (kind === "one") expect(schema.tables[1].rows).toBe(40);
    }
  });

  it("refuses circles, and says why", () => {
    const schema = shop();
    const by = (name: string) => schema.tables.find((one) => one.name === name) as TableSpec;
    const child = schema.tables.find((one) => needs(schema, one, by("customers"))) as TableSpec;
    expect(linkProblem(schema, by("customers"), child, "many")).toMatch(/circle/);
    expect(linkTables(schema, by("customers").id, child.id, "many")).toBeNull();
    expect(linkProblem(schema, child, by("customers"), "many")).toBeNull();
    // Into its own table is fine: a category in a category.
    const own = linkTables(schema, by("products").id, by("products").id, "many");
    expect(own && problems(own.schema)).toEqual([]);
  });

  it("guesses a parent that is not linked yet", () => {
    const schema = shop();
    const orders = schema.tables.find((one) => one.name === "orders") as TableSpec;
    expect(likelyParent(schema, orders)).toMatchObject({ table: "products" });
    expect(likelyParent(schemaOf(orders), orders)).toBeNull();
  });
});
