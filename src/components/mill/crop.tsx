"use client";
import { CircleAlert, GripVertical, Plus } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plant } from "@/components/plants/plant";
import { PLANTS } from "@/components/plants/shapes";
import { t } from "@/i18n";
import { formatCount, isolate } from "@/lib/format";
import { cellText } from "@/lib/garden";
import { useMedia } from "@/lib/hooks";
import { type CompiledTable, MAX_FIELDS } from "@/lib/seedmill/compile";
import { getFieldType } from "@/lib/seedmill/fields";
import type { TableSpec, Value } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";
import { SmallSpread, spreadWords, useSpread } from "./spread";

/** A place in the table. The heads of the columns are row -1. */
export interface Cell {
  row: number;
  column: number;
}

const ROW = 34;
/** The packets in the sky, and below them how their values are spread. */
const HEAD = 162;
/** In a low window, such as a phone on its side, only the packets stand there. */
const LOW_HEAD = 96;
const ADD = 176;
/** Rows and columns that are drawn beyond the edges. */
const BEYOND = 5;
/** Browsers cannot scroll through boxes of any height. A table with more rows than this is shown in parts. */
const PART = 400_000;
/** The size of the window until it has been measured, and on the server. */
const FIRST_VIEW = { width: 1400, height: 640 };

/** How wide a column has to be for its first values, in steps, so that a new seed does not make the table jump. */
function widthOf(table: CompiledTable, index: number): number {
  const column = table.columns[index];
  const rows = Math.min(24, table.rows);
  let longest = 0;
  for (let row = 0; row < rows; row++) longest = Math.max(longest, cellText(table.cell(row, index), column.fixed ? column.decimals : undefined).length);
  const need = Math.max(longest * 7.7 + 30, Math.min(26, column.name.length) * 8.4 + 86);
  return Math.min(340, Math.max(156, Math.ceil(need / 28) * 28));
}

const oneLine = (text: string): string => text.replace(/\r?\n/g, " ↵ ");

type Props = {
  spec: TableSpec;
  table: CompiledTable;
  /** The field whose packet is turned round. */
  selected: string | null;
  cell: Cell | null;
  onCell: (cell: Cell) => void;
  /** Somebody wants to see the back of a packet. */
  onField: (field: string) => void;
  onMove: (field: string, to: number) => void;
  onAdd: () => void;
};

type Drag = { field: string; from: number; gap: number; shift: number };

/**
 * The table as a cut through a garden bed: a packet stands in the soil at the head of every column, and the rows run
 * below. Only what is in sight exists on the page. That works for ten million rows, because any row can be grown
 * without the ones before it.
 */
