import { CURRENCIES, COLOR_NAMES, COMPANY_A, COMPANY_B, COMPANY_C, FILE_EXTENSIONS, FILE_WORDS, JOB_LEVELS, JOB_TITLES, LOREM, PRODUCT_ADJECTIVES, PRODUCT_MATERIALS, PRODUCT_NOUNS, RESERVED_DOMAINS, URL_SEGMENTS, URL_SUBDOMAINS, USER_AGENTS } from "./data/words";
import { COUNTRIES, type LocaleData } from "./data/locales";
import { compileDateFormat, parseDateInput, parseTimeInput } from "./datefmt";
import { asciiSlug, compileFormula, compileTemplate } from "./formula";
import { compileRegex } from "./regexgen";
import { cellRoll, mix32, type Rng } from "./rng";
import type { FieldGroup, Gen, OptionDef, Options, Value, ValueKind } from "./types";

/** Thrown by a field type when its options cannot produce data. The message is shown next to the field. */
export class FieldConfigError extends Error {}

export interface ColumnShape {
  kind: ValueKind;
  decimals?: number;
  /** Write numbers with exactly `decimals` digits (12.50, not 12.5) in text formats. */
  fixed?: boolean;
  /** The smallest and the largest value, when the options set them. Dates count in milliseconds since 1970. */
  low?: number;
  high?: number;
  /** All texts that can come up, when there are only a few. */
  choices?: string[];
}

export interface ForeignColumn extends ColumnShape {
  rows: number;
  read(row: number): Value;
}

/** How a foreign key finds its row in the other table. */
export interface Link {
  column: ForeignColumn;
  pick(rng: Rng, row: number): number;
}

export interface CompileEnv {
  locale: LocaleData;
  /** Rows of the table the field belongs to. */
  rows: number;
  /** A number from the seed and the name of the field, for decisions that concern the whole column. */
  salt: number;
  /** Index of a field of the same table. Records the dependency and throws for unknown names. */
  resolve(name: string): number;
  /** A column of another table, for foreign keys. Throws when it does not exist. */
  foreign(table: string, field: string): ForeignColumn;
  /** A foreign key field of the same table by its name, and the table it points to. */
  via(name: string): { index: number; table: string };
}

export interface FieldTypeDef {
  id: string;
  label: string;
  group: FieldGroup;
  /** A sample value shown in the type picker. */
  example: string;
  options: OptionDef[];
  /** Unique and never blank by construction, so it can be a primary key. */
  unique?: boolean;
  /** Computed from other fields. */
  derived?: boolean;
  /** Suggested column name when the type is picked for a new field. */
  suggestedName: string;
  shape(options: Options, env: CompileEnv): ColumnShape;
  create(options: Options, env: CompileEnv): Gen;
  /** Only for foreign keys. */
  link?(options: Options, env: CompileEnv): Link;
  /** Something worth knowing that does not stop an export. */
  note?(options: Options, rows: number): string | null;
}

export const GROUPS: { id: FieldGroup; label: string }[] = [
  { id: "ids", label: "IDs and keys" },
  { id: "person", label: "People" },
  { id: "location", label: "Places" },
  { id: "datetime", label: "Date and time" },
  { id: "number", label: "Numbers" },
  { id: "text", label: "Text" },
  { id: "internet", label: "Web and tech" },
  { id: "derived", label: "Derived" },
];

