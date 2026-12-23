import type { Value } from "../types";
import { type Fact, type FactKind, type FactTable, ReadError, type Said } from "./facts";

/** Reads CREATE TABLE statements, also the way pg_dump and mysqldump write them, with rows from INSERT and COPY as a sample. */

interface Token {
  t: "word" | "name" | "text" | "number" | "sign";
  v: string;
}

const unescape = (text: string): string => text.replace(/\\(.)/gs, (_, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : c === "0" ? "" : c));

/** Comments, spaces, $$ texts $$, 'texts', "names" in three kinds of quotes, words, numbers, and every other sign. */
const signs = (comment: string, text: string): RegExp =>
  new RegExp(String.raw`--[^\n]*${comment}|/\*[\s\S]*?\*/|\s+|(\$[A-Za-z_]*\$)[\s\S]*?\1|${text}|"((?:[^"]|"")*)"|${"`((?:[^`]|``)*)`"}|\[([^\]\n'",]+)\]|([\p{L}_][\p{L}\p{N}_$]*)|(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(::|[\s\S])`, "gu");

function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  // In MySQL a backslash inside a text is an escape. Everywhere else it is a sign like any other, unless there is an E in front.
  const mysql = /`|\bENGINE\s*=|\bAUTO_INCREMENT\b/i.test(sql);
  const pattern = mysql ? signs("|#[^\\n]*", String.raw`[NnBbXx]?'((?:[^'\\]|''|\\[\s\S])*)'`) : signs("", String.raw`(?:[Ee]'(?:[^'\\]|''|\\[\s\S])*'|[NnBbXx]?'((?:[^']|'')*)')`);
  for (let m = pattern.exec(sql); m; m = pattern.exec(sql)) {
    if (m[2] !== undefined) {
      const text = m[2].replaceAll("''", "'");
      tokens.push({ t: "text", v: mysql ? unescape(text) : text });
    } else if (/^[Ee]'/.test(m[0])) tokens.push({ t: "text", v: unescape(m[0].slice(2, -1).replaceAll("''", "'")) });
    else if (m[3] !== undefined) tokens.push({ t: "name", v: m[3].replaceAll('""', '"') });
    else if (m[4] !== undefined) tokens.push({ t: "name", v: m[4].replaceAll("``", "`") });
    else if (m[5] !== undefined) tokens.push({ t: "name", v: m[5] });
    else if (m[6] !== undefined) tokens.push({ t: "word", v: m[6] });
    else if (m[7] !== undefined) tokens.push({ t: "number", v: m[7] });
    else if (m[8] !== undefined) tokens.push({ t: "sign", v: m[8] });
  }
  return tokens;
}

/** Goes through the tokens of one statement. */
class Reader {
  at = 0;
  constructor(readonly tokens: readonly Token[]) {}

  get now(): Token | undefined {
    return this.tokens[this.at];
  }
  is(...words: string[]): boolean {
    return words.every((word, k) => {
      const token = this.tokens[this.at + k];
      return token !== undefined && token.t === "word" && token.v.toUpperCase() === word;
    });
  }
  sign(v: string): boolean {
    return this.now?.t === "sign" && this.now.v === v;
  }
  take(...words: string[]): boolean {
    if (!this.is(...words)) return false;
    this.at += words.length;
    return true;
  }
  /** A name that may have the name of its schema in front: only the last part counts. */
  name(): string | null {
    let name: string | null = null;
    while (this.now && (this.now.t === "word" || this.now.t === "name")) {
      name = this.now.v;
      this.at++;
      if (!this.sign(".")) break;
      this.at++;
    }
    return name;
  }
  /** The tokens between a pair of brackets, without them. */
  inside(): Token[] {
    if (!this.sign("(")) return [];
    let depth = 0;
    const from = this.at + 1;
    for (; this.now; this.at++) {
      if (this.sign("(")) depth++;
      else if (this.sign(")") && --depth === 0) break;
    }
    const out = this.tokens.slice(from, this.at);
    this.at++;
    return out;
  }
}

/** Splits at commas that are not inside brackets. */
function parts(tokens: readonly Token[]): Token[][] {
  const out: Token[][] = [[]];
  let depth = 0;
  for (const token of tokens) {
    if (token.t === "sign" && token.v === "(") depth++;
    if (token.t === "sign" && token.v === ")") depth--;
    if (token.t === "sign" && token.v === "," && depth === 0) out.push([]);
    else out[out.length - 1].push(token);
  }
  return out.filter((part) => part.length);
}

const names = (tokens: readonly Token[]): string[] => parts(tokens).flatMap((part) => (part[0].t === "word" || part[0].t === "name" ? [part[0].v] : []));

const KINDS: [RegExp, FactKind][] = [
  [/^(TINY|SMALL|MEDIUM|BIG)?INT(EGER)?\d?$|^(BIG|SMALL)?SERIAL\d?$|^(BIG)?IDENTITY$/, "integer"],
  [/^(DECIMAL|DEC|NUMERIC|NUMBER|FLOAT\d?|REAL|DOUBLE( PRECISION)?|(SMALL)?MONEY|FIXED)$/, "number"],
  [/^(BOOL(EAN)?|BIT)$/, "boolean"],
  [/^DATE$/, "date"],
  [/^(SMALL)?DATETIME(2|OFFSET)?$|^TIMESTAMP(TZ|_NTZ|_LTZ)?$/, "datetime"],
  [/^TIME(TZ)?$/, "time"],
  [/^(UUID|UNIQUEIDENTIFIER|GUID)$/, "uuid"],
  [/^(INET\d?|CIDR|IPV4|IPV6)$/, "ip"],
  [/^MACADDR8?$/, "mac"],
  [/^(JSONB?|VARIANT|OBJECT|ARRAY|HSTORE|MAP|STRUCT|XML)$/, "json"],
  [/^(BYTEA|(TINY|MEDIUM|LONG)?BLOB|(VAR)?BINARY|RAW|IMAGE|ROWVERSION)$/, "hex"],
  [/^(N?VARCHAR2?|N?CHAR|CHARACTER( VARYING)?|NATIONAL CHARACTER( VARYING)?|(TINY|MEDIUM|LONG|N|CI)?TEXT|STRING|N?CLOB|BPCHAR|NAME|ENUM|SET)$/, "string"],
];

/** Words that end the type of a column. */
const RULES = new Set(["NOT", "NULL", "DEFAULT", "PRIMARY", "UNIQUE", "REFERENCES", "CHECK", "CONSTRAINT", "COLLATE", "GENERATED", "AUTO_INCREMENT", "AUTOINCREMENT", "IDENTITY", "COMMENT", "ON", "AS", "KEY", "ENCODE", "STORED", "VIRTUAL", "INVISIBLE", "SPARSE", "CHARSET", "UNSIGNED", "SIGNED", "ZEROFILL", "WITH", "WITHOUT"]);

interface Draft {
  name: string;
  facts: Fact[];
  rows: Map<string, Value[]>;
  sampled: number;
}

/** What a CHECK says about the only column in it. */
function readCheck(tokens: readonly Token[], fact: Fact): void {
  const texts = tokens.filter((token) => token.t === "text").map((token) => token.v);
  const says = (word: string): boolean => tokens.some((token) => token.t === "word" && token.v.toUpperCase() === word);
  if (texts.length && (says("IN") || says("ANY") || tokens.some((token) => token.v === "="))) {
    fact.choices ??= [...new Set(texts)];
    return;
  }
  // The type may hold less than the rule allows: NUMERIC(4,2) ends at 99.99, whatever the rule says about 100.
  const top = fact.high ?? Number.POSITIVE_INFINITY;
  const from = (low: number) => (fact.low = Math.max(low, -top));
  const upTo = (high: number) => (fact.high = Math.min(high, top));
  for (let i = 0; i < tokens.length; i++) {
    const { t, v } = tokens[i];
    // pg_dump writes (price >= (0)::numeric), so brackets and signs can stand before the number.
    const number = (start: number): number => {
      let k = start;
      let sign = 1;
      for (; tokens[k]?.t === "sign" && "=(-".includes(tokens[k].v); k++) if (tokens[k].v === "-") sign = -1;
      return tokens[k]?.t === "number" ? sign * Number(tokens[k].v) : NaN;
    };
    if (t === "word" && v.toUpperCase() === "BETWEEN") {
      const low = number(i + 1);
      const and = tokens.findIndex((token, k) => k > i && token.t === "word" && token.v.toUpperCase() === "AND");
      const high = and < 0 ? NaN : number(and + 1);
      if (!Number.isNaN(low)) from(low);
      if (!Number.isNaN(high)) upTo(high);
      fact.checked = true;
    } else if (t === "sign" && (v === ">" || v === "<") && tokens[i + 1]?.v !== ">") {
      const limit = number(i + 1);
      if (Number.isNaN(limit)) continue;
      const including = tokens[i + 1]?.v === "=";
      const step = including ? 0 : fact.kind === "integer" ? 1 : 0.01;
      if (v === ">") from(limit + step);
      else upTo(limit - step);
      fact.checked = true;
    }
  }
}

function readColumn(tokens: readonly Token[], enums: ReadonlyMap<string, string[]>): { fact: Fact; primary: boolean; references?: Fact["references"] } | null {
  const reader = new Reader(tokens);
  const first = reader.now;
  if (!first || (first.t !== "word" && first.t !== "name")) return null;
  reader.at++;
  const type: string[] = [];
  let args: Token[] = [];
  let list = false;
  while (reader.now) {
    if (reader.now.t === "word" && (RULES.has(reader.now.v.toUpperCase()) || (type.length > 0 && reader.is("CHARACTER", "SET")))) break;
    if (reader.now.t === "word" || reader.now.t === "name") {
      type.push(reader.now.v);
      reader.at++;
      // The name of a type can have the name of its schema in front.
      if (reader.sign(".")) {
        type.pop();
        reader.at++;
      }
    } else if (reader.sign("(") && !args.length) args = reader.inside();
    else {
      if (reader.sign("[")) list = true;
      reader.at++;
    }
  }
  const word = type.join(" ").toUpperCase();
  const base = KINDS.find(([pattern]) => pattern.test(word)) ?? KINDS.find(([pattern]) => pattern.test(word.split(" ")[0]));
  const numbers = args.filter((token) => token.t === "number").map((token) => Number(token.v));
  const fact: Fact = { name: first.v, kind: base?.[1] ?? "unknown", declared: type.length ? type.join(" ") + (args.length ? `(${args.map((token) => (token.t === "text" ? `'${token.v}'` : token.v)).join("")})` : "") + (list ? "[]" : "") : undefined, nullable: true };
  if (word === "TINYINT" && numbers[0] === 1) fact.kind = "boolean";
  if (word === "YEAR") Object.assign(fact, { kind: "integer", low: 1990, high: 2026 });
  if (fact.kind === "string" || fact.kind === "hex") fact.length = numbers[0];
  if (fact.kind === "number") {
    fact.decimals = numbers.length > 1 ? numbers[1] : /^(DECIMAL|DEC|NUMERIC|NUMBER|FIXED)$/.test(word) && numbers.length === 1 ? 0 : undefined;
    if (fact.decimals === 0) fact.kind = "integer";
    if (numbers.length) fact.high = 10 ** Math.min(15, numbers[0] - (fact.decimals ?? 0)) - 10 ** -(fact.decimals ?? 0);
  }
  if (/^(ENUM|SET)$/.test(word)) fact.choices = args.filter((token) => token.t === "text").map((token) => token.v);
  if (word === "TINYINT") fact.high = 127;
  if (/^(SMALLINT|INT2)$/.test(word)) fact.high = 32767;
  const own = enums.get((type.at(-1) ?? "").toLowerCase());
  if (own) Object.assign(fact, { kind: "string", choices: own });
  if (/SERIAL/.test(word)) fact.counts = true;
  if (list) fact.kind = "json";

  let primary = false;
  let references: Fact["references"];
  while (reader.now) {
    if (reader.take("NOT", "NULL")) fact.nullable = false;
    else if (reader.take("PRIMARY")) {
      primary = true;
      reader.take("KEY");
    } else if (reader.take("UNIQUE")) fact.unique = true;
    else if (reader.take("AUTO_INCREMENT") || reader.take("AUTOINCREMENT") || reader.take("IDENTITY")) fact.counts = true;
    else if (reader.take("REFERENCES")) {
      const table = reader.name();
      if (table) references = { table, column: names(reader.inside())[0] ?? "" };
    } else if (reader.take("CHECK")) readCheck(reader.inside(), fact);
    else if (reader.sign("(")) reader.inside();
    else reader.at++;
  }
  return { fact, primary, references };
}

/** Lines between COPY ... FROM stdin and the end mark: tabs between the values, \N for a blank. */
function takeCopies(sql: string): { rest: string; copies: { table: string; columns: string[]; rows: Value[][] }[] } {
  const copies: { table: string; columns: string[]; rows: Value[][] }[] = [];
  const rest = sql.replace(/^COPY\s+([^\s(]+)\s*\(([^)]*)\)\s+FROM\s+stdin[^;]*;\r?\n([\s\S]*?)^\\\.\s*$/gim, (_, table: string, columns: string, body: string) => {
    const clean = (name: string): string => name.trim().replace(/^"|"$/g, "");
    copies.push({
      table: clean(table.split(".").at(-1) ?? table),
      columns: columns.split(",").map(clean),
      rows: body
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, 500)
        .map((line) => line.split("\t").map((cell) => (cell === "\\N" ? null : cell.replace(/\\(.)/g, (__, c: string) => (c === "n" ? "\n" : c === "t" ? "\t" : c))))),
    });
    return "";
  });
  return { rest, copies };
}

export function readSql(sql: string): { tables: FactTable[]; notes: Said[] } {
  const { rest, copies } = takeCopies(sql);
  const enums = new Map<string, string[]>();
  const drafts = new Map<string, Draft>();
  const notes: Said[] = [];
  const draftOf = (name: string | null): Draft | undefined => (name === null ? undefined : drafts.get(name.toLowerCase()));
  const factOf = (draft: Draft | undefined, name: string): Fact | undefined => draft?.facts.find((fact) => fact.name.toLowerCase() === name.toLowerCase());

  const primaryKey = (draft: Draft, columns: string[]) => {
    for (const column of columns) {
      const fact = factOf(draft, column);
      if (!fact) continue;
      fact.nullable = false;
      // With two columns in the key, each of them alone may come twice.
      if (columns.length === 1) fact.primary = fact.unique = true;
    }
  };
  const rule = (reader: Reader, draft: Draft) => {
    if (reader.take("CONSTRAINT")) reader.name();
    if (reader.take("PRIMARY", "KEY")) {
      while (reader.now && !reader.sign("(")) reader.at++;
      primaryKey(draft, names(reader.inside()));
    } else if (reader.take("FOREIGN", "KEY")) {
      while (reader.now && !reader.sign("(")) reader.at++;
      const columns = names(reader.inside());
      if (!reader.take("REFERENCES")) return;
      const table = reader.name();
      const targets = names(reader.inside());
      if (!table) return;
      if (columns.length > 1) notes.push({ text: "A key over several columns of {table} was read column by column.", values: { table: draft.name } });
      columns.forEach((column, k) => {
        const fact = factOf(draft, column);
        if (fact) fact.references = { table, column: targets[k] ?? "" };
      });
    } else if (reader.is("UNIQUE")) {
      while (reader.now && !reader.sign("(")) reader.at++;
      const columns = names(reader.inside());
      const fact = columns.length === 1 ? factOf(draft, columns[0]) : undefined;
      if (fact) fact.unique = true;
    } else if (reader.take("CHECK")) {
      const check = reader.inside();
      const about = [...new Set(check.flatMap((token) => (token.t === "word" || token.t === "name" ? [factOf(draft, token.v)] : [])).filter((fact) => fact !== undefined))];
      if (about.length === 1) readCheck(check, about[0]);
    }
  };

  // Statements end at a semicolon, and T-SQL also at a line with GO, which is a word of its own.
  const statements: Token[][] = [[]];
  for (const token of tokenize(rest)) {
    if (token.t === "sign" && token.v === ";") statements.push([]);
    else if (token.t === "word" && token.v === "GO" && statements.at(-1)?.at(-1)?.v === ")") statements.push([]);
    else statements[statements.length - 1].push(token);
  }

  // Types first: a dump may use them before it names them, and a list of values belongs to the column.
  for (const tokens of statements) {
    const reader = new Reader(tokens);
    if (!reader.take("CREATE", "TYPE")) continue;
    const name = reader.name();
    if (name && reader.take("AS", "ENUM")) enums.set(name.toLowerCase(), reader.inside().filter((token) => token.t === "text").map((token) => token.v));
  }

  for (const tokens of statements) {
    const reader = new Reader(tokens);
    // Something can stand in front of the statement when a semicolon is missing.
    while (reader.now && !reader.is("CREATE") && !reader.is("ALTER") && !reader.is("INSERT")) reader.at++;
    if (reader.take("CREATE")) {
      while (reader.now && !reader.is("TABLE") && !reader.is("UNIQUE", "INDEX") && !reader.is("INDEX") && !reader.is("TYPE") && !reader.is("VIEW")) reader.at++;
      if (reader.take("UNIQUE", "INDEX")) {
        while (reader.now && !reader.is("ON")) reader.at++;
        reader.take("ON");
        reader.take("ONLY");
        const draft = draftOf(reader.name());
        while (reader.now && !reader.sign("(")) reader.at++;
        const columns = names(reader.inside());
        const fact = columns.length === 1 ? factOf(draft, columns[0]) : undefined;
        if (fact) fact.unique = true;
        continue;
      }
      if (!reader.take("TABLE")) continue;
      reader.take("IF", "NOT", "EXISTS");
      const name = reader.name();
      if (!name || !reader.sign("(")) continue;
      const draft: Draft = { name, facts: [], rows: new Map(), sampled: 0 };
      const rules: Token[][] = [];
      const keys: string[] = [];
      for (const part of parts(reader.inside())) {
        const head = part[0].t === "word" ? part[0].v.toUpperCase() : "";
        const next = part[1];
        const isRule = ["CONSTRAINT", "PRIMARY", "FOREIGN", "CHECK", "EXCLUDE", "LIKE", "FULLTEXT", "SPATIAL", "PERIOD"].includes(head) || (["UNIQUE", "KEY", "INDEX"].includes(head) && (!next || next.t !== "word" || !KINDS.some(([pattern]) => pattern.test(next.v.toUpperCase()))));
        if (isRule) {
          rules.push(part);
          continue;
        }
        const column = readColumn(part, enums);
        if (!column) continue;
        if (column.primary) keys.push(column.fact.name);
        if (column.references) column.fact.references = column.references;
        draft.facts.push(column.fact);
      }
      if (!draft.facts.length) continue;
      primaryKey(draft, keys);
      for (const part of rules) rule(new Reader(part), draft);
      drafts.set(name.toLowerCase(), draft);
    } else if (reader.take("ALTER", "TABLE")) {
      reader.take("ONLY");
      reader.take("IF", "EXISTS");
      reader.take("ONLY");
      const draft = draftOf(reader.name());
      if (!draft) continue;
      for (const part of parts(tokens.slice(reader.at))) {
        const change = new Reader(part);
        change.take("WITH", "CHECK");
        if (change.take("ADD")) rule(change, draft);
        else if (change.take("ALTER", "COLUMN") || change.take("MODIFY")) {
          // pg_dump: ALTER COLUMN id SET DEFAULT nextval(...), or ADD GENERATED ALWAYS AS IDENTITY. mysqldump: MODIFY `id` ... AUTO_INCREMENT.
          const fact = factOf(draft, change.name() ?? "");
          if (fact && part.some((token) => token.t === "word" && /^(NEXTVAL|IDENTITY|AUTO_INCREMENT)$/i.test(token.v))) fact.counts = true;
        }
      }
    } else if (reader.take("INSERT", "INTO")) {
      const draft = draftOf(reader.name());
      if (!draft) continue;
      const columns = reader.sign("(") ? names(reader.inside()) : draft.facts.map((fact) => fact.name);
      if (!reader.take("VALUES")) continue;
      while (reader.sign("(") && draft.sampled < 500) {
        const row = parts(reader.inside());
        draft.sampled++;
        columns.forEach((column, k) => {
          const cell = row[k] ?? [];
          const negative = cell[0]?.v === "-";
          const token = negative ? cell[1] : cell[0];
          const word = token?.t === "word" ? token.v.toUpperCase() : "";
          const value: Value | undefined = token === undefined ? undefined : token.t === "text" ? token.v : token.t === "number" ? (negative ? -1 : 1) * Number(token.v) : word === "NULL" ? null : word === "TRUE" ? true : word === "FALSE" ? false : undefined;
          if (value !== undefined) draft.rows.set(column.toLowerCase(), [...(draft.rows.get(column.toLowerCase()) ?? []), value]);
        });
        if (reader.sign(",")) reader.at++;
      }
    }
  }

  for (const { table, columns, rows } of copies) {
    const draft = draftOf(table);
    if (!draft) continue;
    draft.sampled += rows.length;
    columns.forEach((column, k) => draft.rows.set(column.toLowerCase(), rows.map((row) => row[k] ?? null)));
  }

  if (!drafts.size) throw new ReadError("There is no CREATE TABLE with columns in this text.");
  return {
    notes,
    tables: [...drafts.values()].map(({ name, facts, rows, sampled }) => ({
      name,
      sampled,
      facts: facts.map((fact) => {
        const values = rows.get(fact.name.toLowerCase());
        // Numbers and yes or no come out of a dump as text.
        const cast = (value: Value): Value => (typeof value !== "string" ? (fact.kind === "boolean" && typeof value === "number" ? value !== 0 : value) : fact.kind === "integer" || fact.kind === "number" ? (value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value)) : fact.kind === "boolean" ? /^(t|true|1|y|yes)$/i.test(value) : value);
        return values?.length ? { ...fact, values: values.map(cast) } : fact;
      }),
    })),
  };
}
