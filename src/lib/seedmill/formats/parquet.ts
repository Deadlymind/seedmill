import { gzipSync } from "fflate";
import type { Column } from "../compile";
import { parseDateInput, parseTimeInput } from "../datefmt";
import type { Value } from "../types";

/**
 * A small writer for Apache Parquet: one page per column and row group, plain encoding, GZIP pages.
 * That is the part of the format that every reader understands (DuckDB, pandas, Spark, Arrow).
 */

const MAGIC = Uint8Array.of(0x50, 0x41, 0x52, 0x31); // PAR1
export const PARQUET_GROUP = 50_000;

/** Physical types, from parquet.thrift. */
const BOOLEAN = 0;
const INT32 = 1;
const INT64 = 2;
const DOUBLE = 5;
const BYTES = 6;

interface Kind {
  type: number;
  /** ConvertedType, for older readers. */
  converted?: number;
  /** LogicalType, for newer ones. */
  logical?: (out: Thrift) => void;
  /** The value as it is stored, or undefined when it does not fit into this column. */
  read(value: Value): number | string | boolean | undefined;
}

const MILLIS = (out: Thrift): void => {
  out.begin(2).begin(1).end().end();
};
const moment = (utc: boolean, field: number) => (out: Thrift): void => {
  out.begin(field).bool(1, utc);
  MILLIS(out);
  out.end();
};
const time = (read: (text: string) => number) => (value: Value): number | undefined => {
  const at = typeof value === "string" ? read(value) : NaN;
  return Number.isNaN(at) ? undefined : at;
};

const TEXT: Kind = { type: BYTES, converted: 0, logical: (out) => void out.begin(1).end(), read: (value) => (value === null ? undefined : String(value)) };
const FLOAT: Kind = { type: DOUBLE, read: (value) => (typeof value === "number" ? value : undefined) };

function kindOf(column: Column): Kind {
  switch (column.kind) {
    case "integer":
    case "bigint":
      // A formula can bring a fraction after thousands of whole numbers. A DOUBLE holds both.
      if (column.loose) return FLOAT;
      return { type: column.kind === "integer" ? INT32 : INT64, read: (value) => (typeof value === "number" && Number.isInteger(value) ? value : undefined) };
    case "number":
      return FLOAT;
    case "boolean":
      return { type: BOOLEAN, read: (value) => (typeof value === "boolean" ? value : undefined) };
    case "date":
      return { type: INT32, converted: 6, logical: (out) => void out.begin(6).end(), read: time((text) => Math.floor(parseDateInput(text) / 86_400_000)) };
    case "datetime":
      return { type: INT64, converted: 9, logical: moment(false, 8), read: time(parseDateInput) };
    case "datetimetz":
      return { type: INT64, converted: 9, logical: moment(true, 8), read: time(parseDateInput) };
    case "time":
      return { type: INT32, converted: 7, logical: moment(false, 7), read: time((text) => parseTimeInput(text) * 1000) };
    default:
      return TEXT;
  }
}

/** Thrift's compact protocol, as far as the headers of a Parquet file need it. */
export class Thrift {
  private readonly bytes: number[] = [];
  private last = 0;
  private readonly outer: number[] = [];

  private varint(value: number): void {
    let rest = value;
    // Sizes and places in the file can be larger than 32 bits, so no bit operations here.
    while (rest >= 128) {
      this.bytes.push((rest % 128) | 128);
      rest = Math.floor(rest / 128);
    }
    this.bytes.push(rest);
  }

  private field(id: number, type: number): void {
    const step = id - this.last;
    if (step > 0 && step < 16) this.bytes.push((step << 4) | type);
    else {
      this.bytes.push(type);
      this.varint(id * 2);
    }
    this.last = id;
  }

  /** None of the numbers in these headers is below zero, so zigzag is a doubling. */
  i32(id: number, value: number): this {
    this.field(id, 5);
    this.varint(value * 2);
    return this;
  }

  i64(id: number, value: number): this {
    this.field(id, 6);
    this.varint(value * 2);
    return this;
  }

  bool(id: number, value: boolean): this {
    this.field(id, value ? 1 : 2);
    return this;
  }

  private raw(text: string): void {
    const encoded = new TextEncoder().encode(text);
    this.varint(encoded.length);
    for (const byte of encoded) this.bytes.push(byte);
  }

