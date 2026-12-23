"use client";
import { CopyPlus, Dices, Trash2 } from "lucide-react";
import { useDeferredValue, useId, useMemo, useRef } from "react";
import { Flower } from "@/components/plants/flower";
import { t } from "@/i18n";
import { isNameFault } from "@/lib/faults";
import { formatCount, rowCount } from "@/lib/format";
import { CHECKED_ROWS, checksumCode, gardenChecksum } from "@/lib/seedmill/checksum";
import { type CompiledSchema, MAX_ROWS, MAX_TABLES } from "@/lib/seedmill/compile";
import { LOCALE_IDS, LOCALES } from "@/lib/seedmill/data/locales";
import { changeTable } from "@/lib/seedmill/edit";
import { randomSeed } from "@/lib/seedmill/rng";
import { renameTable } from "@/lib/seedmill/schema";
import type { LocaleId, SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";
import { Act } from "./act";
import { NumberField } from "./number-field";

const PRESETS = [100, 1000, 10_000, 100_000, 1_000_000];

type SetSchema = (next: SchemaSpec, label?: string) => void;
type TableProps = { schema: SchemaSpec; table: TableSpec; /** What is wrong with the table itself. */ errors: readonly string[]; set: SetSchema; onDuplicate: () => void; onDelete: () => void };

/** The name of the open table and how many rows it gets. */
export function TableSettings({ schema, table, errors, set, onDuplicate, onDelete }: TableProps) {
  const lang = useLocale();
  const id = useId();
  const short = useMemo(() => new Intl.NumberFormat(lang, { notation: "compact" }), [lang]);
  // Keys that point to this table follow from the name it had before somebody began to type.
  const typing = useRef<{ base: SchemaSpec; made: SchemaSpec } | null>(null);
  const rename = (next: string) => {
    const base = typing.current?.made === schema ? typing.current.base : schema;
    const made = renameTable(base, table.id, next);
    typing.current = { base, made };
    set(made, `${table.id} name`);
  };
  const setRows = (rows: number, label?: string) => rows !== table.rows && set(changeTable(schema, table.id, (one) => ({ ...one, rows })), label);
  return (
    <div className="table-settings">
      <div className="inline">
        <label className="label" htmlFor={`${id}-name`}>
          Table name
        </label>
        <input id={`${id}-name`} className="field" dir="auto" maxLength={64} spellCheck={false} autoComplete="off" autoCapitalize="off" value={table.name} aria-invalid={errors.some(isNameFault) || undefined} onChange={(event) => rename(event.currentTarget.value)} onBlur={() => (typing.current = null)} />
      </div>
      <div className="inline">
        <label className="label" htmlFor={`${id}-rows`}>
          Rows
        </label>
        <NumberField id={`${id}-rows`} className="rows" grouped whole min={0} max={MAX_ROWS} value={table.rows} onValue={(rows) => setRows(rows ?? 0, `${table.id} rows`)} />
        <span className="presets" role="group" aria-label="Row count presets">
          {PRESETS.map((rows) => (
            <button key={rows} type="button" className="numbers" aria-pressed={table.rows === rows} title={rowCount(rows)} translate="no" onClick={() => setRows(rows)}>
              {lang === "en" ? (rows >= 1_000_000 ? `${rows / 1_000_000}M` : rows >= 1000 ? `${rows / 1000}k` : rows) : short.format(rows)}
            </button>
          ))}
        </span>
      </div>
      <div className="inline table-do">
        <Act className="btn small plain" aria-label="Duplicate the table" title="Duplicate the table" reason={schema.tables.length >= MAX_TABLES && "A schema can have at most 12 tables."} onClick={onDuplicate}>
          <CopyPlus size={18} aria-hidden="true" />
          Duplicate
        </Act>
        <Act className="btn small plain" aria-label="Delete table" title="Delete table" reason={schema.tables.length < 2 && "A schema needs at least one table."} onClick={onDelete}>
          <Trash2 size={18} aria-hidden="true" />
          Delete
        </Act>
      </div>
    </div>
  );
}

/** The seed and the flower that grows from it. The flower is drawn from the first rows of every table, so more rows of the same garden keep it. */
export function SeedSettings({ schema, grown, set }: { schema: SchemaSpec; grown: CompiledSchema; set: SetSchema }) {
  const lang = useLocale();
  const id = useId();
  const languages = useMemo(() => new Intl.DisplayNames(lang, { type: "language", languageDisplay: "standard", style: "short" }), [lang]);
  const late = useDeferredValue(grown);
  const sum = useMemo(() => gardenChecksum(late.tables), [late]);
  const code = checksumCode(sum);
  const flower = t("Flower of this garden, number {code}. The same number means the same first {limit} rows in every table.", { code, limit: formatCount(CHECKED_ROWS) });
  return (
    <div className="seed-settings">
      <span className="work-flower" role="img" aria-label={flower} title={flower}>
        <Flower sum={sum} />
      </span>
      <div className="inline">
        <label className="label" htmlFor={`${id}-seed`}>
          Seed
        </label>
        <span className="seed-field">
          <input id={`${id}-seed`} className="field" dir="ltr" maxLength={200} spellCheck={false} autoComplete="off" autoCapitalize="off" value={schema.seed} onChange={(event) => set({ ...schema, seed: event.currentTarget.value }, "seed")} />
          <button type="button" className="icon-button" aria-label="New seed" title="New seed" onClick={() => set({ ...schema, seed: randomSeed() })}>
            <Dices size={21} aria-hidden="true" />
          </button>
        </span>
      </div>
      <div className="inline">
        <label className="label" htmlFor={`${id}-locale`}>
          Locale
        </label>
        <select id={`${id}-locale`} className="field" value={schema.locale} onChange={(event) => set({ ...schema, locale: event.currentTarget.value as LocaleId })}>
          {LOCALE_IDS.map((locale) => (
            <option key={locale} value={locale} translate="no">
              {languages.of(locale) ?? LOCALES[locale].label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
