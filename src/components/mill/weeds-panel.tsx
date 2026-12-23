"use client";
import { Download, Sprout } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { plural, t } from "@/i18n";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { useLasting } from "@/lib/hooks";
import type { CompiledTable, Weed } from "@/lib/seedmill/compile";
import { changeField, changeTable } from "@/lib/seedmill/edit";
import { hasWeeds, MAX_DOSE, NO_WEEDS } from "@/lib/seedmill/schema";
import type { SchemaSpec, TableSpec, WeedDoses } from "@/lib/seedmill/types";
import { WEED_KINDS, type WeedCounts, type WeedKind, weedsFor, weedsOf } from "@/lib/seedmill/weeds";
import { useLocale } from "@/use-locale";
import { WEED_NAMES, weedWords } from "./cell-strip";
import type { Cell } from "./crop";
import { run } from "./mill";
import { Amount } from "./number-field";
import { useExport } from "./use-export";

/** Enough to find something in every column, few enough to read past. */
const LIGHT: WeedDoses = { missing: 3, doubled: 1, misspelt: 2, range: 1, broken: 1 };
/** Rows of the list. */
const LISTED = 200;

const ABOUT: Record<WeedKind, string> = {
  missing: "Values that are gone, in any column.",
  doubled: "Whole rows that come a second time.",
  misspelt: "Swapped letters, wrong capitals, stray spaces and broken accents.",
  range: "Wrong signs, slipped decimal points and dates such as 9999-12-31.",
  broken: "Foreign keys that lead to no row.",
};
/** Why a kind cannot grow in this table. */
const NOWHERE: Record<WeedKind, string> = {
  missing: "No column may grow weeds.",
  doubled: "",
  misspelt: "No column with text may grow weeds.",
  range: "No column with numbers or dates may grow weeds.",
  broken: "No foreign key may grow weeds.",
};

type Props = {
  schema: SchemaSpec;
  table: TableSpec;
  index: number;
  grown: CompiledTable;
  set: (next: SchemaSpec, label?: string) => void;
  onCell: (cell: Cell) => void;
};

