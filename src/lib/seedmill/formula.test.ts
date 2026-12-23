import { describe, expect, it } from "vitest";
import { compileDateFormat, parseDateInput, parseTimeInput } from "./datefmt";
import { asciiSlug, compileFormula, compileTemplate, FormulaError } from "./formula";
import { compileRegex, RegexSyntaxError } from "./regexgen";
import { Rng } from "./rng";
import type { RowCtx, Value } from "./types";

const NAMES = ["price", "qty", "name", "blank", "full name", "address.city"];
const VALUES: Value[] = [19.99, 3, "Élodie O'Neill", null, "Ada Lovelace", "Lyon"];

const ctx: RowCtx = {
  row: 4,
  get: (i) => VALUES[i],
  linked: () => -1,
  person: () => ({ first: "", last: "" }),
  place: () => ({ city: "", regionName: "", regionCode: "", postal: "" }),
};
const resolve = (name: string) => {
  const index = NAMES.indexOf(name);
  if (index < 0) throw new FormulaError(`There is no field called "${name}".`);
  return index;
};
const run = (source: string) => compileFormula(source, resolve)(ctx, new Rng(1));

describe("formula", () => {
  it.each<[string, Value]>([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["2 ^ 3 ^ 2", 512],
    ["-2 ^ 2", 4],
    ["10 % 4", 2],
    ["7 / 2", 3.5],
    ["1 / 0", null],
    ["0.1 + 0.2", 0.3],
    ["price * qty", 59.97],
    ["round(price * qty * 1.2, 2)", 71.96],
    ["round(1.005, 2)", 1.01],
    ["round(2.5)", 3],
    ["floor(price)", 19],
    ["ceil(price)", 20],
    ["min(qty, 10, 2)", 2],
    ["max(qty, 10, 2)", 10],
    ["abs(-4)", 4],
    ["row", 5],
    ["row * 10", 50],
    ["qty >= 3 && price < 20", true],
    ["qty > 3 || price > 20", false],
    ["!(qty == 3)", false],
    ['qty != 3 ? "a" : "b"', "b"],
    ['if(price > 10, "high", "low")', "high"],
    ["if(true, 1, 1 / 0)", 1],
    ['"a" + "b" + 1', "ab1"],
    ['concat(name, " (", qty, ")")', "Élodie O'Neill (3)"],
    ["upper(name)", "ÉLODIE O'NEILL"],
    ["lower('ABC')", "abc"],
    ["title('hello wORLD-there')", "Hello World-There"],
    ["slug(name)", "elodie-o-neill"],
    ["len(name)", 14],
    ["substr(name, 0, 6)", "Élodie"],
    ["replace(name, \"'\", \"\")", "Élodie ONeill"],
    ["pad(qty, 4)", "0003"],
    ["pad(qty, 4, '*')", "***3"],
    ["blank", null],
    ["blank + 1", null],
    ["blank * 2", null],
    ["coalesce(blank, 7)", 7],
    ["isblank(blank)", true],
    ["blank == null", true],
    ["number('12.5') * 2", 25],
    ["text(qty) + text(qty)", "33"],
    ["[full name]", "Ada Lovelace"],
    ["upper([address.city])", "LYON"],
    ["address.city == 'Lyon'", true],
    ["'it\\'s'", "it's"],
    ["pi > 3.14 && pi < 3.15", true],
    ["1e3 + .5", 1000.5],
    ["'10' * 2", 20],
    ["'abc' < 'abd'", true],
    ["2 < 10", true],
  ])("%s", (source, expected) => {
    expect(run(source)).toEqual(expected);
  });

  it("has seeded random helpers", () => {
    const a = compileFormula("randint(1, 6) + random() + pick(10, 20)", resolve);
    expect(a(ctx, new Rng(5))).toBe(a(ctx, new Rng(5)));
    for (let seed = 0; seed < 200; seed++) {
      const v = compileFormula("randint(1, 6)", resolve)(ctx, new Rng(seed));
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
    }
  });

  it.each(["", "1 +", "(1 + 2", "nope(1)", "round()", "round(1, 2, 3)", "unknown_field + 1", "1 2", "'open", "a ? b", "#", "[open"])("rejects %j", (source) => {
    expect(() => compileFormula(source, resolve)).toThrow(FormulaError);
  });

  it("never reaches JavaScript globals", () => {
    for (const source of ["constructor", "process", "globalThis", "__proto__", "toString"]) expect(() => compileFormula(source, resolve)).toThrow(FormulaError);
    expect(() => compileFormula("constructor('return 1')", resolve)).toThrow(FormulaError);
  });
});

