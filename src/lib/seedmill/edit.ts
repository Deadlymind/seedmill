// What somebody can do to a schema, one step at a time. Every function gives back a new schema and leaves the old one alone.
import { MAX_FIELDS, MAX_TABLES } from "./compile";
import { defaultOptions, getFieldType } from "./fields";
import { keyName, likelyParent } from "./links";
import { createField, createTable, newId, renameField, uniqueName } from "./schema";
import type { FieldSpec, Options, SchemaSpec, TableSpec } from "./types";

export const changeTable = (schema: SchemaSpec, id: string, change: (table: TableSpec) => TableSpec): SchemaSpec => ({ ...schema, tables: schema.tables.map((table) => (table.id === id ? change(table) : table)) });

export const changeField = (schema: SchemaSpec, tableId: string, fieldId: string, change: (field: FieldSpec) => FieldSpec): SchemaSpec =>
  changeTable(schema, tableId, (table) => ({ ...table, fields: table.fields.map((field) => (field.id === fieldId ? change(field) : field)) }));

export const patchOptions = (schema: SchemaSpec, tableId: string, fieldId: string, patch: Options): SchemaSpec => changeField(schema, tableId, fieldId, (field) => ({ ...field, options: { ...field.options, ...patch } }));

const tableOf = (schema: SchemaSpec, id: string): TableSpec | undefined => schema.tables.find((table) => table.id === id);
const namesOf = (table: TableSpec, except?: string): string[] => table.fields.filter((field) => field.id !== except).map((field) => field.name);

/** The settings a kind of field starts with in this place: a key already points to a table, a linked value already follows a key. */
function startOf(schema: SchemaSpec, table: TableSpec, type: string): { name?: string; options: Options } {
  if (type === "foreign_key") {
    const parent = likelyParent(schema, table);
    const other = parent && schema.tables.find((one) => one.name === parent.table);
    const key = other?.fields.find((field) => field.name === parent?.field);
    if (parent && other && key) return { name: keyName(other, key, table.fields), options: { ...defaultOptions(type), ...parent } };
  }
  if (type === "lookup") {
    for (const key of table.fields) {
      if (key.type !== "foreign_key") continue;
      const parent = schema.tables.find((one) => one.name === key.options.table);
      const value = parent?.fields.find((field) => field.name.trim() && !getFieldType(field.type)?.unique && field.type !== "foreign_key" && field.type !== "lookup");
      if (parent && parent !== table && value) return { name: value.name, options: { ...defaultOptions(type), via: key.name, field: value.name } };
    }
  }
  return { options: defaultOptions(type) };
}

export function addField(schema: SchemaSpec, tableId: string, type: string): { schema: SchemaSpec; field: string } | null {
  const table = tableOf(schema, tableId);
  if (!table || table.fields.length >= MAX_FIELDS) return null;
  const { name, options } = startOf(schema, table, type);
  const field = createField(type, namesOf(table), name, options);
  return { schema: changeTable(schema, tableId, (one) => ({ ...one, fields: [...one.fields, field] })), field: field.id };
}

/** Whether a name is still the one that its kind of field suggested. */
const suggested = (field: FieldSpec): boolean => {
  const own = getFieldType(field.type)?.suggestedName;
  return field.name.trim() === "" || (own !== undefined && field.name.replace(/_\d+$/, "") === own);
};

/** Settings that somebody has changed and that mean the same in the new kind, such as the ends of a range of numbers. */
function carried(field: FieldSpec, type: string): Options {
  const from = getFieldType(field.type);
  const to = getFieldType(type);
  if (!from || !to || from.group !== to.group || from.group === "derived" || from.group === "ids") return {};
  const start = defaultOptions(field.type);
  const out: Options = {};
  for (const option of to.options) {
    const before = from.options.find((one) => one.key === option.key && one.type === option.type);
    const value = field.options[option.key];
    if (!before || value === undefined || value === start[option.key]) continue;
    if (option.type === "select" && !option.choices.some((choice) => choice.value === value)) continue;
    if (option.type === "number" && typeof value === "number" && ((option.min !== undefined && value < option.min) || (option.max !== undefined && value > option.max))) continue;
    out[option.key] = value;
  }
  return out;
}

