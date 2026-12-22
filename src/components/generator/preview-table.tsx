"use client";

import { SampleDetails, sampleButton, useSampleSelection, type SampleInfo } from "@/components/sample-details";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { formatCount, isolate } from "./format";
import { useMemo, useState } from "react";
import type { CompiledTable } from "@/lib/seedmill/compile";
import { previewLabels } from "./preview-labels";
import type { FieldSpec, Value } from "@/lib/seedmill/types";
import { cn } from "@/lib/utils";

/** The preview shows at most this many rows. They are the same rows the export starts with. */
export const PREVIEW_ROWS = 10_000;

const ROW_HEIGHT = 32;
const HEADER_HEIGHT = 36;
const VIEW_HEIGHT = 420;
const OVERSCAN = 6;
const INDEX_WIDTH = 64;

function columnWidth(kind: string, name: string): number {
  const byName = name.length * 8.2 + 36;
  const byKind = kind === "uuid" ? 310 : kind === "text" ? 380 : kind === "datetime" || kind === "datetimetz" ? 200 : kind === "integer" || kind === "bigint" || kind === "boolean" ? 96 : kind === "number" ? 120 : 190;
  return Math.round(Math.max(byName, byKind));
}

function display(value: Value): string {
  if (typeof value === "string") return value.replace(/\r?\n/g, " ↵ ");
  return String(value);
}

/**
 * A virtualised grid. Only the rows in view exist in the page, and each is generated when it
 * scrolls into view; that is possible because any row can be produced without the rows before it.
 */
export function PreviewTable({ table, fields }: { table: CompiledTable; fields: FieldSpec[] }) {
  const lang = useLocale();
  const labels = useMemo(() => previewLabels(fields, lang), [fields, lang]);
  const [scrollTop, setScrollTop] = useState(0);
  // A reader of its own, so scrolling never disturbs other users of the compiled table.
  const reader = useMemo(() => table.createReader(), [table]);
  const rowCount = Math.min(table.rows, PREVIEW_ROWS);
  const widths = useMemo(() => table.columns.map((c) => columnWidth(c.kind, c.name)), [table]);
  const totalWidth = INDEX_WIDTH + widths.reduce((sum, w) => sum + w, 0);

  const maxScroll = Math.max(0, rowCount * ROW_HEIGHT + HEADER_HEIGHT - VIEW_HEIGHT);
  const top = Math.min(scrollTop, maxScroll);
  const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(rowCount, Math.ceil((top + VIEW_HEIGHT) / ROW_HEIGHT) + OVERSCAN);
  // Moving focus or switching UI languages must not regenerate the visible rows.
  const rows = useMemo(() => {
    const visible: { index: number; values: Value[] }[] = [];
    for (let index = first; index < last; index++) visible.push({ index, values: reader.row(index) });
    return visible;
  }, [first, last, reader]);

  const selection = useSampleSelection(table.columns.length, rowCount, first, last, Math.floor(top / ROW_HEIGHT));
  const { selected } = selection;
  let info: SampleInfo | undefined;
  if (selected) {
    const { column, row } = selected;
    info = { column: table.columns[column].name, label: labels[column].label };
    if (row > 0) {
      const value = rows[row - first - 1].values[column];
      info.value = value === null ? t("blank") : String(value).trim() ? String(value) : t("(empty)");
      if (value !== null) info.description = labels[column].description?.(value);
    }
  }

  if (table.columns.length === 0) return <p className="p-8 text-center text-sm text-muted-foreground">Add a field to see a preview.</p>;

  return (
    <>
      <div
        role="table"
        aria-describedby={selection.id}
        dir="ltr"
        aria-label={t("Preview of {name}", { name: isolate(table.name) })}
        aria-rowcount={rowCount + 1}
        aria-colcount={table.columns.length + 1}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="no-ligatures overflow-auto font-mono text-[12.5px]"
        style={{ maxHeight: VIEW_HEIGHT }}
      >
        <div className="relative" style={{ width: totalWidth, minWidth: "100%", height: HEADER_HEIGHT + rowCount * ROW_HEIGHT }}>
          <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex border-b bg-muted font-sans text-xs font-medium text-muted-foreground" style={{ height: HEADER_HEIGHT, width: totalWidth, minWidth: "100%" }}>
            <div role="columnheader" className="sticky left-0 z-10 flex shrink-0 items-center justify-end border-r bg-muted px-3" style={{ width: INDEX_WIDTH }}>
              #
            </div>
            {table.columns.map((column, i) => (
              <div key={i} role="columnheader" className="flex shrink-0 items-center border-r last:border-r-0" style={{ width: widths[i] }} data-user-content="" title={labels[i].title}>
                <button {...selection.cell(0, i)} className={cn(sampleButton, "h-full px-3")} style={{ scrollMarginLeft: INDEX_WIDTH }}>
                  <span translate="no" dir="auto" className="truncate font-mono text-foreground">{column.name.trim() ? column.name : t("Column")}</span>
                </button>
              </div>
            ))}
          </div>
          {rows.map(({ index, values }) => (
            <div
              key={index}
              role="row"
              aria-rowindex={index + 2}
              className={cn("absolute left-0 flex border-b border-border/60", index % 2 === 1 && "bg-muted/30")}
              style={{ top: HEADER_HEIGHT + index * ROW_HEIGHT, height: ROW_HEIGHT, width: totalWidth, minWidth: "100%" }}
            >
              <div role="rowheader" className="tabular sticky left-0 z-10 flex shrink-0 items-center justify-end border-r bg-card px-2 text-muted-foreground" style={{ width: INDEX_WIDTH }}>
                {formatCount(index + 1)}
              </div>
              {values.map((value, i) => (
                <div
                  key={i}
                  role="cell" data-user-content={value === null ? undefined : ""}
                  className="flex shrink-0 items-center border-r border-border/60 last:border-r-0"
                  style={{ width: widths[i] }}
                  title={labels[i].cell(value)}
                >
                  <button
                    {...selection.cell(index + 1, i)}
                    aria-label={typeof value === "string" && !value.trim() ? t("(empty)") : undefined}
                    className={cn(sampleButton, "h-full px-3", typeof value === "number" && "tabular justify-end")}
                    style={{ scrollMarginTop: HEADER_HEIGHT, scrollMarginLeft: INDEX_WIDTH }}
                  >
                    {value === null ? (
                      <span translate="no" className="text-muted-foreground/70 italic">{t("blank")}</span>
                    ) : (
                      <span dir="auto" className={cn("truncate", typeof value === "boolean" && (value ? "text-brand" : "text-muted-foreground"))}>{display(value)}</span>
                    )}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <SampleDetails selection={selection} info={info} />
    </>
  );
}
