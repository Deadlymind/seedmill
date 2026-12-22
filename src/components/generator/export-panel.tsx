"use client";

import { useId, useMemo, useState } from "react";
import { AlertCircle, Check, CircleX, Copy, Dices, Download, HardDriveDownload, Loader2 } from "lucide-react";
import { rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { CopyNotice } from "./notice";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_ROWS, type CompiledSchema } from "@/lib/seedmill/compile";
import { LOCALE_IDS, LOCALES } from "@/lib/seedmill/data/locales";
import { estimateBytes, exportTables, fileExtension, FORMATS, renderText, supportsAllTables, XLSX_MAX_ROWS, type ExportOptions } from "@/lib/seedmill/formats";
import { randomSeed } from "@/lib/seedmill/rng";
import type { LocaleId, SchemaSpec } from "@/lib/seedmill/types";
import { cn } from "@/lib/utils";
import { copyText, formatBytes, formatCount, formatDuration, isolate, rowCount, sizeEstimate } from "./format";
import { NumberField } from "./number-field";
import { canStreamToDisk, useExport } from "./use-export";

/** Above this many rows the Copy button is switched off: the clipboard is the wrong tool for big files. */
const COPY_ROW_LIMIT = 5000;
const ROW_PRESETS = [100, 1000, 10_000, 100_000, 1_000_000];
const DELIMITERS = [
  { value: ",", label: "Comma  ," },
  { value: ";", label: "Semicolon  ;" },
  { value: "|", label: "Pipe  |" },
  { value: "\t", label: "Tab" },
];

interface Props {
  schema: SchemaSpec;
  compiled: CompiledSchema;
  activeIndex: number;
  options: ExportOptions;
  onOptions: (next: ExportOptions) => void;
  onRows: (rows: number) => void;
  onSeed: (seed: string) => void;
  onLocale: (locale: LocaleId) => void;
}

