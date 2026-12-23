"use client";
import { useDeferredValue, useMemo } from "react";
import { locale, plural, t } from "@/i18n";
import { formatCount, isolate } from "@/lib/format";
import { cellText } from "@/lib/garden";
import type { CompiledTable } from "@/lib/seedmill/compile";
import { type ColumnStats, columnStats } from "@/lib/seedmill/stats";
import { useLocale } from "@/use-locale";

type Scale = Extract<ColumnStats["form"], { is: "scale" }>;

/** How the values of a column are spread. It follows a moment behind while somebody types. */
export function useSpread(table: CompiledTable, index: number): ColumnStats {
  const now = useMemo(() => ({ table, index }), [table, index]);
  const late = useDeferredValue(now);
  return useMemo(() => columnStats(late.table, Math.min(late.index, late.table.columns.length - 1)), [late]);
}

const DAY = 86_400_000;

/** A place on the scale as people write it in the language of the page. */
function scaleText(value: number, { of, low, high, decimals, fixed }: Scale): string {
  const lang = locale();
  const width = high - low;
  if (of === "number") {
    const digits = decimals ?? (Math.abs(value) >= 100 ? 1 : 2);
    return new Intl.NumberFormat(lang, Math.abs(value) >= 1_000_000 ? { notation: "compact", maximumFractionDigits: 1 } : { minimumFractionDigits: fixed ? digits : 0, maximumFractionDigits: digits }).format(value);
  }
  if (of === "time") return new Date(value).toISOString().slice(11, 16);
  // Over a few days the hour matters, over years it does not.
  return new Intl.DateTimeFormat(lang, { timeZone: "UTC", ...(of === "datetime" && width > 0 && width < 3 * DAY ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" } : { dateStyle: "medium" }) }).format(value);
}

const ends = (form: Scale) => ({ min: isolate(scaleText(form.low, form)), max: isolate(scaleText(form.high, form)) });

/** The spread in a few words, for the head of a column. */
export function spreadWords(stats: ColumnStats): string {
  const { form, different, sure } = stats;
  if (!stats.rows) return t("No rows");
  if (form.is === "empty") return t("All blank");
  // What was only seen in some of the rows is not said of all of them.
  if (form.is === "scale") return form.low === form.high ? ends(form).min : t(sure ? "{min} to {max}" : "About {min} to {max}", ends(form));
  if (stats.unique) return t("All different");
  if (!sure) return t("At least {number} different", { number: formatCount(different) });
  return form.is === "values" && !form.others ? plural(different, "{number} value", "{number} values", { number: formatCount(different) }) : t("{number} different", { number: formatCount(different) });
}

const barsOf = (stats: ColumnStats): { counts: number[]; others: number } => {
  const { form } = stats;
  if (form.is === "empty") return { counts: [], others: 0 };
  return form.is === "values" ? { counts: form.values.map(({ count }) => count), others: form.others } : { counts: form.bins, others: 0 };
};

const WIDTH = 120;
const HEIGHT = 28;

/** The small drawing in the head of a column: a bar for every value or step of the scale, and a hatched one for blanks. */
export function SmallSpread({ stats }: { stats: ColumnStats }) {
  const { counts, others } = barsOf(stats);
  // Texts that are all of the same length have no spread worth a bar.
  const even = stats.form.is === "lengths" && counts.length === 1;
  const all = others ? [...counts, others] : counts;
  const most = Math.max(1, ...all, stats.blank);
  const blankRoom = stats.blank ? 14 : 0;
  const step = (WIDTH - blankRoom) / Math.max(all.length, 1);
  const gap = Math.min(2, step * 0.25);
  const bar = Math.min(step - gap, 26);
  const tall = (count: number): number => (count ? Math.max(1.5, (count / most) * HEIGHT) : 0);
  return (
    <svg className="small-spread" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {even ? <rect x={0} y={HEIGHT - 3} width={WIDTH - blankRoom} height={3} /> : null}
      {(even ? [] : all).map((count, place) => (
        <rect key={place} className={others && place === all.length - 1 ? "rest" : undefined} x={round(place * step)} y={round(HEIGHT - tall(count))} width={round(bar)} height={round(tall(count))} />
      ))}
      {stats.blank ? <rect className="blank" x={WIDTH - 10} y={round(HEIGHT - tall(stats.blank))} width={10} height={round(tall(stats.blank))} /> : null}
    </svg>
  );
}
const round = (value: number): number => Math.round(value * 100) / 100;

const percent = (part: number, whole: number): string => new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: part && part / whole < 0.1 ? 1 : 0 }).format(whole ? part / whole : 0);

/** The large drawing on the back of a packet, with its numbers. */
export function Spread({ table, index }: { table: CompiledTable; index: number }) {
  useLocale();
  const stats = useSpread(table, index);
  const { form, looked, rows, blank, different } = stats;
  const column = table.columns[index];
  return (
    <section className="spread" aria-label={t("Spread of the values")}>
      <h3>Spread of the values</h3>
      {!rows ? <p className="quiet">This table has no rows.</p> : form.is === "empty" ? <p className="quiet">Every row is blank here.</p> : null}
      {form.is === "values" ? (
        <ul className="spread-values">
          {form.values.map(({ value, count }, place) => (
            <li key={place}>
              <span data-user-content="">{cellText(value, column?.fixed ? column.decimals : undefined) || t("(empty)")}</span>
              <span className="spread-bar" aria-hidden="true">
                <i style={{ width: `${(count / Math.max(...form.values.map((one) => one.count))) * 100}%` }} />
              </span>
              <span className="numbers" translate="no">
                {percent(count, looked - blank)}
              </span>
            </li>
          ))}
          {form.others ? (
            <li>
              <span>All others</span>
              <span className="spread-bar" aria-hidden="true" />
              <span className="numbers" translate="no">
                {percent(form.others, looked - blank)}
              </span>
            </li>
          ) : null}
        </ul>
      ) : null}
      {form.is === "lengths" && form.low === form.high ? <p className="quiet" translate="no">{plural(form.low, "Every value is {number} character long.", "Every value is {number} characters long.", { number: formatCount(form.low) })}</p> : null}
      {form.is === "scale" || (form.is === "lengths" && form.low < form.high) ? (
        <figure className="spread-chart">
          <Columns form={form} total={looked - blank} />
          <figcaption>
            <span translate="no">{form.is === "scale" ? scaleText(form.low, form) : formatCount(form.low)}</span>
            {form.is === "lengths" ? <span>Characters in a value</span> : null}
            <span translate="no">{form.is === "scale" ? scaleText(form.high, form) : formatCount(form.high)}</span>
          </figcaption>
        </figure>
      ) : null}
      {rows && form.is !== "empty" ? (
        <dl className="spread-facts">
          {form.is === "scale" ? (
            <div>
              <dt>Middle</dt>
              <dd translate="no">{scaleText(form.middle, form)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Different values</dt>
            <dd translate="no">{stats.unique && !blank ? formatCount(rows) : stats.sure || looked === rows ? formatCount(different) : t("At least {number}", { number: formatCount(different) })}</dd>
          </div>
          <div>
            <dt>Blank</dt>
            <dd translate="no">{percent(blank, looked)}</dd>
          </div>
        </dl>
      ) : null}
      {looked < rows ? <p className="hint">{t("Counted in {looked} of {rows} rows, evenly spread over the table.", { looked: formatCount(looked), rows: formatCount(rows) })}</p> : null}
    </section>
  );
}

const TALL = 96;
const LONG = 300;

function Columns({ form, total }: { form: Extract<ColumnStats["form"], { is: "scale" | "lengths" }>; total: number }) {
  const { bins, low, high } = form;
  const most = Math.max(...bins);
  const step = LONG / bins.length;
  const bar = Math.min(step - 2, 40);
  const middle = form.is === "scale" && high > low ? ((form.middle - low) / (high - low)) * LONG : null;
  const word = (value: number): string => (form.is === "scale" ? scaleText(value, form) : formatCount(Math.round(value)));
  // A step on a short scale of whole numbers is one number, all others go from here to there.
  const single = form.is === "lengths" || (form.is === "scale" && form.of === "number") ? bins.length === high - low + 1 : false;
  const nameOf = (place: number): string => {
    const from = single ? low + place : low + ((high - low) * place) / bins.length;
    const to = low + ((high - low) * (place + 1)) / bins.length;
    return single || low === high ? word(from) : t("{min} to {max}", { min: word(from), max: word(to) });
  };
  return (
    <svg viewBox={`0 0 ${LONG} ${TALL}`} preserveAspectRatio="none" role="img" aria-label={t("Bars for {number} steps from {min} to {max}", { number: formatCount(bins.length), min: word(low), max: word(high) })}>
      {bins.map((count, place) => (
        <g key={place}>
          <rect className="spread-hit" x={round(place * step)} y={0} width={round(step)} height={TALL}>
            <title>{`${nameOf(place)}: ${percent(count, total)}`}</title>
          </rect>
          {count ? <rect className="spread-mark" x={round(place * step + 1)} y={round(TALL - Math.max(2, (count / most) * (TALL - 6)))} width={round(bar)} height={round(Math.max(2, (count / most) * (TALL - 6)))} /> : null}
        </g>
      ))}
      {middle === null ? null : <line className="spread-middle" x1={round(middle)} x2={round(middle)} y1={0} y2={TALL} />}
    </svg>
  );
}
