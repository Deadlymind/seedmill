// What is written down of the work in the generator, and how it is read back. Without the browser, so that it can be tested alone.
import { type ExportOptions, normalizeExportOptions } from "./seedmill/formats/options";
import { newId, normalizeSchema, portableSchema } from "./seedmill/schema";
import type { SchemaSpec } from "./seedmill/types";

/** Everything the generator remembers between visits. */
export interface Work {
  schema: SchemaSpec;
  activeTable: number;
  exportOptions: ExportOptions;
}
/** The same as it is written down: without the ids, which are new on every visit. */
export interface KeptWork {
  schema: unknown;
  activeTable: number;
  exportOptions: ExportOptions;
}

export const packWork = ({ schema, activeTable, exportOptions }: Work): KeptWork => ({ schema: portableSchema(schema), activeTable, exportOptions });

/** Whatever was kept, as work that opens. Null when there is no schema in it. */
export function readWork(input: unknown): Work | null {
  if (typeof input !== "object" || input === null) return null;
  const { schema, activeTable, exportOptions } = input as Partial<Record<keyof KeptWork, unknown>>;
  try {
    const known = normalizeSchema(schema);
    const table = typeof activeTable === "number" && Number.isInteger(activeTable) ? activeTable : 0;
    return { schema: known, activeTable: Math.min(Math.max(0, table), known.tables.length - 1), exportOptions: normalizeExportOptions(exportOptions) };
  } catch {
    return null;
  }
}

/** A schema as text: the same for the same schema, whatever ids it has in the page. */
export const schemaText = (schema: SchemaSpec): string => JSON.stringify(portableSchema(schema));

export interface SavedSchema {
  id: string;
  name: string;
  savedAt: number;
  schema: unknown;
  /** The mark of the version that came from the classic design. As long as it still fits, nobody has changed it here. */
  from?: string;
}

/** The entries of a stored list that can be opened. */
export function readSaved(input: unknown): SavedSchema[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is SavedSchema => Boolean(item) && typeof item.id === "string" && typeof item.name === "string" && typeof item.savedAt === "number" && typeof item.schema === "object" && item.schema !== null);
}

/** What changes when somebody saves a schema anew. */
export const entryText = ({ name, schema }: SavedSchema): string => JSON.stringify([name, schema]);

/** Puts what was saved in the classic design among the own entries, the newest first. `markOf` gives a short mark of a text. */
export function joinSaved(own: readonly SavedSchema[], news: readonly SavedSchema[], markOf: (text: string) => string): SavedSchema[] {
  const all = [...own];
  for (const { id, name, savedAt, schema } of news) {
    const one: SavedSchema = { id, name, savedAt, schema };
    one.from = markOf(entryText(one));
    const at = all.findIndex((mine) => mine.id === id);
    if (at < 0) all.push(one);
    // Somebody went on with it there and has not touched it here: the newer version takes its place.
    else if (all[at].from === markOf(entryText(all[at]))) all[at] = one;
    // Changed on both sides: both stay.
    else if (entryText(all[at]) !== entryText(one)) all.push({ ...one, id: newId("s") });
  }
  return all.sort((a, b) => b.savedAt - a.savedAt);
}
