"use client";
import { CircleAlert, CircleCheck, Link2, Plus, Table2, Unlink } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Plant } from "@/components/plants/plant";
import { plural, t } from "@/i18n";
import { diagnostic } from "@/lib/diagnostic";
import { formatCount, isolate, rowCount } from "@/lib/format";
import { useMedia } from "@/lib/hooks";
import { arrange, HEAD, type Line, LINE } from "@/lib/plan";
import { type CompiledTable, MAX_ROWS } from "@/lib/seedmill/compile";
import { changeField, changeTable, patchOptions } from "@/lib/seedmill/edit";
import { keyOf, likelyParent, type LinkKind, linkProblem } from "@/lib/seedmill/links";
import { type LinkReport, type Relation, relationsOf } from "@/lib/seedmill/relations";
import type { SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";
import { Act } from "./act";
import { run } from "./mill";
import { Amount, NumberField } from "./number-field";

/** Columns of a table that are written on the plan: the keys, and then as many of the others as there is room for. */
const LINES = 6;

function linesOf(table: TableSpec, index: number, relations: readonly Relation[]): number[] {
  const wanted = new Set<number>();
  const key = keyOf(table);
  table.fields.forEach((field, place) => {
    if (field === key || field.type === "foreign_key" || relations.some((one) => one.parent === index && one.column === place)) wanted.add(place);
  });
  for (let place = 0; place < table.fields.length && wanted.size < LINES; place++) wanted.add(place);
  return [...wanted].sort((a, b) => a - b);
}

type PlanProps = {
  schema: SchemaSpec;
  tables: readonly CompiledTable[];
  /** The key whose link is chosen. */
  selected: string | null;
  onLink: (table: string, field: string) => void;
  onTable: (table: string) => void;
  onAddTable: () => void;
};

/** All tables from above, with the roots that hold them together. */
export function RelationsView({ schema, tables, selected, onLink, onTable, onAddTable }: PlanProps) {
  useLocale();
  const narrow = useMedia("(max-width: 700px)");
  const relations = useMemo(() => relationsOf(tables), [tables]);
  const shown = useMemo(() => schema.tables.map((table, index) => linesOf(table, index, relations)), [schema, relations]);
  const plan = useMemo(
    () =>
      arrange(
        shown.map((lines, index) => ({ lines: lines.length + (schema.tables[index].fields.length > lines.length ? 1 : 0) })),
        relations.map((one) => ({ child: one.child, parent: one.parent, childLine: shown[one.child].indexOf(one.key), parentLine: shown[one.parent].indexOf(one.column) })),
        narrow,
      ),
    [schema, shown, relations, narrow],
  );
  const keyAt = (one: Relation) => schema.tables[one.child].fields[one.key];
  return (
    <div className="links-ground">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a wide plan has to be scrolled with the keyboard */}
      {/* Parents stand at the left in every language, and the view begins with them. */}
      <div className="links-scroll" dir="ltr" tabIndex={0} role="group" aria-label="Plan of the tables">
        <div className="links-plan" style={{ width: plan.width, height: plan.height }}>
          <svg width={plan.width} height={plan.height} aria-hidden="true" focusable="false">
            {relations.map((one, index) => {
              const line = plan.lines[index];
              const field = keyAt(one);
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: the key on the table is the button for this
                <g key={field.id} data-selected={selected === field.id ? "" : undefined} onClick={() => onLink(schema.tables[one.child].id, field.id)}>
                  <path className="link-hit" d={line.path} />
                  <path className="link-line" d={line.path} />
                  <path className="link-line" d={ends(line, field.options.distribution === "one")} />
                </g>
              );
            })}
          </svg>
          {schema.tables.map((table, index) => {
            const box = plan.boxes[index];
            const hidden = table.fields.length - shown[index].length;
            return (
              <section key={table.id} className="links-table" aria-label={table.name} style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
                <button type="button" className="links-name" style={{ height: HEAD }} title={t("Open the table {name}", { name: isolate(table.name) })} onClick={() => onTable(table.id)}>
                  <strong data-user-content="">{table.name || "…"}</strong>
                  <small translate="no">{rowCount(tables[index].rows)}</small>
                </button>
                <ul>
                  {shown[index].map((place) => {
                    const field = table.fields[place];
                    const linked = field.type === "foreign_key";
                    const wrong = tables[index].errors.some((error) => error.fieldId === field.id);
                    const words = (
                      <>
                        {wrong ? <CircleAlert size={18} aria-hidden="true" /> : <Plant type={field.type} />}
                        <span data-user-content="">{field.name || "…"}</span>
                      </>
                    );
                    return (
                      <li key={field.id} style={{ height: LINE }}>
                        {linked ? (
                          <button type="button" aria-pressed={selected === field.id} data-wrong={wrong ? "" : undefined} onClick={() => onLink(table.id, field.id)}>
                            {words}
                          </button>
                        ) : (
                          <span>{words}</span>
                        )}
                      </li>
                    );
                  })}
                  {hidden ? (
                    <li style={{ height: LINE }}>
                      <span className="links-more" translate="no">
                        {plural(hidden, "and {number} more", "and {number} more", { number: formatCount(hidden) })}
                      </span>
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      {schema.tables.length < 2 ? (
        <div className="links-alone">
          <p>Links need a second table. Then every order can belong to a customer who really exists.</p>
          <button type="button" className="btn" onClick={onAddTable}>
            <Plus size={18} aria-hidden="true" />
            Add table
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** One bar for "one of these", three toes for "many of those". */
function ends({ from, to, way }: Line, one: boolean): string {
  if (way === "down") {
    const single = `M${from.x - 7} ${from.y + 9}h14`;
    return single + (one ? `M${to.x - 7} ${to.y - 9}h14` : `M${to.x} ${to.y - 14}l-8 14M${to.x} ${to.y - 14}l8 14`);
  }
  const side = way === "back" ? 1 : -1;
  const single = `M${from.x + 9} ${from.y - 7}v14`;
  return single + (one ? `M${to.x + side * 9} ${to.y - 7}v14` : `M${to.x + side * 14} ${to.y}l${-side * 14} -8M${to.x + side * 14} ${to.y}l${-side * 14} 8`);
}

/** Every key of the garden, looked up in the finished tables. The worker does the counting. */
function useReports(schema: SchemaSpec, on: boolean): { of: SchemaSpec; reports: LinkReport[] } | null {
  const [done, setDone] = useState<{ of: SchemaSpec; reports: LinkReport[] } | null>(null);
  useEffect(() => {
    if (!on) return;
    const control = new AbortController();
    const wait = setTimeout(() => {
      run({ job: "links", schema }, { signal: control.signal }).then(
        (reports) => setDone({ of: schema, reports }),
        () => undefined,
      );
    }, 300);
    return () => {
      clearTimeout(wait);
      control.abort(new DOMException("Not needed any more", "AbortError"));
    };
  }, [schema, on]);
  return done;
}

const SPREADS = [
  { value: "uniform", label: "Even", about: "Every row gets about the same number." },
  { value: "skewed", label: "Skewed", about: "A few rows get most of them, as with real customers." },
  { value: "grouped", label: "Side by side", about: "Even, and rows that belong together stand next to each other." },
  { value: "one", label: "One each", about: "No row of the other table is used twice." },
];

type PanelProps = {
  schema: SchemaSpec;
  tables: readonly CompiledTable[];
  /** The table that is open. */
  index: number;
  selected: { table: string; field: string } | null;
  set: (next: SchemaSpec, label?: string) => void;
  onLink: (child: string, parent: string, kind: LinkKind) => void;
  onShow: (table: string, field: string) => void;
  onUnlink: (table: string, field: string) => void;
};

/** The settings of the chosen link, and a way to make another one. */
export function RelationsPanel(props: PanelProps) {
  useLocale();
  const { schema, tables, selected } = props;
  const relations = useMemo(() => relationsOf(tables), [tables]);
  const done = useReports(schema, relations.length > 0);
  const child = schema.tables.findIndex((table) => table.id === selected?.table);
  const key = child < 0 ? -1 : schema.tables[child].fields.findIndex((field) => field.id === selected?.field);
  const at = relations.findIndex((one) => one.child === child && one.key === key);
  return (
    <section className="back" aria-label="Links between the tables">
      {key >= 0 ? <LinkSettings key={selected?.field} {...props} child={child} place={key} relation={relations[at] ?? null} report={done?.reports[at] ?? null} stale={done?.of !== schema} /> : null}
      <div className="back-body">
        <LinkForm key={`${schema.tables.length} ${props.index}`} {...props} />
      </div>
    </section>
  );
}

function LinkSettings({ schema, child, place, relation, report, stale, set, onShow, onUnlink, tables }: PanelProps & { child: number; place: number; relation: Relation | null; report: LinkReport | null; stale: boolean }) {
  const id = useId();
  const table = schema.tables[child];
  const field = table.fields[place];
  const parent = schema.tables.find((one) => one.name === field.options.table);
  const errors = tables[child].errors.filter((error) => error.fieldId === field.id);
  const names = { child: isolate(table.name), parent: isolate(parent?.name ?? "") };
  const spread = typeof field.options.distribution === "string" ? field.options.distribution : "uniform";
  const each = parent?.rows ? Math.round((table.rows / parent.rows) * 100) / 100 : 0;
  return (
    <>
      <header className="back-head" data-ground="blush">
        <Plant type="foreign_key" />
        <div>
          <h2 data-user-content="">{field.name || "…"}</h2>
          {parent ? (
            <p translate="no">{t("Leads from {child} to {column} in {parent}.", { ...names, column: isolate(String(field.options.field)) })}</p>
          ) : null}
        </div>
      </header>
      <div className="back-body">
        {errors.map((error) => (
          <p key={error.message} className="problem">
            <CircleAlert size={19} aria-hidden="true" />
            <span translate="no">{diagnostic(error.message)}</span>
          </p>
        ))}
        <fieldset className="spreads">
          <legend className="label" translate="no">
            {t("How the rows of {child} are spread", names)}
          </legend>
          {SPREADS.map((one) => (
            <label key={one.value}>
              <input type="radio" name={id} checked={spread === one.value} onChange={() => set(patchOptions(schema, table.id, field.id, { distribution: one.value }))} />
              <span>
                <strong>{one.label}</strong>
                <small>{one.about}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {parent && parent !== table && spread !== "one" ? (
          <div className="option">
            <label className="label" htmlFor={`${id}-each`} translate="no">
              {t("Rows of {child} for each row of {parent}", names)}
            </label>
            <NumberField
              id={`${id}-each`}
              value={each}
              min={0}
              max={parent.rows ? Math.floor(MAX_ROWS / parent.rows) : 0}
              describedBy={`${id}-each-hint`}
              onValue={(next) => next !== null && set(changeTable(schema, table.id, (one) => ({ ...one, rows: Math.min(MAX_ROWS, Math.round(next * parent.rows)) })), `${table.id} rows`)}
            />
            <p id={`${id}-each-hint`} className="hint" translate="no">
              {t("On average. {child} has {rows} now.", { ...names, rows: rowCount(table.rows) })}
            </p>
          </div>
        ) : null}
        <Amount label="Blank" whole value={field.blank} hint="Share of rows that lead nowhere." onValue={(blank) => set(changeField(schema, table.id, field.id, (one) => ({ ...one, blank })), `${field.id} blank`)} />
        {relation && report ? <Report report={report} stale={stale} names={names} /> : null}
        <div className="row">
          <button type="button" className="btn small" onClick={() => onShow(table.id, field.id)}>
            <Table2 size={18} aria-hidden="true" />
            Show the column
          </button>
          <Act className="btn small" reason={table.fields.length < 2 && "A table needs at least one field."} onClick={() => onUnlink(table.id, field.id)}>
            <Unlink size={18} aria-hidden="true" />
            Remove the link
          </Act>
        </div>
      </div>
    </>
  );
}

const TALL = 84;
const LONG = 300;

/** What counting the finished rows found. */
function Report({ report, stale, names }: { report: LinkReport; stale: boolean; names: { child: string; parent: string } }) {
  const { checked, rows, blank, lost, firstLost, parents, childless, most, spread } = report;
  const keys = checked - blank;
  const step = LONG / spread.counts.length;
  const top = Math.max(...spread.counts, 1);
  return (
    <div className="report" data-stale={stale ? "" : undefined}>
      <h3>What came of it</h3>
      <p className={lost ? "problem" : "sound"}>
        {lost ? <CircleAlert size={19} aria-hidden="true" /> : <CircleCheck size={19} aria-hidden="true" />}
        <span translate="no">
          {lost
            ? plural(lost, "{number} key leads to no row, the first one in row {row}.", "{number} keys lead to no row, the first one in row {row}.", { number: formatCount(lost), row: formatCount((firstLost?.row ?? 0) + 1) })
            : plural(keys, "The key leads to a row that exists.", "All {number} keys lead to a row that exists.", { number: formatCount(keys) })}
        </span>
      </p>
      <figure className="spread-chart">
        <svg viewBox={`0 0 ${LONG} ${TALL}`} preserveAspectRatio="none" role="img" aria-label={t("From none to {number} rows of {child} for each row of {parent}", { ...names, number: formatCount(most) })}>
          {spread.counts.map((count, index) => {
            const from = index * spread.width;
            const name = spread.width === 1 ? formatCount(from) : t("{min} to {max}", { min: formatCount(from), max: formatCount(from + spread.width - 1) });
            const height = count ? Math.max(2, (count / top) * (TALL - 4)) : 0;
            return (
              <g key={index}>
                <rect className="spread-hit" x={index * step} y={0} width={step} height={TALL}>
                  <title>{`${name}: ${formatCount(count)}`}</title>
                </rect>
                {count ? <rect className="spread-mark" x={index * step + 1} y={TALL - height} width={Math.max(1, Math.min(40, step - 2))} height={height} /> : null}
              </g>
            );
          })}
        </svg>
        <figcaption>
          <span translate="no">0</span>
          <span translate="no">{t("Rows of {child} for one row of {parent}", names)}</span>
          <span translate="no">{formatCount(most)}</span>
        </figcaption>
      </figure>
      <p className="hint" translate="no">
        {childless
          ? plural(childless, "{number} of {total} rows of {parent} has none.", "{number} of {total} rows of {parent} have none.", { ...names, number: formatCount(childless), total: formatCount(parents) })
          : t("Every row of {parent} has at least one.", names)}
      </p>
      {checked < rows ? (
        <p className="hint" translate="no">
          {t("Checked in the first {number} rows.", { number: formatCount(checked) })}
        </p>
      ) : null}
    </div>
  );
}

const KINDS: { value: LinkKind; label: string }[] = [
  { value: "many", label: "Many rows for each one" },
  { value: "one", label: "At most one for each" },
  { value: "both", label: "Many on both sides, with a table in between" },
];

function LinkForm({ schema, index, onLink }: PanelProps) {
  const id = useId();
  const start = schema.tables[index];
  const [child, setChild] = useState(start.id);
  const [parent, setParent] = useState(() => {
    const likely = likelyParent(schema, start)?.table;
    return (schema.tables.find((table) => table.name === likely) ?? schema.tables.find((table) => table !== start) ?? start).id;
  });
  const [kind, setKind] = useState<LinkKind>("many");
  const from = schema.tables.find((table) => table.id === child) ?? start;
  const to = schema.tables.find((table) => table.id === parent) ?? start;
  const problem = linkProblem(schema, from, to, kind);
  if (schema.tables.length < 2) return <p className="hint">Links need a second table.</p>;
  const choose = (value: string, onChoose: (id: string) => void, name: string, label: string) => (
    <div className="option">
      <label className="label" htmlFor={`${id}-${name}`}>
        {label}
      </label>
      <select id={`${id}-${name}`} className="field" value={value} onChange={(event) => onChoose(event.currentTarget.value)}>
        {schema.tables.map((table) => (
          <option key={table.id} value={table.id} data-user-content="">
            {table.name || "…"}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <form
      className="link-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem) onLink(child, parent, kind);
      }}
    >
      <h3>Link two tables</h3>
      {choose(child, setChild, "child", "Rows of")}
      {choose(parent, setParent, "parent", "Belong to a row of")}
      <fieldset className="spreads">
        <legend className="label">How many</legend>
        {KINDS.map((one) => (
          <label key={one.value}>
            <input type="radio" name={id} checked={kind === one.value} onChange={() => setKind(one.value)} />
            <span>{one.label}</span>
          </label>
        ))}
      </fieldset>
      <p className="hint" role="status" translate="no">
        {problem ? diagnostic(problem) : kind === "both" ? t("This adds a table with a key to each of them.") : t("This adds a key to {name}.", { name: isolate(from.name) })}
      </p>
      <button type="submit" className="btn" disabled={problem !== null}>
        <Link2 size={18} aria-hidden="true" />
        Link them
      </button>
    </form>
  );
}
