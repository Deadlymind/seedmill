"use client";
import { X } from "lucide-react";
import { useMemo } from "react";
import { t } from "@/i18n";
import { formatCount } from "@/lib/format";
import { cellText, type Garden, RACK } from "@/lib/garden";
import type { CompiledTable } from "@/lib/seedmill/compile";
import { useLocale } from "@/use-locale";

export const SHOWN = 8;
const labels = new Map(RACK.map((type) => [type.id, type.label]));

/** How wide a column has to be, from its name and its first values. So nothing jumps while the rows run past. */
function widthsOf(table: CompiledTable): number[] {
  const rows = Array.from({ length: 40 }, (_, row) => table.row(row));
  return table.columns.map((column, index) => {
    const longest = Math.max(...rows.map((row) => cellText(row[index], column.fixed ? column.decimals : undefined).length));
    return Math.min(30, Math.max(column.name.length + 6, longest + 3, 9));
  });
}

type Props = {
  garden: Garden;
  table: CompiledTable;
  /** Show the youngest rows instead of the first ones. */
  young: boolean;
  /** A kind of field that was sown just now, or "all" after a new seed. */
  fresh: string | null;
  /** Where the packet that is being carried would go. */
  gap: number | null;
  onPull: (type: string) => void;
};

export function Bed({ garden, table, young, fresh, gap, onPull }: Props) {
  useLocale();
  const { sown, seed, locale } = garden;
  const from = young ? Math.max(0, garden.rows - SHOWN) : 0;
  const widths = useMemo(() => widthsOf(table), [table]);
  const count = Math.min(SHOWN, garden.rows);
  const rows = useMemo(() => Array.from({ length: count }, (_, index) => table.row(from + index)), [table, from, count]);
  if (!sown.length) {
    return (
      <div className="bed-rows bed-empty" data-gap={gap === null ? undefined : ""}>
        <p>Nothing grows here yet. Sow a packet from the rack.</p>
      </div>
    );
  }
  return (
    // A bed with many columns scrolls sideways, also with the arrow keys.
    <div className="bed-rows" role="region" aria-label={t("Rows {from} to {to}", { from: formatCount(from + 1), to: formatCount(from + count) })} tabIndex={0}>
      <table>
        <colgroup>
          <col className="bed-number" />
          {sown.map((type, index) => (
            <col key={type} style={{ width: `${widths[index]}ch` }} />
          ))}
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              <span className="unseen">Row</span>
            </th>
            {sown.map((type, index) => (
              <th key={type} scope="col" data-column={type} data-gap={gap === index ? "before" : gap === sown.length && index === sown.length - 1 ? "after" : undefined}>
                <span className="stake" data-fresh={fresh === type ? "" : undefined}>
                  <span data-user-content="">{table.columns[index].name}</span>
                  <button type="button" aria-label={t("Pull out {name}", { name: t(labels.get(type) ?? type) })} title={t("Pull out {name}", { name: t(labels.get(type) ?? type) })} onClick={() => onPull(type)}>
                    <X size={16} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </span>
              </th>
            ))}
            <th aria-hidden="true" />
          </tr>
        </thead>
        <tbody key={`${seed} ${locale}`} data-young={young ? "" : undefined}>
          {rows.map((row, line) => (
            <tr key={line}>
              <th scope="row" className="numbers" translate="no">
                {formatCount(from + line + 1)}
              </th>
              {row.map((value, index) => {
                const column = table.columns[index];
                return (
                  <td key={sown[index]} data-user-content="" data-number={typeof value === "number" ? "" : undefined} data-fresh={fresh === "all" || fresh === sown[index] ? "" : undefined} style={fresh ? { animationDelay: `${line * 26}ms` } : undefined}>
                    {column.kind === "string" && /^#[0-9a-f]{6}$/i.test(String(value)) ? <i style={{ background: String(value) }} /> : null}
                    {cellText(value, column.fixed ? column.decimals : undefined)}
                  </td>
                );
              })}
              <td aria-hidden="true" />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
