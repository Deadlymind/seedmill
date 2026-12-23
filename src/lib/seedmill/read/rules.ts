import { compileSchema } from "../compile";
import { defaultOptions } from "../fields";
import type { Options, Value } from "../types";
import type { Fact } from "./facts";

/** Holds a proposed field against what the definition asks of every value: its kind, its length, its limits, its pattern. */

export interface Choice {
  type: string;
  options?: Options;
}

const TRIES = 400;
const grown = new Map<string, Value[]>();

/** Values that a field gives. Many columns of a long definition ask for the same ones. */
function grow({ type, options }: Choice): Value[] {
  const key = JSON.stringify([type, options]);
  const known = grown.get(key);
  if (known) return known;
  const table = compileSchema({ version: 1, seed: "try", locale: "en-US", tables: [{ id: "t", name: "t", rows: TRIES, fields: [{ id: "f", name: "f", type, blank: 0, options: { ...defaultOptions(type), ...options } }] }] }).tables[0];
  const values = Array.from({ length: TRIES }, (_, row) => table.cell(row, 0));
  if (grown.size > 400) grown.clear();
  grown.set(key, values);
  return values;
}

/** The pattern of the definition, or null when this browser cannot read it. */
function expression(pattern: string): RegExp | null {
  for (const flags of ["u", ""])
    try {
      return new RegExp(pattern, flags);
    } catch {
      // Some patterns are only valid without the "u".
    }
  return null;
}

/** Up to a hundred multiples of the step, from the lowest allowed one on. */
function multiples(step: number, low = 0, high = Number.POSITIVE_INFINITY): string {
  const first = Number.isFinite(high) && low > high ? Math.floor(high / step + 1e-9) - 99 : Math.ceil(low / step - 1e-9);
  const last = Math.min(first + 99, Math.floor(high / step + 1e-9));
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => String(Number(((first + i) * step).toPrecision(12)))).join("\n");
}

/** The words of these fields have 2 to 13 letters, a sentence has 6 to 14 of them and a paragraph 3 to 6 sentences. So their length is known without trying. */
const LOREM: Record<string, (min: number, max: number) => [number, number]> = {
  lorem_words: (min, max) => [3 * min - 1, 14 * max - 1],
  lorem_sentence: (min, max) => [19 * min - 1, 210 * max - 1],
  lorem_paragraph: (min, max) => [57 * min - 1, 1262 * max],
};

/** Sentences or words that are never too short or too long. Where no word fits, letters and digits. */
function texts(shortest: number, longest: number, given: Choice): Choice[] {
  const out: Choice[] = [];
  const sentences = [Math.ceil((shortest + 1) / 19), Math.min(4, Math.floor((longest + 1) / 210))];
  if (/^lorem_(sentence|paragraph)$/.test(given.type) && sentences[1] >= Math.max(1, sentences[0])) out.push({ type: "lorem_sentence", options: { min: Math.max(1, sentences[0]), max: sentences[1] } });
  const most = Math.floor((longest + 1) / 14);
  const needed = Math.max(1, Math.ceil((shortest + 1) / 3));
  // As many words as the proposal had, where they fit. A sentence that does not fit gives way to about as many words.
  const usual = given.type === "lorem_words" ? Number(given.options?.min ?? 1) : /^lorem_/.test(given.type) ? 6 : 1;
  const fewest = Math.max(needed, Math.min(usual, most));
  if (most >= needed) out.push({ type: "lorem_words", options: { min: fewest, max: Math.min(most, fewest + (usual === 6 ? 8 : 4)) } });
  const high = Math.max(1, Math.min(longest, Math.max(12, shortest + 4)));
  const low = shortest > 0 ? shortest : Math.ceil(high / 2);
  out.push({ type: "regex", options: { pattern: `[${given.type === "regex" ? "A-Z" : "a-z"}0-9]{${low === high ? low : `${low},${high}`}}` } });
  return out;
}

