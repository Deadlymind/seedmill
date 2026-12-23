import { LOCALES } from "./data/locales";
import { FieldConfigError, fillMask, getFieldType, type ColumnShape, type CompileEnv, type ForeignColumn, type Link } from "./fields";
import { cellRoll, cellSeed, hashString, Rng } from "./rng";
import type { ColumnMeta, FieldError, Gen, Person, Place, RowCtx, SchemaSpec, Value, WeedDoses } from "./types";

export const MAX_ROWS = 10_000_000;
export const MAX_FIELDS = 200;
export const MAX_TABLES = 12;

export interface Column extends ColumnMeta {
  fixed?: boolean;
  /** The smallest and the largest value, when they are known. Dates count in milliseconds since 1970. */
  low?: number;
  high?: number;
  /** All texts that can come up, when there are only a few. */
  choices?: string[];
  /** Apart from blanks no value comes twice. */
  unique?: boolean;
  /** Computed by a formula: the values may be of another kind than the first rows let expect. */
  loose?: boolean;
  /** The column of another table (or of this one) that the values come from. */
  references?: { table: string; column: string };
}

/** Reads rows of a compiled table. Each reader has its own scratch state, so readers never disturb each other. */
export interface RowReader {
  row(index: number): Value[];
  cell(index: number, column: number): Value;
}

/** Something wrong on purpose, and what stood there before. */
export interface Weed {
  kind: keyof WeedDoses;
  /** The row of the finished table, from 0. */
  row: number;
  /** The column, or -1 when the whole row is meant. */
  column: number;
  before: Value;
  after: Value;
  /** For a doubled row: the row it repeats. */
  of?: number;
}

export interface CompiledTable extends RowReader {
  id: string;
  name: string;
  rows: number;
  columns: Column[];
  /** Problems with single fields. A field with an error produces blanks. */
  errors: FieldError[];
  /** Things worth knowing that do not stand in the way of an export. */
  notes: FieldError[];
  /** Problems with the table itself (name, row count). */
  tableErrors: string[];
  createReader(): RowReader;
  /** Only when weeds were planted: the table without them, and what was planted in a row. */
  planted?: { clean: CompiledTable; inRow(row: number): Weed[]; doubled: number };
}

export interface CompiledSchema {
  tables: CompiledTable[];
  /** True when nothing stands in the way of an export. */
  ok: boolean;
}

const PERSON_SLOTS = 4;

/** Texts up to this length in a sample are safe in a VARCHAR(255). */
const SHORT_TEXT = 150;

/** Rows to look at when a column has to be judged by its values: the first ones, and some from everywhere else. */
function sampleRows(rows: number): number[] {
  const out: number[] = [];
  for (let row = 0; row < Math.min(50, rows); row++) out.push(row);
  if (rows > 50) for (let k = 1; k <= 50; k++) out.push(50 + Math.floor(((rows - 51) * k) / 50));
  return [...new Set(out)];
}

function inferKind(values: Value[]): ColumnShape {
  let seen = false;
  let allInt = true;
  let allNum = true;
  let allBool = true;
  for (const v of values) {
    if (v === null) continue;
    seen = true;
    if (typeof v !== "number") allInt = allNum = false;
    else if (!Number.isInteger(v)) allInt = false;
    if (typeof v !== "boolean") allBool = false;
  }
  if (!seen) return { kind: "string" };
  if (allInt) return { kind: "bigint" };
  if (allNum) return { kind: "number" };
  if (allBool) return { kind: "boolean" };
  return { kind: "string" };
}

type TableLookup = (name: string, fromTable: number) => CompiledTable;