// Option readers. Stored options may be missing or of the wrong type (hand-edited JSON), so every read has a fallback.
const num = (o: Options, key: string, fallback: number): number => {
  const v = o[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
};
const optNum = (o: Options, key: string): number | null => {
  const v = o[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const str = (o: Options, key: string, fallback: string): string => {
  const v = o[key];
  return typeof v === "string" ? v : fallback;
};
const flag = (o: Options, key: string, fallback: boolean): boolean => {
  const v = o[key];
  return typeof v === "boolean" ? v : fallback;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** The two ends of a range, whichever way round they were entered. */
const ends = (o: Options, min: number, max: number): { low: number; high: number } => {
  const a = num(o, "min", min);
  const b = num(o, "max", max);
  return { low: Math.min(a, b), high: Math.max(a, b) };
};
/** The same for dates. Nothing when one of them cannot be read. */
const days = (o: Options, from: string, to: string): { low?: number; high?: number } => {
  const a = parseDateInput(str(o, "from", from));
  const b = parseDateInput(str(o, "to", to));
  return Number.isNaN(a) || Number.isNaN(b) ? {} : { low: Math.min(a, b), high: Math.max(a, b) };
};
const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** `#` becomes a digit, `A` an upper-case letter, anything else stays. */
export function fillMask(mask: string, rng: Rng): string {
  let out = "";
  for (let i = 0; i < mask.length; i++) {
    const c = mask[i];
    if (c === "#") out += String(rng.int(0, 9));
    else if (c === "A") out += String.fromCharCode(65 + rng.int(0, 25));
    else out += c;
  }
  return out;
}

const personOption: OptionDef = {
  key: "person",
  label: "Person",
  type: "select",
  default: "1",
  help: "Fields that share a person agree with each other: the same first name, last name and email on one row.",
  choices: [
    { value: "1", label: "Person A" },
    { value: "2", label: "Person B" },
    { value: "3", label: "Person C" },
    { value: "4", label: "Person D" },
  ],
};
const placeOption: OptionDef = {
  key: "place",
  label: "Address",
  type: "select",
  default: "1",
  help: "Fields that share an address agree with each other: the same city, region and postal code on one row.",
  choices: [
    { value: "1", label: "Address A" },
    { value: "2", label: "Address B" },
    { value: "3", label: "Address C" },
  ],
};
const slot = (o: Options, key: string) => clamp(Math.trunc(Number(str(o, key, "1"))) || 1, 1, 4) - 1;

const DATE_FORMATS = [
  { value: "YYYY-MM-DD", label: "2026-03-09 (ISO)" },
  { value: "MM/DD/YYYY", label: "03/09/2026" },
  { value: "DD/MM/YYYY", label: "09/03/2026" },
  { value: "DD.MM.YYYY", label: "09.03.2026" },
  { value: "MMM D, YYYY", label: "Mar 9, 2026" },
  { value: "D MMMM YYYY", label: "9 March 2026" },
  { value: "YYYYMMDD", label: "20260309" },
  { value: "custom", label: "Custom…" },
];
const DATETIME_FORMATS = [
  { value: "YYYY-MM-DD HH:mm:ss", label: "2026-03-09 14:05:00" },
  { value: "YYYY-MM-DD[T]HH:mm:ss[Z]", label: "2026-03-09T14:05:00Z (ISO 8601)" },
  { value: "MM/DD/YYYY h:mm A", label: "03/09/2026 2:05 PM" },
  { value: "DD/MM/YYYY HH:mm", label: "09/03/2026 14:05" },
  { value: "X", label: "Unix seconds" },
  { value: "x", label: "Unix milliseconds" },
  { value: "custom", label: "Custom…" },
];
const customFormatOption: OptionDef = {
  key: "custom",
  label: "Custom format",
  type: "text",
  default: "ddd, D MMM YYYY",
  mono: true,
  help: "Tokens: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss SSS A. Put literal text in [brackets].",
  showIf: (o) => o.format === "custom",
};

const distributionOptions: OptionDef[] = [
  {
    key: "distribution",
    label: "Distribution",
    type: "select",
    default: "uniform",
    choices: [
      { value: "uniform", label: "Uniform" },
      { value: "normal", label: "Normal (bell curve)" },
    ],
  },
  { key: "mean", label: "Mean", type: "number", default: null, placeholder: "middle", showIf: (o) => o.distribution === "normal" },
  { key: "stddev", label: "Std. deviation", type: "number", default: null, placeholder: "range ÷ 6", min: 0, showIf: (o) => o.distribution === "normal" },
];

/** A number in [min, max] following the chosen distribution. */
function numberSampler(o: Options, min: number, max: number): (rng: Rng) => number {
  if (max < min) [min, max] = [max, min];
  if (str(o, "distribution", "uniform") !== "normal") return (rng) => rng.float(min, max);
  const mean = optNum(o, "mean") ?? (min + max) / 2;
  const sd = optNum(o, "stddev") ?? (max - min) / 6;
  return (rng) => clamp(mean + sd * rng.normal(), min, max);
}

function currencyOf(o: Options): { code: string; symbol: string; decimals: number } {
  const wanted = str(o, "currency", "USD");
  const code = Object.hasOwn(CURRENCIES, wanted) ? wanted : "USD";
  return { code, ...CURRENCIES[code] };
}

function groupThousands(fixed: string): string {
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

function sentence(rng: Rng, minWords = 6, maxWords = 14): string {
  const count = rng.int(minWords, maxWords);
  let out = "";
  for (let i = 0; i < count; i++) out += (i ? (i < count - 2 && rng.next() < 0.08 ? ", " : " ") : "") + rng.pick(LOREM);
  return cap(out) + ".";
}

function parseList(text: string): { values: string[]; weights: number[] } {
  const values: string[] = [];
  const weights: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = /^(.*?)\s*\|\s*(\d+(?:\.\d+)?)\s*$/.exec(raw);
    values.push((m ? m[1] : raw).trim());
    weights.push(m ? Number(m[2]) : 1);
  }
  return { values, weights };
}

const T: FieldTypeDef[] = [];

const INT32 = 2147483647;
const INEXACT = "Whole numbers beyond 9,007,199,254,740,991 are not exact: their last digits can change.";
const text = (): ColumnShape => ({ kind: "string" });

// ---------------------------------------------------------------- IDs and keys

T.push({
  id: "row_number",
  label: "Row number",
  group: "ids",
  example: "1, 2, 3 …",
  suggestedName: "id",
  unique: true,
  options: [{ key: "start", label: "Start at", type: "number", default: 1, step: 1 }],
  // A start near or past the 32-bit limit needs a wider SQL column.
  shape: (o) => ({ kind: Math.abs(Math.trunc(num(o, "start", 1))) + 10_000_000 > 2147483647 ? "bigint" : "integer" }),
  create: (o) => {
    const start = Math.trunc(num(o, "start", 1));
    return (_, row) => start + row;
  },
});

T.push({
  id: "auto_increment",
  label: "Auto-increment",
  group: "ids",
  example: "INV-00042",
  suggestedName: "code",
  unique: true,
  options: [
    { key: "start", label: "Start at", type: "number", default: 1000, step: 1 },
    { key: "step", label: "Step", type: "number", default: 1, step: 1 },
    { key: "prefix", label: "Prefix", type: "text", default: "", placeholder: "INV-" },
    { key: "pad", label: "Zero-pad to", type: "number", default: 0, min: 0, max: 20, step: 1, help: "Digits. 0 leaves the number as it is." },
  ],
  shape: (o) => ({ kind: str(o, "prefix", "") || num(o, "pad", 0) > 0 ? "string" : "bigint" }),
  note: (o, rows) => (Math.abs(num(o, "start", 1000)) + Math.abs(num(o, "step", 1)) * rows > Number.MAX_SAFE_INTEGER ? INEXACT : null),
  create: (o) => {
    const start = Math.trunc(num(o, "start", 1000));
    const step = Math.trunc(num(o, "step", 1)) || 1;
    const prefix = str(o, "prefix", "");
    const pad = clamp(Math.trunc(num(o, "pad", 0)), 0, 20);
    if (!prefix && !pad) return (_, row) => start + row * step;
    return (_, row) => {
      const n = start + row * step;
      return prefix + (n < 0 ? "-" : "") + String(Math.abs(n)).padStart(pad, "0");
    };
  },
});

function uuidFromHex(hex: string, version: string, rng: Rng): string {
  const variant = "89ab"[rng.int(0, 3)];
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${version}${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

T.push({
  id: "uuid_v4",
  label: "UUID v4",
  group: "ids",
  example: "3f2b8c1e-9d4a-4e7b-a1c6-…",
  suggestedName: "uuid",
  unique: true,
  options: [{ key: "uppercase", label: "Upper case", type: "boolean", default: false }],
  shape: () => ({ kind: "uuid" }),
  create: (o) => {
    const upper = flag(o, "uppercase", false);
    return (rng) => {
      const id = uuidFromHex(rng.hex(32), "4", rng);
      return upper ? id.toUpperCase() : id;
    };
  },
});

T.push({
  id: "uuid_v7",
  label: "UUID v7 (time-ordered)",
  group: "ids",
  example: "019b7f3a-2c00-7a1e-9b3d-…",
  suggestedName: "uuid",
  unique: true,
  options: [
    { key: "start", label: "First timestamp (UTC)", type: "datetime", default: "2026-01-01T00:00", help: "The timestamp inside the UUID of the first row." },
    { key: "step", label: "Milliseconds between rows", type: "number", default: 1000, min: 1, step: 1 },
    { key: "uppercase", label: "Upper case", type: "boolean", default: false },
  ],
  shape: () => ({ kind: "uuid" }),
  create: (o) => {
    const start = parseDateInput(str(o, "start", "2026-01-01T00:00"));
    if (Number.isNaN(start) || start < 0) throw new FieldConfigError("The first timestamp is not a valid date.");
    const step = Math.max(1, Math.trunc(num(o, "step", 1000)));
    const upper = flag(o, "uppercase", false);
    return (rng, row) => {
      const stamp = Math.min(start + row * step, 0xffffffffffff).toString(16).padStart(12, "0");
      const id = uuidFromHex(stamp + rng.hex(20), "7", rng);
      return upper ? id.toUpperCase() : id;
    };
  },
});

/** Puts the numbers from 0 to size - 1 in another order. The same key gives the same order, and no two rows share a place. */
export function shuffled(index: number, size: number, key: number): number {
  if (size < 2) return 0;
  // A small Feistel network over the next power of four. Places outside the table are sent on until they land inside.
  const half = Math.ceil((32 - Math.clz32(size - 1)) / 2) || 1;
  const mask = 2 ** half - 1;
  let at = index;
  do {
    let left = Math.floor(at / 2 ** half);
    let right = at & mask;
    for (let round = 0; round < 4; round++) [left, right] = [right, (left ^ mix32(right ^ Math.imul(key + round, 0x9e3779b1))) & mask];
    at = left * 2 ** half + right;
  } while (at >= size);
  return at;
}

/** Splits `children` rows, in order, among `parents` rows: each gets its share, some more and some less. */
export function sharedOut(child: number, children: number, parents: number, key: number): number {
  // Where the rows of a parent begin. The offset stays below half a share, so the limits never cross.
  const begin = (parent: number): number => (parent <= 0 ? 0 : parent >= parents ? children : Math.round(((parent + (cellRoll(key, parent) - 0.5) * 0.8) * children) / parents));
  let low = 0;
  let high = parents - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (begin(middle) <= child) low = middle;
    else high = middle - 1;
  }
  return low;
}

function linkOf(o: Options, env: CompileEnv): Link {
  const table = str(o, "table", "");
  const column = env.foreign(table, str(o, "field", ""));
  const rows = column.rows;
  if (rows < 1) throw new FieldConfigError("The table this key refers to has no rows.");
  switch (str(o, "distribution", "uniform")) {
    case "skewed":
      return { column, pick: (rng) => Math.min(rows - 1, Math.floor(rows * Math.pow(rng.next53(), 3))) };
    case "grouped":
      return { column, pick: (_, row) => sharedOut(row, env.rows, rows, env.salt) };
    case "one":
      if (env.rows > rows) throw new FieldConfigError(`One each is not possible: "${table}" has only ${rows === 1 ? "one row" : `${rows.toLocaleString("en-US")} rows`}.`);
      return { column, pick: (_, row) => shuffled(row, rows, env.salt) };
    default:
      return { column, pick: (rng) => rng.int(0, rows - 1) };
  }
}

T.push({
  id: "foreign_key",
  label: "Foreign key",
  group: "ids",
  example: "an id from another table",
  suggestedName: "user_id",
  options: [
    { key: "table", label: "Refers to", type: "reference", default: "", help: "Each row picks a value that exists in this column of the other table." },
    {
      key: "distribution",
      label: "Spread",
      type: "select",
      default: "uniform",
      help: "How many rows each row of the other table gets.",
      choices: [
        { value: "uniform", label: "Even" },
        { value: "skewed", label: "Skewed" },
        { value: "grouped", label: "Side by side" },
        { value: "one", label: "One each" },
      ],
    },
  ],
  shape: (o, env) => {
    const { kind, decimals, fixed, low, high } = env.foreign(str(o, "table", ""), str(o, "field", ""));
    return { kind, decimals, fixed, low, high };
  },
  link: linkOf,
  create: (o, env) => {
    const { column, pick } = linkOf(o, env);
    return (rng, row) => column.read(pick(rng, row));
  },
});

// ---------------------------------------------------------------- People

T.push({
  id: "first_name",
  label: "First name",
  group: "person",
  example: "Mia",
  suggestedName: "first_name",
  options: [personOption],
  shape: text,
  create: (o) => {
    const s = slot(o, "person");
    return (_, __, ctx) => ctx.person(s).first;
  },
});

T.push({
  id: "last_name",
  label: "Last name",
  group: "person",
  example: "Holloway",
  suggestedName: "last_name",
  options: [personOption],
  shape: text,
  create: (o) => {
    const s = slot(o, "person");
    return (_, __, ctx) => ctx.person(s).last;
  },
});

T.push({
  id: "full_name",
  label: "Full name",
  group: "person",
  example: "Mia Holloway",
  suggestedName: "name",
  options: [
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "first_last",
      choices: [
        { value: "first_last", label: "First Last" },
        { value: "last_first", label: "Last, First" },
        { value: "middle", label: "First M. Last" },
      ],
    },
    personOption,
  ],
  shape: text,
  create: (o) => {
    const s = slot(o, "person");
    const format = str(o, "format", "first_last");
    return (rng, __, ctx) => {
      const p = ctx.person(s);
      if (format === "last_first") return `${p.last}, ${p.first}`;
      if (format === "middle") return `${p.first} ${String.fromCharCode(65 + rng.int(0, 25))}. ${p.last}`;
      return `${p.first} ${p.last}`;
    };
  },
});

const uniqueOption: OptionDef = {
  key: "unique",
  label: "Keep unique",
  type: "boolean",
  default: true,
  help: "Adds the row number so no two rows share a value.",
};

T.push({
  id: "username",
  label: "Username",
  group: "person",
  example: "mia.holloway42",
  suggestedName: "username",
  options: [uniqueOption, personOption],
  shape: text,
  create: (o) => {
    const s = slot(o, "person");
    const unique = flag(o, "unique", true);
    return (rng, row, ctx) => {
      const p = ctx.person(s);
      const first = asciiSlug(p.first) || "user";
      const last = asciiSlug(p.last) || "name";
      const style = rng.int(0, 4);
      const base = style === 0 ? first + last : style === 1 ? `${first}_${last}` : style === 2 ? `${first}.${last}` : style === 3 ? first[0] + last : last + first[0];
      return base + (unique ? row + 1 : rng.next() < 0.5 ? rng.int(1, 99) : "");
    };
  },
});

T.push({
  id: "email",
  label: "Email",
  group: "person",
  example: "mia.holloway@example.com",
  suggestedName: "email",
  options: [
    {
      key: "domain",
      label: "Domain",
      type: "select",
      default: "mixed",
      help: "Only domains reserved for examples, so a generated address can never reach a real inbox.",
      choices: [{ value: "mixed", label: "Mixed example domains" }, ...RESERVED_DOMAINS.map((d) => ({ value: d, label: d }))],
    },
    uniqueOption,
    personOption,
  ],
  shape: text,
  create: (o) => {
    const s = slot(o, "person");
    const unique = flag(o, "unique", true);
    const chosen = str(o, "domain", "mixed");
    const fixedDomain = RESERVED_DOMAINS.includes(chosen) ? chosen : null;
    return (rng, row, ctx) => {
      const p = ctx.person(s);
      const first = asciiSlug(p.first) || "user";
      const last = asciiSlug(p.last) || "name";
      const style = rng.int(0, 3);
      const local = style === 0 ? `${first}.${last}` : style === 1 ? `${first}_${last}` : style === 2 ? first[0] + last : first + last[0];
      const domain = fixedDomain ?? rng.pick(RESERVED_DOMAINS);
      return `${local}${unique ? row + 1 : ""}@${domain}`;
    };
  },
});

T.push({
  id: "phone",
  label: "Phone number",
  group: "person",
  example: "(415) 555-0142",
  suggestedName: "phone",
  options: [
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "national",
      help: "Numbers come only from ranges that regulators reserve for fiction, so they cannot belong to anyone.",
      choices: [
        { value: "national", label: "National" },
        { value: "international", label: "International (+ country code)" },
        { value: "e164", label: "E.164 (+ and digits only)" },
      ],
    },
  ],
  shape: text,
  create: (o, env) => {
    const format = str(o, "format", "national");
    const { national, international } = env.locale.phone;
    return (rng) => {
      const index = rng.int(0, national.length - 1);
      let mask = format === "national" ? national[index] : international[index];
      if (mask.includes("N##")) {
        // North American area code: 200 to 999, never ending in 11 (those are service codes).
        let area = rng.int(200, 999);
        if (area % 100 === 11) area += 1;
        mask = mask.replace("N##", String(area));
      }
      const filled = fillMask(mask, rng);
      return format === "e164" ? "+" + filled.replace(/\D/g, "") : filled;
    };
  },
});

T.push({
  id: "company",
  label: "Company",
  group: "person",
  example: "Brightwave Labs Inc.",
  suggestedName: "company",
  options: [{ key: "suffix", label: "Legal suffix (Inc., Ltd, GmbH …)", type: "boolean", default: true }],
  shape: text,
  create: (o, env) => {
    const suffix = flag(o, "suffix", true);
    const suffixes = env.locale.companySuffixes;
    return (rng) => {
      const name = `${rng.pick(COMPANY_A)}${rng.pick(COMPANY_B)} ${rng.pick(COMPANY_C)}`;
      return suffix ? `${name} ${rng.pick(suffixes)}` : name;
    };
  },
});

T.push({
  id: "job_title",
  label: "Job title",
  group: "person",
  example: "Senior Data Analyst",
  suggestedName: "job_title",
  options: [],
  shape: text,
  create: () => (rng) => (rng.next() < 0.4 ? `${rng.pick(JOB_LEVELS)} ` : "") + rng.pick(JOB_TITLES),
});

// ---------------------------------------------------------------- Places

T.push({
  id: "street_address",
  label: "Street address",
  group: "location",
  example: "482 Maple Street",
  suggestedName: "street",
  options: [],
  shape: text,
  create: (_, env) => {
    const { streetFormat, streetNames, streetTypes, id } = env.locale;
    const maxNumber = id === "en-US" || id === "en-AU" ? 9999 : 250;
    return (rng) =>
      streetFormat
        .replace("{n}", String(Math.max(1, Math.round(Math.pow(rng.next(), 2) * maxNumber))))
        .replace("{name}", rng.pick(streetNames))
        .replace("{type}", rng.pick(streetTypes));
  },
});

T.push({
  id: "city",
  label: "City",
  group: "location",
  example: "Cedarbrook",
  suggestedName: "city",
  options: [placeOption],
  shape: text,
  create: (o) => {
    const s = slot(o, "place");
    return (_, __, ctx) => ctx.place(s).city;
  },
});

T.push({
  id: "region",
  label: "State or region",
  group: "location",
  example: "Oregon",
  suggestedName: "region",
  options: [
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "name",
      choices: [
        { value: "name", label: "Full name" },
        { value: "code", label: "Abbreviation" },
      ],
    },
    placeOption,
  ],
  shape: text,
  create: (o) => {
    const s = slot(o, "place");
    const code = str(o, "format", "name") === "code";
    return (_, __, ctx) => (code ? ctx.place(s).regionCode : ctx.place(s).regionName);
  },
});

T.push({
  id: "postal_code",
  label: "Postal code",
  group: "location",
  example: "97218",
  suggestedName: "postal_code",
  options: [placeOption],
  shape: text,
  create: (o) => {
    const s = slot(o, "place");
    return (_, __, ctx) => ctx.place(s).postal;
  },
});

T.push({
  id: "country",
  label: "Country",
  group: "location",
  example: "United States",
  suggestedName: "country",
  options: [
    {
      key: "source",
      label: "Which country",
      type: "select",
      default: "locale",
      choices: [
        { value: "locale", label: "The locale's country" },
        { value: "random", label: "Random countries" },
      ],
    },
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "name",
      choices: [
        { value: "name", label: "Name" },
        { value: "alpha2", label: "ISO code, 2 letters" },
        { value: "alpha3", label: "ISO code, 3 letters" },
      ],
    },
  ],
  shape: text,
  create: (o, env) => {
    const key = (["name", "alpha2", "alpha3"] as const).find((k) => k === str(o, "format", "name")) ?? "name";
    if (str(o, "source", "locale") !== "random") {
      const value = env.locale.country[key];
      return () => value;
    }
    return (rng) => rng.pick(COUNTRIES)[key];
  },
});

const coordinate = (id: string, label: string, limit: number, example: string): FieldTypeDef => ({
  id,
  label,
  group: "location",
  example,
  suggestedName: id,
  options: [
    { key: "min", label: "Minimum", type: "number", default: -limit, min: -limit, max: limit },
    { key: "max", label: "Maximum", type: "number", default: limit, min: -limit, max: limit },
    { key: "decimals", label: "Decimals", type: "number", default: 6, min: 0, max: 8, step: 1 },
  ],
  shape: (o) => ({ kind: "number", decimals: clamp(Math.trunc(num(o, "decimals", 6)), 0, 8), ...ends(o, -limit, limit) }),
  create: (o) => {
    const min = clamp(num(o, "min", -limit), -limit, limit);
    const max = clamp(num(o, "max", limit), -limit, limit);
    const decimals = clamp(Math.trunc(num(o, "decimals", 6)), 0, 8);
    return (rng) => Number(rng.float(Math.min(min, max), Math.max(min, max)).toFixed(decimals));
  },
});
T.push(coordinate("latitude", "Latitude", 90, "45.512794"));
T.push(coordinate("longitude", "Longitude", 180, "-122.679565"));

// ---------------------------------------------------------------- Date and time

const DAY = 86400000;

T.push({
  id: "date",
  label: "Date",
  group: "datetime",
  example: "2026-03-09",
  suggestedName: "date",
  options: [
    { key: "from", label: "From", type: "date", default: "2020-01-01" },
    { key: "to", label: "To", type: "date", default: "2026-12-31" },
    { key: "format", label: "Format", type: "select", default: "YYYY-MM-DD", choices: DATE_FORMATS },
    customFormatOption,
  ],
  shape: (o) => (str(o, "format", "YYYY-MM-DD") === "YYYY-MM-DD" ? { kind: "date", ...days(o, "2020-01-01", "2026-12-31") } : { kind: "string" }),
  create: (o) => {
    let from = parseDateInput(str(o, "from", "2020-01-01"));
    let to = parseDateInput(str(o, "to", "2026-12-31"));
    if (Number.isNaN(from) || Number.isNaN(to)) throw new FieldConfigError("Enter both dates as YYYY-MM-DD.");
    if (to < from) [from, to] = [to, from];
    const days = Math.floor((to - from) / DAY);
    const chosen = str(o, "format", "YYYY-MM-DD");
    const format = compileDateFormat(chosen === "custom" ? str(o, "custom", "YYYY-MM-DD") : chosen);
    const start = Math.floor(from / DAY) * DAY;
    return (rng) => format(start + rng.int(0, days) * DAY);
  },
});

T.push({
  id: "datetime",
  label: "Date and time",
  group: "datetime",
  example: "2026-03-09 14:05:00",
  suggestedName: "created_at",
  options: [
    {
      key: "mode",
      label: "Values",
      type: "select",
      default: "random",
      choices: [
        { value: "random", label: "Random in a range" },
        { value: "sequence", label: "Evenly spaced, in row order" },
      ],
    },
    { key: "from", label: "From (UTC)", type: "datetime", default: "2024-01-01T00:00" },
    { key: "to", label: "To (UTC)", type: "datetime", default: "2026-12-31T23:59", showIf: (o) => o.mode !== "sequence" },
    { key: "step", label: "Seconds between rows", type: "number", default: 60, min: 0.001, showIf: (o) => o.mode === "sequence" },
    { key: "format", label: "Format", type: "select", default: "YYYY-MM-DD HH:mm:ss", choices: DATETIME_FORMATS },
    { ...customFormatOption, default: "ddd, D MMM YYYY HH:mm" },
  ],
  shape: (o) => {
    const format = str(o, "format", "YYYY-MM-DD HH:mm:ss");
    const range = str(o, "mode", "random") === "sequence" ? {} : days(o, "2024-01-01T00:00", "2026-12-31T23:59");
    if (format === "YYYY-MM-DD HH:mm:ss") return { kind: "datetime", ...range };
    if (format === "YYYY-MM-DD[T]HH:mm:ss[Z]") return { kind: "datetimetz", ...range };
    if (format === "X" || format === "x") return { kind: "bigint" };
    return { kind: "string" };
  },
  create: (o) => {
    let from = parseDateInput(str(o, "from", "2024-01-01T00:00"));
    if (Number.isNaN(from)) throw new FieldConfigError("The start is not a valid date and time.");
    const chosen = str(o, "format", "YYYY-MM-DD HH:mm:ss");
    const format = compileDateFormat(chosen === "custom" ? str(o, "custom", "YYYY-MM-DD HH:mm:ss") : chosen);
    if (str(o, "mode", "random") === "sequence") {
      const step = Math.max(1, Math.round(num(o, "step", 60) * 1000));
      return (_, row) => format(from + row * step);
    }
    let to = parseDateInput(str(o, "to", "2026-12-31T23:59"));
    if (Number.isNaN(to)) throw new FieldConfigError("The end is not a valid date and time.");
    if (to < from) [from, to] = [to, from];
    const seconds = Math.floor((to - from) / 1000);
    return (rng) => format(from + rng.int(0, seconds) * 1000);
  },
});

T.push({
  id: "time",
  label: "Time",
  group: "datetime",
  example: "14:05:00",
  suggestedName: "time",
  options: [
    { key: "from", label: "From", type: "time", default: "00:00" },
    { key: "to", label: "To", type: "time", default: "23:59" },
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "HH:mm:ss",
      choices: [
        { value: "HH:mm:ss", label: "14:05:09" },
        { value: "HH:mm", label: "14:05" },
        { value: "h:mm A", label: "2:05 PM" },
        { value: "hh:mm:ss A", label: "02:05:09 PM" },
      ],
    },
  ],
  shape: (o) => ({ kind: str(o, "format", "HH:mm:ss").startsWith("HH") ? "time" : "string" }),
  create: (o) => {
    let from = parseTimeInput(str(o, "from", "00:00"));
    let to = parseTimeInput(str(o, "to", "23:59"));
    if (Number.isNaN(from) || Number.isNaN(to)) throw new FieldConfigError("Enter both times as HH:mm.");
    if (to < from) [from, to] = [to, from];
    const pattern = str(o, "format", "HH:mm:ss");
    const format = compileDateFormat(pattern);
    const withSeconds = pattern.includes("ss");
    // The last minute counts in full: drawn to the second and then cut to the minute, it got 1 second in 60.
    const end = to + 59;
    return (rng) => {
      const seconds = rng.int(from, Math.min(end, 86399));
      return format((withSeconds ? seconds : seconds - (seconds % 60)) * 1000);
    };
  },
});

