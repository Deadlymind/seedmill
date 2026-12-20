import type { Rng } from "./rng";
import type { RowCtx, Value } from "./types";

/**
 * A small expression language for derived columns, for example
 * `round(price * quantity * 1.2, 2)` or `if(age >= 18, "adult", "minor")`.
 * Expressions are parsed into closures; nothing is ever passed to eval.
 */

export class FormulaError extends Error {}

type Expr = (ctx: RowCtx, rng: Rng) => Value;

type Token =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "end" };

const OPERATORS = ["&&", "||", "==", "!=", "<=", ">=", "<", ">", "+", "-", "*", "/", "%", "^", "!", "?", ":", "(", ")", ","];

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      tokens.push({ t: "num", v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      let out = "";
      let j = i + 1;
      for (; j < src.length && src[j] !== c; j++) {
        if (src[j] === "\\" && j + 1 < src.length) {
          const e = src[++j];
          out += e === "n" ? "\n" : e === "t" ? "\t" : e;
        } else out += src[j];
      }
      if (j >= src.length) throw new FormulaError("A text value is missing its closing quote");
      tokens.push({ t: "str", v: out });
      i = j + 1;
      continue;
    }
    // [field name] refers to a field whose name is not a plain identifier.
    if (c === "[") {
      const close = src.indexOf("]", i);
      if (close < 0) throw new FormulaError("Missing ] after a field name");
      tokens.push({ t: "id", v: src.slice(i + 1, close).trim() });
      i = close + 1;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
    if (id) {
      tokens.push({ t: "id", v: id[0] });
      i += id[0].length;
      continue;
    }
    const op = OPERATORS.find((o) => src.startsWith(o, i));
    if (!op) throw new FormulaError(`Unexpected "${c}"`);
    tokens.push({ t: "op", v: op });
    i += op.length;
  }
  tokens.push({ t: "end" });
  return tokens;
}

const truthy = (v: Value) => v !== null && v !== false && v !== 0 && v !== "";

function toNumber(v: Value): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const toText = (v: Value) => (v === null ? "" : String(v));

/** Removes binary floating point noise such as 0.30000000000000004. */
function tidy(n: number): number | null {
  if (!Number.isFinite(n)) return null;
  return Number.isInteger(n) ? n : Math.round(n * 1e10) / 1e10;
}

function arithmetic(op: string, a: Value, b: Value): Value {
  // With text on either side, + joins. Use number() to add text that holds digits.
  if (op === "+" && (typeof a === "string" || typeof b === "string")) return toText(a) + toText(b);
  const x = toNumber(a);
  const y = toNumber(b);
  if (x === null || y === null) return null;
  switch (op) {
    case "+": return tidy(x + y);
    case "-": return tidy(x - y);
    case "*": return tidy(x * y);
    case "/": return y === 0 ? null : tidy(x / y);
    case "%": return y === 0 ? null : tidy(x % y);
    case "^": return tidy(Math.pow(x, y));
    default: return null;
  }
}

function compare(op: string, a: Value, b: Value): boolean {
  if (op === "==" || op === "!=") {
    let equal: boolean;
    if (a === null || b === null || (typeof a === "string" && typeof b === "string")) equal = a === b;
    else {
      const x = toNumber(a);
      const y = toNumber(b);
      equal = x !== null && y !== null ? x === y : toText(a) === toText(b);
    }
    return op === "==" ? equal : !equal;
  }
  if (a === null || b === null) return false;
  const x = typeof a === "string" && typeof b === "string" ? null : toNumber(a);
  const y = x === null ? null : toNumber(b);
  const order = x !== null && y !== null ? x - y : toText(a) < toText(b) ? -1 : toText(a) > toText(b) ? 1 : 0;
  switch (op) {
    case "<": return order < 0;
    case "<=": return order <= 0;
    case ">": return order > 0;
    default: return order >= 0;
  }
}

type Fn = { min: number; max: number; run: (args: Value[], rng: Rng) => Value };

const numeric = (fn: (...n: number[]) => number, min: number, max = min): Fn => ({
  min,
  max,
  run: (args) => {
    const nums = args.map(toNumber);
    return nums.some((n) => n === null) ? null : tidy(fn(...(nums as number[])));
  },
});

const roundTo = (x: number, digits = 0): number => {
  // Halves round away from zero on both sides, as in spreadsheets and SQL: round(-2.5) is -3.
  if (x < 0) return -roundTo(-x, digits);
  const d = Math.max(0, Math.min(12, Math.trunc(digits)));
  // Shifting the exponent as text avoids 1.005 * 100 = 100.49999999999999.
  return Number(Math.round(Number(`${x}e${d}`)) + `e-${d}`);
};

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const titleCase = (text: string) => text.toLowerCase().replace(/(^|[\s\-_])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());

