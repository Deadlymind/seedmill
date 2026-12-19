import type { Rng } from "./rng";

/**
 * Generates strings that match a regular expression. Supports the common subset: literals,
 * `.`, character classes (`[a-z0-9_]`, negated classes, `\d \w \s` and their opposites),
 * groups, alternation and the quantifiers `? * + {n} {n,} {n,m}`. Anchors are ignored.
 * Lookarounds and back-references are rejected with an error.
 */

type Node =
  | { t: "lit"; text: string }
  | { t: "set"; chars: string }
  | { t: "seq"; items: Node[] }
  | { t: "alt"; options: Node[] }
  | { t: "rep"; node: Node; min: number; max: number };

/** How many extra repeats an open-ended quantifier (`*`, `+`, `{n,}`) may add. */
const OPEN_REPEAT = 8;
const MAX_REPEAT = 1000;
/** The longest value one pattern may produce. Nested quantifiers multiply: (.{1000}){1000} is a megabyte per cell. */
const MAX_LENGTH = 10_000;

const DIGITS = "0123456789";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = LOWER.toUpperCase();
const WORD = LOWER + UPPER + DIGITS + "_";
const SPACE = " ";
/** Printable ASCII, the universe for `.` and for negated classes. */
const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

const without = (universe: string, excluded: string) => {
  const drop = new Set(excluded);
  return Array.from(universe).filter((c) => !drop.has(c)).join("");
};

export class RegexSyntaxError extends Error {}

function maxLength(n: Node): number {
  switch (n.t) {
    case "lit":
      return n.text.length;
    case "set":
      return 1;
    case "seq":
      return n.items.reduce((sum, item) => sum + maxLength(item), 0);
    case "alt":
      return n.options.reduce((max, option) => Math.max(max, maxLength(option)), 0);
    case "rep":
      return n.max * maxLength(n.node);
  }
}

class Parser {
  private i = 0;
  constructor(private readonly src: string) {}

  parse(): Node {
    const node = this.alternation();
    if (this.i < this.src.length) throw new RegexSyntaxError(`Unexpected "${this.src[this.i]}" at position ${this.i + 1}`);
    return node;
  }

  private alternation(): Node {
    const options = [this.sequence()];
    while (this.src[this.i] === "|") {
      this.i++;
      options.push(this.sequence());
    }
    return options.length === 1 ? options[0] : { t: "alt", options };
  }

  private sequence(): Node {
    const items: Node[] = [];
    while (this.i < this.src.length && this.src[this.i] !== "|" && this.src[this.i] !== ")") {
      const atom = this.atom();
      if (atom) items.push(this.quantified(atom));
    }
    return items.length === 1 ? items[0] : { t: "seq", items };
  }

  private quantified(node: Node): Node {
    const c = this.src[this.i];
    let min: number;
    let max: number;
    if (c === "?") [min, max] = [0, 1];
    else if (c === "*") [min, max] = [0, OPEN_REPEAT];
    else if (c === "+") [min, max] = [1, 1 + OPEN_REPEAT];
    else if (c === "{") {
      const m = /^\{(\d+)(?:(,)(\d*))?\}/.exec(this.src.slice(this.i));
      if (!m) return node; // A literal brace, as in JavaScript.
      min = +m[1];
      max = m[2] ? (m[3] ? +m[3] : min + OPEN_REPEAT) : min;
      if (max < min) throw new RegexSyntaxError(`Quantifier {${m[1]},${m[3]}} is out of order`);
      if (max > MAX_REPEAT) throw new RegexSyntaxError(`Quantifiers above ${MAX_REPEAT} are not supported`);
      this.i += m[0].length - 1;
    } else return node;
    this.i++;
    if (this.src[this.i] === "?" || this.src[this.i] === "+") this.i++; // Lazy and possessive markers make no difference here.
    return { t: "rep", node, min, max };
  }

  private atom(): Node | null {
    const c = this.src[this.i++];
    switch (c) {
      case "(": {
        if (this.src[this.i] === "?") {
          const next = this.src[this.i + 1];
          if (next === ":") this.i += 2;
          else if (next === "<" && this.src[this.i + 2] !== "=" && this.src[this.i + 2] !== "!") {
            const close = this.src.indexOf(">", this.i);
            if (close < 0) throw new RegexSyntaxError("Unterminated group name");
            this.i = close + 1;
          } else throw new RegexSyntaxError("Lookahead and lookbehind are not supported");
        }
        const inner = this.alternation();
        if (this.src[this.i] !== ")") throw new RegexSyntaxError("Missing closing parenthesis");
        this.i++;
        return inner;
      }
      case ")":
        throw new RegexSyntaxError("Unmatched closing parenthesis");
      case "[":
        return { t: "set", chars: this.charClass() };
      case ".":
        return { t: "set", chars: PRINTABLE };
      case "^":
      case "$":
        return null;
      case "*":
      case "+":
      case "?":
        throw new RegexSyntaxError(`Nothing to repeat before "${c}"`);
      case "\\":
        return this.escape();
      default:
        return { t: "lit", text: c };
    }
  }

