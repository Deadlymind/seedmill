"use client";
import { type ReactNode, useId, useMemo } from "react";
import { t } from "@/i18n";
import { formatBytes, formatCount, rowCount } from "@/lib/format";
import { useMounted } from "@/lib/hooks";
import type { CompiledTable } from "@/lib/seedmill/compile";
import type { ExportOptions } from "@/lib/seedmill/formats/options";
import { FORMATS, isPacked, tableExtension } from "@/lib/seedmill/formats/options";
import { useLocale } from "@/use-locale";
import { NumberField } from "./number-field";
import { canStreamToDisk } from "./use-export";
import { type HarvestPlan, useFormats } from "./use-harvest";

/** Rows of each table in the part of the file that is shown. */
const LINES = 25;

/** The beginning of the file, letter for letter as it will be. */
export function FileView({ plan, options }: { plan: HarvestPlan; options: ExportOptions }) {
  useLocale();
  const formats = useFormats();
  const { tables, problems, format } = plan;
  const pieces = useMemo(() => {
    if (!formats || problems || options.format === "xlsx") return null;
    if (options.format === "parquet") return tables.map((table) => ({ name: `${table.name}.parquet`, rows: table.rows, text: formats.parquetSchema(table.name, table.columns) }));
    if (!isPacked(options, tables.length)) return [{ name: plan.name, rows: plan.rows, text: formats.renderText([...tables], options, { rowLimit: LINES }) }];
    const names = formats.packedNames(tables, tableExtension(options));
    return tables.map((table, index) => ({ name: names[index], rows: table.rows, text: formats.renderText([table], options, { rowLimit: LINES }) }));
  }, [formats, problems, options, tables, plan.name, plan.rows]);

  if (problems) return <p className="file-none">The file can be made once the problem in the schema is solved.</p>;
  if (options.format === "xlsx")
    return (
      <div className="file">
        <p className="file-note">A workbook is no text, so there is nothing to read here. It will hold these sheets:</p>
        <ul className="file-sheets">
          {tables.map((table) => (
            <li key={table.id}>
              <strong data-user-content="">{table.name}</strong>
              <span>{rowCount(table.rows)}</span>
            </li>
          ))}
        </ul>
        {formats ? (
          <p className="file-note" translate="no">
            {t("Each table gets its own sheet with a frozen, bold header. Numbers and booleans retain their types. After {limit} data rows, the table continues on another sheet.", { limit: formatCount(formats.XLSX_MAX_ROWS - 1) })}
          </p>
        ) : null}
      </div>
    );
  return (
    <div className="file">
      {format.binary ? <p className="file-note">A Parquet file is no text. These are the columns it will hold, with their types:</p> : null}
      {pieces?.map((piece) => (
        <section key={piece.name} aria-label={piece.name}>
          <h2>
            <span translate="no">{piece.name}</span>
            <small translate="no">{format.binary || piece.rows <= LINES ? rowCount(piece.rows) : t("The first {number} rows", { number: formatCount(LINES) })}</small>
          </h2>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: wide lines have to be scrolled with the keyboard */}
          <pre tabIndex={0} dir="ltr">
            {piece.text.trimEnd()}
          </pre>
        </section>
      )) ?? <p className="file-note">One moment.</p>}
    </div>
  );
}

type SettingsProps = {
  options: ExportOptions;
  /** How many tables the schema has. */
  many: number;
  /** The name of the table on the screen. */
  table: CompiledTable;
  sizes: Partial<Record<string, number>>;
  /** The sizes were counted, not worked out from a part of the rows. */
  exact: boolean;
  toDisk: boolean;
  onOptions: (next: ExportOptions) => void;
  onToDisk: (next: boolean) => void;
};

const DELIMITERS = [
  { value: ",", label: "Comma  ," },
  { value: ";", label: "Semicolon  ;" },
  { value: "|", label: "Pipe  |" },
  { value: "\t", label: "Tab" },
];