// ---------------------------------------------------------------- Numbers

T.push({
  id: "boolean",
  label: "Boolean",
  group: "number",
  example: "true / false",
  suggestedName: "is_active",
  options: [
    { key: "probability", label: "Percent true", type: "number", default: 50, min: 0, max: 100 },
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "boolean",
      choices: [
        { value: "boolean", label: "true / false" },
        { value: "bit", label: "1 / 0" },
        { value: "yesno", label: "Yes / No" },
        { value: "yn", label: "Y / N" },
      ],
    },
  ],
  shape: (o) => {
    const format = str(o, "format", "boolean");
    return { kind: format === "boolean" ? "boolean" : format === "bit" ? "integer" : "string" };
  },
  create: (o) => {
    const p = clamp(num(o, "probability", 50), 0, 100) / 100;
    const format = str(o, "format", "boolean");
    const pair: [Value, Value] = format === "bit" ? [1, 0] : format === "yesno" ? ["Yes", "No"] : format === "yn" ? ["Y", "N"] : [true, false];
    return (rng) => (rng.next() < p ? pair[0] : pair[1]);
  },
});


T.push({
  id: "integer",
  label: "Integer",
  group: "number",
  example: "42",
  suggestedName: "quantity",
  options: [
    { key: "min", label: "Minimum", type: "number", default: 0, step: 1 },
    { key: "max", label: "Maximum", type: "number", default: 1000, step: 1 },
    ...distributionOptions,
  ],
  shape: (o) => {
    const { low, high } = ends(o, 0, 1000);
    return { kind: Math.max(Math.abs(low), Math.abs(high)) > INT32 ? "bigint" : "integer", low, high };
  },
  note: (o) => (Math.max(Math.abs(num(o, "min", 0)), Math.abs(num(o, "max", 1000))) > Number.MAX_SAFE_INTEGER ? INEXACT : null),
  create: (o) => {
    let min = Math.ceil(num(o, "min", 0));
    let max = Math.floor(num(o, "max", 1000));
    if (max < min) [min, max] = [max, min];
    if (str(o, "distribution", "uniform") !== "normal") return (rng) => rng.int(min, max);
    const sample = numberSampler(o, min, max);
    return (rng) => Math.round(sample(rng));
  },
});

