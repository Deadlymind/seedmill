"use client";

import { useMemo, useState } from "react";
import type { CompiledTable } from "@/lib/seedmill/compile";
import type { Value } from "@/lib/seedmill/types";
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
export function PreviewTable({ table }: { table: CompiledTable }) {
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
  const rows: { index: number; values: Value[] }[] = [];
  for (let index = first; index < last; index++) rows.push({ index, values: reader.row(index) });

  if (table.columns.length === 0) return <p className="p-8 text-center text-sm text-muted-foreground">Add a field to see a preview.</p>;

  return (
    <div
      role="table"
      aria-label={`Preview of ${table.name}`}
      aria-rowcount={rowCount + 1}
      aria-colcount={table.columns.length + 1}
      tabIndex={0}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="no-ligatures overflow-auto rounded-b-xl font-mono text-[12.5px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      style={{ maxHeight: VIEW_HEIGHT }}
    >
      <div className="relative" style={{ width: totalWidth, minWidth: "100%", height: HEADER_HEIGHT + rowCount * ROW_HEIGHT }}>
        <div role="row" aria-rowindex={1} className="sticky top-0 z-20 flex border-b bg-muted font-sans text-xs font-medium text-muted-foreground" style={{ height: HEADER_HEIGHT, width: totalWidth, minWidth: "100%" }}>
          <div role="columnheader" className="sticky left-0 z-10 flex shrink-0 items-center justify-end border-r bg-muted px-3" style={{ width: INDEX_WIDTH }}>
            #
          </div>
          {table.columns.map((column, i) => (
            <div key={i} role="columnheader" className="flex shrink-0 items-center gap-2 border-r px-3 last:border-r-0" style={{ width: widths[i] }} data-user-content="" title={column.name}>
              <span translate="no" className="truncate font-mono text-foreground">{column.name}</span>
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
            <div role="rowheader" className="tabular sticky left-0 z-10 flex shrink-0 items-center justify-end border-r bg-card px-3 text-muted-foreground" style={{ width: INDEX_WIDTH }}>
              {index + 1}
            </div>
            {values.map((value, i) => (
              <div
                key={i}
                role="cell" data-user-content={value === null ? undefined : ""}
                className={cn("flex shrink-0 items-center border-r border-border/60 px-3 last:border-r-0", typeof value === "number" && "tabular justify-end")}
                style={{ width: widths[i] }}
                title={typeof value === "string" && value.length > 24 ? value : undefined}
              >
                {value === null ? (
                  <span className="text-muted-foreground/70 italic">blank</span>
                ) : (
                  <span className={cn("truncate", typeof value === "boolean" && (value ? "text-brand" : "text-muted-foreground"))}>{display(value)}</span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
