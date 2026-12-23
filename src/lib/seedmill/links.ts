// Links between tables, made for somebody: which column to point to, what to call the key, and what would go in circles.
import { MAX_FIELDS, MAX_ROWS, MAX_TABLES } from "./compile";
import { getFieldType } from "./fields";
import { singular } from "./formats/code";
import { createField, newId, uniqueName } from "./schema";
import type { FieldSpec, SchemaSpec, TableSpec } from "./types";

/** One row of the parent has many rows here, exactly one, or both sides have many and a table in between holds the pairs. */
export type LinkKind = "many" | "one" | "both";

const same = (a: unknown, b: string): boolean => typeof a === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();
const isId = (field: FieldSpec): boolean => Boolean(getFieldType(field.type)?.unique) && field.blank === 0 && field.name.trim() !== "";

/** The column of a table that keys should point to: one called "id" if there is one, else the first that is never blank and never twice the same. */
export const keyOf = (table: TableSpec): FieldSpec | undefined => table.fields.find((field) => isId(field) && same(field.name, "id")) ?? table.fields.find(isId);

/** Whether rows of `table` need rows of `other` first, directly or through tables in between. */
export function needs(schema: SchemaSpec, table: TableSpec, other: TableSpec, seen = new Set<string>()): boolean {
  if (seen.has(table.id)) return false;
  seen.add(table.id);
  return table.fields.some((field) => {
    if (field.type !== "foreign_key") return false;
    const parent = schema.tables.find((one) => one.name === field.options.table);
    return parent !== undefined && parent !== table && (parent === other || needs(schema, parent, other, seen));
  });
}

/** Why two tables cannot be linked. Null when they can. */
export function linkProblem(schema: SchemaSpec, child: TableSpec, parent: TableSpec, kind: LinkKind): string | null {
  if (!parent.name.trim() || !child.name.trim()) return "Give both tables a name first.";
  if (kind === "both") {
    if (child === parent) return "Choose two different tables.";
    return schema.tables.length >= MAX_TABLES ? `A schema can have at most ${MAX_TABLES} tables.` : null;
  }
  if (child !== parent && needs(schema, parent, child)) return "These tables would refer to each other in a circle.";
  if (kind === "one" && child === parent) return "Choose two different tables.";
  return child.fields.length >= MAX_FIELDS ? `A table can have at most ${MAX_FIELDS} fields.` : null;
}

/** The name of a key: "customer_id" for the table "customers", in the way the other fields of the table are written. */
export function keyName(parent: TableSpec, key: FieldSpec, near: readonly FieldSpec[] = []): string {
  const one = singular(parent.name.trim().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "")) || "other";
  const camel = near.some((field) => /[a-z][A-Z]/.test(field.name)) && !near.some((field) => field.name.includes("_"));
  const end = key.name.trim() || "id";
  if (camel) return one.charAt(0).toLowerCase() + one.slice(1) + end.charAt(0).toUpperCase() + end.slice(1);
  // Not "customer_customer_id".
  return end.toLowerCase().startsWith(one.toLowerCase()) ? end : `${one}_${end}`;
}

/** Puts a column in front that others can point to, if the table has none. */
function withKey(table: TableSpec): { table: TableSpec; key: FieldSpec } {
  const known = keyOf(table);
  if (known) return { table, key: known };
  const key = createField("row_number", table.fields.map((field) => field.name), "id");
  return { table: { ...table, fields: [key, ...table.fields] }, key };
}

const foreignKey = (table: TableSpec, parent: TableSpec, key: FieldSpec, one: boolean, name = keyName(parent, key, table.fields)): FieldSpec =>
  createField("foreign_key", table.fields.map((field) => field.name), name, { table: parent.name, field: key.name, distribution: one ? "one" : "uniform" });

/** Links two tables. Tells which field of which table is the new key. */
export function linkTables(schema: SchemaSpec, childId: string, parentId: string, kind: LinkKind): { schema: SchemaSpec; table: string; field: string } | null {
  const child = schema.tables.find((table) => table.id === childId);
  const parent = schema.tables.find((table) => table.id === parentId);
  if (!child || !parent || linkProblem(schema, child, parent, kind)) return null;
  const tables = new Map(schema.tables.map((table) => [table.id, table]));
  const keyed = (id: string): { table: TableSpec; key: FieldSpec } => {
    const done = withKey(tables.get(id) as TableSpec);
    tables.set(id, done.table);
    return done;
  };
  const put = (): SchemaSpec["tables"] => schema.tables.map((table) => tables.get(table.id) as TableSpec);
  const right = keyed(parentId);
  if (kind === "both") {
    const left = keyed(childId);
    // The table in between: a row for every pair.
    const between: TableSpec = {
      id: newId("t"),
      name: uniqueName(`${singular(left.table.name.trim())}_${right.table.name.trim()}`.slice(0, 64), schema.tables.map((table) => table.name)),
      rows: Math.min(MAX_ROWS, Math.max(left.table.rows, right.table.rows) * 2),
      fields: [],
    };
    between.fields = [foreignKey(between, left.table, left.key, false)];
    between.fields = [...between.fields, foreignKey(between, right.table, right.key, false)];
    return { schema: { ...schema, tables: [...put(), between] }, table: between.id, field: between.fields[0].id };
  }
  const table = tables.get(childId) as TableSpec;
  // A row that points into its own table needs another name than its own number: "parent_id".
  const field = foreignKey(table, right.table, right.key, kind === "one", childId === parentId ? "parent_id" : undefined);
  // "One each" takes as many rows as there are to point to.
  const rows = kind === "one" ? Math.min(table.rows, right.table.rows) : table.rows;
  // After the columns that say which row it is.
  const at = Math.max(0, table.fields.findLastIndex((one) => isId(one) || one.type === "foreign_key")) + 1;
  tables.set(childId, { ...table, rows, fields: [...table.fields.slice(0, at), field, ...table.fields.slice(at)] });
  return { schema: { ...schema, tables: put() }, table: childId, field: field.id };
}

/** The table a new foreign key most likely means: the first other one that nothing points to yet. */
export function likelyParent(schema: SchemaSpec, table: TableSpec): { table: string; field: string } | null {
  const linked = new Set(table.fields.filter((field) => field.type === "foreign_key").map((field) => field.options.table));
  const able = schema.tables.filter((other) => other.id !== table.id && other.name.trim() && keyOf(other) && !needs(schema, other, table));
  const parent = able.find((other) => !linked.has(other.name)) ?? able[0];
  const key = parent && keyOf(parent);
  return key ? { table: parent.name, field: key.name } : null;
}