T.push({
  id: "decimal",
  label: "Decimal",
  group: "number",
  example: "37.52",
  suggestedName: "score",
  options: [
    { key: "min", label: "Minimum", type: "number", default: 0 },
    { key: "max", label: "Maximum", type: "number", default: 100 },
    { key: "decimals", label: "Decimals", type: "number", default: 2, min: 0, max: 10, step: 1 },
    ...distributionOptions,
    { key: "fixed", label: "Keep trailing zeros (12.50)", type: "boolean", default: false },
  ],
  shape: (o) => ({
    kind: "number",
    decimals: clamp(Math.trunc(num(o, "decimals", 2)), 0, 10),
    fixed: flag(o, "fixed", false),
    ...ends(o, 0, 100),
  }),
  create: (o) => {
    const decimals = clamp(Math.trunc(num(o, "decimals", 2)), 0, 10);
    const sample = numberSampler(o, num(o, "min", 0), num(o, "max", 100));
    return (rng) => Number(sample(rng).toFixed(decimals));
  },
});

T.push({
  id: "currency",
  label: "Currency amount",
  group: "number",
  example: "129.99",
  suggestedName: "price",
  options: [
    { key: "min", label: "Minimum", type: "number", default: 1, min: 0 },
    { key: "max", label: "Maximum", type: "number", default: 500 },
    { key: "currency", label: "Currency", type: "select", default: "USD", choices: Object.keys(CURRENCIES).map((c) => ({ value: c, label: c })) },
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "number",
      choices: [
        { value: "number", label: "Number only (129.99)" },
        { value: "symbol", label: "With symbol ($1,299.99)" },
        { value: "code", label: "With code (1299.99 USD)" },
      ],
    },
    ...distributionOptions,
  ],
  shape: (o) => {
    const decimals = currencyOf(o).decimals;
    if (str(o, "format", "number") !== "number") return { kind: "string" };
    return { kind: "number", decimals, fixed: true, ...ends(o, 1, 500) };
  },
  create: (o) => {
    const code = currencyOf(o).code;
    const { symbol, decimals } = CURRENCIES[code];
    const format = str(o, "format", "number");
    const sample = numberSampler(o, num(o, "min", 1), num(o, "max", 500));
    return (rng) => {
      const fixed = sample(rng).toFixed(decimals);
      if (format === "symbol") return symbol + groupThousands(fixed);
      if (format === "code") return `${fixed} ${code}`;
      return Number(fixed);
    };
  },
});

