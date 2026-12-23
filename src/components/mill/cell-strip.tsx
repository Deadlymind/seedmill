"use client";
import { CornerDownRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { formatCount, isolate } from "@/lib/format";
import { cellText } from "@/lib/garden";
import { hintOf } from "@/lib/hints";
import type { CompiledTable, Weed } from "@/lib/seedmill/compile";
import { relationsOf } from "@/lib/seedmill/relations";
import type { TableSpec, Value } from "@/lib/seedmill/types";
import type { WeedKind } from "@/lib/seedmill/weeds";
import { useLocale } from "@/use-locale";
import type { Cell } from "./crop";
import { NumberField } from "./number-field";

/** The kinds of errors on purpose, in the words of somebody who finds them. */
export const WEED_NAMES: Record<WeedKind, string> = { missing: "Missing value", doubled: "Doubled row", misspelt: "Misspelt text", range: "Value out of range", broken: "Broken key" };

/** Finds the row in which a column holds a value. It looks a few milliseconds at a time, so the page can answer. */
function findRow(table: CompiledTable, column: number, value: Value, done: (row: number) => void): () => void {
  const reader = table.createReader();
  let row = 0;
  let frame = 0;
  const look = () => {
    const until = performance.now() + 10;
    while (performance.now() < until) {
      for (let k = 0; k < 500 && row < table.rows; k++, row++) {
        if (reader.cell(row, column) !== value) continue;
        done(row);
        return;
      }
      if (row >= table.rows) {
        done(-1);
        return;
      }
    }
    frame = requestAnimationFrame(look);
  };
  frame = requestAnimationFrame(look);
  return () => cancelAnimationFrame(frame);
}

type Props = {
  spec: TableSpec;
  tables: readonly CompiledTable[];
  index: number;
  cell: Cell | null;
  onCell: (cell: Cell) => void;
  /** Leads to a cell of another table. */
  onFollow: (table: number, cell: Cell) => void;
};

/** What stands in the chosen cell, all of it, and what it means. */
export function CellStrip({ spec, tables, index, cell, onCell, onFollow }: Props) {
  useLocale();
  const table = tables[index];
  const at = cell && cell.row >= 0 && cell.row < table.rows && cell.column < table.columns.length ? cell : null;
  const column = at ? table.columns[at.column] : null;
  const field = at ? spec.fields[at.column] : null;
  const value = at ? table.cell(at.row, at.column) : null;
  const text = column ? cellText(value, column.fixed ? column.decimals : undefined) : "";
  const hint = field ? hintOf(field)(value) : undefined;
  const weeds = at ? (table.planted?.inRow(at.row).filter((weed) => weed.column === at.column || weed.column === -1) ?? []) : [];
  const link = useMemo(() => (at ? relationsOf(tables).find((one) => one.child === index && one.key === at.column) : undefined), [at, tables, index]);

  const [search, setSearch] = useState<{ parent: number; column: number; value: Value } | null>(null);
  useEffect(() => {
    if (!search) return;
    return findRow(tables[search.parent], search.column, search.value, (row) => {
      setSearch(null);
      if (row < 0) toast(t("{value} leads to no row of {name}.", { value: isolate(String(search.value)), name: isolate(tables[search.parent].name) }));
      else onFollow(search.parent, { row, column: search.column });
    });
  }, [search, tables, onFollow]);

  return (
    <div className="strip" role="group" aria-label="Chosen cell">
      <label className="strip-row">
        <span>Row</span>
        <NumberField empty whole min={1} max={Math.max(1, table.rows)} value={at ? at.row + 1 : null} placeholder="1" onValue={(row) => row !== null && table.rows > 0 && onCell({ row: row - 1, column: cell?.column ?? 0 })} />
        <span translate="no">{t("of {total}", { total: formatCount(table.rows) })}</span>
      </label>
      {at && column ? (
        <div className="strip-cell">
          <p className="strip-value">
            <strong data-user-content="">{column.name}</strong>{" "}
            {value === null ? (
              <em>{t("blank")}</em>
            ) : text.trim() ? (
              <span data-user-content="" dir="auto">
                {text}
              </span>
            ) : (
              <em>{t("(empty)")}</em>
            )}
          </p>
          {hint ? (
            <p className="strip-hint" translate="no">
              {hint}
            </p>
          ) : null}
          {weeds.map((weed) => (
            <p key={weed.kind} className="strip-weed">
              <strong>{WEED_NAMES[weed.kind]}</strong> <span translate="no">{weedWords(weed, column.fixed ? column.decimals : undefined)}</span>
            </p>
          ))}
          {link && value !== null ? (
            <button type="button" className="btn small" disabled={search !== null} onClick={() => setSearch({ parent: link.parent, column: link.column, value })}>
              <CornerDownRight size={17} aria-hidden="true" />
              <span translate="no">{t("Go to its row in {name}", { name: isolate(tables[link.parent].name) })}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <p className="strip-none">Choose a cell to see all of it.</p>
      )}
    </div>
  );
}

/** What a weed changed. */
export function weedWords(weed: Weed, decimals?: number): string {
  if (weed.kind === "doubled") return t("The same as row {row}.", { row: formatCount((weed.of ?? 0) + 1) });
  if (weed.kind === "broken") return t("Here stood {value}, which leads to a row.", { value: isolate(cellText(weed.before, decimals)) });
  return t("Here stood {value}.", { value: isolate(cellText(weed.before, decimals)) });
}
