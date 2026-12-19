import { compileSchema } from "../../lib/seedmill/compile";
import { exportTables, generateOutput, type ExportOptions } from "../../lib/seedmill/formats";
import type { SchemaSpec } from "../../lib/seedmill/types";

/**
 * Generates an export off the main thread. Output is sent back in pieces of about a
 * megabyte; the worker waits for an "ack" after each piece, so it never runs ahead of
 * what the page (or the disk) can take.
 */

export type WorkerRequest = { type: "start"; schema: SchemaSpec; activeTable: number; options: ExportOptions } | { type: "ack" };

export type WorkerResponse =
  | { type: "chunk"; data: ArrayBuffer; rowsDone: number }
  | { type: "done"; rows: number; bytes: number; ms: number }
  | { type: "error"; message: string };

const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const PIECE_BYTES = 1 << 20;
let acknowledge: (() => void) | null = null;

async function run(schema: SchemaSpec, activeTable: number, options: ExportOptions) {
  const started = performance.now();
  const compiled = compileSchema(schema);
  const tables = exportTables(compiled, activeTable, options);
  const encoder = new TextEncoder();
  let parts: Uint8Array[] = [];
  let buffered = 0;
  let bytes = 0;
  let rows = 0;

  const flush = async () => {
    if (buffered === 0) return;
    const merged = new Uint8Array(buffered);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.length;
    }
    parts = [];
    buffered = 0;
    const acked = new Promise<void>((resolve) => (acknowledge = resolve));
    scope.postMessage({ type: "chunk", data: merged.buffer, rowsDone: rows }, [merged.buffer]);
    await acked;
  };

  for (const piece of generateOutput(tables, options, { chunkRows: 1000 })) {
    const data = typeof piece.data === "string" ? encoder.encode(piece.data) : piece.data;
    parts.push(data);
    buffered += data.length;
    bytes += data.length;
    rows = piece.rowsDone;
    if (buffered >= PIECE_BYTES) await flush();
  }
  await flush();
  scope.postMessage({ type: "done", rows, bytes, ms: Math.round(performance.now() - started) });
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === "ack") {
    const resolve = acknowledge;
    acknowledge = null;
    resolve?.();
    return;
  }
  run(message.schema, message.activeTable, message.options).catch((error: unknown) => {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : "Generation failed." });
  });
};
