"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Info, X } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";

// Row 0 is the column header. Body rows use the same one-based numbers as the preview.
interface Position {
  row: number;
  column: number;
}

export interface SampleInfo {
  column: string;
  label?: string;
  value?: string;
  description?: string;
}

/** Keep a single tab stop even in a large virtual table. Only coordinates are
 * retained, so edits and language changes always show the current labels. */
export function useSampleSelection(columns: number, rows: number, first = 0, last = rows, firstVisible = 0) {
  const id = useId();
  const [position, setPosition] = useState<Position | null>(null);
  const [open, setOpen] = useState(false);
  const mounted = position && position.column < columns &&
    (position.row === 0 || (position.row > first && position.row <= last));
  const current = mounted ? position : { row: 0, column: 0 };
  const selected = mounted && open ? position : null;
  const cellId = (row: number, column: number) => `${id}-${row}-${column}`;

  function close() {
    document.getElementById(cellId(current.row, current.column))?.focus({ preventScroll: true });
    setOpen(false);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = () => getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    switch (event.key) {
      case "ArrowUp": row--; break;
      case "ArrowDown": row = row === 0 ? firstVisible + 1 : row + 1; break;
      case "ArrowLeft": column -= step(); break;
      case "ArrowRight": column += step(); break;
      case "Home": column = 0; break;
      case "End": column = columns - 1; break;
      case "Escape": close(); return;
      default: return;
    }
    event.preventDefault();
    const target = document.getElementById(cellId(row, column));
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function cell(row: number, column: number) {
    const select = () => {
      setPosition((last) => last?.row === row && last.column === column ? last : { row, column });
      setOpen(true);
    };
    return {
      id: cellId(row, column),
      type: "button" as const,
      tabIndex: current.row === row && current.column === column ? 0 : -1,
      "aria-controls": id,
      "aria-expanded": selected?.row === row && selected.column === column,
      onFocus: select,
      onClick: select,
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => navigate(event, row, column),
    };
  }

  return { id, selected, cell, close };
}

export const sampleButton = "flex min-w-0 w-full items-center text-start select-text hover:bg-brand-soft/60 aria-expanded:bg-brand-soft aria-expanded:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

export function SampleDetails({ selection, info }: { selection: ReturnType<typeof useSampleSelection>; info?: SampleInfo }) {
  const lang = useLocale();
  const { id, selected, close } = selection;
  return (
    <div translate="no" className="flex min-h-11 items-center gap-2 border-t bg-muted/30 px-3 py-1.5 text-sm">
      <Info aria-hidden="true" className="size-4 shrink-0 text-brand" />
      <div id={id} role="status" aria-live="polite" aria-atomic="true" className="min-w-0 flex-1 wrap-anywhere">
        {selected && info ? (
          <>
            <div className="text-xs text-muted-foreground">
              {selected.row > 0 && <>{t("Row {number}", { number: selected.row.toLocaleString(lang) })} · </>}
              <bdi>{info.column.trim() ? info.column : t("Column")}</bdi>
              {info.label && info.label !== info.column && <> · <bdi>{info.label}</bdi></>}
            </div>
            {info.value !== undefined && <bdi className="whitespace-pre-wrap">{info.value}</bdi>}
            {info.description && info.description !== info.value && <> · <bdi className="font-medium">{info.description}</bdi></>}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">{t("Tap a cell for details or use the arrow keys.")}</span>
        )}
      </div>
      {selected && (
        <button
          type="button"
          className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onClick={close}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
          aria-label={t("Close")}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}
