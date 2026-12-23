"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { save, toast } from "@/kit";
import { fileMime, formatOf } from "@/lib/seedmill/formats/options";
import { run } from "./mill";
import type { Harvested, Job } from "./mill.worker";

export type ExportState =
  | { status: "idle" }
  | { status: "running"; rowsDone: number; totalRows: number; bytes: number; name: string; toDisk: boolean }
  | ({ status: "done"; name: string; toDisk: boolean } & Harvested)
  | { status: "cancelled" }
  | { status: "failed"; message: string };

export interface ExportRequest {
  job: Extract<Job, { job: "export" | "answers" }>;
  /** Rows to come, for the progress bar. */
  totalRows: number;
  name: string;
  mime?: string;
  /** Write into a file that somebody picks, instead of collecting everything first. */
  toDisk?: boolean;
  /** Apps to offer the file to once it is saved. */
  next?: readonly string[];
}

/** The parts of the File System Access API that are used here. Only Chromium has it. */
interface FileWritable {
  write(data: ArrayBuffer): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface PickerWindow {
  showSaveFilePicker?: (options: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<FileWritable> }>;
}

export const canStreamToDisk = (): boolean => typeof (window as PickerWindow).showSaveFilePicker === "function";

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/** The file as it comes out of the worker, in one Blob. */
export async function harvest(job: ExportRequest["job"], name: string, signal?: AbortSignal): Promise<File> {
  const parts: Blob[] = [];
  await run(job, { signal, onPiece: (data) => void parts.push(new Blob([data])) });
  return new File(parts, name, { type: job.job === "export" ? fileMime(job.options, job.options.allTables ? job.schema.tables.length : 1) : "text/csv;charset=utf-8" });
}

/**
 * Makes files in a worker. The output comes in pieces. Each piece goes into the chosen file, or into a
 * Blob that the browser may keep on disk, so the page never holds the whole file as one text.
 */
export function useExport() {
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const going = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    if (!going.current) return;
    going.current.abort();
    going.current = null;
    setState({ status: "cancelled" });
  }, []);
  // Somebody leaves the page: the half file goes with them.
  useEffect(() => () => going.current?.abort(), []);

  const reset = useCallback(() => setState((now) => (now.status === "running" ? now : { status: "idle" })), []);

  const start = useCallback(async ({ job, totalRows, name, mime, toDisk = false, next }: ExportRequest): Promise<void> => {
    // A second click does not start a second file, and does not stop the first.
    if (going.current) return;
    const control = new AbortController();
    going.current = control;
    const mine = () => going.current === control;
    const type = mime ?? (job.job === "export" ? fileMime(job.options, job.options.allTables ? job.schema.tables.length : 1) : "text/csv;charset=utf-8");
    let writable: FileWritable | null = null;
    try {
      if (toDisk) {
        const label = job.job === "export" ? t(`${formatOf(job.options.format).label} file`) : t("CSV file");
        try {
          const handle = await (window as PickerWindow).showSaveFilePicker?.({ suggestedName: name, types: [{ description: label, accept: { [type.split(";")[0]]: [`.${name.split(".").pop()}`] } }] });
          writable = (await handle?.createWritable()) ?? null;
        } catch (error) {
          going.current = null;
          // Closing the window that asks where to put the file is an answer, not an error.
          if (!isAbort(error)) setState({ status: "failed", message: "The file could not be opened for writing." });
          return;
        }
        if (!writable) {
          going.current = null;
          return;
        }
      }
      const parts: Blob[] = [];
      let bytes = 0;
      setState({ status: "running", rowsDone: 0, totalRows, bytes, name, toDisk });
      const onPiece = async (data: ArrayBuffer, rowsDone: number) => {
        bytes += data.byteLength;
        if (writable) await writable.write(data);
        else parts.push(new Blob([data]));
        if (mine()) setState({ status: "running", rowsDone, totalRows, bytes, name, toDisk });
      };
      const result = await run(job, { signal: control.signal, onPiece });
      if (writable) await writable.close();
      else save(new Blob(parts, { type }), name, { next });
      if (writable) toast.success(t("Saved {name}", { name }));
      if (mine()) setState({ status: "done", name, toDisk, ...result });
    } catch (error) {
      // What was written so far is thrown away: half an export must not look like a whole one.
      writable?.abort().catch(() => undefined);
      if (!mine()) return;
      const known = error instanceof Error && !(error instanceof DOMException) && !(error instanceof RangeError);
      setState({
        status: "failed",
        message: known ? error.message : writable ? "Writing to the file failed. The disk may be full." : "The browser ran out of memory while collecting the file. Try fewer rows, or save straight to disk.",
      });
    } finally {
      if (mine()) going.current = null;
    }
  }, []);

  return { state, start, cancel, reset };
}