  text(id: number, value: string): this {
    this.field(id, 8);
    this.raw(value);
    return this;
  }

  private list(id: number, count: number, type: number): void {
    this.field(id, 9);
    if (count < 15) this.bytes.push((count << 4) | type);
    else {
      this.bytes.push(0xf0 | type);
      this.varint(count);
    }
  }

  numbers(id: number, values: readonly number[]): this {
    this.list(id, values.length, 5);
    for (const value of values) this.varint(value * 2);
    return this;
  }

  texts(id: number, values: readonly string[]): this {
    this.list(id, values.length, 8);
    for (const value of values) this.raw(value);
    return this;
  }

  structs<T>(id: number, values: readonly T[], write: (value: T) => void): this {
    this.list(id, values.length, 12);
    for (const value of values) {
      this.outer.push(this.last);
      this.last = 0;
      write(value);
      this.end();
    }
    return this;
  }

  begin(id: number): this {
    this.field(id, 12);
    this.outer.push(this.last);
    this.last = 0;
    return this;
  }

  end(): this {
    this.bytes.push(0);
    this.last = this.outer.pop() ?? 0;
    return this;
  }

  /** The finished header. */
  done(): Uint8Array {
    this.bytes.push(0);
    return Uint8Array.from(this.bytes);
  }
}

/** The values of one page, one after the other. */
function plain(kind: Kind, values: readonly (number | string | boolean)[]): Uint8Array {
  const { length } = values;
  if (kind.type === BYTES) {
    const encoder = new TextEncoder();
    const texts = values.map((value) => encoder.encode(value as string));
    const out = new Uint8Array(texts.reduce((sum, text) => sum + 4 + text.length, 0));
    const view = new DataView(out.buffer);
    let at = 0;
    for (const text of texts) {
      view.setUint32(at, text.length, true);
      out.set(text, at + 4);
      at += 4 + text.length;
    }
    return out;
  }
  if (kind.type === BOOLEAN) {
    const out = new Uint8Array(Math.ceil(length / 8));
    for (let i = 0; i < length; i++) if (values[i]) out[i >> 3] |= 1 << (i & 7);
    return out;
  }
  const size = kind.type === INT32 ? 4 : 8;
  const out = new Uint8Array(length * size);
  const view = new DataView(out.buffer);
  for (let i = 0; i < length; i++) {
    const value = values[i] as number;
    if (kind.type === INT32) view.setInt32(i * 4, value, true);
    else if (kind.type === DOUBLE) view.setFloat64(i * 8, value, true);
    else {
      const high = Math.floor(value / 4294967296);
      view.setUint32(i * 8, value - high * 4294967296, true);
      view.setInt32(i * 8 + 4, high, true);
    }
  }
  return out;
}

