import { normalizeExportOptions, type ExportOptions } from "@/lib/seedmill/formats";
import { newId, normalizeSchema, portableSchema } from "@/lib/seedmill/schema";
import type { SchemaSpec } from "@/lib/seedmill/types";

/** Everything the generator page remembers between visits. All of it stays in this browser. */
export interface WorkState {
  schema: SchemaSpec;
  activeTable: number;
  exportOptions: ExportOptions;
}

export interface SavedSchema {
  id: string;
  name: string;
  savedAt: number;
  schema: unknown;
}

const WORK_KEY = "seedmill:work:v1";
const SAVED_KEY = "seedmill:saved:v1";

export function loadWork(): WorkState | null {
  try {
    const raw = localStorage.getItem(WORK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      schema: normalizeSchema(parsed.schema),
      activeTable: typeof parsed.activeTable === "number" ? parsed.activeTable : 0,
      exportOptions: normalizeExportOptions(parsed.exportOptions),
    };
  } catch {
    return null;
  }
}

export function saveWork(work: WorkState) {
  try {
    localStorage.setItem(WORK_KEY, JSON.stringify({ schema: portableSchema(work.schema), activeTable: work.activeTable, exportOptions: work.exportOptions }));
  } catch {
    // Storage can be full or switched off (private windows). The page works without it.
  }
}

export function listSaved(): SavedSchema[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SavedSchema => Boolean(item) && typeof item.id === "string" && typeof item.name === "string" && typeof item.savedAt === "number");
  } catch {
    return [];
  }
}

/** Returns false when the browser refused to store the list. */
export function writeSaved(list: SavedSchema[]): boolean {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function makeSaved(name: string, schema: SchemaSpec): SavedSchema {
  return { id: newId("s"), name, savedAt: Date.now(), schema: portableSchema(schema) };
}