function CheckRow({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (checked: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <div className="space-y-0.5">
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

function PickRow<T extends string>({ label, value, onChange, choices }: { label: string; value: T; onChange: (value: T) => void; choices: { value: T; label: string }[] }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
      <Label htmlFor={id} className="font-normal text-muted-foreground">
        {label}
      </Label>
      <Select dir={rtl() ? "rtl" : "ltr"} value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger id={id} className="min-h-9 w-full whitespace-normal wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ExportPanel({ schema, compiled, activeIndex, options, onOptions, onRows, onSeed, onLocale }: Props) {
  const lang = useLocale();
  const languages = useMemo(() => new Intl.DisplayNames(lang, { type: "language", languageDisplay: "standard" }), [lang]);
  const compact = useMemo(() => new Intl.NumberFormat(lang, { notation: "compact" }), [lang]);
  const ids = { rows: useId(), seed: useId(), locale: useId(), nullText: useId(), batch: useId(), root: useId(), row: useId() };
  const { state, start, cancel, reset } = useExport();
  // Raw browser exceptions from the worker can be in a different language.
  // Keep the specific translated reason whenever one is available.
  const failure = state.status === "error" ? t(state.message) : undefined;
  const streamSupported = canStreamToDisk();
  const [toDisk, setToDisk] = useState(false);

  const active = compiled.tables[activeIndex] ?? compiled.tables[0];
  const tables = useMemo(() => exportTables(compiled, activeIndex, options), [compiled, activeIndex, options]);
  const totalRows = tables.reduce((sum, t) => sum + t.rows, 0);
  const estimate = useMemo(() => (compiled.ok ? estimateBytes(tables, options) : 0), [compiled.ok, tables, options]);
  const format = FORMATS.find((f) => f.id === options.format) ?? FORMATS[0];
  const running = state.status === "running";
  const many = compiled.tables.length > 1;
  const problems = compiled.tables.reduce((n, t) => n + t.errors.length + t.tableErrors.length, 0);
  const canCopy = !format.binary && totalRows <= COPY_ROW_LIMIT;
  const baseName = tables.length > 1 ? "seedmill-export" : (active?.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "_") || "seedmill");
  const fileName = `${baseName}.${fileExtension(options)}`;

  const patch = <K extends "csv" | "json" | "sql" | "xml">(key: K, value: Partial<ExportOptions[K]>) => {
    reset();
    onOptions({ ...options, [key]: { ...options[key], ...value } });
  };

  const download = () => {
    if (!compiled.ok || running) return;
    void start({ schema, activeTable: activeIndex, options, totalRows, fileName, toDisk: toDisk && streamSupported });
  };

  const copy = async () => {
    if (!compiled.ok || !canCopy) return;
    const ok = await copyText(renderText(tables, options));
    if (ok) toast.success(<CopyNotice count={totalRows} format={format.label} />);
    else toast.error("The browser blocked the clipboard. Use Download instead.");
  };

  return (
    <section aria-label="Generate" className="rounded-xl border bg-card shadow-xs">
      <div className="space-y-4 p-4">
        <h2 className="text-base font-semibold">Generate</h2>
        <div className="space-y-1.5">
          <Label htmlFor={ids.rows}>
            <span translate="no" className="wrap-anywhere">{many && active ? t("Rows in {name}", { name: isolate(active.name || t("this table")) }) : t("Rows")}</span>
          </Label>
          <NumberField
            id={ids.rows}
            value={schema.tables[activeIndex]?.rows ?? 0}
            onValueChange={(n) => {
              reset();
              onRows(n ?? 0);
            }}
            integer
            min={0}
            max={MAX_ROWS}
            className="tabular"
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Row count presets">
            {ROW_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  reset();
                  onRows(n);
                }}
                aria-pressed={schema.tables[activeIndex]?.rows === n}
                title={rowCount(n)}
                className="tabular rounded-md border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-foreground"
              >
                {lang !== "en" ? compact.format(n) : n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${n / 1000}k` : n}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="space-y-1.5">
            <Label htmlFor={ids.seed}>Seed</Label>
            <div className="flex gap-1.5">
              <Input
                id={ids.seed} dir="ltr"
                value={schema.seed}
                onChange={(e) => {
                  reset();
                  onSeed(e.target.value);
                }}
                spellCheck={false}
                autoComplete="off"
                className="no-ligatures min-w-0 font-mono text-[13px]"
                aria-describedby={`${ids.seed}-help`}
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  reset();
                  onSeed(randomSeed());
                }}
                aria-label="New seed"
                title="New seed"
              >
                <Dices />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.locale}>Locale</Label>
            <Select dir={rtl() ? "rtl" : "ltr"}
              value={schema.locale}
              onValueChange={(v) => {
                reset();
                onLocale(v as LocaleId);
              }}
            >
              <SelectTrigger id={ids.locale} className="min-h-8 w-full whitespace-normal wrap-anywhere data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALE_IDS.map((id) => (
                  <SelectItem key={id} value={id}>
                    <span translate="no">{lang === "en" ? LOCALES[id].label : languages.of(id) ?? LOCALES[id].label}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p id={`${ids.seed}-help`} className="col-span-full -mt-1 text-xs text-muted-foreground">
            The same schema and seed always give the same data.
          </p>
        </div>
      </div>

      <div className="space-y-3 border-t p-4">
        <div role="radiogroup" aria-label="Output format" className="grid grid-cols-3 gap-1.5">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={f.id === options.format}
              onClick={() => {
                reset();
                onOptions({ ...options, format: f.id });
              }}
              className={cn(
                "rounded-md border px-2 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                f.id === options.format ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5 text-sm">
          {(options.format === "csv" || options.format === "tsv") && (
            <>
              {options.format === "csv" && <PickRow label="Delimiter" value={options.csv.delimiter} onChange={(delimiter) => patch("csv", { delimiter })} choices={DELIMITERS} />}
              <PickRow
                label="Quotes"
                value={options.csv.quoting}
                onChange={(quoting) => patch("csv", { quoting })}
                choices={[
                  { value: "minimal", label: "Only where needed" },
                  { value: "strings", label: "Around all text" },
                  { value: "all", label: "Around every value" },
                ]}
              />
              <PickRow
                label="Line endings"
                value={options.csv.lineEnding}
                onChange={(lineEnding) => patch("csv", { lineEnding })}
                choices={[
                  { value: "lf", label: "LF (Unix, macOS)" },
                  { value: "crlf", label: "CRLF (Windows)" },
                ]}
              />
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
                <Label htmlFor={ids.nullText} className="font-normal text-muted-foreground">
                  Blank as
                </Label>
                <Input id={ids.nullText} value={options.csv.nullText} onChange={(e) => patch("csv", { nullText: e.target.value })} placeholder="(empty)" className="font-mono text-[13px]" />
              </div>
              <CheckRow label="Header row" checked={options.csv.header} onChange={(header) => patch("csv", { header })} />
              <CheckRow label="Byte order mark" hint="Helps Excel read accented letters." checked={options.csv.bom} onChange={(bom) => patch("csv", { bom })} />
            </>
          )}
          {options.format === "json" && (
            <>
              <PickRow
                label="Layout"
                value={options.json.layout}
                onChange={(layout) => patch("json", { layout })}
                choices={[
                  { value: "array", label: "Array of objects" },
                  { value: "ndjson", label: "One object per line (NDJSON)" },
                ]}
              />
              {options.json.layout === "array" && <CheckRow label="Pretty-print" checked={options.json.pretty} onChange={(pretty) => patch("json", { pretty })} />}
              <CheckRow label="Nest dotted names" hint="address.city becomes { address: { city } }." checked={options.json.nested} onChange={(nested) => patch("json", { nested })} />
              <CheckRow label="Leave blanks out" hint="Otherwise blanks are written as null." checked={options.json.omitNull} onChange={(omitNull) => patch("json", { omitNull })} />
            </>
          )}
          {options.format === "sql" && (
            <>
              <PickRow
                label="Dialect"
                value={options.sql.dialect}
                onChange={(dialect) => patch("sql", { dialect })}
                choices={[
                  { value: "postgres", label: "PostgreSQL" },
                  { value: "mysql", label: "MySQL / MariaDB" },
                  { value: "sqlite", label: "SQLite" },
                ]}
              />
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
                <Label htmlFor={ids.batch} className="font-normal text-muted-foreground">
                  Rows per INSERT
                </Label>
                <NumberField id={ids.batch} value={options.sql.batch} onValueChange={(n) => patch("sql", { batch: n ?? 1 })} integer min={1} max={10000} className="tabular" />
              </div>
              <CheckRow label="CREATE TABLE" checked={options.sql.createTable} onChange={(createTable) => patch("sql", { createTable })} />
              <CheckRow label="DROP TABLE IF EXISTS first" checked={options.sql.dropTable} onChange={(dropTable) => patch("sql", { dropTable })} />
              <CheckRow label="Wrap in a transaction" checked={options.sql.transaction} onChange={(transaction) => patch("sql", { transaction })} />
              <p className="text-xs text-muted-foreground">The table name is the name of the table tab.</p>
            </>
          )}
          {options.format === "xml" && (
            <>
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
                <Label htmlFor={ids.root} className="font-normal text-muted-foreground">
                  Root element
                </Label>
                <Input id={ids.root} translate="no" dir="ltr" value={options.xml.root} onChange={(e) => patch("xml", { root: e.target.value })} placeholder={active?.name || "rows"} className="font-mono text-[13px]" />
              </div>
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2">
                <Label htmlFor={ids.row} className="font-normal text-muted-foreground">
                  Row element
                </Label>
                <Input id={ids.row} translate="no" dir="ltr" value={options.xml.row} onChange={(e) => patch("xml", { row: e.target.value })} placeholder="row" className="font-mono text-[13px]" />
              </div>
              <CheckRow label="XML declaration" checked={options.xml.declaration} onChange={(declaration) => patch("xml", { declaration })} />
              <CheckRow label="Indent" checked={options.xml.indent} onChange={(indent) => patch("xml", { indent })} />
            </>
          )}
          {options.format === "xlsx" && (
            <p translate="no" className="text-xs leading-relaxed text-muted-foreground">
              {t("Each table gets its own sheet with a frozen, bold header. Numbers and booleans retain their types. After {limit} data rows, the table continues on another sheet.", {
                limit: formatCount(XLSX_MAX_ROWS - 1),
              })}
            </p>
          )}
          {many && supportsAllTables(options) && (
            <CheckRow
              label={`All ${compiled.tables.length} tables in one file`}
              checked={options.allTables}
              onChange={(allTables) => {
                reset();
                onOptions({ ...options, allTables });
              }}
            />
          )}
          {many && !supportsAllTables(options) && <p className="text-xs text-muted-foreground">This format holds one table per file. SQL, Excel and JSON arrays can hold all tables.</p>}
        </div>
      </div>

      <div className="space-y-3 border-t bg-card p-4 lg:sticky lg:bottom-0 lg:z-10 lg:rounded-b-xl">
        {problems > 0 ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span translate="no">{problems === 1 ? t("Fix the problem marked in the schema before exporting.") : t("Fix the {number} problems marked in the schema before exporting.", { number: formatCount(problems) })}</span>
          </p>
        ) : (
          <p className="tabular text-sm text-muted-foreground">
            <span translate="no">{sizeEstimate(totalRows, tables.length, estimate)}</span>
          </p>
        )}

        {streamSupported && <CheckRow label="Save straight to disk" hint="Pick the file first; rows are written as they are made. Best for very large exports." checked={toDisk} onChange={setToDisk} />}

        {running ? (
          <div className="space-y-2" role="status" aria-live="polite">
            <Progress value={state.totalRows ? (state.rowsDone / state.totalRows) * 100 : 0} aria-label="Export progress" />
            <div className="tabular flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin" />
                <span translate="no">{t("{done} of {total} rows · {size}", { done: formatCount(state.rowsDone), total: formatCount(state.totalRows), size: formatBytes(state.bytes) })}</span>
              </span>
            </div>
            <Button variant="outline" className="w-full" onClick={cancel}>
              <CircleX /> Cancel
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button className="h-auto min-h-10 flex-1 whitespace-normal" size="lg" onClick={download} disabled={!compiled.ok}>
              {toDisk && streamSupported ? <HardDriveDownload /> : <Download />} <span translate="no">{t(`Download ${format.label}`)}</span>
            </Button>
            <Button variant="outline" size="lg" onClick={copy} disabled={!compiled.ok || !canCopy} title={canCopy ? "Copy to clipboard" : format.binary ? "Excel files cannot be copied as text" : t("Copy works up to {limit} rows", { limit: formatCount(COPY_ROW_LIMIT) })}>
              <Copy /> Copy
            </Button>
          </div>
        )}

        <div aria-live="polite" className="text-sm">
          {state.status === "done" && (
            <p className="tabular flex items-start gap-2 text-brand">
              <Check className="mt-0.5 size-4 shrink-0" />
              <span translate="no" className="wrap-anywhere">
                {t(state.toDisk ? "Saved {file}: {rows}, {size}, in {time}." : "Downloaded {file}: {rows}, {size}, in {time}.", {
                  file: isolate(state.fileName), rows: rowCount(state.rows), size: formatBytes(state.bytes), time: formatDuration(state.ms),
                })}
              </span>
            </p>
          )}
          {state.status === "cancelled" && <p className="text-muted-foreground">Export cancelled. Nothing was saved.</p>}
          {state.status === "error" && (
            <p role="alert" className="flex items-start gap-2 text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span translate="no" className="wrap-anywhere">
                {lang !== "en" && failure === state.message ? t("Generation failed.") : failure}
              </span>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
