// Everything that takes longer than a blink: whole files, checked keys, counted weeds.
import { estimateSize, exportTables, type ExportOptions, type FormatId, generateOutput, type SizeEstimate } from "@/lib/seedmill/formats";
import { csvField } from "@/lib/seedmill/formats/text";
import { checkLink, type LinkReport, relationsOf } from "@/lib/seedmill/relations";
import type { SchemaSpec, Value } from "@/lib/seedmill/types";
import { countWeeds, growGarden, type WeedCounts, weedsOf } from "@/lib/seedmill/weeds";

export type Job =
  | { job: "export"; schema: SchemaSpec; activeTable: number; options: ExportOptions }
  /** What was planted where, as a CSV file. */
  | { job: "answers"; schema: SchemaSpec }
  /** How large the file would get in each of these formats. */
  | { job: "sizes"; schema: SchemaSpec; activeTable: number; options: ExportOptions; formats: readonly FormatId[] }
  | { job: "links"; schema: SchemaSpec }
  | { job: "weeds"; schema: SchemaSpec };

export interface Harvested {
  rows: number;
  bytes: number;
  ms: number;
  /** Texts that were too long for a cell of an Excel sheet. */
  cut: number;
  /** Values that do not fit the type of their column. */
  unfit: number;
}
/** What each job hands back at the end. */
export interface Results {
  export: Harvested;
  answers: Harvested;
  sizes: Record<string, SizeEstimate>;
  links: LinkReport[];
  weeds: WeedCounts[];
}

export type Request = { type: "start"; job: Job } | { type: "ack" };
export type Reply = { type: "piece"; data: ArrayBuffer; rows: number } | { type: "done"; result: Results[Job["job"]] } | { type: "failed"; message: string };

const scope = self as unknown as {
  postMessage(message: Reply, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
};

const PIECE_BYTES = 1 << 20;
const encoder = new TextEncoder();
let acknowledge: (() => void) | null = null;

/** Collects output into pieces of about a megabyte. It waits after each one, so it never runs ahead of the page or the disk. */
class Pipe {
  bytes = 0;
  rows = 0;
  private parts: Uint8Array[] = [];
  private held = 0;

  async write(output: string | Uint8Array, rows: number): Promise<void> {
    const data = typeof output === "string" ? encoder.encode(output) : output;
    this.parts.push(data);
    this.held += data.length;
    this.bytes += data.length;
    this.rows = rows;
    if (this.held >= PIECE_BYTES) await this.flush();
  }

  async flush(): Promise<void> {
    if (!this.held) return;
    const merged = new Uint8Array(this.held);
    let offset = 0;
    for (const part of this.parts) {
      merged.set(part, offset);
      offset += part.length;
    }
    this.parts = [];
    this.held = 0;
    const acked = new Promise<void>((resolve) => (acknowledge = resolve));
    scope.postMessage({ type: "piece", data: merged.buffer, rows: this.rows }, [merged.buffer]);
    await acked;
  }
}

async function exportFile({ schema, activeTable, options }: Extract<Job, { job: "export" }>): Promise<Harvested> {
  const started = performance.now();
  const pipe = new Pipe();
  const output = generateOutput(exportTables(growGarden(schema), activeTable, options), options, { chunkRows: 1000 });
  for (;;) {
    const { value, done } = output.next();
    if (done) {
      await pipe.flush();
      return { rows: pipe.rows, bytes: pipe.bytes, ms: Math.round(performance.now() - started), ...value };
    }
    await pipe.write(value.data, value.rowsDone);
  }
}

async function answerKey({ schema }: Extract<Job, { job: "answers" }>): Promise<Harvested> {
  const started = performance.now();
  const pipe = new Pipe();
  const cell = (value: Value | undefined) => (value === null || value === undefined ? "" : csvField(String(value), ","));
  await pipe.write("table,row,column,weed,planted,original,repeats_row\n", 0);
  let count = 0;
  let lines = "";
  for (const table of growGarden(schema).tables) {
    for (const weed of weedsOf(table)) {
      const column = weed.column < 0 ? "" : csvField(table.columns[weed.column].name, ",");
      lines += `${csvField(table.name, ",")},${weed.row + 1},${column},${weed.kind},${cell(weed.after)},${cell(weed.before)},${weed.of === undefined ? "" : weed.of + 1}\n`;
      count += 1;
      if (count % 1000 === 0) {
        await pipe.write(lines, count);
        lines = "";
      }
    }
  }
  await pipe.write(lines, count);
  await pipe.flush();
  return { rows: count, bytes: pipe.bytes, ms: Math.round(performance.now() - started), cut: 0, unfit: 0 };
}

async function work(job: Job): Promise<Results[Job["job"]]> {
  if (job.job === "export") return exportFile(job);
  if (job.job === "answers") return answerKey(job);
  const grown = growGarden(job.schema);
  const { tables } = grown;
  if (job.job === "sizes") {
    return Object.fromEntries(
      job.formats.map((format) => {
        const options = { ...job.options, format };
        return [format, estimateSize(exportTables(grown, job.activeTable, options), options)];
      }),
    );
  }
  if (job.job === "links") return relationsOf(tables).map((relation) => checkLink(tables, relation));
  return tables.map((table) => countWeeds(table));
}

scope.onmessage = ({ data }) => {
  if (data.type === "ack") {
    const resolve = acknowledge;
    acknowledge = null;
    resolve?.();
    return;
  }
  work(data.job).then(
    (result) => scope.postMessage({ type: "done", result }),
    (error: unknown) => scope.postMessage({ type: "failed", message: error instanceof Error ? error.message : "Generation failed." }),
  );
};
