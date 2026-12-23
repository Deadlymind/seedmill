"use client";
import { CircleAlert, ClipboardCopy, Download, HardDriveDownload, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { diagnostic } from "@/lib/diagnostic";
import { formatBytes, formatCount, formatDuration, isolate, rowCount } from "@/lib/format";
import { useLasting } from "@/lib/hooks";
import { type ExportOptions, type FormatId, FORMATS } from "@/lib/seedmill/formats/options";
import { useLocale } from "@/use-locale";
import type { HarvestPlan } from "./use-harvest";

type Props = {
  plan: HarvestPlan;
  options: ExportOptions;
  /** How many tables the schema has. */
  many: number;
  toDisk: boolean;
  onOptions: (next: ExportOptions) => void;
  /** Leads to the first thing that needs a look. */
  onProblem: () => void;
};

/** The foot of the page: what will be in the file, and the ways to get it. */
export function HarvestBar({ plan, options, many, toDisk, onOptions, onProblem }: Props) {
  useLocale();
  const id = useId();
  const { state, format, size } = plan;
  const running = state.status === "running";
  // Most files are ready before anybody could read how far they are.
  const long = useLasting(running);
  // "Cancel" goes when the file is ready or given up. If the focus was on it, it goes on to the button beside it.
  const main = useRef<HTMLButtonElement>(null);
  const onCancel = useRef(false);
  useEffect(() => {
    if (long || !onCancel.current) return;
    onCancel.current = false;
    main.current?.focus({ preventScroll: true });
  }, [long]);
  // Messages and, on a phone, the chosen cell stand above the bar, however many lines it has.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const one = bar.current;
    if (!one) return;
    const measure = new ResizeObserver(() => root.style.setProperty("--bar", `${one.offsetHeight}px`));
    measure.observe(one);
    return () => {
      measure.disconnect();
      root.style.removeProperty("--bar");
    };
  }, []);
  return (
    <section ref={bar} className="harvest-bar" aria-label="Harvest" data-problem={plan.problems ? "" : undefined}>
      <div className="bar-what">
        <label className="label" htmlFor={id}>
          Format
        </label>
        <select id={id} className="field" value={options.format} onChange={(event) => onOptions({ ...options, format: event.currentTarget.value as FormatId })}>
          {FORMATS.map((one) => (
            <option key={one.id} value={one.id}>
              {one.label}
            </option>
          ))}
        </select>
        {many > 1 ? (
          <label className="tick">
            <input type="checkbox" checked={options.allTables} onChange={(event) => onOptions({ ...options, allTables: event.currentTarget.checked })} />
            <span translate="no">{t("All {number} tables", { number: formatCount(many) })}</span>
          </label>
        ) : null}
      </div>

      {plan.problems ? (
        <div className="bar-news" role="status">
          <CircleAlert size={20} aria-hidden="true" />
          <span translate="no">{plan.problems === 1 ? t("Fix the problem marked in the schema before exporting.") : t("Fix the {number} problems marked in the schema before exporting.", { number: formatCount(plan.problems) })}</span>
          <button type="button" className="btn small" onClick={onProblem}>
            Show it
          </button>
        </div>
      ) : running && long ? (
        <div className="bar-run">
          <progress max={Math.max(1, state.totalRows)} value={state.rowsDone} aria-label={t("Making {name}", { name: state.name })} />
          <span translate="no" className="numbers">
            {t("{done} of {total} rows, {size}", { done: formatCount(state.rowsDone), total: formatCount(state.totalRows), size: formatBytes(state.bytes) })}
          </span>
        </div>
      ) : (
        <div className="bar-size" role="status">
          {state.status === "done" ? (
            <p>
              {/* On a phone the message above the bar has said it already. */}
              <span className="bar-long" translate="no">{t(state.toDisk ? "Saved {file}: {rows}, {size}, in {time}." : "Downloaded {file}: {rows}, {size}, in {time}.", { file: isolate(state.name), rows: rowCount(state.rows), size: formatBytes(state.bytes), time: formatDuration(state.ms) })}</span>
              <span className="bar-short" translate="no">{t("{rows}, {size}", { rows: rowCount(state.rows), size: formatBytes(state.bytes) })}</span>
              {state.cut ? <span translate="no"> {plural(state.cut, "{number} text was too long for an Excel cell and was cut.", "{number} texts were too long for an Excel cell and were cut.", { number: formatCount(state.cut) })}</span> : null}
              {state.unfit ? <span translate="no"> {plural(state.unfit, "{number} value did not fit the type of its column and is blank in the file.", "{number} values did not fit the type of their column and are blank in the file.", { number: formatCount(state.unfit) })}</span> : null}
            </p>
          ) : state.status === "failed" ? (
            <p className="wrong" translate="no">
              {diagnostic(state.message)}
            </p>
          ) : state.status === "cancelled" ? (
            <p>Export cancelled. Nothing was saved.</p>
          ) : (
            <p data-stale={plan.stale ? "" : undefined}>
              <strong translate="no">{plan.name}</strong>
              <span translate="no">{size ? t(size.exact ? "{rows}, {size}" : "{rows}, about {size}", { rows: rowCount(plan.rows), size: formatBytes(size.bytes) }) : rowCount(plan.rows)}</span>
            </p>
          )}
        </div>
      )}

      <div className="bar-do">
        {long ? (
          <button
            type="button"
            className="btn"
            onFocus={() => {
              onCancel.current = true;
            }}
            onBlur={() => {
              onCancel.current = false;
            }}
            onClick={plan.cancel}
          >
            <X size={18} aria-hidden="true" />
            Cancel
          </button>
        ) : plan.problems ? null : (
          // With a problem in the way there is only one thing to do, and it needs the room.
          <>
            {/* It can be pressed all the same: a tooltip would never tell a finger why nothing happens. */}
            <button type="button" data-once="" className="btn" aria-disabled={plan.noCopy !== null || undefined} title={plan.noCopy ?? undefined} onClick={plan.copyAll}>
              <ClipboardCopy size={18} aria-hidden="true" />
              Copy
            </button>
            <SendMenu className="btn" like={{ name: plan.name, type: format.mime }} make={plan.make} idle={plan.noSend ?? undefined} iconSize={18} />
          </>
        )}
        {/* It stays where it is while the file is made. A second click that comes too soon finds nothing else in its place. */}
        <button ref={main} type="button" data-once="" className="btn main" disabled={plan.problems > 0} aria-disabled={running || undefined} onClick={plan.download}>
          {toDisk ? <HardDriveDownload size={20} aria-hidden="true" /> : <Download size={20} aria-hidden="true" />}
          <span translate="no">{t(`Download ${format.label}`)}</span>
        </button>
      </div>
    </section>
  );
}
