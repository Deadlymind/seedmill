"use client";
import { ClipboardCopy, Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { harvest, useExport } from "@/components/mill/use-export";
import { plural, t } from "@/i18n";
import { copy, fileName, SendMenu, toast } from "@/kit";
import { diagnostic } from "@/lib/diagnostic";
import { formatBytes, formatCount, formatDuration, rowCount } from "@/lib/format";
import { useSeen } from "@/lib/hooks";
import { COPY_ROWS, DEFAULT_EXPORT_OPTIONS, type ExportOptions, fileExtension, type FormatId, formatOf, FORMATS } from "@/lib/seedmill/formats/options";
import { portableSchema } from "@/lib/seedmill/schema";
import type { SchemaSpec } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";

/** The harvest of the first garden, made while the page was built, so that it stands there from the start. */
export interface FirstHarvest {
  sizes: Record<FormatId, number>;
  text: string;
}
interface Crop {
  /** The garden this belongs to. */
  of: string;
  sizes: Partial<Record<FormatId, number>>;
  exact: boolean;
}

const LINES = 14;
const ABOUT: Record<FormatId, string> = {
  csv: "Opens everywhere, also in Excel and Google Sheets",
  tsv: "For pasting into a sheet",
  json: "An array with an object for each row",
  sql: "CREATE TABLE and INSERT for PostgreSQL. The generator also writes MySQL and SQLite.",
  xlsx: "Real numbers and dates, a sheet for each table",
  xml: "One element for each row",
  typescript: "An interface and a typed array",
  prisma: "A seed script with the models",
  parquet: "Typed columns for DuckDB, Spark and pandas",
};
const optionsFor = (format: FormatId): ExportOptions => ({ ...DEFAULT_EXPORT_OPTIONS, format, json: { ...DEFAULT_EXPORT_OPTIONS.json, pretty: true } });

/** The garden from above in every format, with the size the file will have. */
export function Harvest({ schema, first, touched }: { schema: SchemaSpec; first: FirstHarvest; touched: boolean }) {
  useLocale();
  const section = useRef<HTMLElement>(null);
  const near = useSeen(section);
  const [format, setFormat] = useState<FormatId>("csv");
  const [crop, setCrop] = useState<Crop | null>(null);
  const [text, setText] = useState<{ of: string; text: string } | null>(null);
  const { state, start } = useExport();
  const garden = useMemo(() => JSON.stringify(portableSchema(schema)), [schema]);
  const empty = schema.tables[0].fields.length === 0;
  const rows = schema.tables[0].rows;

  // The writers for nine formats only come along once somebody gets here.
  useEffect(() => {
    if (!near || !touched || empty) return;
    let active = true;
    const wait = setTimeout(async () => {
      const [{ estimateSize }, { compileSchema }] = await Promise.all([import("@/lib/seedmill/formats"), import("@/lib/seedmill/compile")]);
      const { tables } = compileSchema(schema);
      const sizes: Crop["sizes"] = {};
      let exact = true;
      for (const { id } of FORMATS) {
        // One format at a time, so that the page can answer in between.
        await new Promise((next) => setTimeout(next));
        if (!active) return;
        const size = estimateSize(tables, optionsFor(id));
        sizes[id] = size.bytes;
        exact &&= size.exact;
      }
      setCrop({ of: garden, sizes, exact });
    }, 250);
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [near, touched, empty, schema, garden]);

  const key = `${format} ${garden}`;
  useEffect(() => {
    if (!near || empty || (format === "csv" && !touched)) return;
    let active = true;
    void Promise.all([import("@/lib/seedmill/formats"), import("@/lib/seedmill/compile")]).then(([{ parquetSchema, renderText }, { compileSchema }]) => {
      if (!active) return;
      const { tables } = compileSchema(schema);
      const written = format === "xlsx" ? "" : format === "parquet" ? parquetSchema(tables[0].name, tables[0].columns) : renderText(tables, optionsFor(format), { rowLimit: LINES });
      setText({ of: key, text: written });
    });
    return () => {
      active = false;
    };
  }, [near, empty, format, touched, schema, key]);

  const sizes = touched ? (crop?.sizes ?? {}) : first.sizes;
  const stale = touched && crop?.of !== garden;
  const shown = format === "csv" && !touched ? first.text : text?.of.startsWith(`${format} `) ? text.text : "";
  const options = optionsFor(format);
  const name = fileName("people", fileExtension(options));
  const job = { job: "export", schema, activeTable: 0, options } as const;
  const busy = state.status === "running";
  const copyAll = () => {
    if (rows > COPY_ROWS) {
      toast.error(t("Copy works up to {limit} rows", { limit: formatCount(COPY_ROWS) }), { description: t("Download the file instead.") });
      return;
    }
    const message = plural(rows, "Copied {number} row as {format}", "Copied {number} rows as {format}", { number: formatCount(rows), format: formatOf(format).label });
    void harvest(job, name)
      .then((file) => file.text())
      .then((written) => copy(written, message))
      .catch(() => toast.error(t("The file could not be made.")));
  };
  const sizeOf = (id: FormatId): string => {
    const bytes = sizes[id];
    if (empty || bytes === undefined) return "";
    return touched && crop && !crop.exact ? t("about {size}", { size: formatBytes(bytes) }) : formatBytes(bytes);
  };
  return (
    <section ref={section} className="harvest" aria-labelledby="harvest-title">
      <div className="harvest-head">
        <h2 id="harvest-title">Harvest it as nine kinds of file</h2>
        <p>The files are made on this device, row for row what stands in the bed.</p>
      </div>
      <fieldset className="harvest-list" data-stale={stale ? "" : undefined}>
        <legend className="unseen">Output format</legend>
        {FORMATS.map(({ id, label }) => (
          <label key={id}>
            <input type="radio" name="harvest" className="unseen" checked={format === id} onChange={() => setFormat(id)} />
            <span className="harvest-name">{label}</span>
            <span className="harvest-size numbers" translate="no">
              {sizeOf(id)}
            </span>
            <span className="harvest-about">{ABOUT[id]}</span>
          </label>
        ))}
      </fieldset>
      <div className="harvest-file">
        <p className="harvest-title">
          <span translate="no">{name}</span>
          <span>{rowCount(empty ? 0 : rows)}</span>
        </p>
        {empty ? (
          <p className="harvest-none">There is nothing to harvest. Sow a packet first.</p>
        ) : format === "xlsx" ? (
          <p className="harvest-none">A workbook is no text, so there is nothing to read here. It opens in Excel, LibreOffice and Google Sheets, with numbers and dates that count and sort.</p>
        ) : (
          <pre tabIndex={0} aria-label={t("The first rows as {format}", { format: formatOf(format).label })} dir="ltr">
            {shown.trimEnd()}
          </pre>
        )}
        <div className="row">
          <button type="button" data-once="" className="btn main" disabled={empty} aria-disabled={busy || undefined} onClick={() => void start({ job, totalRows: rows, name, next: format === "json" ? ["jsonlens"] : format === "csv" ? ["cleansheet", "chartsnap"] : undefined })}>
            <Download size={20} aria-hidden="true" />
            {t(`Download ${formatOf(format).label}`)}
          </button>
          {formatOf(format).binary ? null : (
            <button type="button" data-once="" className="btn" disabled={empty} aria-disabled={rows > COPY_ROWS || undefined} onClick={copyAll}>
              <ClipboardCopy size={18} aria-hidden="true" />
              Copy
            </button>
          )}
          <SendMenu className="btn" like={{ name, type: formatOf(format).mime }} make={async () => [await harvest(job, name)]} idle={empty ? t("There is nothing to harvest. Sow a packet first.") : undefined} />
        </div>
        <p className="harvest-state" role="status">
          {busy ? t("{done} of {total} rows, {size}", { done: formatCount(state.rowsDone), total: formatCount(state.totalRows), size: formatBytes(state.bytes) }) : null}
          {state.status === "done" ? t("Downloaded {file}: {rows}, {size}, in {time}.", { file: state.name, rows: rowCount(state.rows), size: formatBytes(state.bytes), time: formatDuration(state.ms) }) : null}
          {state.status === "failed" ? <span translate="no">{diagnostic(state.message)}</span> : null}
        </p>
      </div>
    </section>
  );
}