export const FUNCTIONS: Record<string, Fn> = {
  round: numeric((x, d = 0) => (Number.isFinite(roundTo(x, d)) ? roundTo(x, d) : Math.round(x)), 1, 2),
  floor: numeric(Math.floor, 1),
  ceil: numeric(Math.ceil, 1),
  abs: numeric(Math.abs, 1),
  sqrt: numeric(Math.sqrt, 1),
  pow: numeric(Math.pow, 2),
  min: numeric(Math.min, 1, 99),
  max: numeric(Math.max, 1, 99),
  number: { min: 1, max: 1, run: ([v]) => toNumber(v) },
  text: { min: 1, max: 1, run: ([v]) => toText(v) },
  upper: { min: 1, max: 1, run: ([v]) => (v === null ? null : toText(v).toUpperCase()) },
  lower: { min: 1, max: 1, run: ([v]) => (v === null ? null : toText(v).toLowerCase()) },
  title: { min: 1, max: 1, run: ([v]) => (v === null ? null : titleCase(toText(v))) },
  trim: { min: 1, max: 1, run: ([v]) => (v === null ? null : toText(v).trim()) },
  slug: { min: 1, max: 1, run: ([v]) => (v === null ? null : slug(toText(v))) },
  len: { min: 1, max: 1, run: ([v]) => toText(v).length },
  concat: { min: 1, max: 99, run: (args) => args.map(toText).join("") },
  substr: {
    min: 2,
    max: 3,
    run: ([v, start, length]) => {
      const s = toNumber(start) ?? 0;
      const l = length === undefined ? undefined : (toNumber(length) ?? 0);
      return toText(v).substring(s, l === undefined ? undefined : s + l);
    },
  },
  replace: { min: 3, max: 3, run: ([v, find, to]) => (toText(find) === "" ? toText(v) : toText(v).split(toText(find)).join(toText(to))) },
  pad: {
    min: 2,
    max: 3,
    run: ([v, width, fill]) => toText(v).padStart(Math.min(1000, toNumber(width) ?? 0), toText(fill ?? "0") || "0"),
  },
  if: { min: 3, max: 3, run: ([test, yes, no]) => (truthy(test) ? yes : no) },
  coalesce: { min: 1, max: 99, run: (args) => args.find((a) => a !== null && a !== "") ?? null },
  isblank: { min: 1, max: 1, run: ([v]) => v === null || v === "" },
  random: { min: 0, max: 0, run: (_, rng) => rng.next() },
  randint: {
    min: 2,
    max: 2,
    run: ([a, b], rng) => {
      const lo = toNumber(a);
      const hi = toNumber(b);
      return lo === null || hi === null ? null : rng.int(Math.ceil(lo), Math.floor(hi));
    },
  },
  pick: { min: 1, max: 99, run: (args, rng) => rng.pick(args) },
};

const CONSTANTS: Record<string, Value> = { true: true, false: false, null: null, pi: Math.PI };