/** One bit per row: is there a value? As a single bit-packed run, with its length in front. */
function presence(present: readonly boolean[]): Uint8Array {
  const groups = Math.ceil(present.length / 8);
  const head: number[] = [];
  let rest = groups * 2 + 1;
  while (rest >= 128) {
    head.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  head.push(rest);
  const out = new Uint8Array(4 + head.length + groups);
  new DataView(out.buffer).setUint32(0, head.length + groups, true);
  out.set(head, 4);
  for (let i = 0; i < present.length; i++) if (present[i]) out[4 + head.length + (i >> 3)] |= 1 << (i & 7);
  return out;
}

const join = (parts: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

interface Chunk {
  at: number;
  plainSize: number;
  size: number;
  rows: number;
}

export class ParquetStream {
  private readonly kinds: Kind[];
  /** A formula may leave a value out that does not fit, so its column always allows blanks. */
  private readonly optional: boolean[];
  private waiting: Value[][] = [];
  private readonly groups: { rows: number; chunks: Chunk[] }[] = [];
  private rows = 0;
  private at = 0;
  private pending: Uint8Array[] = [];
  /** Values that were left blank because they do not fit into their column. */
  unfit = 0;

  constructor(
    private readonly columns: readonly Column[],
    private readonly compress: boolean,
  ) {
    this.kinds = columns.map(kindOf);
    this.optional = columns.map((column) => column.nullable || column.loose === true);
    this.push(MAGIC);
  }

  private push(bytes: Uint8Array): void {
    this.pending.push(bytes);
    this.at += bytes.length;
  }

  take(): Uint8Array[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  writeRows(rows: Value[][]): void {
    for (const row of rows) this.waiting.push(row);
    while (this.waiting.length >= PARQUET_GROUP) {
      this.group(this.waiting.slice(0, PARQUET_GROUP));
      this.waiting = this.waiting.slice(PARQUET_GROUP);
    }
  }

  private group(rows: Value[][]): void {
    const chunks = this.kinds.map((kind, i): Chunk => {
      const present: boolean[] = [];
      const values: (number | string | boolean)[] = [];
      for (const row of rows) {
        const raw = row[i];
        const value = raw === null ? undefined : kind.read(raw);
        if (value === undefined) {
          if (raw !== null) this.unfit++;
          if (!this.optional[i]) throw new Error("The generator stopped unexpectedly.");
          present.push(false);
        } else {
          present.push(true);
          values.push(value);
        }
      }
      const body = plain(kind, values);
      const page = this.optional[i] ? join([presence(present), body]) : body;
      const packed = this.compress ? gzipSync(page, { level: 5, mtime: 0 }) : page;
      const head = new Thrift().i32(1, 0).i32(2, page.length).i32(3, packed.length);
      head.begin(5).i32(1, rows.length).i32(2, 0).i32(3, 3).i32(4, 3).end();
      const header = head.done();
      const chunk = { at: this.at, plainSize: header.length + page.length, size: header.length + packed.length, rows: rows.length };
      this.push(header);
      this.push(packed);
      return chunk;
    });
    this.groups.push({ rows: rows.length, chunks });
    this.rows += rows.length;
  }

  end(): void {
    if (this.waiting.length) this.group(this.waiting);
    this.waiting = [];
    const meta = new Thrift().i32(1, 1);
    const schema = [null, ...this.columns];
    meta.structs(2, schema, (column) => {
      if (!column) {
        meta.text(4, "schema").i32(5, this.columns.length);
        return;
      }
      const i = this.columns.indexOf(column);
      const kind = this.kinds[i];
      meta.i32(1, kind.type).i32(3, this.optional[i] ? 1 : 0).text(4, column.name);
      if (kind.converted !== undefined) meta.i32(6, kind.converted);
      if (kind.logical) {
        meta.begin(10);
        kind.logical(meta);
        meta.end();
      }
    });
    meta.i64(3, this.rows);
    meta.structs(4, this.groups, ({ rows, chunks }) => {
      meta.structs(1, chunks, (chunk) => {
        const i = chunks.indexOf(chunk);
        meta.i64(2, chunk.at).begin(3);
        meta.i32(1, this.kinds[i].type).numbers(2, [0, 3]).texts(3, [this.columns[i].name]).i32(4, this.compress ? 2 : 0);
        meta.i64(5, chunk.rows).i64(6, chunk.plainSize).i64(7, chunk.size).i64(9, chunk.at).end();
      });
      meta.i64(2, chunks.reduce((sum, chunk) => sum + chunk.plainSize, 0)).i64(3, rows);
    });
    meta.text(6, "SeedMill");
    const footer = meta.done();
    this.push(footer);
    const size = new Uint8Array(4);
    new DataView(size.buffer).setUint32(0, footer.length, true);
    this.push(size);
    this.push(MAGIC);
  }
}

const TYPE_NAMES: Record<number, string> = { [BOOLEAN]: "boolean", [INT32]: "int32", [INT64]: "int64", [DOUBLE]: "double", [BYTES]: "binary" };
const CONVERTED_NAMES: Record<number, string> = { 0: " (STRING)", 6: " (DATE)", 7: " (TIME_MILLIS)", 9: " (TIMESTAMP_MILLIS)" };

/** What the file says about its columns, in the notation of the Parquet tools. */
export function parquetSchema(table: string, columns: readonly Column[]): string {
  const lines = columns.map((column) => {
    const kind = kindOf(column);
    return `  ${column.nullable || column.loose ? "optional" : "required"} ${TYPE_NAMES[kind.type]} ${column.name}${kind.converted === undefined ? "" : CONVERTED_NAMES[kind.converted]};\n`;
  });
  return `message ${table} {\n${lines.join("")}}\n`;
}