T.push({
  id: "percentage",
  label: "Percentage",
  group: "number",
  example: "42.5",
  suggestedName: "percent",
  options: [
    { key: "min", label: "Minimum", type: "number", default: 0 },
    { key: "max", label: "Maximum", type: "number", default: 100 },
    { key: "decimals", label: "Decimals", type: "number", default: 1, min: 0, max: 6, step: 1 },
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "number",
      choices: [
        { value: "number", label: "Number (42.5)" },
        { value: "sign", label: "With sign (42.5%)" },
        { value: "fraction", label: "Fraction (0.425)" },
      ],
    },
    ...distributionOptions,
  ],
  shape: (o) => {
    const decimals = clamp(Math.trunc(num(o, "decimals", 1)), 0, 6);
    const format = str(o, "format", "number");
    if (format === "sign") return { kind: "string" };
    const { low, high } = ends(o, 0, 100);
    return format === "fraction" ? { kind: "number", decimals: decimals + 2, low: low / 100, high: high / 100 } : { kind: "number", decimals, low, high };
  },
  create: (o) => {
    const decimals = clamp(Math.trunc(num(o, "decimals", 1)), 0, 6);
    const format = str(o, "format", "number");
    const sample = numberSampler(o, num(o, "min", 0), num(o, "max", 100));
    return (rng) => {
      const fixed = sample(rng).toFixed(decimals);
      if (format === "sign") return `${fixed}%`;
      if (format === "fraction") return Number((Number(fixed) / 100).toFixed(decimals + 2));
      return Number(fixed);
    };
  },
});

