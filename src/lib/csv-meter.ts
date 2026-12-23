import type { CompiledTable, RowReader } from "./seedmill/compile";
import { DEFAULT_EXPORT_OPTIONS } from "./seedmill/formats/options";
import { csvWriter, type TableWriter } from "./seedmill/formats/text";

const STEP = 100;
const encoder = new TextEncoder();

/** Counts the bytes of a table as CSV. It writes the real rows and remembers how far it came, so going back costs nothing. */
export class CsvMeter {
  private readonly writer: TableWriter;
  private readonly reader: RowReader;
  /** Bytes of the head and of the first 100, 200, 300 … rows. */
  private readonly marks: number[];

  constructor(table: CompiledTable) {
    this.writer = csvWriter(table.columns, DEFAULT_EXPORT_OPTIONS.csv);
    this.reader = table.createReader();
    this.marks = [encoder.encode(this.writer.head()).length];
  }

  private size(from: number, to: number): number {
    const rows = [];
    for (let row = from; row < to; row++) rows.push(this.reader.row(row));
    return encoder.encode(this.writer.rows(rows)).length;
  }

  /** The size of a file with this many rows. Null when the time was up before they were counted. */
  bytes(rows: number, until = Infinity): number | null {
    const full = Math.floor(rows / STEP);
    while (this.marks.length <= full) {
      if (performance.now() > until) return null;
      const from = (this.marks.length - 1) * STEP;
      this.marks.push(this.marks[this.marks.length - 1] + this.size(from, from + STEP));
    }
    return this.marks[full] + this.size(full * STEP, rows);
  }
}