export function Crop({ spec, table, selected, cell, onCell, onField, onMove, onAdd }: Props) {
  useLocale();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const low = useMedia("(max-height: 520px)");
  const head = low ? LOW_HEAD : HEAD;
  const [view, setView] = useState({ ...FIRST_VIEW, top: 0, left: 0 });
  const [origin, setOrigin] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [told, setTold] = useState("");

  const fields = spec.fields;
  const columns = table.columns.length;
  const widths = useMemo(() => table.columns.map((_, index) => widthOf(table, index)), [table]);
  const numberWidth = Math.max(62, String(table.rows).length * 10 + 26);
  // Where each column begins.
  const starts = useMemo(() => {
    const out = [numberWidth];
    for (const width of widths) out.push(out[out.length - 1] + width);
    return out;
  }, [widths, numberWidth]);
  const total = starts[columns] + ADD;
  const base = Math.min(origin, Math.max(0, table.rows - 1));
  const rows = Math.min(PART, table.rows - base);

  const measure = useCallback(() => {
    const element = box.current;
    if (element) setView({ width: element.clientWidth, height: element.clientHeight, top: element.scrollTop, left: element.scrollLeft });
  }, []);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  const first = Math.max(0, Math.min(rows - 1, Math.floor(view.top / ROW) - BEYOND));
  const last = Math.min(rows, Math.ceil((view.top + view.height - head) / ROW) + BEYOND);
  let firstColumn = 0;
  while (firstColumn < columns - 1 && starts[firstColumn + 1] < view.left) firstColumn++;
  let lastColumn = firstColumn;
  while (lastColumn < columns && starts[lastColumn] < view.left + view.width) lastColumn++;
  firstColumn = Math.max(0, firstColumn - 1);
  lastColumn = Math.min(columns, lastColumn + 1);
  // The one that is being carried stays, wherever the table has been moved to.
  const shown = useMemo(() => {
    const out: number[] = [];
    for (let column = 0; column < columns; column++) if ((column >= firstColumn && column < lastColumn) || column === drag?.from) out.push(column);
    return out;
  }, [columns, firstColumn, lastColumn, drag?.from]);

  const reader = useMemo(() => table.createReader(), [table]);
  const lines = useMemo(() => {
    const out: { row: number; values: Value[]; weeds: Map<number, string> }[] = [];
    for (let line = Math.max(0, first); line < last; line++) {
      const row = base + line;
      out.push({ row, values: reader.row(row), weeds: new Map(table.planted?.inRow(row).map((weed) => [weed.column, weed.kind])) });
    }
    return out;
  }, [base, first, last, reader, table]);

  /** Moves the table until a cell is in sight. */
  const reveal = useCallback(
    ({ row, column }: Cell) => {
      const element = box.current;
      if (!element) return;
      let from = base;
      if (row >= 0 && (row < base || row >= base + rows)) {
        from = Math.max(0, Math.min(table.rows - PART, row - PART / 2));
        setOrigin(from);
      }
      if (row >= 0) {
        const top = (row - from) * ROW;
        const room = element.clientHeight - head;
        const jump = from !== base;
        if (jump || top < element.scrollTop) element.scrollTop = Math.max(0, jump ? top - room / 2 : top);
        else if (top + ROW > element.scrollTop + room) element.scrollTop = top + ROW - room;
      }
      const left = starts[column] - numberWidth;
      if (left < element.scrollLeft) element.scrollLeft = left;
      else if (starts[column + 1] > element.scrollLeft + element.clientWidth) element.scrollLeft = Math.min(left, starts[column + 1] - element.clientWidth);
      measure();
    },
    [base, rows, table.rows, starts, numberWidth, head, measure],
  );

  // Another cell was chosen, here or from a list elsewhere: show it.
  const place = cell ? `${cell.row} ${cell.column}` : "";
  const latest = useRef(reveal);
  useLayoutEffect(() => {
    latest.current = reveal;
  });
  useEffect(() => {
    const [row, column] = place.split(" ").map(Number);
    if (place) latest.current({ row, column });
  }, [place]);
  // The packet of a field that was just added or found is shown too.
  const at = selected ? fields.findIndex((field) => field.id === selected) : -1;
  useEffect(() => {
    if (at >= 0) latest.current({ row: -1, column: at });
  }, [selected, at]);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.altKey || !columns) return;
    const page = Math.max(1, Math.floor((view.height - head) / ROW) - 1);
    const from = cell ?? { row: base + Math.floor(view.top / ROW), column: 0 };
    const far = event.ctrlKey || event.metaKey;
    const steps: Record<string, [row: number, column: number]> = {
      ArrowDown: [from.row + 1, from.column],
      ArrowUp: [from.row - 1, from.column],
      ArrowRight: [from.row, from.column + 1],
      ArrowLeft: [from.row, from.column - 1],
      PageDown: [from.row + page, from.column],
      PageUp: [Math.max(0, from.row - page), from.column],
      Home: [far ? 0 : from.row, 0],
      End: [far ? table.rows - 1 : from.row, columns - 1],
    };
    if (event.key === "Enter" && from.row < 0) {
      event.preventDefault();
      onField(fields[from.column].id);
      return;
    }
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    // The first arrow only shows where you are.
    onCell(cell || far || !event.key.startsWith("Arrow") ? { row: Math.min(table.rows - 1, Math.max(-1, step[0])), column: Math.min(columns - 1, Math.max(0, step[1])) } : from);
  };

  const again = useRef<string | null>(null);
  useEffect(() => {
    // After a move the grip stands in another place, and the browser has let go of it.
    if (!again.current) return;
    document.getElementById(`${id}-grip-${again.current}`)?.focus();
    again.current = null;
  }, [fields, id]);
  const nameOf = (index: number): string => isolate(fields[index]?.name.trim() || t("field {index}", { index: formatCount(index + 1) }));
  const move = (field: string, from: number, to: number) => {
    if (to < 0 || to >= fields.length || to === from) return;
    again.current = field;
    onMove(field, to);
    setTold(t("{name} moved to position {index} of {count}.", { name: nameOf(from), index: formatCount(to + 1), count: formatCount(fields.length) }));
  };
  const grab = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    const element = box.current;
    if (event.button !== 0 || !element || fields.length < 2) return;
    const grip = event.currentTarget;
    const field = fields[from].id;
    const begin = event.clientX + element.scrollLeft;
    let x = event.clientX;
    let gap = from;
    let moved = false;
    let frame = 0;
    grip.setPointerCapture(event.pointerId);
    const follow = () => {
      const place_ = x - element.getBoundingClientRect().left + element.scrollLeft;
      gap = 0;
      while (gap < columns && (starts[gap] + starts[gap + 1]) / 2 < place_) gap++;
      moved ||= Math.abs(x + element.scrollLeft - begin) > 4;
      if (moved) setDrag({ field, from, gap, shift: x + element.scrollLeft - begin });
    };
    const drive = () => {
      const { left, right } = element.getBoundingClientRect();
      const speed = x < left + 90 ? -14 : x > right - 50 ? 14 : 0;
      if (speed && moved) {
        element.scrollLeft += speed;
        follow();
      }
      frame = requestAnimationFrame(drive);
    };
    const go = (next: globalThis.PointerEvent) => {
      x = next.clientX;
      follow();
    };
    const end = (next: globalThis.Event) => {
      cancelAnimationFrame(frame);
      grip.removeEventListener("pointermove", go);
      for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) grip.removeEventListener(kind, end);
      setDrag(null);
      if (next.type === "pointerup" && moved) move(field, from, gap > from ? gap - 1 : gap);
    };
    grip.addEventListener("pointermove", go);
    for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) grip.addEventListener(kind, end);
    frame = requestAnimationFrame(drive);
  };

  const active = cell && cell.column < columns && cell.row < table.rows ? cell : null;
  return (
    <>
      <div
        ref={box}
        className="crop"
        role="grid"
        dir="ltr"
        tabIndex={0}
        data-low={low ? "" : undefined}
        aria-label={t("Rows of {name}", { name: isolate(table.name.trim() || t("unnamed")) })}
        aria-rowcount={table.rows + 1}
        aria-colcount={columns + 1}
        aria-activedescendant={active ? `${id}-${active.row}-${active.column}` : undefined}
        onScroll={measure}
        onKeyDown={onKey}
        onClick={(event) => {
          const found = (event.target as Element).closest<HTMLElement>("[data-row]");
          if (found) onCell({ row: Number(found.dataset.row), column: Number(found.dataset.column) });
        }}
      >
        <div className="crop-ground" role="presentation" style={{ width: total, height: head + rows * ROW }}>
          <div className="crop-heads" role="row" aria-rowindex={1} style={{ width: total, height: head }}>
            <div className="crop-corner" role="columnheader" aria-colindex={1} style={{ width: numberWidth }}>
              <span className="unseen">Row</span>
            </div>
            {shown.map((column) => {
              const field = fields[column];
              if (!field) return null;
              return (
                <div
                  key={field.id}
                  id={`${id}--1-${column}`}
                  className="crop-head"
                  role="columnheader"
                  aria-colindex={column + 2}
                  data-active={active?.row === -1 && active.column === column ? "" : undefined}
                  data-selected={selected === field.id ? "" : undefined}
                  data-carried={drag?.field === field.id ? "" : undefined}
                  style={{ left: starts[column], width: widths[column], translate: drag?.field === field.id ? `${drag.shift}px 0` : undefined }}
                >
                  <Head table={table} column={column} type={field.type} name={field.name} problem={table.errors.some((error) => error.fieldId === field.id)} open={selected === field.id} onOpen={() => onField(field.id)} />
                  {fields.length > 1 ? (
                    <button
                      type="button"
                      id={`${id}-grip-${field.id}`}
                      className="crop-grip"
                      aria-label={t("Reorder {name}", { name: nameOf(column) })}
                      title={t("Drag to move the column, or press the left or right arrow key.")}
                      onPointerDown={(event) => grab(event, column)}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                        event.preventDefault();
                        event.stopPropagation();
                        move(field.id, column, column + (event.key === "ArrowLeft" ? -1 : 1));
                      }}
                    >
                      <GripVertical size={18} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
            {fields.length < MAX_FIELDS ? (
              <div className="crop-add" role="columnheader" style={{ left: starts[columns], width: ADD }}>
                <button type="button" onClick={onAdd}>
                  <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
                  <span>Add a field</span>
                </button>
              </div>
            ) : null}
          </div>
          {lines.map(({ row, values, weeds }) => (
            <div key={row} className="crop-row" role="row" aria-rowindex={row + 2} data-weed={weeds.get(-1)} style={{ top: head + (row - base) * ROW, width: total }}>
              <div className="crop-count" role="rowheader" aria-colindex={1} style={{ width: numberWidth }}>
                {formatCount(row + 1)}
              </div>
              {shown.map((column) => {
                const value = values[column];
                const meta = table.columns[column];
                if (!meta) return null;
                const text = cellText(value, meta.fixed ? meta.decimals : undefined);
                return (
                  <div
                    key={column}
                    id={`${id}-${row}-${column}`}
                    className="crop-cell"
                    role="gridcell"
                    aria-colindex={column + 2}
                    aria-selected={active?.row === row && active.column === column}
                    data-row={row}
                    data-column={column}
                    data-user-content={value === null ? undefined : ""}
                    data-number={typeof value === "number" ? "" : undefined}
                    data-blank={value === null ? "" : undefined}
                    data-weed={weeds.get(column)}
                    data-turned={selected === fields[column]?.id ? "" : undefined}
                    style={{ left: starts[column], width: widths[column] }}
                  >
                    {value === null ? (
                      t("blank")
                    ) : text.trim() ? (
                      <>
                        {/^#[0-9a-f]{6}$/i.test(text) ? <i style={{ background: text }} /> : null}
                        <span dir="auto">{oneLine(text)}</span>
                      </>
                    ) : (
                      <em>{t("(empty)")}</em>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {drag ? <div className="crop-gap" style={{ left: starts[drag.gap], height: head + rows * ROW }} /> : null}
        </div>
      </div>
      {table.rows ? null : <p className="crop-none">This table has no rows. Its file will only hold the names of the columns.</p>}
      <p className="unseen" role="status">
        {told}
      </p>
    </>
  );
}

type HeadProps = { table: CompiledTable; column: number; type: string; name: string; problem: boolean; open: boolean; onOpen: () => void };

/** The front of a packet at the head of its column, and in the soil below it the spread of what grew. */
function Head({ table, column, type, name, problem, open, onOpen }: HeadProps) {
  useLocale();
  const stats = useSpread(table, column);
  const known = getFieldType(type);
  return (
    <button type="button" className="crop-packet" aria-pressed={open} onClick={onOpen}>
      <span className="packet-face">
        <span className="crop-picture" data-ground={PLANTS[type]?.ground ?? "mint"}>
          <Plant type={type} />
        </span>
        <span className="crop-words">
          <span className="crop-name" data-user-content="">
            {name.trim() || "…"}
          </span>
          <span className="crop-type">{known ? known.label : type}</span>
        </span>
      </span>
      {problem ? (
        <span className="crop-problem">
          <CircleAlert size={18} aria-hidden="true" />
          <span>Needs a look</span>
        </span>
      ) : (
        <span className="crop-spread">
          <SmallSpread stats={stats} />
          <span translate="no">{spreadWords(stats)}</span>
        </span>
      )}
    </button>
  );
}