/** Another kind for a field. A name that somebody chose stays, a suggested one follows. */
export function changeType(schema: SchemaSpec, tableId: string, fieldId: string, type: string): SchemaSpec {
  const table = tableOf(schema, tableId);
  const field = table?.fields.find((one) => one.id === fieldId);
  if (!table || !field || field.type === type) return schema;
  const { name, options } = startOf(schema, table, type);
  const next = changeField(schema, tableId, fieldId, (one) => ({ ...one, type, options: { ...options, ...carried(field, type) } }));
  if (!suggested(field)) return next;
  return renameField(next, tableId, fieldId, uniqueName(name ?? getFieldType(type)?.suggestedName ?? field.name, namesOf(table, fieldId)));
}

export function duplicateField(schema: SchemaSpec, tableId: string, fieldId: string): { schema: SchemaSpec; field: string } | null {
  const table = tableOf(schema, tableId);
  const at = table?.fields.findIndex((field) => field.id === fieldId) ?? -1;
  if (!table || at < 0 || table.fields.length >= MAX_FIELDS) return null;
  const source = table.fields[at];
  const copy: FieldSpec = { ...source, id: newId("f"), name: uniqueName(source.name.trim() || "field", namesOf(table)), options: { ...source.options } };
  return { schema: changeTable(schema, tableId, (one) => ({ ...one, fields: [...one.fields.slice(0, at + 1), copy, ...one.fields.slice(at + 1)] })), field: copy.id };
}

/** Null when it is the only field: a table needs one. */
export function removeField(schema: SchemaSpec, tableId: string, fieldId: string): SchemaSpec | null {
  const table = tableOf(schema, tableId);
  if (!table || table.fields.length < 2 || !table.fields.some((field) => field.id === fieldId)) return null;
  return changeTable(schema, tableId, (one) => ({ ...one, fields: one.fields.filter((field) => field.id !== fieldId) }));
}

/** Moves a field to another place among the others. */
export function moveField(schema: SchemaSpec, tableId: string, fieldId: string, to: number): SchemaSpec {
  const table = tableOf(schema, tableId);
  const from = table?.fields.findIndex((field) => field.id === fieldId) ?? -1;
  if (!table || from < 0) return schema;
  const place = Math.min(table.fields.length - 1, Math.max(0, to));
  if (place === from) return schema;
  const fields = table.fields.filter((field) => field.id !== fieldId);
  fields.splice(place, 0, table.fields[from]);
  return changeTable(schema, tableId, (one) => ({ ...one, fields }));
}

export function addTable(schema: SchemaSpec, name = "table"): { schema: SchemaSpec; table: string } | null {
  if (schema.tables.length >= MAX_TABLES) return null;
  const table = createTable(name, schema.tables.map((one) => one.name));
  return { schema: { ...schema, tables: [...schema.tables, table] }, table: table.id };
}

export function duplicateTable(schema: SchemaSpec, tableId: string): { schema: SchemaSpec; table: string } | null {
  const at = schema.tables.findIndex((table) => table.id === tableId);
  if (at < 0 || schema.tables.length >= MAX_TABLES) return null;
  const source = schema.tables[at];
  const name = uniqueName(source.name.trim() || "table", schema.tables.map((table) => table.name));
  const copy: TableSpec = {
    ...source,
    id: newId("t"),
    name,
    // A key into its own table points into the copy, not back into the first one.
    fields: source.fields.map((field) => ({ ...field, id: newId("f"), options: field.type === "foreign_key" && field.options.table === source.name ? { ...field.options, table: name } : { ...field.options } })),
  };
  return { schema: { ...schema, tables: [...schema.tables.slice(0, at + 1), copy, ...schema.tables.slice(at + 1)] }, table: copy.id };
}

/** Null when it is the only table. */
export const removeTable = (schema: SchemaSpec, tableId: string): SchemaSpec | null => (schema.tables.length < 2 ? null : { ...schema, tables: schema.tables.filter((table) => table.id !== tableId) });

/** Puts tables into a schema that has others already. Names that are taken get a number, and the keys follow. */
export function addTables(schema: SchemaSpec, added: readonly TableSpec[]): SchemaSpec {
  const taken = schema.tables.map((table) => table.name);
  const fresh = added.slice(0, Math.max(0, MAX_TABLES - schema.tables.length));
  const names = new Map<string, string>();
  for (const table of fresh) {
    const name = uniqueName(table.name.trim() || "table", taken);
    taken.push(name);
    names.set(table.name, name);
  }
  return {
    ...schema,
    tables: [
      ...schema.tables,
      ...fresh.map((table) => ({
        ...table,
        name: names.get(table.name) ?? table.name,
        fields: table.fields.map((field) => (field.type === "foreign_key" && typeof field.options.table === "string" && names.has(field.options.table) ? { ...field, options: { ...field.options, table: names.get(field.options.table) as string } } : field)),
      })),
    ],
  };
}
