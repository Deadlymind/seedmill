"use client";
import { FileUp } from "lucide-react";
import { type ReactNode, useId } from "react";
import { t } from "@/i18n";
import { isolate } from "@/lib/format";
import { useLocale } from "@/use-locale";
import { Order } from "./order";
import { SAMPLES } from "./samples";
import type { Reading, Source } from "./use-reader";

export const READ_FILES = ".sql,.csv,.tsv,.json,.ndjson,.jsonl,.ts,.prisma,.txt,text/csv,application/json,application/sql,text/plain";
/** A field with more letters than this would make the page slow. The rest is read all the same. */
const SHOWN = 60_000;

type Props = {
  source: Source;
  reading: Reading;
  reads: boolean;
  onText: (text: string, file?: string) => void;
  onPick: () => void;
  /** What can be done with the tables. */
  children: ReactNode;
};

/** A field for a schema or a sample, and next to it the packets that would grow it. */
export function Reader({ source, reading, reads, onText, onPick, children }: Props) {
  useLocale();
  const id = useId();
  const long = source.text.length > SHOWN;
  const sample = SAMPLES.find((one) => one.text === source.text)?.id;
  return (
    <div className="reader">
      <div className="reader-text">
        <div className="reader-head">
          <label className="label" htmlFor={id}>
            {source.file ? <span data-user-content="">{source.file}</span> : "Your schema or sample"}
          </label>
          <button type="button" className="btn small" onClick={onPick}>
            <FileUp size={17} aria-hidden="true" />
            Open a file
          </button>
        </div>
        <textarea
          id={id}
          className="field code"
          dir="ltr"
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          placeholder={"CREATE TABLE …"}
          readOnly={long}
          value={long ? source.text.slice(0, SHOWN) : source.text}
          onChange={(event) => onText(event.currentTarget.value)}
        />
        {long ? <p className="hint">{t("This is only the beginning. SeedMill read more of {name} than it shows here.", { name: isolate(source.file ?? t("your text")) })}</p> : null}
        <div className="reader-samples" role="group" aria-label="Samples">
          <span>Try a sample</span>
          {SAMPLES.map(({ id: one, label, text }) => (
            <button key={one} type="button" className="linklike" aria-pressed={sample === one} translate="no" onClick={() => onText(text)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="reader-order" aria-live="polite" aria-busy={reads}>
        {reading === null && source.file && !reads ? (
          <p className="reader-none wrong" translate="no">
            {t("{name} is empty.", { name: isolate(source.file) })}
          </p>
        ) : reading === null ? (
          <p className="reader-none">Paste a CREATE TABLE script, a Prisma model, a TypeScript type, a JSON Schema, or a few rows of CSV or JSON. The packets for it appear here.</p>
        ) : "wrong" in reading ? (
          <p className="reader-none wrong">{reading.wrong}</p>
        ) : (
          <Order read={reading.read} />
        )}
        {children}
      </div>
    </div>
  );
}