function compileTable(schema: SchemaSpec, tableIndex: number, lookup: TableLookup): CompiledTable {
  const table = schema.tables[tableIndex];
  const locale = LOCALES[schema.locale] ?? LOCALES["en-US"];
  const fields = table.fields;
  const n = fields.length;
  const errors: FieldError[] = [];
  const tableErrors: string[] = [];
  const fail = (index: number, message: string) => {
    if (!errors.some((e) => e.fieldId === fields[index].id)) errors.push({ fieldId: fields[index].id, message });
  };

  if (!table.name.trim()) tableErrors.push("Give the table a name.");
  if (schema.tables.some((other, i) => i !== tableIndex && other.name.trim().toLowerCase() === table.name.trim().toLowerCase())) {
    tableErrors.push(`Two tables are called "${table.name}". Table names must be different.`);
  }
  if (!Number.isInteger(table.rows) || table.rows < 0 || table.rows > MAX_ROWS) {
    tableErrors.push(`The row count must be a whole number from 0 to ${MAX_ROWS.toLocaleString("en-US")}.`);
  }
  if (n === 0) tableErrors.push("Add at least one field.");
  if (n > MAX_FIELDS) tableErrors.push(`A table can have at most ${MAX_FIELDS} fields.`);

  const nameIndex = new Map<string, number>();
  const lowerIndex = new Map<string, number>();
  fields.forEach((field, i) => {
    const name = field.name.trim();
    if (!name) return fail(i, "Give this field a name.");
    if (lowerIndex.has(name.toLowerCase())) return fail(i, `Another field is already called "${name}".`);
    nameIndex.set(name, i);
    lowerIndex.set(name.toLowerCase(), i);
  });

  const bases = fields.map((f) => hashString(`${schema.seed}\u0000${tableIndex}\u0000${f.name.trim()}`));
  const gens: (Gen | null)[] = new Array(n).fill(null);
  const picks: (Link["pick"] | null)[] = new Array(n).fill(null);
  /** For a linked value: the foreign key it follows. */
  const vias: number[] = new Array(n).fill(-1);
  const notes: FieldError[] = [];
  const shapes: ColumnShape[] = new Array(n);
  const deps: number[][] = fields.map(() => []);
  const foreignNullable: boolean[] = new Array(n).fill(false);
  /** Set once the table is built; lets a field read another column of its own table. */
  let selfReader: RowReader | null = null;
  let self: CompiledTable | null = null;

  fields.forEach((field, i) => {
    shapes[i] = { kind: "string" };
    const type = getFieldType(field.type);
    if (!type) return fail(i, `Unknown field type "${field.type}".`);
    const resolve = (name: string): number => {
      const wanted = name.trim();
      const index = nameIndex.get(wanted) ?? lowerIndex.get(wanted.toLowerCase());
      if (index === undefined) throw new FieldConfigError(`There is no field called "${wanted}".`);
      if (index === i) throw new FieldConfigError("A field cannot refer to itself.");
      if (!deps[i].includes(index)) deps[i].push(index);
      return index;
    };
    const env: CompileEnv = {
      locale,
      rows: Number.isInteger(table.rows) ? Math.min(MAX_ROWS, Math.max(0, table.rows)) : 0,
      salt: bases[i],
      resolve,
      via(name) {
        if (!name.trim()) throw new FieldConfigError("Choose a foreign key field of this table.");
        const index = resolve(name);
        const key = fields[index];
        if (key.type !== "foreign_key") throw new FieldConfigError(`"${key.name}" is not a foreign key.`);
        vias[i] = index;
        return { index, table: typeof key.options.table === "string" ? key.options.table : "" };
      },
      foreign(tableName, fieldName): ForeignColumn {
        if (!tableName || !fieldName) throw new FieldConfigError("Choose the table and column this key refers to.");
        const targetIndex = schema.tables.findIndex((t) => t.name === tableName);
        if (targetIndex < 0) throw new FieldConfigError(`There is no table called "${tableName}".`);
        const target = schema.tables[targetIndex];
        const column = target.fields.findIndex((f) => f.name === fieldName);
        if (column < 0) throw new FieldConfigError(`Table "${tableName}" has no field called "${fieldName}".`);
        const targetField = target.fields[column];
        if (targetIndex === tableIndex) {
          // A key into the same table (an employee's manager). The target must be a plain column.
          const targetType = getFieldType(targetField.type);
          if (column === i || !targetType || targetType.derived || targetField.type === "foreign_key") {
            throw new FieldConfigError("A key into its own table must refer to a plain column, such as the row number.");
          }
          foreignNullable[i] = targetField.blank > 0;
          const shape = targetType.shape(targetField.options, env);
          return {
            ...shape,
            rows: Math.max(0, table.rows),
            read: (row) => {
              // Not self.createReader(): a formula over this column is sampled before `self` exists.
              selfReader ??= createReader();
              return selfReader.cell(row, column);
            },
          };
        }
        const other = lookup(tableName, tableIndex);
        const meta = other.columns[column];
        foreignNullable[i] = meta.nullable;
        const reader = other.createReader();
        return { kind: meta.kind, decimals: meta.decimals, fixed: meta.fixed, low: meta.low, high: meta.high, rows: other.rows, read: (row) => reader.cell(row, column) };
      },
    };
    try {
      shapes[i] = type.shape(field.options, env);
      gens[i] = type.create(field.options, env);
      picks[i] = type.link?.(field.options, env).pick ?? null;
      const note = type.note?.(field.options, table.rows);
      if (note) notes.push({ fieldId: field.id, message: note });
    } catch (error) {
      gens[i] = null;
      fail(i, error instanceof FieldConfigError ? error.message : "This field's options are not valid.");
    }
  });

  // Fields that depend on each other in a circle cannot be computed.
  const state = new Uint8Array(n); // 0 unvisited, 1 on the stack, 2 done
  const inCycle = new Set<number>();
  const visit = (i: number, stack: number[]) => {
    if (state[i] === 2) return;
    if (state[i] === 1) {
      for (let k = stack.indexOf(i); k < stack.length; k++) inCycle.add(stack[k]);
      return;
    }
    state[i] = 1;
    stack.push(i);
    for (const d of deps[i]) visit(d, stack);
    stack.pop();
    state[i] = 2;
  };
  for (let i = 0; i < n; i++) visit(i, []);
  for (const i of inCycle) {
    gens[i] = null;
    fail(i, "This field and another one refer to each other in a circle.");
  }

  const blanks = fields.map((f) => Math.min(100, Math.max(0, Number(f.blank) || 0)) / 100);
  const personBases = Array.from({ length: PERSON_SLOTS }, (_, s) => hashString(`${schema.seed}\u0000${tableIndex}\u0001person${s}`));
  const placeBases = Array.from({ length: PERSON_SLOTS }, (_, s) => hashString(`${schema.seed}\u0000${tableIndex}\u0001place${s}`));

  const createReader = (): RowReader => {
    const values: Value[] = new Array(n).fill(null);
    const stamp = new Int32Array(n).fill(-1);
    const rngs = fields.map(() => new Rng());
    const linkRng = new Rng();
    const sharedRng = new Rng();
    const persons: Person[] = Array.from({ length: PERSON_SLOTS }, () => ({ first: "", last: "" }));
    const places: Place[] = Array.from({ length: PERSON_SLOTS }, () => ({ city: "", regionName: "", regionCode: "", postal: "" }));
    const personStamp = new Int32Array(PERSON_SLOTS).fill(-1);
    const placeStamp = new Int32Array(PERSON_SLOTS).fill(-1);

    const compute = (i: number): Value => {
      if (stamp[i] === ctx.row) return values[i];
      stamp[i] = ctx.row;
      const gen = gens[i];
      let value: Value = null;
      if (gen && !(blanks[i] > 0 && cellRoll(bases[i], ctx.row) < blanks[i])) {
        value = gen(rngs[i].reseed(cellSeed(bases[i], ctx.row)), ctx.row, ctx);
        if (typeof value === "number" && !Number.isFinite(value)) value = null;
      }
      values[i] = value;
      return value;
    };

    const ctx: RowCtx = {
      row: 0,
      get: compute,
      linked(i) {
        const pick = picks[i];
        // The key itself decides: when it is blank, there is no row to look into.
        return pick === null || compute(i) === null ? -1 : pick(linkRng.reseed(cellSeed(bases[i], ctx.row)), ctx.row);
      },
      person(slot) {
        const p = persons[slot];
        if (personStamp[slot] !== ctx.row) {
          personStamp[slot] = ctx.row;
          sharedRng.reseed(cellSeed(personBases[slot], ctx.row));
          p.first = sharedRng.pick(locale.firstNames);
          p.last = sharedRng.pick(locale.lastNames);
        }
        return p;
      },
      place(slot) {
        const p = places[slot];
        if (placeStamp[slot] !== ctx.row) {
          placeStamp[slot] = ctx.row;
          sharedRng.reseed(cellSeed(placeBases[slot], ctx.row));
          p.city = sharedRng.pick(locale.cityPrefixes) + sharedRng.pick(locale.citySuffixes);
          const region = sharedRng.pick(locale.regions);
          p.regionName = region.name;
          p.regionCode = region.code;
          p.postal = fillMask(locale.postalMask, sharedRng);
        }
        return p;
      },
    };

    return {
      row(index) {
        ctx.row = index;
        const out: Value[] = new Array(n);
        for (let k = 0; k < n; k++) out[k] = compute(k);
        return out;
      },
      cell(index, column) {
        ctx.row = index;
        return compute(column);
      },
    };
  };

  const main = createReader();
  const sampled = sampleRows(Math.min(MAX_ROWS, Math.max(0, Math.trunc(table.rows) || 0)));

  // A formula's column type is detected from its first rows unless the user chose one.
  fields.forEach((field, i) => {
    const result = field.options.result;
    if (field.type !== "formula" || !gens[i] || (typeof result === "string" && result !== "auto")) return;
    shapes[i] = inferKind(sampled.map((row) => main.cell(row, i)));
  });

  // A column with long texts is declared TEXT, not VARCHAR(255).
  fields.forEach((_, i) => {
    if (shapes[i].kind !== "string" || !gens[i]) return;
    try {
      const long = sampled.some((row) => {
        const value = main.cell(row, i);
        return typeof value === "string" && value.length > SHORT_TEXT;
      });
      if (long) shapes[i] = { ...shapes[i], kind: "text" };
    } catch {
      // A cell that cannot be built is reported where the rows are generated.
    }
  });

  const mayBeBlank = (i: number): boolean => blanks[i] > 0 || foreignNullable[i] || gens[i] === null;
  const columns: Column[] = fields.map((field, i) => {
    const type = getFieldType(field.type);
    const { type: id, options } = field;
    const linked = id === "lookup";
    const computed = Boolean(type?.derived) && !linked;
    return {
      name: field.name.trim() || `field_${i + 1}`,
      kind: shapes[i].kind,
      decimals: shapes[i].decimals,
      fixed: shapes[i].fixed,
      low: shapes[i].low,
      high: shapes[i].high,
      choices: shapes[i].choices,
      nullable: mayBeBlank(i) || computed || (linked && vias[i] >= 0 && mayBeBlank(vias[i])),
      primary: Boolean(type?.unique) && blanks[i] === 0 && gens[i] !== null,
      unique: gens[i] !== null && (Boolean(type?.unique) || (id === "foreign_key" && options.distribution === "one")),
      loose: id === "formula" || undefined,
      references: id === "foreign_key" && gens[i] ? { table: String(options.table), column: String(options.field).trim() } : undefined,
    };
  });

  self = {
    id: table.id,
    name: table.name,
    rows: Number.isInteger(table.rows) && table.rows >= 0 ? Math.min(table.rows, MAX_ROWS) : 0,
    columns,
    errors,
    notes,
    tableErrors,
    row: main.row,
    cell: main.cell,
    createReader,
  };
  return self;
}

/** Turns a schema into tables that can produce any row on demand. Never throws; problems are reported per field. */
export function compileSchema(schema: SchemaSpec): CompiledSchema {
  const done = new Map<number, CompiledTable>();
  const building = new Set<number>();

  const build = (index: number): CompiledTable => {
    const cached = done.get(index);
    if (cached) return cached;
    building.add(index);
    const compiled = compileTable(schema, index, (name) => {
      const target = schema.tables.findIndex((t) => t.name === name);
      if (building.has(target)) throw new FieldConfigError("These tables refer to each other in a circle. Remove one of the foreign keys.");
      return build(target);
    });
    building.delete(index);
    done.set(index, compiled);
    return compiled;
  };

  const tables = schema.tables.map((_, i) => build(i));
  return { tables, ok: tables.length > 0 && tables.every((t) => t.errors.length === 0 && t.tableErrors.length === 0) };
}
