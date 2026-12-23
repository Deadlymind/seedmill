import type { Options, Value } from "../types";

/** What a text said, in English with places for the parts that differ. The page translates it. */
export interface Said {
  text: string;
  values?: Record<string, string | number>;
}

/** Something is wrong with the text as a whole. The message is meant for people. */
export class ReadError extends Error {}

export type FactKind = "integer" | "number" | "string" | "boolean" | "date" | "datetime" | "time" | "uuid" | "ip" | "mac" | "hex" | "json" | "unknown";

/** What a definition or a sample tells about one column, before anybody guesses. */
export interface Fact {
  name: string;
  kind: FactKind;
  /** The type in its own words: "VARCHAR(255)". */
  declared?: string;
  /** The longest text that fits. */
  length?: number;
  decimals?: number;
  nullable: boolean;
  unique?: boolean;
  primary?: boolean;
  /** The database counts: SERIAL, AUTO_INCREMENT, IDENTITY. */
  counts?: boolean;
  choices?: string[];
  low?: number;
  high?: number;
  /** A rule sets the limits, not only the size of the type. */
  checked?: boolean;
  /** The definition names a kind of text that has a packet of its own, such as an email address. */
  field?: string;
  /** What the definition asks of every value beyond its kind. "unknown" is a rule that this app cannot check. */
  rules?: { pattern?: string; shortest?: number; step?: number; unknown?: boolean };
  /** The definition says in so many words whether some rows are to be blank. */
  gaps?: boolean;
  /** `column` is empty when only the table was named. */
  references?: { table: string; column: string };
  /** Values from a sample. */
  values?: Value[];
}

export interface FactTable {
  name: string;
  facts: Fact[];
  /** Rows of the sample, 0 when there was only a definition. */
  sampled: number;
}

export interface ReadColumn {
  name: string;
  type: string;
  options: Options;
  blank: number;
  why: Said;
  /** Not every value keeps the rules of the definition. */
  loose?: boolean;
}

export interface ReadTable {
  name: string;
  rows: number;
  columns: ReadColumn[];
}

/** Splits a name into lower-case words: "shipping.postCode" becomes "shipping post code". */
export function spoken(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean)
    .join(" ");
}