  private escape(): Node | null {
    const c = this.src[this.i++];
    if (c === undefined) throw new RegexSyntaxError("Pattern ends with a backslash");
    const set = classEscape(c);
    if (set !== null) return { t: "set", chars: set };
    if (c === "b" || c === "B") return null;
    if (/[1-9]/.test(c)) throw new RegexSyntaxError("Back-references are not supported");
    return { t: "lit", text: this.literalEscape(c) };
  }

  private literalEscape(c: string): string {
    if (c === "n") return "\n";
    if (c === "t") return "\t";
    if (c === "r") return "\r";
    if (c === "0") return "\0";
    if (c === "x" || c === "u") {
      const len = c === "x" ? 2 : 4;
      const hex = this.src.slice(this.i, this.i + len);
      if (new RegExp(`^[0-9a-fA-F]{${len}}$`).test(hex)) {
        this.i += len;
        return String.fromCharCode(parseInt(hex, 16));
      }
    }
    return c;
  }

  private charClass(): string {
    let negate = false;
    if (this.src[this.i] === "^") {
      negate = true;
      this.i++;
    }
    let chars = "";
    let first = true;
    for (;;) {
      if (this.i >= this.src.length) throw new RegexSyntaxError("Missing closing bracket");
      let c = this.src[this.i++];
      if (c === "]" && !first) break;
      first = false;
      if (c === "\\") {
        const e = this.src[this.i++];
        if (e === undefined) throw new RegexSyntaxError("Pattern ends with a backslash");
        const set = classEscape(e);
        if (set !== null) {
          chars += set;
          continue;
        }
        c = e === "b" ? "\b" : this.literalEscape(e);
      }
      if (this.src[this.i] === "-" && this.src[this.i + 1] !== undefined && this.src[this.i + 1] !== "]") {
        this.i++;
        let end = this.src[this.i++];
        if (end === "\\") end = this.literalEscape(this.src[this.i++]);
        const from = c.charCodeAt(0);
        const to = end.charCodeAt(0);
        if (to < from) throw new RegexSyntaxError(`Range ${c}-${end} is out of order`);
        if (to - from > 4096) throw new RegexSyntaxError(`Range ${c}-${end} is too large`);
        for (let code = from; code <= to; code++) chars += String.fromCharCode(code);
      } else chars += c;
    }
    if (negate) chars = without(PRINTABLE, chars);
    if (!chars) throw new RegexSyntaxError("A character class matches nothing");
    return chars;
  }
}

function classEscape(c: string): string | null {
  switch (c) {
    case "d": return DIGITS;
    case "w": return WORD;
    case "s": return SPACE;
    case "D": return without(PRINTABLE, DIGITS);
    case "W": return without(PRINTABLE, WORD);
    case "S": return without(PRINTABLE, SPACE);
    default: return null;
  }
}

function emit(node: Node, rng: Rng): string {
  switch (node.t) {
    case "lit":
      return node.text;
    case "set":
      return node.chars[Math.floor(rng.next() * node.chars.length)];
    case "seq": {
      let out = "";
      for (const item of node.items) out += emit(item, rng);
      return out;
    }
    case "alt":
      return emit(rng.pick(node.options), rng);
    case "rep": {
      const count = rng.int(node.min, node.max);
      let out = "";
      for (let i = 0; i < count; i++) out += emit(node.node, rng);
      return out;
    }
  }
}

/** Compiles `pattern` into a generator. Throws RegexSyntaxError when the pattern is not supported. */
export function compileRegex(pattern: string): (rng: Rng) => string {
  let source = pattern.trim();
  // Accept the /pattern/flags form too, but not a pattern that merely starts and ends with a slash, such as
  // /users/\d{4}/profile/: inside the slashes of the /pattern/ form every other slash is escaped.
  const slashed = /^\/((?:[^/\\]|\\.)+)\/[dgimsuvy]*$/.exec(source);
  if (slashed) source = slashed[1];
  const ast = new Parser(source).parse();
  if (maxLength(ast) > MAX_LENGTH) throw new RegexSyntaxError(`This pattern can produce values longer than ${MAX_LENGTH.toLocaleString("en-US")} characters`);
  return (rng) => emit(ast, rng);
}