/** Room for the rare long ones among values that are put together from parts, and for the number of the row in a username or an email address, which grows with the table. */
const SPARE: Record<string, number> = { full_name: 2, username: 7, email: 7, url: 3, file_name: 4, user_agent: 10 };

/** Shorter forms of values that have a form of their own. */
function shorter({ type, options }: Choice, longest: number, unique = false): Choice[] {
  if (type === "username" && !unique) return [{ type, options: { ...options, unique: false } }];
  if (type === "phone" && longest >= 4) return [{ type: "regex", options: { pattern: `[2-9]\\d{${Math.min(longest, 10) - 1}}` } }];
  if (type === "email" && longest >= 15) return [...(unique ? [] : [{ type, options: { ...options, unique: false } }]), { type: "regex", options: { pattern: `[a-z]{${Math.min(3, longest - 14)},${Math.min(9, longest - 14)}}\\d\\d@example\\.(com|net|org)` } }];
  if (type !== "custom_list") return [];
  const fitting = String(options?.values ?? "").split("\n").filter((line) => line.replace(/ \| \d+$/, "").length <= longest);
  return fitting.length ? [{ type, options: { ...options, values: fitting.join("\n") } }] : [];
}

/** The first field whose values keep the rules: the proposed one, the one for the bare kind, or one made to measure. When there is none, the proposed one stays and is called loose. */
export function obey(fact: Fact, given: Choice, bare: Choice): { choice: Choice; loose: boolean } {
  const { rules = {}, kind, decimals } = fact;
  const { pattern, step } = rules;
  const shortest = rules.shortest ?? 0;
  const longest = fact.length ?? Number.POSITIVE_INFINITY;
  const own = pattern ? expression(pattern) : null;
  if (rules.unknown || (pattern && !own)) return { choice: given, loose: true };
  const numeric = kind === "integer" || kind === "number";
  const measured = kind === "string" && (shortest > 0 || fact.length !== undefined);
  if (!own && !measured && !(numeric && (step ?? decimals ?? fact.low ?? fact.high) !== undefined)) return { choice: given, loose: false };

  const keeps = (value: Value, spare: number): boolean => {
    if (value === null) return false;
    if (numeric) {
      if (typeof value !== "number" || value < (fact.low ?? Number.NEGATIVE_INFINITY) || value > (fact.high ?? Number.POSITIVE_INFINITY)) return false;
      if (step && Math.abs(value / step - Math.round(value / step)) > 1e-6) return false;
      return kind === "integer" ? Number.isInteger(value) : decimals === undefined || Number(value.toFixed(Math.min(100, decimals))) === value;
    }
    if (kind === "string" && typeof value !== "string") return false;
    const { length } = Array.from(String(value));
    return (!measured || (length >= shortest && length + spare <= longest)) && (!own || own.test(String(value)));
  };
  const passes = (choice: Choice): boolean => {
    const bounds = LOREM[choice.type]?.(Number(choice.options?.min ?? defaultOptions(choice.type).min), Number(choice.options?.max ?? defaultOptions(choice.type).max));
    if (bounds && !own) return !measured || (bounds[0] >= shortest && bounds[1] <= longest);
    // A formula takes its value from another column, so it cannot be tried alone.
    if (choice.type === "formula") return !own && shortest < 2 && longest >= 100;
    const spare = SPARE[choice.type] === 7 && choice.options?.unique === false ? 2 : (SPARE[choice.type] ?? 0);
    return grow(choice).every((value) => keeps(value, spare));
  };

  const others: Choice[] = [];
  if (step) others.push(bare, { type: "custom_list", options: { values: multiples(step, fact.low, fact.high) } });
  else if (pattern) others.push({ type: "regex", options: { pattern: pattern.replace(/^\^/, "").replace(/(^|[^\\])\$$/, "$1") } });
  else if (numeric) others.push(bare);
  else others.push(...shorter(given, longest, fact.unique), ...(fact.field ? [] : texts(shortest, longest, given)));
  const choice = [given, ...others].find(passes);
  return { choice: choice ?? given, loose: !choice };
}
