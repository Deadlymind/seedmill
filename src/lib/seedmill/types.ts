import type { Rng } from "./rng";

/** A generated cell. `null` is a blank. */
export type Value = string | number | boolean | null;

export type LocaleId = "en-US" | "en-GB" | "en-AU" | "de-DE" | "fr-FR" | "es-ES";

export type OptionValue = string | number | boolean | null;
export type Options = Record<string, OptionValue>;

export interface FieldSpec {
  id: string;
  name: string;
  type: string;
  /** Percent of rows left blank, 0 to 100. */
  blank: number;
  options: Options;
  /** Weeds stay out of this column. */
  clean?: boolean;
}

export interface TableSpec {
  id: string;
  name: string;
  rows: number;
  fields: FieldSpec[];
  weeds?: WeedDoses;
}

export interface SchemaSpec {
  version: 1;
  seed: string;
  locale: LocaleId;
  tables: TableSpec[];
}

/** Errors planted on purpose, in percent of the values of a column (doubled: of the rows). */
export interface WeedDoses {
  missing: number;
  doubled: number;
  misspelt: number;
  range: number;
  broken: number;
}

/** What a column holds, used to pick SQL column types and spreadsheet cell types. */
export type ValueKind =
  | "integer"
  | "bigint"
  | "number"
  | "string"
  | "text"
  | "boolean"
  | "date"
  | "datetime"
  | "datetimetz"
  | "time"
  | "uuid";

export interface ColumnMeta {
  name: string;
  kind: ValueKind;
  /** Digits after the decimal point, when known. */
  decimals?: number;
  nullable: boolean;
  /** A unique, never-blank id column that can be the primary key. */
  primary: boolean;
}

export interface FieldError {
  fieldId: string;
  message: string;
}

export interface Person {
  first: string;
  last: string;
}

export interface Place {
  city: string;
  regionName: string;
  regionCode: string;
  postal: string;
}

/** State shared by the generators of one row. */
export interface RowCtx {
  row: number;
  /** Value of another field of the same row, by index. Computed on demand. */
  get(index: number): Value;
  /** The row of the other table that a foreign key of this row points to, or -1 when it is blank. */
  linked(index: number): number;
  person(slot: number): Person;
  place(slot: number): Place;
}

export type Gen = (rng: Rng, row: number, ctx: RowCtx) => Value;

export type OptionDef = {
  key: string;
  label: string;
  help?: string;
  /** Only show the option when this returns true. */
  showIf?: (options: Options) => boolean;
} & (
  | { type: "number"; default: number | null; min?: number; max?: number; step?: number; placeholder?: string }
  | { type: "text"; default: string; placeholder?: string; mono?: boolean; wide?: boolean }
  | { type: "textarea"; default: string; placeholder?: string; mono?: boolean }
  | { type: "select"; default: string; choices: { value: string; label: string }[] }
  | { type: "boolean"; default: boolean }
  | { type: "date"; default: string }
  | { type: "datetime"; default: string }
  | { type: "time"; default: string }
  | { type: "reference"; default: string }
  /** A foreign key of the same table, and a column of the table it leads to. */
  | { type: "link"; default: string }
);

export type FieldGroup = "ids" | "person" | "location" | "datetime" | "number" | "text" | "internet" | "derived";
