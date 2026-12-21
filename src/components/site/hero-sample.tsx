"use client";

import { SampleDetails, sampleButton, useSampleSelection, type SampleInfo } from "@/components/sample-details";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { Value } from "@/lib/seedmill/types";

const headings: Record<string, string> = { id: "ID", name: "Name", email: "Email", plan: "Plan", balance: "Balance" };
const plans: Record<string, string> = { free: "Free plan", pro: "Pro plan", team: "Team plan" };

/** Only the landing page's fixed sample gets display labels. Original values
 * remain available by touch, keyboard and hover. The editor shows raw values. */
export function HeroSample({ columns, rows }: { columns: string[]; rows: Value[][] }) {
  const lang = useLocale();
  const selection = useSampleSelection(columns.length, rows.length);
  const amount = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const display = (value: Value, column: string) => {
    if (typeof value === "number" && column === "balance") return amount.format(value);
    if (lang !== "en" && column === "plan" && typeof value === "string" && Object.hasOwn(plans, value)) return t(plans[value]);
    return String(value);
  };
  const { selected } = selection;
  let info: SampleInfo | undefined;
  if (selected) {
    const column = columns[selected.column];
    info = { column, label: t(headings[column]) };
    if (selected.row > 0) {
      const value = rows[selected.row - 1][selected.column];
      info.value = String(value);
      info.description = column === "plan" && typeof value === "string" && Object.hasOwn(plans, value)
        ? t(plans[value])
        : display(value, column);
    }
  }
  return (
    <>
      <div className="overflow-x-auto">
        <table translate="no" aria-label={t("Preview of {name}", { name: "users" })} aria-describedby={selection.id} className="no-ligatures w-full font-mono text-[12.5px]">
          <thead>
            <tr className="border-b text-start text-xs text-muted-foreground">
              {columns.map((name, c) => (
                <th key={name} title={name} scope="col" className="text-start font-medium">
                  <button {...selection.cell(0, c)} className={`${sampleButton} min-h-9 px-4 py-2`}>
                    {lang === "en" ? name : t(headings[name])}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b border-border/60 last:border-b-0">
                {row.map((value, c) => (
                  <td key={c} title={String(value)}>
                    <button {...selection.cell(r + 1, c)} className={`${sampleButton} min-h-9 px-4 py-2 whitespace-nowrap ${typeof value === "number" ? "tabular justify-end" : ""}`}>
                      <bdi>{display(value, columns[c])}</bdi>
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SampleDetails selection={selection} info={info} />
    </>
  );
}

export function RowLimit() {
  const lang = useLocale();
  return <span translate="no">{lang === "en" ? "10M" : new Intl.NumberFormat(lang, { notation: "compact" }).format(10_000_000)}</span>;
}
