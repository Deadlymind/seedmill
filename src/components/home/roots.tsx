"use client";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Plant } from "@/components/plants/plant";
import { t } from "@/i18n";
import { formatCount } from "@/lib/format";
import { compileSchema } from "@/lib/seedmill/compile";
import { LOCALE_IDS, LOCALES } from "@/lib/seedmill/data/locales";
import { createField } from "@/lib/seedmill/schema";
import type { LocaleId } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";

/** What grows from one person, and from one place. */
const PERSON = ["full_name", "username", "email"] as const;
const PLACE = ["city", "region", "postal_code"] as const;
const ALL = ["first_name", "last_name", ...PERSON, ...PLACE];
const NAMES: Record<string, string> = { full_name: "Full name", username: "Username", email: "Email", city: "City", region: "State or region", postal_code: "Postal code" };

// Where the roots run, on a field of 600 by 260. Six leaves above, two bulbs below them, one seed at the bottom.
const LEAVES = [50, 150, 250, 350, 450, 550];
const BULBS = [150, 450];
const root = (fromX: number, fromY: number, toX: number, toY: number) => `M${fromX} ${fromY}C${fromX} ${fromY + (toY - fromY) * 0.62} ${toX} ${fromY + (toY - fromY) * 0.3} ${toX} ${toY}`;

type Props = { seed: string; locale: LocaleId; rows: number; onLocale: (locale: LocaleId) => void };

/** One row, followed down to the seed. The same generator as in the bed above, so row 3 is row 3. */
export function Roots({ seed, locale, rows, onLocale }: Props) {
  useLocale();
  const id = useId();
  const [picked, setPicked] = useState(3);
  const row = Math.min(picked, rows);
  const table = useMemo(
    () => compileSchema({ version: 1, seed, locale, tables: [{ id: "people", name: "people", rows: 1, fields: ALL.map((type) => ({ ...createField(type, [], type), id: type })) }] }).tables[0],
    [seed, locale],
  );
  const values = useMemo(() => Object.fromEntries(table.row(row - 1).map((value, index) => [ALL[index], String(value)])), [table, row]);
  const leaf = (type: string) => (
    <li key={type}>
      <Plant type={type} />
      <span className="roots-kind">{NAMES[type]}</span>
      <span className="roots-value" data-user-content="">
        {values[type]}
      </span>
    </li>
  );
  return (
    <section className="roots" id="features" aria-labelledby={`${id}-title`}>
      <div className="roots-words">
        <h2 id={`${id}-title`}>Every row has roots</h2>
        <p>Full name, username and email on a row belong to one made-up person. City, region and postal code belong to one made-up place. So a row always agrees with itself.</p>
        <p>The seed and the number of the row decide who that is, and nothing else does. Row 3 is the same today, next year and on a colleague’s computer.</p>
        <div className="roots-choose">
          <div className="stack">
            <label className="label" htmlFor={`${id}-row`}>
              Row
            </label>
            <span className="stepper">
              <input
                id={`${id}-row`}
                className="field numbers"
                type="number"
                inputMode="numeric"
                min={1}
                max={rows}
                value={picked}
                onChange={(event) => {
                  const next = Math.round(event.currentTarget.valueAsNumber);
                  if (next >= 1) setPicked(Math.min(rows, next));
                }}
              />
              <button type="button" className="icon-button" aria-label="Previous row" title="Previous row" disabled={row <= 1} onClick={() => setPicked(row - 1)}>
                <ChevronUp size={22} aria-hidden="true" />
              </button>
              <button type="button" className="icon-button" aria-label="Next row" title="Next row" disabled={row >= rows} onClick={() => setPicked(row + 1)}>
                <ChevronDown size={22} aria-hidden="true" />
              </button>
            </span>
          </div>
          <div className="stack">
            <label className="label" htmlFor={`${id}-locale`}>
              Locale
            </label>
            <select id={`${id}-locale`} className="field" value={locale} onChange={(event) => onLocale(event.currentTarget.value as LocaleId)}>
              {LOCALE_IDS.map((one) => (
                <option key={one} value={one}>
                  {LOCALES[one].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <div className="roots-plant" aria-live="polite">
        <div className="roots-half">
          <ul>{PERSON.map(leaf)}</ul>
          <p className="roots-bulb">
            <span>One person</span>
            <strong data-user-content="">{`${values.first_name} ${values.last_name}`}</strong>
          </p>
        </div>
        <div className="roots-half">
          <ul>{PLACE.map(leaf)}</ul>
          <p className="roots-bulb">
            <span>One place</span>
            <strong data-user-content="">{`${values.city}, ${values.region}`}</strong>
          </p>
        </div>
        <svg className="roots-lines" viewBox="0 0 600 260" preserveAspectRatio="none" aria-hidden="true">
          {LEAVES.map((x, index) => (
            <path key={x} d={root(x, 0, BULBS[index < 3 ? 0 : 1], 96)} />
          ))}
          {BULBS.map((x) => (
            <path key={x} d={root(x, 160, 300, 260)} />
          ))}
        </svg>
        <p className="roots-seed">
          <span className="display" translate="no">
            {seed || "\u00a0"}
          </span>
          <span>{t("and row {number}", { number: formatCount(row) })}</span>
        </p>
      </div>
    </section>
  );
}
