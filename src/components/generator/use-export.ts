"use client";

import { t } from "@/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { FORMATS, type ExportOptions } from "@/lib/seedmill/formats";
import type { SchemaSpec } from "@/lib/seedmill/types";
import type { WorkerRequest, WorkerResponse } from "./generate.worker";

export type ExportState =
  | { status: "idle" }
  | { status: "running"; rowsDone: number; totalRows: number; bytes: number; fileName: string; toDisk: boolean }
  | { status: "done"; rows: number; bytes: number; ms: number; fileName: string; toDisk: boolean }
  | { status: "cancelled" }
  | { status: "error"; message: string };

export interface ExportRequest {
  schema: SchemaSpec;
  activeTable: number;
  options: ExportOptions;
  totalRows: number;
  fileName: string;
  /** Write straight into a file the user picks, instead of collecting the output first. */
  toDisk: boolean;
}

/** The parts of the File System Access API used here. Chromium only. */
interface FileWritable {
  write(data: ArrayBuffer): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}
interface SavePickerWindow {
  showSaveFilePicker?: (options: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<FileWritable> }>;
}

export function canStreamToDisk(): boolean {
  return typeof window !== "undefined" && typeof (window as SavePickerWindow).showSaveFilePicker === "function";
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The browser needs the URL for a moment after the click to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Runs exports in a Web Worker. Output arrives in pieces: each piece is either written to
 * the chosen file or stored as a Blob part (which the browser may keep on disk), so the
 * page never holds the whole file as one string.
 */
export function useExport() {
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const workerRef = useRef<Worker | null>(null);
  const writableRef = useRef<FileWritable | null>(null);

  const stop = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    const writable = writableRef.current;
    writableRef.current = null;
    // Abort discards the partly written file instead of leaving half an export behind.
    writable?.abort().catch(() => {});
  }, []);

  useEffect(() => stop, [stop]);

  const cancel = useCallback(() => {
    stop();
    setState({ status: "cancelled" });
  }, [stop]);

  const reset = useCallback(() => setState((s) => (s.status === "running" ? s : { status: "idle" })), []);

  const start = useCallback(
    async (request: ExportRequest) => {
      stop();
      const format = FORMATS.find((f) => f.id === request.options.format) ?? FORMATS[0];
      let writable: FileWritable | null = null;
      if (request.toDisk) {
        const picker = (window as SavePickerWindow).showSaveFilePicker;
        if (!picker) return;
        try {
          const extension = "." + request.fileName.split(".").pop();
          const handle = await picker({ suggestedName: request.fileName, types: [{ description: t(`${format.label} file`), accept: { [format.mime.split(";")[0]]: [extension] } }] });
          writable = await handle.createWritable();
        } catch (error) {
          // Closing the dialog is not an error.
          if (error instanceof DOMException && error.name === "AbortError") return;
          setState({ status: "error", message: "The file could not be opened for writing." });
          return;
        }
      }
      writableRef.current = writable;

      const worker = new Worker(new URL("./generate.worker.ts", import.meta.url));
      workerRef.current = worker;
      const parts: Blob[] = [];
      let bytes = 0;
      const base = { totalRows: request.totalRows, fileName: request.fileName, toDisk: request.toDisk };
      setState({ status: "running", rowsDone: 0, bytes: 0, ...base });

      const fail = (message: string) => {
        if (workerRef.current !== worker) return;
        stop();
        setState({ status: "error", message });
      };

      worker.onmessage = async (event: MessageEvent<WorkerResponse>) => {
        if (workerRef.current !== worker) return;
        const message = event.data;
        try {
          if (message.type === "chunk") {
            bytes += message.data.byteLength;
            if (writable) await writable.write(message.data);
            else parts.push(new Blob([message.data]));
            if (workerRef.current !== worker) return;
            setState({ status: "running", rowsDone: message.rowsDone, bytes, ...base });
            worker.postMessage({ type: "ack" } satisfies WorkerRequest);
          } else if (message.type === "done") {
            if (writable) {
              writableRef.current = null;
              await writable.close();
            } else downloadBlob(new Blob(parts, { type: format.mime }), request.fileName);
            worker.terminate();
            if (workerRef.current === worker) workerRef.current = null;
            setState({ status: "done", rows: message.rows, bytes: message.bytes, ms: message.ms, fileName: request.fileName, toDisk: request.toDisk });
          } else fail(message.message);
        } catch {
          fail(writable ? "Writing to the file failed. The disk may be full." : "The browser ran out of memory while collecting the file. Try fewer rows, or save straight to disk.");
        }
      };
      worker.onerror = () => fail("The generator stopped unexpectedly.");
      worker.postMessage({ type: "start", schema: request.schema, activeTable: request.activeTable, options: request.options } satisfies WorkerRequest);
    },
    [stop],
  );

  return { state, start, cancel, reset };
}