describe("template", () => {
  it("fills placeholders and applies filters", () => {
    const render = compileTemplate("{{ name | slug }}-{{qty}}/{{row}} {{name|initial}}{{blank}} {{ full name | upper }} {literal}", resolve);
    expect(render(ctx)).toBe("elodie-o-neill-3/5 É ADA LOVELACE {literal}");
  });

  it("rejects unknown fields and filters", () => {
    expect(() => compileTemplate("{{missing}}", resolve)).toThrow(FormulaError);
    expect(() => compileTemplate("{{name|shout}}", resolve)).toThrow(FormulaError);
    expect(() => compileTemplate("{{ }}", resolve)).toThrow(FormulaError);
  });

  it("folds accents for addresses", () => {
    expect(asciiSlug("Müller-Weiß")).toBe("mullerweiss");
    expect(asciiSlug("D'Aubigné", ".")).toBe("d.aubigne");
    expect(asciiSlug("Le Goff", "_")).toBe("le_goff");
  });
});

describe("regex generator", () => {
  it("matches its own pattern", () => {
    const patterns = [
      "abc",
      "[abc]{5}",
      "[a-cx-z0-2]{8}",
      "\\d{3}-\\d{2}",
      "\\w+",
      "\\s?x",
      ".{4}",
      "(ab|cd)+",
      "a{2,}",
      "x{0,2}y",
      "\\.\\*\\+\\?",
      "[.*+?]{3}",
      "[\\]\\-]{2}",
      "[-a]{3}",
      "\\x41\\u0042",
      "^start$",
      "(?<year>20\\d\\d)-(?:0[1-9]|1[0-2])",
      "[^0-9]{6}",
      "a|b|",
      "\\D\\W\\S",
      "{literal}",
      "u{2}?v+?",
    ];
    for (const pattern of patterns) {
      const generate = compileRegex(pattern);
      const re = new RegExp(`^(?:${pattern.replace(/^\^|\$$/g, "")})$`);
      for (let seed = 0; seed < 60; seed++) expect(generate(new Rng(seed)), pattern).toMatch(re);
    }
  });

  it("accepts the /pattern/flags form", () => {
    expect(compileRegex("/[A-Z]{2}/i")(new Rng(1))).toMatch(/^[A-Z]{2}$/);
  });

  it.each(["(?=x)", "(?!x)", "(?<=x)y", "(a)\\1", "[a-", "(open", "close)", "*a", "a{3,1}", "a{5000}", "[z-a]", "end\\"])("rejects %j", (pattern) => {
    expect(() => compileRegex(pattern)).toThrow(RegexSyntaxError);
  });
});

describe("dates", () => {
  it("formats with tokens, in UTC", () => {
    const ms = Date.UTC(2026, 2, 9, 14, 5, 7, 42);
    const cases: [string, string | number][] = [
      ["YYYY-MM-DD", "2026-03-09"],
      ["D/M/YY", "9/3/26"],
      ["dddd, MMMM D", "Monday, March 9"],
      ["ddd MMM DD HH:mm:ss.SSS", "Mon Mar 09 14:05:07.042"],
      ["h:mm A", "2:05 PM"],
      ["hh:mm a", "02:05 pm"],
      ["YYYY-MM-DD[T]HH:mm:ss[Z]", "2026-03-09T14:05:07Z"],
      ["[Day] D [of] MMMM", "Day 9 of March"],
      ["X", 1773065107],
      ["x", ms],
    ];
    for (const [format, expected] of cases) expect(compileDateFormat(format)(ms), format).toBe(expected);
    expect(compileDateFormat("h A")(Date.UTC(2026, 0, 1, 0))).toBe("12 AM");
    expect(compileDateFormat("h A")(Date.UTC(2026, 0, 1, 12))).toBe("12 PM");
  });

  it("parses date and time input", () => {
    expect(parseDateInput("2026-03-09")).toBe(Date.UTC(2026, 2, 9));
    expect(parseDateInput("2026-03-09T14:05")).toBe(Date.UTC(2026, 2, 9, 14, 5));
    expect(parseDateInput("2026-03-09 14:05:07")).toBe(Date.UTC(2026, 2, 9, 14, 5, 7));
    expect(parseDateInput("9 March")).toBeNaN();
    expect(parseTimeInput("09:30")).toBe(34200);
    expect(parseTimeInput("23:59:59")).toBe(86399);
    expect(parseTimeInput("24:00")).toBeNaN();
  });
});