// ---------------------------------------------------------------- Text

T.push({
  id: "custom_list",
  label: "Custom list",
  group: "text",
  example: "low, medium, high",
  suggestedName: "status",
  options: [
    {
      key: "values",
      label: "Values, one per line",
      type: "textarea",
      default: "low\nmedium | 3\nhigh",
      help: "Add a weight after a pipe to make a value more likely: “medium | 3” comes up three times as often.",
    },
    {
      key: "mode",
      label: "Order",
      type: "select",
      default: "random",
      choices: [
        { value: "random", label: "Random (weighted)" },
        { value: "sequence", label: "Cycle through in order" },
      ],
    },
  ],
  shape: (o) => {
    const { values } = parseList(str(o, "values", ""));
    const numeric = values.length > 0 && values.every((v) => /^-?(?:(?:0|[1-9]\d{0,14})(?:\.\d+)?|\.\d+)$/.test(v));
    if (!numeric) return { kind: "string", choices: values.length <= 20 ? [...new Set(values)] : undefined };
    const all = values.map(Number);
    const whole = all.every(Number.isInteger);
    return { kind: !whole ? "number" : all.some((n) => Math.abs(n) > INT32) ? "bigint" : "integer", low: Math.min(...all), high: Math.max(...all) };
  },
  create: (o) => {
    const parsed = parseList(str(o, "values", ""));
    if (parsed.values.length === 0) throw new FieldConfigError("Add at least one value to the list.");
    // Only values written as plain numbers become numbers: 02134 is a ZIP code, 0x1A and 1e3 are text, and a
    // 20-digit id does not fit in a number.
    const numeric = parsed.values.every((v) => /^-?(?:(?:0|[1-9]\d{0,14})(?:\.\d+)?|\.\d+)$/.test(v));
    const values: Value[] = numeric ? parsed.values.map(Number) : parsed.values;
    if (str(o, "mode", "random") === "sequence") return (_, row) => values[row % values.length];
    const cumulative: number[] = [];
    let total = 0;
    for (const w of parsed.weights) cumulative.push((total += w));
    if (total <= 0) throw new FieldConfigError("At least one weight must be above zero.");
    return (rng) => {
      const target = rng.next() * total;
      let lo = 0;
      let hi = cumulative.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid] > target) hi = mid;
        else lo = mid + 1;
      }
      return values[lo];
    };
  },
});

T.push({
  id: "lorem_words",
  label: "Lorem words",
  group: "text",
  example: "dolor sit amet",
  suggestedName: "title",
  options: [
    { key: "min", label: "Fewest words", type: "number", default: 2, min: 1, max: 200, step: 1 },
    { key: "max", label: "Most words", type: "number", default: 5, min: 1, max: 200, step: 1 },
    { key: "capitalize", label: "Capitalise the first letter", type: "boolean", default: true },
  ],
  shape: text,
  create: (o) => {
    const min = clamp(Math.trunc(num(o, "min", 2)), 1, 200);
    const max = clamp(Math.trunc(num(o, "max", 5)), 1, 200);
    const capitalize = flag(o, "capitalize", true);
    return (rng) => {
      const count = rng.int(min, max);
      let out = "";
      for (let i = 0; i < count; i++) out += (i ? " " : "") + rng.pick(LOREM);
      return capitalize ? cap(out) : out;
    };
  },
});

T.push({
  id: "lorem_sentence",
  label: "Lorem sentences",
  group: "text",
  example: "Lorem ipsum dolor sit amet.",
  suggestedName: "summary",
  options: [
    { key: "min", label: "Fewest sentences", type: "number", default: 1, min: 1, max: 50, step: 1 },
    { key: "max", label: "Most sentences", type: "number", default: 2, min: 1, max: 50, step: 1 },
  ],
  shape: () => ({ kind: "text" }),
  create: (o) => {
    const min = clamp(Math.trunc(num(o, "min", 1)), 1, 50);
    const max = clamp(Math.trunc(num(o, "max", 2)), 1, 50);
    return (rng) => {
      const count = rng.int(min, max);
      let out = "";
      for (let i = 0; i < count; i++) out += (i ? " " : "") + sentence(rng);
      return out;
    };
  },
});