/** Errors on purpose: how many of which kind, where they may grow, and the list of what was planted. */
export function WeedsPanel({ schema, table, index, grown, set, onCell }: Props) {
  useLocale();
  const doses = table.weeds ?? NO_WEEDS;
  const clean = grown.planted?.clean ?? grown;
  const able = useMemo(() => new Set(clean.columns.flatMap((column, place) => weedsFor(column, table.fields[place]?.clean))), [clean, table]);
  const weeded = hasWeeds(table.weeds);
  const anywhere = schema.tables.some((one) => hasWeeds(one.weeds));
  const counts = useCounts(schema, anywhere);
  const mine = counts?.counts[index];
  const first = useMemo(() => {
    const out: Weed[] = [];
    // A light dose in a large table: look no further than a visitor would.
    for (const weed of weedsOf(grown, 0, 50_000)) if (out.push(weed) >= LISTED) break;
    return out;
  }, [grown]);
  const total = mine ? WEED_KINDS.reduce((sum, kind) => sum + mine[kind], 0) : null;
  const { state, start, cancel } = useExport();
  const long = useLasting(state.status === "running");
  const everything = counts?.counts.reduce((sum, one) => sum + WEED_KINDS.reduce((all, kind) => all + one[kind], 0), 0) ?? 0;
  const dose = (next: Partial<WeedDoses>, label?: string) => set(changeTable(schema, table.id, (one) => ({ ...one, weeds: { ...doses, ...next } })), label);

  return (
    <section className="back" aria-label="Weeds">
      <div className="back-body">
        <h2>Weeds in this table</h2>
        <p>Errors on purpose, to see whether your import or your clean-up finds them. The same seed always plants the same weeds.</p>
        {weeded ? null : (
          <button type="button" className="btn" onClick={() => dose(LIGHT)}>
            <Sprout size={19} aria-hidden="true" />
            Plant a few
          </button>
        )}
        {WEED_KINDS.map((kind) => {
          const possible = kind === "doubled" || able.has(kind);
          return (
            <div key={kind} className="dose">
              <Amount label={DOSES[kind]} value={doses[kind]} max={MAX_DOSE} step={0.5} disabled={!possible && !doses[kind]} hint={possible ? ABOUT[kind] : NOWHERE[kind]} onValue={(value) => dose({ [kind]: Math.round(value * 10) / 10 }, `${table.id} ${kind}`)} />
              {weeded && mine && doses[kind] > 0 ? (
                <p className="dose-count numbers" translate="no" data-stale={counts?.of === schema ? undefined : ""}>
                  {plural(mine[kind], "{number} planted", "{number} planted", { number: formatCount(mine[kind]) })}
                </p>
              ) : null}
            </div>
          );
        })}
        {weeded ? (
          <button type="button" className="btn small" onClick={() => set(changeTable(schema, table.id, (one) => ({ ...one, weeds: undefined })))}>
            Pull them all out
          </button>
        ) : null}
        <fieldset className="weed-columns">
          <legend className="label">Where they may grow</legend>
          {table.fields.map((field, place) => {
            const key = Boolean(clean.columns[place]?.primary);
            return (
              <label key={field.id} className="tick">
                <input type="checkbox" checked={!key && !field.clean} disabled={key} onChange={(event) => set(changeField(schema, table.id, field.id, (one) => ({ ...one, clean: event.currentTarget.checked ? undefined : true })))} />
                <span data-user-content="">{field.name || "…"}</span>
                {key ? <small>The key stays clean, so that you can tell which row is wrong.</small> : null}
              </label>
            );
          })}
        </fieldset>
        {weeded ? (
          <div className="weed-list">
            <h3 translate="no">{total === null ? t("Planted here") : plural(total, "{number} weed planted here", "{number} weeds planted here", { number: formatCount(total) })}</h3>
            {first.length ? (
              <ol>
                {first.map((weed) => (
                  <li key={`${weed.row} ${weed.column}`}>
                    <button type="button" onClick={() => onCell({ row: weed.row, column: Math.max(0, weed.column) })}>
                      <span className="numbers" translate="no">
                        {formatCount(weed.row + 1)}
                      </span>
                      <span>
                        <strong>{WEED_NAMES[weed.kind]}</strong>
                        {weed.column >= 0 ? <span data-user-content="">{grown.columns[weed.column].name}</span> : null}
                        <small translate="no">{weedWords(weed, grown.columns[weed.column]?.fixed ? grown.columns[weed.column].decimals : undefined)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">The dose is so small that nothing grew. Give the table more rows or the weeds a larger share.</p>
            )}
            {total !== null && total > first.length ? (
              <p className="hint" translate="no">
                {t("These are the first {number}. The answer key holds all of them.", { number: formatCount(first.length) })}
              </p>
            ) : null}
          </div>
        ) : null}
        {anywhere ? (
          <div className="stack">
            <div className="row">
              <button type="button" data-once="" className="btn small" aria-disabled={state.status === "running" || undefined} onClick={() => void start({ job: { job: "answers", schema }, totalRows: everything, name: "seedmill-weeds.csv" })}>
                <Download size={18} aria-hidden="true" />
                Download the answer key
              </button>
              {long ? (
                <button type="button" className="btn small" onClick={cancel}>
                  Cancel
                </button>
              ) : null}
            </div>
            <p className="hint" role="status">
              {state.status === "done" ? t("Downloaded {file}: {rows}, {size}, in {time}.", { file: state.name, rows: plural(state.rows, "{number} weed", "{number} weeds", { number: formatCount(state.rows) }), size: formatBytes(state.bytes), time: formatDuration(state.ms) }) : "A CSV file with every weed of all tables: where it stands and what stood there before."}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

const DOSES: Record<WeedKind, string> = { missing: "Missing values", doubled: "Doubled rows", misspelt: "Misspelt texts", range: "Values out of range", broken: "Broken keys" };

/** How many weeds of each kind stand in each table. */
function useCounts(schema: SchemaSpec, on: boolean): { of: SchemaSpec; counts: WeedCounts[] } | null {
  const [done, setDone] = useState<{ of: SchemaSpec; counts: WeedCounts[] } | null>(null);
  useEffect(() => {
    if (!on) return;
    const control = new AbortController();
    const wait = setTimeout(() => {
      run({ job: "weeds", schema }, { signal: control.signal }).then(
        (counts) => setDone({ of: schema, counts }),
        () => undefined,
      );
    }, 250);
    return () => {
      clearTimeout(wait);
      control.abort(new DOMException("Not needed any more", "AbortError"));
    };
  }, [schema, on]);
  return on ? done : null;
}
