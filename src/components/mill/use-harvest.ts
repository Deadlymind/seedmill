"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { plural, t } from "@/i18n";
import { copy, toast } from "@/kit";
import { formatBytes, formatCount } from "@/lib/format";
import type { CompiledSchema, CompiledTable } from "@/lib/seedmill/compile";
import type { SizeEstimate } from "@/lib/seedmill/formats";
import { COPY_ROWS, type ExportOptions, fileExtension, type Format, type FormatId, formatOf } from "@/lib/seedmill/formats/options";
import type { SchemaSpec } from "@/lib/seedmill/types";
import { run } from "./mill";
import { canStreamToDisk, type ExportState, harvest, useExport } from "./use-export";

type Formats = typeof import("@/lib/seedmill/formats");
let loaded: Formats | null = null;

/** The writers for all formats. They come along after the page stands. */
export function useFormats(): Formats | null {
  const [formats, setFormats] = useState(loaded);
  useEffect(() => {
    if (loaded) return;
    let active = true;
    void import("@/lib/seedmill/formats").then((all) => {
      loaded = all;
      if (active) setFormats(all);
    });
    return () => {
      active = false;
    };
  }, []);
  return formats;
}

/** A file that goes to another app has to fit into the storage of the browser twice. */
const SEND_BYTES = 60_000_000;

const clean = (name: string): string => name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "");
/** The name of a file with these tables. */
export const fileOf = (tables: readonly { name: string }[], options: ExportOptions): string => `${tables.length > 1 ? "seedmill-export" : clean(tables[0]?.name ?? "") || "seedmill"}.${fileExtension(options, tables.length)}`;

export interface HarvestPlan {
  format: Format;
  tables: readonly CompiledTable[];
  rows: number;
  name: string;
  /** Null until it is known. */
  size: SizeEstimate | null;
  /** How large the file gets in other formats, with the same settings. */
  measure: (formats: readonly FormatId[], signal: AbortSignal) => Promise<Record<string, SizeEstimate>>;
  /** The size belongs to what stood here a moment ago. */
  stale: boolean;
  /** How many problems stand in the way. */
  problems: number;
  state: ExportState;
  /** Why something cannot be done now. Null when it can. */
  noCopy: string | null;
  noSend: string | null;
  download: () => void;
  copyAll: () => void;
  make: () => Promise<File[]>;
  cancel: () => void;
}

/** What comes out of the garden: which rows, in which format, how large, and the ways out of here. */
export function useHarvest(schema: SchemaSpec, grown: CompiledSchema, index: number, options: ExportOptions, toDisk: boolean): HarvestPlan {
  // They have to be there before somebody presses "Copy": the clipboard does not wait for them.
  useFormats();
  const { state, start, cancel } = useExport();
  const tables = useMemo(() => (options.allTables && grown.tables.length > 1 ? grown.tables : [grown.tables[index]]), [grown, index, options.allTables]);
  const rows = tables.reduce((sum, table) => sum + table.rows, 0);
  const problems = grown.tables.reduce((sum, table) => sum + table.errors.length + table.tableErrors.length, 0);
  const format = formatOf(options.format);
  const name = fileOf(tables, options);

  /** Stands for all that decides what is in the file. */
  const crop = useMemo(() => ({ tables, options }), [tables, options]);
  const [size, setSize] = useState<{ of: object; size: SizeEstimate } | null>(null);
  // To pack a sample takes longer than a blink, so the worker does it.
  const measure = useCallback((formats: readonly FormatId[], signal: AbortSignal) => run({ job: "sizes", schema, activeTable: index, options, formats }, { signal }), [schema, index, options]);
  useEffect(() => {
    if (problems) return;
    const control = new AbortController();
    // Not after every letter that somebody types.
    const wait = setTimeout(() => {
      measure([options.format], control.signal).then(
        (all) => setSize({ of: crop, size: all[options.format] }),
        // Without a size the bar still says how many rows there will be.
        () => undefined,
      );
    }, 160);
    return () => {
      clearTimeout(wait);
      control.abort();
    };
  }, [measure, options.format, crop, problems]);

  // The news about a finished file is about that file. It goes when something else would come out.
  const [made, setMade] = useState<object | null>(null);
  const shown: ExportState = state.status === "running" || made === crop ? state : { status: "idle" };

  const job = useMemo(() => ({ job: "export", schema, activeTable: index, options }) as const, [schema, index, options]);
  const download = useCallback(() => {
    if (problems) return;
    setMade(crop);
    const next = options.format === "json" ? ["jsonlens"] : options.format === "csv" ? ["cleansheet", "chartsnap", "dataportal"] : undefined;
    void start({ job, totalRows: rows, name, toDisk: toDisk && canStreamToDisk(), next });
  }, [problems, crop, options.format, start, job, rows, name, toDisk]);

  const noCopy = problems
    ? t("Something in the schema needs a look first.")
    : format.binary || crop.tables.length > 1 && fileExtension(options, crop.tables.length) === "zip"
      ? t("This file is no text, so it cannot be copied.")
      : rows > COPY_ROWS
        ? t("Copy works up to {limit} rows", { limit: formatCount(COPY_ROWS) })
        : null;
  const copyAll = useCallback(() => {
    if (noCopy) {
      toast.error(noCopy, problems ? undefined : { description: t("Download the file instead.") });
      return;
    }
    void (async () => {
      const { renderText } = loaded ?? (await import("@/lib/seedmill/formats"));
      await copy(renderText([...crop.tables], crop.options), plural(rows, "Copied {number} row as {format}", "Copied {number} rows as {format}", { number: formatCount(rows), format: format.label }));
    })().catch(() => toast.error(t("The file could not be made.")));
  }, [noCopy, problems, crop, rows, format.label]);

  const large = size !== null && size.size.bytes > SEND_BYTES;
  return {
    format,
    tables,
    rows,
    name,
    size: size && size.size,
    measure,
    stale: size?.of !== crop,
    problems,
    state: shown,
    noCopy,
    noSend: problems ? t("Something in the schema needs a look first.") : large ? t("This file is over {size}, which is too large to hand over. Download it and open it there.", { size: formatBytes(SEND_BYTES) }) : null,
    download,
    copyAll,
    make: async () => [await harvest(job, name)],
    cancel,
  };
}
