"use client";
// The work as it lies on this device: where it is kept, and what the privacy page tells and deletes.
//
// The classic design of SeedMill runs at the same address and keeps its work in the same storage. What it has saved
// belongs to it: this design reads it, takes over what is news under names of its own, and never changes it.
import { asideOf, fromClassic, readKey, removeKeys, writeKeys } from "@/kit";
import { markOf } from "@/kit/classic";
import { FIRST_GARDEN, readGarden, sameGarden } from "./garden";
import { type ExportOptions, normalizeExportOptions } from "./seedmill/formats/options";
import { newId, normalizeSchema, portableSchema } from "./seedmill/schema";
import { BEDS } from "./seedmill/templates";
import type { SchemaSpec } from "./seedmill/types";

/** The names of the drafts: the garden on the home page, and the work in the generator. */
export const homeDraft = "home";
export const workDraft = "garden";
/** The schemas that somebody has saved under a name in this design. */
export const SAVED = "seedmill:gardens";

/** The names that belong to the classic design. */
export const CLASSIC_WORK = "seedmill:work:v1";
export const CLASSIC_SAVED = "seedmill:saved:v1";
/** Under these names the kit remembers what was taken over from there. */
export const workThere = "work";
const savedThere = "saved";

const readText = (name: string): string | null => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};
const readJson = (name: string): unknown => {
  try {
    return JSON.parse(readText(name) ?? "null");
  } catch {
    return null;
  }
};
function putText(name: string, text: string | null): boolean {
  try {
    if (text === null) localStorage.removeItem(name);
    else localStorage.setItem(name, text);
    return true;
  } catch {
    return false;
  }
}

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

/** The classic design writes its work down even if nobody has changed anything. This is what it begins with. */
const startThere = (): string => schemaText({ version: 1, seed: "seedmill", locale: "en-US", tables: BEDS[0].build() });

/** What is open in the classic design. Null when that is nothing, or only the example that it begins with. */
export function classicWork(): Work | null {
  const work = readWork(readJson(CLASSIC_WORK));
  return work && schemaText(work.schema) !== startThere() ? work : null;
}

export interface SavedSchema {
  id: string;
  name: string;
  savedAt: number;
  schema: unknown;
  /** The mark of the version that came from the classic design. As long as it still fits, nobody has changed it here. */
  from?: string;
}

function listIn(name: string): SavedSchema[] {
  const input = readJson(name);
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is SavedSchema => Boolean(item) && typeof item.id === "string" && typeof item.name === "string" && typeof item.savedAt === "number" && typeof item.schema === "object" && item.schema !== null);
}

const entryText = ({ name, schema }: SavedSchema): string => JSON.stringify([name, schema]);

/** Puts what was saved in the classic design among the own entries, the newest first. */
function joined(own: readonly SavedSchema[], news: readonly SavedSchema[]): SavedSchema[] {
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

/** The saved schemas of this design. What was saved in the classic design since the last look is taken over first. */
export function listSaved(): SavedSchema[] {
  const own = listIn(SAVED);
  const { news, taken } = fromClassic(savedThere, listIn(CLASSIC_SAVED), entryText);
  if (!news.length) return own;
  const all = joined(own, news);
  if (writeSaved(all)) taken();
  return all;
}

/** Returns false when the browser refused to keep the list. */
export const writeSaved = (list: readonly SavedSchema[]): boolean => putText(SAVED, list.length ? JSON.stringify(list) : null);

export const makeSaved = (name: string, schema: SchemaSpec): SavedSchema => ({ id: newId("s"), name, savedAt: Date.now(), schema: portableSchema(schema) });

export interface Kept {
  /** The names of the tables in the generator. Null when there is no work. */
  work: string[] | null;
  /** Another version of it, from a second tab. */
  other: boolean;
  /** The garden of the home page. */
  home: boolean;
  /** The names of the schemas that somebody has saved. */
  saved: string[];
  /** The names of the tables that are open in the classic design, and of the schemas saved there. */
  classicWork: string[] | null;
  classicSaved: string[];
}
export const NOTHING_KEPT: Kept = { work: null, other: false, home: false, saved: [], classicWork: null, classicSaved: [] };

type Stored = { at?: number; value?: unknown };
const stored = (key: string): Promise<Stored | undefined> => readKey<Stored>(key);
const everyKey = [workDraft, homeDraft].flatMap((name) => [name, asideOf(name)]);
const tablesOf = (work: Work | null): string[] | null => work && work.schema.tables.map((table) => table.name);

export async function keptWork(): Promise<Kept> {
  const [work, aside, home] = await Promise.all([stored(workDraft), stored(asideOf(workDraft)), stored(homeDraft)]);
  const garden = readGarden(home?.value);
  return {
    work: tablesOf(readWork(work?.value)),
    other: readWork(aside?.value) !== null,
    home: garden !== null && !sameGarden(garden, FIRST_GARDEN),
    saved: listIn(SAVED).map((one) => one.name),
    classicWork: tablesOf(readWork(readJson(CLASSIC_WORK))),
    classicSaved: listIn(CLASSIC_SAVED).map((one) => one.name),
  };
}

/** Deletes all of it, in both designs: only for a button that says so. What comes back can bring it back, as long as the page is open. */
export async function clearWork(): Promise<() => Promise<void>> {
  const values = await Promise.all(everyKey.map(stored));
  const names = [SAVED, CLASSIC_SAVED, CLASSIC_WORK];
  const texts = names.map(readText);
  await removeKeys(everyKey);
  if (!names.map((name) => putText(name, null)).every(Boolean)) throw new Error("The storage of this browser is closed.");
  // Whoever saves the same there once more finds it here again.
  for (const name of [savedThere, workThere]) fromClassic(name, []).taken();
  return async () => {
    await writeKeys(everyKey.flatMap((key, index) => (values[index] === undefined ? [] : [[key, values[index]] as const])));
    names.forEach((name, index) => putText(name, texts[index]));
    fromClassic(savedThere, listIn(CLASSIC_SAVED), entryText).taken();
    const work = classicWork();
    if (work) fromClassic(workThere, [schemaText(work.schema)], String).taken();
  };
}

/** Whether this schema came from the classic design and nobody has changed it here since. */
export function isCopy(schema: SchemaSpec): boolean {
  const { first, news } = fromClassic(workThere, [schemaText(schema)], String);
  return !first && news.length === 0;
}