T.push({
  id: "lorem_paragraph",
  label: "Lorem paragraphs",
  group: "text",
  example: "Several sentences, with line breaks between paragraphs",
  suggestedName: "body",
  options: [
    { key: "min", label: "Fewest paragraphs", type: "number", default: 1, min: 1, max: 20, step: 1 },
    { key: "max", label: "Most paragraphs", type: "number", default: 2, min: 1, max: 20, step: 1 },
  ],
  shape: () => ({ kind: "text" }),
  create: (o) => {
    const min = clamp(Math.trunc(num(o, "min", 1)), 1, 20);
    const max = clamp(Math.trunc(num(o, "max", 2)), 1, 20);
    return (rng) => {
      const paragraphs = rng.int(min, max);
      const out: string[] = [];
      for (let p = 0; p < paragraphs; p++) {
        const sentences = rng.int(3, 6);
        let body = "";
        for (let i = 0; i < sentences; i++) body += (i ? " " : "") + sentence(rng);
        out.push(body);
      }
      return out.join("\n\n");
    };
  },
});

T.push({
  id: "product_name",
  label: "Product name",
  group: "text",
  example: "Compact Bamboo Lamp",
  suggestedName: "product",
  options: [],
  shape: text,
  create: () => (rng) => `${rng.pick(PRODUCT_ADJECTIVES)} ${rng.pick(PRODUCT_MATERIALS)} ${rng.pick(PRODUCT_NOUNS)}`,
});

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

T.push({
  id: "color",
  label: "Colour",
  group: "text",
  example: "#3fa7d6",
  suggestedName: "color",
  options: [
    {
      key: "format",
      label: "Format",
      type: "select",
      default: "hex",
      choices: [
        { value: "hex", label: "Hex (#3fa7d6)" },
        { value: "rgb", label: "rgb(63, 167, 214)" },
        { value: "hsl", label: "hsl(199, 65%, 54%)" },
        { value: "name", label: "Name (Teal)" },
      ],
    },
  ],
  shape: text,
  create: (o) => {
    const format = str(o, "format", "hex");
    if (format === "name") return (rng) => rng.pick(COLOR_NAMES);
    return (rng) => {
      const h = rng.int(0, 359);
      const s = rng.int(35, 95);
      const l = rng.int(25, 75);
      if (format === "hsl") return `hsl(${h}, ${s}%, ${l}%)`;
      const [r, g, b] = hslToRgb(h, s / 100, l / 100);
      if (format === "rgb") return `rgb(${r}, ${g}, ${b})`;
      return "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("");
    };
  },
});

T.push({
  id: "regex",
  label: "Regex pattern",
  group: "text",
  example: "[A-Z]{3}-\\d{4} → QXB-4821",
  suggestedName: "code",
  options: [
    {
      key: "pattern",
      label: "Pattern",
      type: "text",
      default: "[A-Z]{3}-\\d{4}",
      mono: true,
      wide: true,
      help: "Each row is a random string that matches. Supports classes, groups, | and the quantifiers ? * + {n,m}.",
    },
  ],
  shape: text,
  create: (o) => {
    let generate: (rng: Rng) => string;
    try {
      generate = compileRegex(str(o, "pattern", ""));
    } catch (error) {
      throw new FieldConfigError(error instanceof Error ? error.message : "The pattern could not be read.");
    }
    return (rng) => generate(rng);
  },
});

// ---------------------------------------------------------------- Web and tech

T.push({
  id: "url",
  label: "URL",
  group: "internet",
  example: "https://shop.example.com/products/lorem-ipsum",
  suggestedName: "url",
  options: [
    {
      key: "kind",
      label: "Kind",
      type: "select",
      default: "page",
      help: "Always on example.com, example.org or example.net, which are reserved for documentation.",
      choices: [
        { value: "page", label: "Page URL" },
        { value: "domain", label: "Domain only" },
        { value: "image", label: "Image URL" },
      ],
    },
  ],
  shape: text,
  create: (o) => {
    const kind = str(o, "kind", "page");
    return (rng) => {
      const host = `${rng.pick(URL_SUBDOMAINS)}.${rng.pick(RESERVED_DOMAINS)}`;
      if (kind === "domain") return host;
      if (kind === "image") return `https://${host}/images/${rng.pick(LOREM)}-${rng.int(100, 9999)}.${rng.pick(FILE_EXTENSIONS.image)}`;
      const path = rng.next() < 0.3 ? `${rng.pick(URL_SEGMENTS)}/${rng.int(1, 99999)}` : `${rng.pick(URL_SEGMENTS)}/${rng.pick(LOREM)}-${rng.pick(LOREM)}`;
      return `https://${host}/${path}`;
    };
  },
});

const V4_DOC_BLOCKS = ["192.0.2", "198.51.100", "203.0.113"];

T.push({
  id: "ipv4",
  label: "IPv4 address",
  group: "internet",
  example: "203.0.113.42",
  suggestedName: "ip_address",
  options: [
    {
      key: "range",
      label: "Range",
      type: "select",
      default: "documentation",
      help: "Documentation ranges (RFC 5737) are never routed on the internet. Private ranges (RFC 1918) only exist inside local networks.",
      choices: [
        { value: "documentation", label: "Documentation (192.0.2.x, 198.51.100.x, 203.0.113.x)" },
        { value: "private", label: "Private (10.x, 172.16.x, 192.168.x)" },
      ],
    },
  ],
  shape: text,
  create: (o) => {
    if (str(o, "range", "documentation") === "private") {
      return (rng) => {
        const block = rng.int(0, 2);
        const tail = `${rng.int(0, 255)}.${rng.int(1, 254)}`;
        return block === 0 ? `10.${rng.int(0, 255)}.${tail}` : block === 1 ? `172.${rng.int(16, 31)}.${tail}` : `192.168.${tail}`;
      };
    }
    return (rng) => `${rng.pick(V4_DOC_BLOCKS)}.${rng.int(1, 254)}`;
  },
});

T.push({
  id: "ipv6",
  label: "IPv6 address",
  group: "internet",
  example: "2001:db8:85a3:8d3:1319:8a2e:370:7348",
  suggestedName: "ipv6_address",
  options: [],
  shape: text,
  // 2001:db8::/32 is the documentation prefix (RFC 3849).
  create: () => (rng) => {
    let out = "2001:db8";
    for (let i = 0; i < 6; i++) out += ":" + rng.int(0, 65535).toString(16);
    return out;
  },
});

T.push({
  id: "mac",
  label: "MAC address",
  group: "internet",
  example: "02:1a:4f:9c:3e:d7",
  suggestedName: "mac_address",
  options: [
    {
      key: "separator",
      label: "Separator",
      type: "select",
      default: ":",
      help: "Addresses have the “locally administered” bit set, so they never match a manufacturer's hardware.",
      choices: [
        { value: ":", label: "Colons (02:1a:4f…)" },
        { value: "-", label: "Hyphens (02-1a-4f…)" },
        { value: "none", label: "None (021a4f…)" },
      ],
    },
    { key: "uppercase", label: "Upper case", type: "boolean", default: false },
  ],
  shape: text,
  create: (o) => {
    const chosen = str(o, "separator", ":");
    const separator = chosen === "none" ? "" : chosen === "-" ? "-" : ":";
    const upper = flag(o, "uppercase", false);
    return (rng) => {
      const octets: string[] = [];
      for (let i = 0; i < 6; i++) {
        let byte = rng.int(0, 255);
        if (i === 0) byte = (byte & 0xfc) | 0x02; // Unicast, locally administered.
        octets.push(byte.toString(16).padStart(2, "0"));
      }
      const out = octets.join(separator);
      return upper ? out.toUpperCase() : out;
    };
  },
});