class Parser {
  private i = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly resolve: (name: string) => number,
  ) {}

  parse(): Expr {
    const expr = this.ternary();
    if (this.peek().t !== "end") throw new FormulaError(`Unexpected ${describe(this.peek())}`);
    return expr;
  }

  private peek(): Token {
    return this.tokens[this.i];
  }

  private isOp(...ops: string[]): string | null {
    const tok = this.peek();
    return tok.t === "op" && ops.includes(tok.v) ? tok.v : null;
  }

  private expect(op: string) {
    if (!this.isOp(op)) throw new FormulaError(`Expected "${op}" but found ${describe(this.peek())}`);
    this.i++;
  }

  private ternary(): Expr {
    const test = this.binary(0);
    if (!this.isOp("?")) return test;
    this.i++;
    const yes = this.ternary();
    this.expect(":");
    const no = this.ternary();
    return (ctx, rng) => (truthy(test(ctx, rng)) ? yes(ctx, rng) : no(ctx, rng));
  }

  private static readonly LEVELS: string[][] = [["||"], ["&&"], ["==", "!="], ["<", "<=", ">", ">="], ["+", "-"], ["*", "/", "%"]];

  private binary(level: number): Expr {
    if (level >= Parser.LEVELS.length) return this.power();
    let left = this.binary(level + 1);
    for (;;) {
      const op = this.isOp(...Parser.LEVELS[level]);
      if (!op) return left;
      this.i++;
      const a = left;
      const b = this.binary(level + 1);
      if (op === "||") left = (ctx, rng) => truthy(a(ctx, rng)) || truthy(b(ctx, rng));
      else if (op === "&&") left = (ctx, rng) => truthy(a(ctx, rng)) && truthy(b(ctx, rng));
      else if (level <= 3) left = (ctx, rng) => compare(op, a(ctx, rng), b(ctx, rng));
      else left = (ctx, rng) => arithmetic(op, a(ctx, rng), b(ctx, rng));
    }
  }

  private power(): Expr {
    const base = this.unary();
    if (!this.isOp("^")) return base;
    this.i++;
    const exponent = this.power(); // Right associative.
    return (ctx, rng) => arithmetic("^", base(ctx, rng), exponent(ctx, rng));
  }

  private unary(): Expr {
    if (this.isOp("-")) {
      this.i++;
      const inner = this.unary();
      return (ctx, rng) => arithmetic("-", 0, inner(ctx, rng));
    }
    if (this.isOp("+")) {
      this.i++;
      return this.unary();
    }
    if (this.isOp("!")) {
      this.i++;
      const inner = this.unary();
      return (ctx, rng) => !truthy(inner(ctx, rng));
    }
    return this.primary();
  }

  private primary(): Expr {
    const tok = this.peek();
    this.i++;
    if (tok.t === "num" || tok.t === "str") {
      const v = tok.v;
      return () => v;
    }
    if (tok.t === "op" && tok.v === "(") {
      const inner = this.ternary();
      this.expect(")");
      return inner;
    }
    if (tok.t === "id") {
      if (this.isOp("(")) return this.call(tok.v);
      const lower = tok.v.toLowerCase();
      if (lower === "row") return (ctx) => ctx.row + 1;
      if (Object.hasOwn(CONSTANTS, lower)) {
        const v = CONSTANTS[lower];
        return () => v;
      }
      const index = this.resolve(tok.v);
      return (ctx) => ctx.get(index);
    }
    throw new FormulaError(tok.t === "end" ? "The formula ends too early" : `Unexpected ${describe(tok)}`);
  }

  private call(name: string): Expr {
    const fn = Object.hasOwn(FUNCTIONS, name.toLowerCase()) ? FUNCTIONS[name.toLowerCase()] : undefined;
    if (!fn) throw new FormulaError(`Unknown function "${name}"`);
    this.expect("(");
    const args: Expr[] = [];
    if (!this.isOp(")")) {
      args.push(this.ternary());
      while (this.isOp(",")) {
        this.i++;
        args.push(this.ternary());
      }
    }
    this.expect(")");
    if (args.length < fn.min || args.length > fn.max) {
      const wanted = fn.min === fn.max ? `${fn.min}` : fn.max >= 99 ? `at least ${fn.min}` : `${fn.min} to ${fn.max}`;
      throw new FormulaError(`${name}() takes ${wanted} argument${wanted === "1" ? "" : "s"}`);
    }
    // if() must not evaluate the branch it does not take.
    if (name.toLowerCase() === "if") {
      const [test, yes, no] = args;
      return (ctx, rng) => (truthy(test(ctx, rng)) ? yes(ctx, rng) : no(ctx, rng));
    }
    return (ctx, rng) => {
      const values = new Array<Value>(args.length);
      for (let k = 0; k < args.length; k++) values[k] = args[k](ctx, rng);
      return fn.run(values, rng);
    };
  }
}

function describe(tok: Token): string {
  if (tok.t === "end") return "the end of the formula";
  return `"${tok.v}"`;
}

/**
 * Compiles a formula. `resolve` maps a field name to its index and throws a FormulaError
 * for unknown names.
 */
export function compileFormula(source: string, resolve: (name: string) => number): Expr {
  if (!source.trim()) throw new FormulaError("Enter a formula, for example price * quantity");
  return new Parser(tokenize(source), resolve).parse();
}

const FILTERS: Record<string, (text: string) => string> = {
  lower: (t) => t.toLowerCase(),
  upper: (t) => t.toUpperCase(),
  title: titleCase,
  slug,
  trim: (t) => t.trim(),
  initial: (t) => Array.from(t)[0] ?? "",
};

export const TEMPLATE_FILTERS = Object.keys(FILTERS);

/**
 * Compiles a text template such as `{{first_name|lower}}.{{last_name|lower}}@example.com`.
 * `{{row}}` is the row number. Blank values become empty text.
 */
export function compileTemplate(source: string, resolve: (name: string) => number): (ctx: RowCtx) => string {
  const parts: (string | ((ctx: RowCtx) => string))[] = [];
  const pattern = /\{\{([^{}]*)\}\}/g;
  let last = 0;
  for (let m = pattern.exec(source); m; m = pattern.exec(source)) {
    if (m.index > last) parts.push(source.slice(last, m.index));
    last = m.index + m[0].length;
    const [rawName, ...filterNames] = m[1].split("|").map((s) => s.trim());
    if (!rawName) throw new FormulaError("Empty {{ }} placeholder");
    const filters = filterNames.map((f) => {
      const fn = Object.hasOwn(FILTERS, f.toLowerCase()) ? FILTERS[f.toLowerCase()] : undefined;
      if (!fn) throw new FormulaError(`Unknown filter "${f}". Available: ${TEMPLATE_FILTERS.join(", ")}`);
      return fn;
    });
    const index = rawName.toLowerCase() === "row" ? -1 : resolve(rawName);
    parts.push((ctx) => {
      let text = index < 0 ? String(ctx.row + 1) : toText(ctx.get(index));
      for (const f of filters) text = f(text);
      return text;
    });
  }
  if (last < source.length) parts.push(source.slice(last));
  return (ctx) => {
    let out = "";
    for (const part of parts) out += typeof part === "string" ? part : part(ctx);
    return out;
  };
}

/** Lower-case ASCII with accents removed, for building email addresses and user names. */
export function asciiSlug(text: string, separator = ""): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(separator);
}