/** Everything that can be set for the file. */
export function FileSettings({ options, many, table, sizes, exact, toDisk, onOptions, onToDisk }: SettingsProps) {
  useLocale();
  const id = useId();
  const mounted = useMounted();
  const patch = <K extends "csv" | "json" | "sql" | "xml" | "xlsx" | "typescript" | "prisma" | "parquet">(key: K, value: Partial<ExportOptions[K]>) => onOptions({ ...options, [key]: { ...options[key], ...value } });
  const { format, csv, json, sql, xml, xlsx, typescript, prisma, parquet } = options;
  return (
    <section className="back" aria-label="Settings for the file">
      <div className="back-body">
        <fieldset className="formats">
          <legend className="label">Output format</legend>
          {FORMATS.map((one) => (
            <label key={one.id}>
              <input type="radio" className="unseen" name={`${id}-format`} checked={one.id === format} onChange={() => onOptions({ ...options, format: one.id })} />
              <span>{one.label}</span>
              <small className="numbers" translate="no">
                {sizes[one.id] === undefined ? "" : formatBytes(sizes[one.id] as number)}
              </small>
            </label>
          ))}
          {exact ? null : <p className="hint">Sizes are estimates until the file is made.</p>}
        </fieldset>
        {format === "csv" || format === "tsv" ? (
          <>
            {format === "csv" ? <Pick label="Delimiter" value={csv.delimiter} choices={DELIMITERS} onPick={(delimiter) => patch("csv", { delimiter })} /> : null}
            <Pick
              label="Quotes"
              value={csv.quoting}
              choices={[
                { value: "minimal", label: "Only where needed" },
                { value: "strings", label: "Around all text" },
                { value: "all", label: "Around every value" },
              ]}
              onPick={(quoting) => patch("csv", { quoting })}
            />
            <Pick
              label="Line endings"
              value={csv.lineEnding}
              choices={[
                { value: "lf", label: "LF (Unix, macOS)" },
                { value: "crlf", label: "CRLF (Windows)" },
              ]}
              onPick={(lineEnding) => patch("csv", { lineEnding })}
            />
            <Write label="Blank as" value={csv.nullText} placeholder={t("(empty)")} onWrite={(nullText) => patch("csv", { nullText })} />
            <Tick label="Header row" checked={csv.header} onTick={(header) => patch("csv", { header })} />
            <Tick label="Byte order mark" hint="Helps Excel read accented letters." checked={csv.bom} onTick={(bom) => patch("csv", { bom })} />
          </>
        ) : null}
        {format === "json" ? (
          <>
            <Pick
              label="Layout"
              value={json.layout}
              choices={[
                { value: "array", label: "Array of objects" },
                { value: "ndjson", label: "One object per line (NDJSON)" },
              ]}
              onPick={(layout) => patch("json", { layout })}
            />
            {json.layout === "array" ? <Tick label="Pretty-print" checked={json.pretty} onTick={(pretty) => patch("json", { pretty })} /> : null}
            <Tick label="Nest dotted names" hint="address.city becomes { address: { city } }." checked={json.nested} onTick={(nested) => patch("json", { nested })} />
            <Tick label="Leave blanks out" hint="Otherwise blanks are written as null." checked={json.omitNull} onTick={(omitNull) => patch("json", { omitNull })} />
          </>
        ) : null}
        {format === "sql" ? (
          <>
            <Pick
              label="Dialect"
              value={sql.dialect}
              choices={[
                { value: "postgres", label: "PostgreSQL" },
                { value: "mysql", label: "MySQL / MariaDB" },
                { value: "sqlite", label: "SQLite" },
              ]}
              onPick={(dialect) => patch("sql", { dialect })}
            />
            <div className="option">
              <label className="label" htmlFor={`${id}-batch`}>
                Rows per INSERT
              </label>
              <NumberField id={`${id}-batch`} value={sql.batch} whole min={1} max={10_000} onValue={(batch) => patch("sql", { batch: batch ?? 1 })} />
            </div>
            <Tick label="CREATE TABLE" checked={sql.createTable} onTick={(createTable) => patch("sql", { createTable })} />
            {many > 1 ? <Tick label="Foreign keys" hint="Declares the keys between tables when both of them are in the file." checked={sql.foreignKeys} disabled={!sql.createTable} onTick={(foreignKeys) => patch("sql", { foreignKeys })} /> : null}
            <Tick label="DROP TABLE IF EXISTS first" checked={sql.dropTable} onTick={(dropTable) => patch("sql", { dropTable })} />
            <Tick label="Wrap in a transaction" checked={sql.transaction} onTick={(transaction) => patch("sql", { transaction })} />
          </>
        ) : null}
        {format === "xml" ? (
          <>
            <Write label="Root element" value={xml.root} placeholder={table.name || "rows"} onWrite={(root) => patch("xml", { root })} />
            <Write label="Row element" value={xml.row} placeholder="row" onWrite={(row) => patch("xml", { row })} />
            <Tick label="XML declaration" checked={xml.declaration} onTick={(declaration) => patch("xml", { declaration })} />
            <Tick label="Indent" checked={xml.indent} onTick={(indent) => patch("xml", { indent })} />
          </>
        ) : null}
        {format === "xlsx" ? <Tick label="Dates that count" hint="Excel can sort and count with them. Otherwise dates are written as text." checked={xlsx.dates} onTick={(dates) => patch("xlsx", { dates })} /> : null}
        {format === "typescript" ? (
          <>
            <Tick label="The rows too" hint="Otherwise the file only holds the types." checked={typescript.values} onTick={(values) => patch("typescript", { values })} />
            <Tick label="Dates as Date objects" checked={typescript.dates} onTick={(dates) => patch("typescript", { dates })} />
          </>
        ) : null}
        {format === "prisma" ? (
          <>
            <Tick label="Models for schema.prisma" hint="They stand in a comment at the top of the file." checked={prisma.models} onTick={(models) => patch("prisma", { models })} />
            <Tick label="Empty the tables first" hint="The script deletes all rows of these tables before it adds new ones." checked={prisma.empty} onTick={(empty) => patch("prisma", { empty })} />
            <Write label="Import PrismaClient from" value={prisma.client} placeholder="@prisma/client" onWrite={(client) => patch("prisma", { client })} />
          </>
        ) : null}
        {format === "parquet" ? <Tick label="Compress" hint="Much smaller files. DuckDB, Spark and pandas read them just the same." checked={parquet.compress} onTick={(compress) => patch("parquet", { compress })} /> : null}
        {many > 1 ? (
          <Tick
            label="All tables"
            hint={options.allTables && isPacked(options, many) ? "This format holds one table per file, so you get a ZIP with a file for each." : "Otherwise the file holds only the table that is open."}
            checked={options.allTables}
            onTick={(allTables) => onOptions({ ...options, allTables })}
          />
        ) : null}
        {mounted && canStreamToDisk() ? <Tick label="Save straight to disk" hint="Pick the file first; rows are written as they are made. Best for very large exports." checked={toDisk} onTick={onToDisk} /> : null}
      </div>
    </section>
  );
}

function Tick({ label, hint, checked, disabled, onTick }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onTick: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="option">
      <label className="switch">
        <span className="label">{label}</span>
        <input type="checkbox" checked={checked} disabled={disabled} aria-describedby={hint ? id : undefined} onChange={(event) => onTick(event.currentTarget.checked)} />
      </label>
      {hint ? (
        <p id={id} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Pick<T extends string>({ label, value, choices, onPick }: { label: string; value: T; choices: readonly { value: T; label: string }[]; onPick: (value: T) => void }) {
  const id = useId();
  return (
    <div className="option">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="field" value={value} onChange={(event) => onPick(event.currentTarget.value as T)}>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Write({ label, value, placeholder, onWrite }: { label: string; value: string; placeholder: ReactNode & string; onWrite: (value: string) => void }) {
  const id = useId();
  return (
    <div className="option">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="field code" dir="ltr" spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={120} placeholder={placeholder} value={value} onChange={(event) => onWrite(event.currentTarget.value)} />
    </div>
  );
}
