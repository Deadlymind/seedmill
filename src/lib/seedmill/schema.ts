import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { MAX_FIELDS, MAX_ROWS, MAX_TABLES } from "./compile";
import { isLocaleId } from "./data/locales";
import { defaultOptions, getFieldType } from "./fields";
import type { FieldSpec, Options, OptionValue, SchemaSpec, TableSpec } from "./types";

let idCounter = 0;

/** Ids only tell fields apart in the editor. They never influence the generated data. */
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/** `base`, or `base_2`, `base_3` … when the name is taken. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, (t) => t.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}_${i}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function createField(type: string, taken: Iterable<string>, name?: string, options: Options = {}, blank = 0): FieldSpec {
  const def = getFieldType(type);
  return {
    id: newId("f"),
    name: uniqueName(name ?? def?.suggestedName ?? "field", taken),
    type,
    blank,
    options: { ...defaultOptions(type), ...options },
  };
}

export function createTable(name: string, taken: Iterable<string>, rows = 100): TableSpec {
  return { id: newId("t"), name: uniqueName(name, taken), rows, fields: [createField("row_number", [], "id")] };
}

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback;
};

function cleanOptions(type: string, input: unknown): Options {
  const out = defaultOptions(type);
  if (!input || typeof input !== "object") return out;
  for (const [key, value] of Object.entries(input as Record<string, unknown>).slice(0, 40)) {
    if (key.length > 40) continue;
    let clean: OptionValue | undefined;
    if (value === null || typeof value === "boolean") clean = value;
    else if (typeof value === "number") clean = Number.isFinite(value) ? value : null;
    else if (typeof value === "string") clean = value.slice(0, 20000);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

/**
 * Checks and repairs a schema that came from a file, a link or local storage.
 * Throws an Error with a readable message when the input is not a schema at all.
 */
export function normalizeSchema(input: unknown): SchemaSpec {
  if (!input || typeof input !== "object") throw new Error("This is not a SeedMill schema.");
  const src = input as Record<string, unknown>;
  // A bare table ({ fields: [...] }) is accepted as a one-table schema.
  const rawTables = Array.isArray(src.tables) ? src.tables : Array.isArray(src.fields) ? [src] : null;
  if (!rawTables || rawTables.length === 0) throw new Error("This file has no tables. A SeedMill schema needs a “tables” list.");

  const tableNames: string[] = [];
  const tables: TableSpec[] = rawTables.slice(0, MAX_TABLES).map((raw, index) => {
    const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const name = uniqueName(typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 64) : `table_${index + 1}`, tableNames);
    tableNames.push(name);
    const rawFields = Array.isArray(t.fields) ? t.fields.slice(0, MAX_FIELDS) : [];
    const fields: FieldSpec[] = rawFields.map((rawField) => {
      const f = (rawField && typeof rawField === "object" ? rawField : {}) as Record<string, unknown>;
      const type = typeof f.type === "string" ? f.type.slice(0, 40) : "lorem_words";
      return {
        id: newId("f"),
        name: typeof f.name === "string" ? f.name.slice(0, 100) : "",
        type,
        blank: clampInt(f.blank, 0, 100, 0),
        options: cleanOptions(type, f.options),
      };
    });
    return { id: newId("t"), name, rows: clampInt(t.rows, 0, MAX_ROWS, 100), fields };
  });

  return {
    version: 1,
    seed: typeof src.seed === "string" ? src.seed.slice(0, 200) : typeof src.seed === "number" ? String(src.seed) : "seedmill",
    locale: isLocaleId(src.locale) ? src.locale : "en-US",
    tables,
  };
}

/** The schema as stored in a file or a link: no editor ids, and only the options that differ from the defaults. */
export function portableSchema(schema: SchemaSpec): unknown {
  return {
    version: 1,
    seed: schema.seed,
    locale: schema.locale,
    tables: schema.tables.map((t) => ({
      name: t.name,
      rows: t.rows,
      fields: t.fields.map((f) => {
        const defaults = defaultOptions(f.type);
        const options: Options = {};
        for (const [key, value] of Object.entries(f.options)) if (defaults[key] !== value) options[key] = value;
        return { name: f.name, type: f.type, ...(f.blank ? { blank: f.blank } : {}), ...(Object.keys(options).length ? { options } : {}) };
      }),
    })),
  };
}

export function schemaToJson(schema: SchemaSpec): string {
  return JSON.stringify(portableSchema(schema), null, 2) + "\n";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Packs a schema into text that fits in a URL fragment. */
export function encodeSchema(schema: SchemaSpec): string {
  return "1." + toBase64Url(deflateSync(strToU8(JSON.stringify(portableSchema(schema))), { level: 9 }));
}

/** Reverses encodeSchema. Throws when the text is not a packed schema. */
export function decodeSchema(text: string): SchemaSpec {
  const [version, payload] = text.split(".", 2);
  if (version !== "1" || !payload) throw new Error("This link does not contain a SeedMill schema.");
  let json: unknown;
  try {
    const bytes = inflateSync(fromBase64Url(payload));
    if (bytes.length > 4_000_000) throw new Error("too large");
    json = JSON.parse(strFromU8(bytes));
  } catch {
    throw new Error("The schema in this link is damaged or incomplete.");
  }
  return normalizeSchema(json);
}

/** Renames a field and keeps foreign keys that point at it working. */
export function renameField(schema: SchemaSpec, tableId: string, fieldId: string, name: string): SchemaSpec {
  const table = schema.tables.find((t) => t.id === tableId);
  const old = table?.fields.find((f) => f.id === fieldId)?.name;
  if (!table || old === undefined) return schema;
  // Names are edited one keystroke at a time. While this field shares its old or new name with another field
  // (typing "identifier" passes through "id"), a key that points at that name may belong to the other field:
  // leave the keys alone instead of dragging them along.
  const ambiguous =
    table.fields.some((o) => o.id !== fieldId && (o.name === old || o.name === name)) ||
    schema.tables.some((t) => t.id !== tableId && t.name === table.name);
  return {
    ...schema,
    tables: schema.tables.map((t) => ({
      ...t,
      fields: t.fields.map((f) => {
        if (t.id === tableId && f.id === fieldId) return { ...f, name };
        if (!ambiguous && f.type === "foreign_key" && f.options.table === table.name && f.options.field === old) return { ...f, options: { ...f.options, field: name } };
        return f;
      }),
    })),
  };
}

/** Renames a table and keeps foreign keys that point at it working. */
export function renameTable(schema: SchemaSpec, tableId: string, name: string): SchemaSpec {
  const old = schema.tables.find((t) => t.id === tableId)?.name;
  if (old === undefined) return schema;
  // As for fields: while two tables share the name, keys that point at it stay where they are.
  const ambiguous = schema.tables.some((t) => t.id !== tableId && (t.name === old || t.name === name));
  return {
    ...schema,
    tables: schema.tables.map((t) => ({
      ...t,
      name: t.id === tableId ? name : t.name,
      fields: t.fields.map((f) => (!ambiguous && f.type === "foreign_key" && f.options.table === old ? { ...f, options: { ...f.options, table: name } } : f)),
    })),
  };
}
