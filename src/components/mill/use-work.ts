"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { toast, useClassicWork, useDraft, useHistory } from "@/kit";
import { diagnostic } from "@/lib/diagnostic";
import { isolate } from "@/lib/format";
import { classicWork, isCopy, workDraft, workThere } from "@/lib/kept";
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions } from "@/lib/seedmill/formats/options";
import { decodeSchema, normalizeSchema } from "@/lib/seedmill/schema";
import { GARDENS, type SchemaTemplate, templateOf } from "@/lib/seedmill/templates";
import type { SchemaSpec } from "@/lib/seedmill/types";
import { growGarden } from "@/lib/seedmill/weeds";
import { type KeptWork, packWork, readWork, schemaText } from "@/lib/work";

export type View = "table" | "relations" | "weeds" | "file";

/** What the generator opens with. Its ids are plain, so that the built page and the browser agree on them. */
export const FIRST: SchemaSpec = {
  version: 1,
  seed: "seedmill",
  locale: "en-US",
  tables: GARDENS[0].build().map((table, place) => ({ ...table, id: `t${place}`, fields: table.fields.map((field, index) => ({ ...field, id: `t${place}f${index}` })) })),
};

/** A ready garden with the seed and the locale that are set already. */
export const planted = (template: SchemaTemplate, now: SchemaSpec): SchemaSpec => ({ version: 1, seed: now.seed, locale: now.locale, tables: template.build() });

/** The schema, what is selected in it, and how it is kept. */
export function useWork() {
  const garden = useHistory<SchemaSpec>(FIRST);
  const { value: schema, set, reset, undo } = garden;
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [place, setPlace] = useState<{ table: string | null; field: string | null }>({ table: null, field: null });
  const [view, setView] = useState<View>("table");
  /** The schema that came from the classic design, as long as nobody has changed it. */
  const [copy, setCopy] = useState<SchemaSpec | null>(null);

  const grown = useMemo(() => growGarden(schema), [schema]);
  const index = Math.max(0, schema.tables.findIndex((table) => table.id === place.table));
  const table = schema.tables[index];
  const field = table.fields.find((one) => one.id === place.field) ?? null;

  /** What this device holds, and since when. The kit says "pending" only from the second second on. */
  const [written, setWritten] = useState<{ at: number | null; kept: KeptWork | null }>({ at: null, kept: null });
  // The example as it was is worth keeping only after something else was open here: then a reload must not bring that back.
  const [begun, setBegun] = useState(false);
  const example = schema === FIRST && options === DEFAULT_EXPORT_OPTIONS;
  if (!example && !begun) setBegun(true);
  const nothing = example && !begun;
  const kept = useMemo(() => (nothing ? null : packWork({ schema, activeTable: index, exportOptions: options })), [nothing, schema, index, options]);
  const restore = useCallback(
    (value: KeptWork) => {
      const work = readWork(value);
      if (!work) return;
      reset(work.schema);
      setOptions(work.exportOptions);
      setPlace({ table: work.schema.tables[work.activeTable]?.id ?? null, field: null });
      if (isCopy(work.schema)) setCopy(work.schema);
    },
    [reset],
  );
  const draft = useDraft<KeptWork>(workDraft, kept, restore);
  const { ready } = draft;
  if (written.at !== draft.savedAt) setWritten({ at: draft.savedAt, kept });
  const keeps = draft.refused ? "refused" : nothing ? "nothing" : written.kept === kept && !draft.pending ? "saved" : "saving";

  /** Selects a table and one of its fields. */
  const show = useCallback((tableId: string | null, fieldId: string | null = null) => setPlace({ table: tableId, field: fieldId }), []);

  /** Opens another schema in place of this one, and offers the way back. */
  const open = useCallback(
    (next: SchemaSpec, message: string) => {
      const before = place;
      set(next);
      setPlace({ table: null, field: null });
      const back = () => {
        undo();
        setPlace(before);
      };
      toast.success(message, schema === FIRST ? undefined : { duration: 20_000, action: { label: t("Undo"), onClick: back } });
    },
    [place, schema, set, undo],
  );

  // A share link or a ready garden in the address opens over the work of the last visit, which stays one step away.
  const latest = useRef(open);
  const linked = useRef(false);
  const arrived = useRef(false);
  const now = useRef(schema);
  useEffect(() => {
    latest.current = open;
    now.current = schema;
  });
  useEffect(() => {
    if (!ready) return;
    const visit = (): boolean => {
      const { hash, search, pathname } = window.location;
      const packed = /^#s=(.+)$/.exec(hash)?.[1];
      const query = new URLSearchParams(search);
      const wanted = query.get("template");
      if (!packed && wanted === null) return false;
      query.delete("template");
      window.history.replaceState(window.history.state, "", `${pathname}${query.size ? `?${query}` : ""}`);
      if (packed) {
        try {
          latest.current(decodeSchema(packed), t("Opened the schema from the link"));
          return true;
        } catch (error) {
          toast.error(diagnostic(error instanceof Error ? error.message : "The link could not be read."));
          return false;
        }
      }
      const template = templateOf(wanted ?? "");
      if (!template) {
        toast.error(t("There is no ready garden called “{name}”.", { name: isolate(wanted ?? "") }));
        return false;
      }
      latest.current(planted(template, now.current), t("Opened {name}", { name: isolate(t(template.name)) }));
      return true;
    };
    if (!arrived.current) {
      arrived.current = true;
      linked.current = visit();
    }
    const change = () => void visit();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [ready]);

  // What is open in the classic design comes along as long as nothing else is open here.
  // Whoever comes by a link wants to see what is behind the link.
  useClassicWork(workThere, {
    ready,
    empty: schema === FIRST || schema === copy,
    read: () => {
      const work = linked.current ? null : classicWork();
      return work && schemaText(work.schema);
    },
    open: (text) => {
      const next = normalizeSchema(JSON.parse(text));
      // The settings for files come along too, if nobody has chosen any here.
      const there = classicWork();
      if (there && schema === FIRST && options === DEFAULT_EXPORT_OPTIONS) setOptions(there.exportOptions);
      set(next);
      setPlace({ table: next.tables[there?.activeTable ?? 0]?.id ?? null, field: null });
      setCopy(next);
    },
  });

  return { schema, grown, index, table, field, view, options, keeps, garden, set, setOptions, show, setView, open, untouched: schema === FIRST } as const;
}

export type Bench = ReturnType<typeof useWork>;
