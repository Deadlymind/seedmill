// The garden on the home page: which packets are sown, how many rows, from which seed.
import { LOCALES } from "./seedmill/data/locales";
import { FIELD_TYPES } from "./seedmill/fields";
import { createField } from "./seedmill/schema";
import type { FieldSpec, LocaleId, Options, SchemaSpec, Value } from "./seedmill/types";

export interface Garden {
  seed: string;
  rows: number;
  locale: LocaleId;
  /** Kinds of fields, in the order of their columns. Each one at most once. */
  sown: readonly string[];
}

export const FIRST_GARDEN: Garden = { seed: "barley-2048", rows: 1000, locale: "en-US", sown: ["full_name", "email", "city", "date", "currency"] };

export const FEWEST_ROWS = 100;
export const MOST_ROWS = 100_000;
/** What one turn of the wheel sows. */
export const ROWS_PER_TURN = 1000;

/** These two need a second table, so they wait in the generator. */
const LINKED = new Set(["foreign_key", "lookup"]);
export const RACK = FIELD_TYPES.filter((type) => !LINKED.has(type.id));

// Kinds that only make sense with something in them.
const FILLED: Record<string, { name?: string; options: Options }> = {
  custom_list: { name: "plan", options: { values: "free | 6\npro | 3\nteam | 1" } },
  template: { name: "ticket", options: { template: "T-{{row}}" } },
  formula: { name: "points", options: { formula: "row * 5 + 10" } },
};

const known = new Map(RACK.map((type) => [type.id, type]));

function fieldOf(type: string, taken: string[]): FieldSpec {
  const filled = FILLED[type];
  const field = createField(type, taken, filled?.name, filled?.options);
  taken.push(field.name);
  // Each kind stands in the bed once, so its name can be its id. The page looks the same on the server and here.
  return { ...field, id: type };
}

/** The garden as a schema that the generator opens. */
export function schemaOf({ seed, rows, locale, sown }: Garden): SchemaSpec {
  const taken: string[] = [];
  return { version: 1, seed, locale, tables: [{ id: "people", name: "people", rows, fields: sown.map((type) => fieldOf(type, taken)) }] };
}

/** Whatever was kept, as a garden that works. */
export function readGarden(input: unknown): Garden | null {
  if (typeof input !== "object" || input === null) return null;
  const { seed, rows, locale, sown } = input as Partial<Record<keyof Garden, unknown>>;
  if (typeof seed !== "string" || typeof rows !== "number" || !Array.isArray(sown)) return null;
  const kinds = [...new Set(sown.filter((type): type is string => typeof type === "string" && known.has(type)))];
  return {
    seed: seed.slice(0, 64),
    rows: Math.min(MOST_ROWS, Math.max(FEWEST_ROWS, Math.round(rows) || FIRST_GARDEN.rows)),
    locale: typeof locale === "string" && locale in LOCALES ? (locale as LocaleId) : FIRST_GARDEN.locale,
    sown: kinds,
  };
}

export const sameGarden = (a: Garden, b: Garden): boolean => a.seed === b.seed && a.rows === b.rows && a.locale === b.locale && a.sown.join() === b.sown.join();

/** A cell as people read it. */
export function cellText(value: Value, decimals?: number): string {
  if (value === null) return "";
  if (typeof value === "number" && decimals !== undefined) return value.toFixed(decimals);
  return String(value);
}
