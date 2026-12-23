import { compileSchema } from "../compile";
import { defaultOptions } from "../fields";
import type { Options, Value } from "../types";
import type { Fact } from "./facts";

/** Holds a proposed field against what the definition asks of every value, by growing some of them. */

interface Choice {
  type: string;
  options?: Options;
}

const TRIES = 80;

function grow({ type, options }: Choice): Value[] {
  const table = compileSchema({ version: 1, seed: "try", locale: "en-US", tables: [{ id: "t", name: "t", rows: TRIES, fields: [{ id: "f", name: "f", type, blank: 0, options: { ...defaultOptions(type), ...options } }] }] }).tables[0];
  return Array.from({ length: TRIES }, (_, row) => table.cell(row, 0));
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
  const first = Math.ceil(low / step - 1e-9);
  const last = Math.min(first + 99, Math.floor(high / step + 1e-9));
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => String(Number(((first + i) * step).toPrecision(12)))).join("\n");
}

/** The first field whose values keep the rules. When there is none, it stays with the given one and says so. */
export function obey(fact: Fact, given: Choice): { choice: Choice; loose: boolean } {
  const { rules } = fact;
  if (!rules) return { choice: given, loose: false };
  const { pattern, shortest = 0, longest = Number.POSITIVE_INFINITY, step } = rules;
  const own = pattern ? expression(pattern) : null;
  if (rules.unknown || (pattern && !own)) return { choice: given, loose: true };
  const keeps = (value: Value): boolean => {
    if (value === null) return false;
    if (typeof value === "number") return !step || Math.abs(value / step - Math.round(value / step)) < 1e-6;
    const { length } = Array.from(String(value));
    return length >= shortest && length <= longest && (!own || own.test(String(value)));
  };

  const others: Choice[] = [];
  if (step) others.push({ type: "custom_list", options: { values: multiples(step, fact.low, fact.high) } });
  else if (pattern) others.push({ type: "regex", options: { pattern: pattern.replace(/^\^/, "").replace(/(^|[^\\])\$$/, "$1") } });
  else if (fact.kind === "string" && !fact.field) {
    const low = Math.max(1, shortest);
    const high = Math.max(low, Math.min(longest, low + 4));
    if (low >= 20) others.push({ type: "lorem_sentence" }, { type: "lorem_paragraph" });
    others.push({ type: "regex", options: { pattern: `[a-z0-9]{${low === high ? low : `${low},${high}`}}` } });
  }
  const choice = [given, ...others].find((one) => grow(one).every(keeps));
  return { choice: choice ?? given, loose: !choice };
}