T.push({
  id: "user_agent",
  label: "User agent",
  group: "internet",
  example: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) …",
  suggestedName: "user_agent",
  options: [],
  shape: text,
  create: () => (rng) => {
    const ua = rng.pick(USER_AGENTS);
    const v = String(rng.int(ua.v[0], ua.v[1]));
    const os = ua.os ? String(rng.int(ua.os[0], ua.os[1])) : "";
    return ua.template.replaceAll("{v}", v).replaceAll("{os}", os);
  },
});

T.push({
  id: "file_name",
  label: "File name",
  group: "internet",
  example: "budget_report_2025.xlsx",
  suggestedName: "file_name",
  options: [
    {
      key: "category",
      label: "Kind of file",
      type: "select",
      default: "any",
      choices: [
        { value: "any", label: "Any" },
        { value: "document", label: "Documents" },
        { value: "image", label: "Images" },
        { value: "data", label: "Data files" },
        { value: "code", label: "Source code" },
        { value: "archive", label: "Archives" },
      ],
    },
  ],
  shape: text,
  create: (o) => {
    const category = str(o, "category", "any");
    const pool = Object.hasOwn(FILE_EXTENSIONS, category) ? FILE_EXTENSIONS[category] : Object.values(FILE_EXTENSIONS).flat();
    return (rng) => {
      const separator = rng.next() < 0.5 ? "_" : "-";
      let name = rng.pick(FILE_WORDS);
      if (rng.next() < 0.6) name += separator + rng.pick(FILE_WORDS);
      const tail = rng.next();
      if (tail < 0.3) name += separator + rng.int(2019, 2026);
      else if (tail < 0.5) name += `${separator}v${rng.int(1, 9)}`;
      return `${name}.${rng.pick(pool)}`;
    };
  },
});

T.push({
  id: "hex",
  label: "Hex string",
  group: "internet",
  example: "9f3c1ab27e04d6f8",
  suggestedName: "token",
  options: [
    { key: "length", label: "Length", type: "number", default: 16, min: 1, max: 512, step: 1 },
    { key: "prefix", label: "Prefix", type: "text", default: "", placeholder: "0x" },
    { key: "uppercase", label: "Upper case", type: "boolean", default: false },
  ],
  shape: text,
  create: (o) => {
    const length = clamp(Math.trunc(num(o, "length", 16)), 1, 512);
    const prefix = str(o, "prefix", "");
    const upper = flag(o, "uppercase", false);
    return (rng) => prefix + (upper ? rng.hex(length).toUpperCase() : rng.hex(length));
  },
});

// ---------------------------------------------------------------- Derived

T.push({
  id: "template",
  label: "Template",
  group: "derived",
  example: "{{first_name}}.{{last_name}}@example.com",
  suggestedName: "label",
  derived: true,
  options: [
    {
      key: "template",
      label: "Template",
      type: "text",
      default: "{{row}}",
      mono: true,
      wide: true,
      help: "Put other field names in {{double braces}}. {{row}} is the row number. Filters: {{name|lower}}, upper, title, slug, trim, initial.",
    },
  ],
  shape: text,
  create: (o, env) => {
    let render: ReturnType<typeof compileTemplate>;
    try {
      render = compileTemplate(str(o, "template", ""), env.resolve);
    } catch (error) {
      throw new FieldConfigError(error instanceof Error ? error.message : "The template could not be read.");
    }
    return (_, __, ctx) => render(ctx);
  },
});

/** The column of the other table that a linked value is taken from. */
function linkedColumn(o: Options, env: CompileEnv): { index: number; column: ForeignColumn } {
  const { index, table } = env.via(str(o, "via", ""));
  const field = str(o, "field", "");
  if (!field) throw new FieldConfigError("Choose the column to take the value from.");
  return { index, column: env.foreign(table, field) };
}

T.push({
  id: "lookup",
  label: "Linked value",
  group: "derived",
  example: "the price of the linked product",
  suggestedName: "linked_value",
  derived: true,
  options: [{ key: "via", label: "Take from", type: "link", default: "", help: "Follows a foreign key of this table and copies a value from the row it leads to." }],
  shape: (o, env) => {
    const { kind, decimals, fixed, low, high } = linkedColumn(o, env).column;
    return { kind, decimals, fixed, low, high };
  },
  create: (o, env) => {
    const { index, column } = linkedColumn(o, env);
    return (_, __, ctx) => {
      const row = ctx.linked(index);
      return row < 0 ? null : column.read(row);
    };
  },
});

T.push({
  id: "formula",
  label: "Formula",
  group: "derived",
  example: "round(price * quantity, 2)",
  suggestedName: "total",
  derived: true,
  options: [
    {
      key: "formula",
      label: "Formula",
      type: "text",
      default: "row * 10",
      mono: true,
      wide: true,
      help: "Use other field names as variables, with + - * / % ^, comparisons, && || and a ? b : c. Functions: round, floor, ceil, abs, min, max, sqrt, pow, if, coalesce, isblank, concat, upper, lower, title, trim, slug, len, substr, replace, pad, number, text, random, randint, pick. Write [field name] for names with spaces.",
    },
    {
      key: "result",
      label: "Result is",
      type: "select",
      default: "auto",
      help: "Tells SQL and spreadsheet exports which column type to use.",
      choices: [
        { value: "auto", label: "Detect from the first rows" },
        { value: "integer", label: "Whole number" },
        { value: "number", label: "Decimal number" },
        { value: "string", label: "Text" },
        { value: "boolean", label: "True / false" },
      ],
    },
  ],
  shape: (o) => {
    const result = str(o, "result", "auto");
    return { kind: result === "integer" ? "bigint" : result === "number" ? "number" : result === "boolean" ? "boolean" : "string" };
  },
  create: (o, env) => {
    let evaluate: ReturnType<typeof compileFormula>;
    try {
      evaluate = compileFormula(str(o, "formula", ""), env.resolve);
    } catch (error) {
      throw new FieldConfigError(error instanceof Error ? error.message : "The formula could not be read.");
    }
    return (rng, __, ctx) => evaluate(ctx, rng);
  },
});

export const FIELD_TYPES: readonly FieldTypeDef[] = T;
export const FIELD_TYPE_MAP: ReadonlyMap<string, FieldTypeDef> = new Map(T.map((t) => [t.id, t]));

export function getFieldType(id: string): FieldTypeDef | undefined {
  return FIELD_TYPE_MAP.get(id);
}

/** The default options of a type, as stored in a new field. */
export function defaultOptions(typeId: string): Options {
  const type = FIELD_TYPE_MAP.get(typeId);
  const out: Options = {};
  if (!type) return out;
  for (const option of type.options) out[option.key] = option.default;
  if (typeId === "foreign_key" || typeId === "lookup") out.field = "";
  return out;
}
