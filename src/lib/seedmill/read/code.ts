import { type Fact, type FactKind, type FactTable, ReadError, type Said } from "./facts";

/** Reads TypeScript types and the models of a Prisma schema. Only what describes a row counts; methods, lists and generics do not. */

const withoutComments = (source: string): string => source.replace(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (all, text: string | undefined) => text ?? all.replace(/[^\n]/g, " "));

/** The text between the bracket at `from` and the one that closes it. */
function inside(source: string, from: number): { body: string; end: number } {
  let depth = 0;
  let quote = "";
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") {
      depth--;
      if (depth === 0) return { body: source.slice(from + 1, i), end: i + 1 };
    }
  }
  return { body: source.slice(from + 1), end: source.length };
}

/** Splits where one of the signs stands outside of brackets and texts. */
function splitAt(source: string, signs: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if ("{([<".includes(c)) depth++;
    // The arrow of a function is no closing bracket.
    else if ("})]".includes(c) || (c === ">" && source[i - 1] !== "=")) depth--;
    else if (depth === 0 && signs.includes(c)) {
      out.push(source.slice(from, i));
      from = i + 1;
    }
  }
  out.push(source.slice(from));
  return out.map((part) => part.trim()).filter(Boolean);
}

const unquoted = (text: string): string | null => (/^(["'`]).*\1$/s.test(text) ? text.slice(1, -1).replace(/\\(.)/g, "$1") : null);

const PLAIN: Record<string, FactKind> = { string: "string", String: "string", number: "number", Number: "number", bigint: "integer", BigInt: "integer", boolean: "boolean", Boolean: "boolean", Date: "datetime", Decimal: "number", any: "unknown", unknown: "unknown", object: "json", Buffer: "hex", Uint8Array: "hex" };

export function readTypeScript(raw: string): { tables: FactTable[]; notes: Said[] } {
  const source = withoutComments(raw);
  const bodies = new Map<string, string>();
  const unions = new Map<string, string>();
  const bases = new Map<string, string[]>();
  for (const m of source.matchAll(/\b(?:interface|class)\s+([A-Za-z_$][\w$]*)(?:<[^{]*?>)?(?:\s+extends\s+([^{]+?))?(?:\s+implements\s+[^{]+?)?\s*\{/g)) {
    bodies.set(m[1], inside(source, m.index + m[0].length - 1).body);
    if (m[2]) bases.set(m[1], m[2].split(",").map((name) => name.trim().replace(/<.*$/s, "")));
  }
  for (const m of source.matchAll(/\btype\s+([A-Za-z_$][\w$]*)(?:<[^=]*?>)?\s*=\s*/g)) {
    const from = m.index + m[0].length;
    if (source[from] === "{") bodies.set(m[1], inside(source, from).body);
    // A union goes on over several lines as long as a line begins or ends with a stroke.
    else unions.set(m[1], (/^[^;{}]*?(?=;|\n\s*(?:export|type|interface|const|enum|class|function|declare)\b|\n\s*\n|$)/.exec(source.slice(from))?.[0] ?? "").trim());
  }
  for (const m of source.matchAll(/\benum\s+([A-Za-z_$][\w$]*)\s*\{/g)) {
    const { body } = inside(source, m.index + m[0].length - 1);
    const members = splitAt(body, ",").map((member) => member.split("=").map((part) => part.trim()));
    unions.set(m[1], members.map(([name, value]) => value ?? JSON.stringify(name)).join(" | "));
  }
  if (!bodies.size) throw new ReadError("There is no interface or type with fields in this text.");

  const notes: Said[] = [];
  const left = new Set<string>();

  const readFields = (body: string, before: string, optional: boolean, depth: number): Fact[] =>
    splitAt(body.replace(/\n(?=\s*(?:readonly\s+|public\s+|private\s+|protected\s+)?(?:[A-Za-z_$][\w$]*|"[^"]*"|'[^']*')[?!]?\s*:)/g, ";\n"), ";,").flatMap((member): Fact[] => {
      const m = /^(?:(?:readonly|public|private|protected|declare|static)\s+)*([A-Za-z_$][\w$]*|"[^"]*"|'[^']*')\s*([?!]?)\s*:\s*([\s\S]+)$/.exec(member.replace(/^@\w+(?:\([^)]*\))?\s*/g, ""));
      if (!m) return [];
      const name = before + (unquoted(m[1]) ?? m[1]);
      return readType(name, m[3].trim(), optional || m[2] === "?", depth);
    });

  const readType = (name: string, type: string, optional: boolean, depth: number): Fact[] => {
    const all = splitAt(type.replace(/^\|\s*/, ""), "|");
    const members = all.filter((part) => part !== "null" && part !== "undefined");
    const nullable = optional || members.length < all.length;
    const base = { name, nullable, declared: type.replace(/\s+/g, " ").slice(0, 60) };
    const literals = members.map(unquoted);
    if (members.length && literals.every((text) => text !== null)) return [{ ...base, kind: "string", choices: literals as string[] }];
    if (members.length && members.every((part) => /^-?\d+(\.\d+)?$/.test(part))) return [{ ...base, kind: "number", choices: members }];
    if (members.length === 2 && members.includes("true") && members.includes("false")) return [{ ...base, kind: "boolean" }];
    if (members.length > 1) return readType(name, members.find((part) => part in PLAIN) ?? members[0], nullable, depth);
    const [one = "unknown"] = members;
    if (/\[\]$/.test(one) || /^(ReadonlyArray|Array|Set|Map|Record|Promise|Partial)</.test(one) || one.startsWith("[") || one.includes("=>")) {
      left.add(name);
      return [];
    }
    if (one.startsWith("{")) return depth > 3 ? [] : readFields(inside(one, 0).body, `${name}.`, nullable, depth + 1);
    if (one in PLAIN) return [{ ...base, kind: PLAIN[one] }];
    const union = unions.get(one);
    if (union !== undefined) return depth > 6 ? [] : readType(name, union, nullable, depth + 1).map((fact) => ({ ...fact, declared: one }));
    if (bodies.has(one)) {
      // A whole row inside a row: in a table that is a key to the other one.
      const last = name.split(".").at(-1) ?? name;
      return [{ ...base, name: /id$/i.test(last) ? name : `${name}${/_/.test(name) ? "_id" : "Id"}`, kind: "unknown", references: { table: one, column: "" } }];
    }
    return [{ ...base, kind: "unknown" }];
  };

  const fieldsOf = (name: string, seen: string[] = []): Fact[] => {
    if (seen.includes(name)) return [];
    const inherited = (bases.get(name) ?? []).flatMap((base) => (bodies.has(base) ? fieldsOf(base, [...seen, name]) : []));
    const own = readFields(bodies.get(name) ?? "", "", false, 0);
    return [...inherited.filter((fact) => !own.some((other) => other.name === fact.name)), ...own];
  };
  // Something that others only build on is no table of its own.
  const only = new Set([...bases.values()].flat());
  const tables = [...bodies.keys()].filter((name) => bodies.size === 1 || !only.has(name)).map((name) => ({ name, facts: fieldsOf(name), sampled: 0 })).filter((table) => table.facts.length);
  if (!tables.length) throw new ReadError("There is no interface or type with fields in this text.");
  if (left.size) notes.push({ text: "Lists have no place in a table. Left out: {names}.", values: { names: [...left].join(", ") } });
  return { tables, notes };
}

const PRISMA_KINDS: Record<string, FactKind> = { Int: "integer", BigInt: "integer", Float: "number", Decimal: "number", Boolean: "boolean", DateTime: "datetime", String: "string", Json: "json", Bytes: "hex" };

export function readPrisma(raw: string): { tables: FactTable[]; notes: Said[] } {
  const source = withoutComments(raw);
  const enums = new Map<string, string[]>();
  for (const m of source.matchAll(/^\s*enum\s+(\w+)\s*\{([^}]*)\}/gm)) enums.set(m[1], m[2].split("\n").map((line) => line.trim().split(/\s+/)[0]).filter((word) => word && !word.startsWith("@")));
  const models = [...source.matchAll(/^\s*model\s+(\w+)\s*\{/gm)].map((m) => ({ name: m[1], body: inside(source, m.index + m[0].length - 1).body }));
  if (!models.length) throw new ReadError("There is no model with fields in this text.");
  const mapped = (text: string, sign: string): string | undefined => new RegExp(`${sign}map\\((?:name:\\s*)?"([^"]+)"`).exec(text)?.[1];
  const tableOf = new Map(models.map(({ name, body }) => [name, mapped(body, "@@") ?? name]));
  const columnOf = (model: string, field: string): string => {
    const line = models.find(({ name }) => name === model)?.body.split("\n").find((one) => one.trim().split(/\s+/)[0] === field);
    return (line && mapped(line.replace(/@@map/g, ""), "@")) ?? field;
  };
  return {
    notes: [],
    tables: models.map(({ name, body }) => {
      const lines = body.split("\n").map((line) => line.trim()).filter((line) => /^[A-Za-z]\w*\s+[A-Z]/.test(line));
      const keys = new Map<string, { table: string; column: string }>();
      const facts: Fact[] = [];
      for (const line of lines) {
        const [field, type] = line.split(/\s+/);
        const base = type.replace(/[?[\]]/g, "");
        if (tableOf.has(base)) {
          const own = /fields:\s*\[\s*(\w+)/.exec(line)?.[1];
          const target = /references:\s*\[\s*(\w+)/.exec(line)?.[1];
          if (own) keys.set(own, { table: tableOf.get(base) ?? base, column: target ? columnOf(base, target) : "" });
          continue;
        }
        if (type.endsWith("[]")) continue;
        const kind = /@db\.Uuid|uuid\(/.test(line) ? "uuid" : /@db\.Date\b/.test(line) ? "date" : /@db\.Time\b/.test(line) ? "time" : (PRISMA_KINDS[base] ?? "string");
        const size = /@db\.(?:VarChar|Char|NVarChar)\((\d+)\)/.exec(line);
        const digits = /@db\.Decimal\((\d+),\s*(\d+)\)/.exec(line);
        facts.push({
          name: field,
          kind,
          declared: type,
          nullable: type.endsWith("?"),
          primary: /@id\b/.test(line) || undefined,
          unique: /@id\b|@unique\b/.test(line) || undefined,
          counts: /autoincrement\(/.test(line) || undefined,
          choices: enums.get(base),
          length: size ? Number(size[1]) : undefined,
          decimals: digits ? Number(digits[2]) : undefined,
          high: digits ? 10 ** Math.min(15, Number(digits[1]) - Number(digits[2])) - 10 ** -Number(digits[2]) : undefined,
        });
      }
      return { name: tableOf.get(name) ?? name, sampled: 0, facts: facts.map((fact) => ({ ...fact, name: columnOf(name, fact.name), references: keys.get(fact.name) })) };
    }),
  };
}
