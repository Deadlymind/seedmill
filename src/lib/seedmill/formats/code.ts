import type { Column } from "../compile";
import type { Value } from "../types";
import type { PrismaOptions, TypeScriptOptions } from "./options";
import { sqlForeignKeys, type SqlTable, type TableWriter } from "./text";

/** Files that are programs: rows as TypeScript, and a seed script for Prisma. */

/** Letters that do not come apart into a letter and an accent. */
const PLAIN: Record<string, string> = { ß: "ss", æ: "ae", Æ: "Ae", œ: "oe", Œ: "Oe", ø: "o", Ø: "O", đ: "d", Đ: "D", ł: "l", Ł: "L" };

const words = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ßæÆœŒøØđĐłŁ]/g, (letter) => PLAIN[letter])
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z\d]+/)
    .filter(Boolean);

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** "categories" to "category", "addresses" to "address". Words that only look like a plural stay. */
export function singular(word: string): string {
  if (/(ss|us|is|news|series|species|data|media)$/i.test(word)) return word;
  if (/[^aeiou]ies$/i.test(word)) return word.replace(/ies$/i, (end) => (end === "IES" ? "Y" : "y"));
  if (/(ss|sh|ch|x|zz|(stat|vir|bon|camp)us)es$/i.test(word)) return word.slice(0, -2);
  return /[^s]s$/i.test(word) && word.length > 2 ? word.slice(0, -1) : word;
}

const GLOBAL_TYPES = new Set(["Array", "Boolean", "Date", "Error", "Function", "Map", "Number", "Object", "Promise", "Record", "Set", "String", "Symbol"]);
const RESERVED = new Set("arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield".split(" "));

const startsWell = (name: string, before: string): string => (/^[A-Za-z]/.test(name) ? name : before + name);

export function pascalName(text: string): string {
  const parts = words(text);
  const last = parts.pop();
  const name = startsWell([...parts, singular(last ?? "row")].map(capital).join(""), "T");
  return GLOBAL_TYPES.has(name) ? `${name}Row` : name;
}

export function camelName(text: string): string {
  const [first = "rows", ...rest] = words(text);
  const name = startsWell((/^[A-Z\d]+$/.test(first) ? first.toLowerCase() : first.charAt(0).toLowerCase() + first.slice(1)) + rest.map(capital).join(""), "t");
  return RESERVED.has(name) ? `${name}Rows` : name;
}

/** The same names, told apart by a number where two have become one. */
function apart(names: readonly string[], taken: Iterable<string> = []): string[] {
  const used = new Set(Array.from(taken, (name) => name.toLowerCase()));
  return names.map((base) => {
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}${k}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** Text as a literal that is safe inside any script. */
const quoted = (text: string): string => JSON.stringify(text).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");

const isMoment = (column: Column): boolean => column.kind === "date" || column.kind === "datetime" || column.kind === "datetimetz";

/** "2026-03-09 14:05:00" is read as local time by JavaScript. Generated times are in UTC, so that is what the script says. */
const moment = (text: string): string => `new Date("${text.length === 10 ? text : `${text.slice(0, 10)}T${text.slice(11).replace(/Z?$/, "Z")}`}")`;

function literal(value: Value, column: Column, dates: boolean): string {
  if (value === null) return "null";
  if (typeof value !== "string") return String(value);
  return dates && isMoment(column) ? moment(value) : quoted(value);
}

const property = (name: string): string => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : quoted(name));

function rowsWriter(columns: Column[], keys: readonly string[], dates: boolean, pad: string): (rows: Value[][]) => string {
  return (rows) => {
    let out = "";
    for (const row of rows) {
      out += `${pad}{ `;
      for (let i = 0; i < columns.length; i++) out += `${i ? ", " : ""}${keys[i]}: ${literal(row[i], columns[i], dates)}`;
      out += " },\n";
    }
    return out;
  };
}

// ---------------------------------------------------------------- TypeScript

function typeOf(column: Column, dates: boolean): string {
  let type: string;
  if (column.choices?.length) type = column.choices.map(quoted).join(" | ");
  else if (column.kind === "integer" || column.kind === "bigint" || column.kind === "number") type = "number";
  else if (column.kind === "boolean") type = "boolean";
  else type = dates && isMoment(column) ? "Date" : "string";
  return column.nullable ? `${type} | null` : type;
}

export interface CodeNames {
  types: string[];
  values: string[];
}

/** Names for the types and for the lists of rows, one of each per table. */
export function codeNames(tables: readonly SqlTable[]): CodeNames {
  return { types: apart(tables.map((table) => pascalName(table.name))), values: apart(tables.map((table) => camelName(table.name))) };
}

export function typescriptWriter(columns: Column[], o: TypeScriptOptions, names: { type: string; value: string }): TableWriter {
  // Two columns can only have the same name when the schema has an error, and then there is no export.
  const keys = columns.map((column) => property(column.name));
  return {
    head() {
      const lines = columns.map((column, i) => `  ${keys[i]}: ${typeOf(column, o.dates)};\n`).join("");
      return `export interface ${names.type} {\n${lines}}\n` + (o.values ? `\nexport const ${names.value}: ${names.type}[] = [\n` : "");
    },
    rows: o.values ? rowsWriter(columns, keys, o.dates, "  ") : () => "",
    tail: () => (o.values ? "];\n" : ""),
  };
}

// ---------------------------------------------------------------- Prisma

interface PrismaModel {
  name: string;
  /** The property of the client: prisma.orderLine */
  client: string;
  fields: string[];
}

/** Names for models and fields that Prisma accepts. */
export function prismaModels(tables: readonly SqlTable[]): PrismaModel[] {
  const models = apart(tables.map((table) => pascalName(table.name)));
  return tables.map((table, i) => ({
    name: models[i],
    client: models[i].charAt(0).toLowerCase() + models[i].slice(1),
    fields: apart(table.columns.map((column) => (/^[A-Za-z]\w*$/.test(column.name) ? column.name : startsWell(words(column.name).map((word, k) => (k ? capital(word) : word)).join(""), "f")))),
  }));
}

const PRISMA_TYPES: Record<Column["kind"], string> = { integer: "Int", bigint: "BigInt", number: "Float", boolean: "Boolean", date: "DateTime", datetime: "DateTime", datetimetz: "DateTime", time: "String", uuid: "String", string: "String", text: "String" };

/** The models for schema.prisma that the seed script expects. */
export function prismaSchema(tables: readonly SqlTable[]): string {
  const models = prismaModels(tables);
  // A key into the same table is left as a plain value: the rows go in as they come, and one can point to a later one.
  const links = tables.flatMap((table, child) =>
    sqlForeignKeys(table, tables)
      .filter((key) => !key.self)
      .map((key) => {
        const parent = tables.findIndex((other) => other.name === key.table);
        return { child, parent, key: table.columns.findIndex((column) => column.name === key.column), target: tables[parent].columns.findIndex((column) => column.name === key.target) };
      }),
  );
  const extra: string[][] = tables.map(() => []);
  const taken = models.map((model) => new Set(model.fields.map((field) => field.toLowerCase())));
  const free = (model: number, base: string): string => {
    const [name] = apart([base], taken[model]);
    taken[model].add(name.toLowerCase());
    return name;
  };
  for (const { child, parent, key, target } of links) {
    const column = tables[child].columns[key];
    // Prisma wants a name for the relation as soon as two of them connect the same models.
    const several = links.filter((other) => (other.child === child && other.parent === parent) || (other.child === parent && other.parent === child)).length > 1;
    const name = several ? `"${models[child].name}_${models[child].fields[key]}"` : "";
    const base = models[child].fields[key].replace(/_?id$/i, "");
    const one = free(child, base && base !== models[child].fields[key] ? base : models[parent].client);
    extra[child].push(`${one} ${models[parent].name}${column.nullable ? "?" : ""} @relation(${name ? `${name}, ` : ""}fields: [${models[child].fields[key]}], references: [${models[parent].fields[target]}])`);
    const many = free(parent, camelName(tables[child].name));
    extra[parent].push(`${many} ${models[child].name}${column.unique ? "?" : "[]"}${name ? ` @relation(${name})` : ""}`);
  }
  return tables
    .map((table, t) => {
      const primary = table.columns.findIndex((column) => column.primary);
      const lines = table.columns.map((column, i) => {
        const field = models[t].fields[i];
        const type = column.kind === "number" && column.decimals !== undefined ? "Decimal" : PRISMA_TYPES[column.kind];
        const pointedTo = links.some((link) => link.parent === t && link.target === i);
        const marks = [i === primary ? "@id" : column.unique && (pointedTo || links.some((link) => link.child === t && link.key === i)) ? "@unique" : "", field === column.name ? "" : `@map(${quoted(column.name)})`].filter(Boolean);
        return `  ${field} ${type}${column.nullable && i !== primary ? "?" : ""}${marks.length ? ` ${marks.join(" ")}` : ""}`;
      });
      // Every model needs something that names one row.
      if (primary < 0) lines.unshift(`  ${free(t, "rowId")} Int @id @default(autoincrement())`);
      lines.push(...extra[t].map((line) => `  ${line}`));
      if (models[t].name !== table.name) lines.push("", `  @@map(${quoted(table.name)})`);
      return `model ${models[t].name} {\n${lines.join("\n")}\n}\n`;
    })
    .join("\n");
}

/** Rows per call. More would make one statement larger than databases like. */
const PRISMA_BATCH = 1000;

export function prismaHead(tables: readonly SqlTable[], o: PrismaOptions): string {
  const models = prismaModels(tables);
  let out = "// Made with SeedMill. Save it as prisma/seed.ts and run: npx prisma db seed\n";
  if (o.models) out += `\n/*\nThe models for schema.prisma:\n\n${prismaSchema(tables).replaceAll("*/", "*\\/")}*/\n\n`;
  out += `import { PrismaClient } from ${quoted(o.client.trim() || "@prisma/client")};\n\n// Prisma 7 and later: new PrismaClient({ adapter }) with the driver adapter of your database.\nconst prisma = new PrismaClient();\n\nasync function main() {\n`;
  if (o.empty) out += [...models].reverse().map((model) => `  await prisma.${model.client}.deleteMany();\n`).join("");
  return out;
}

export const PRISMA_TAIL = "}\n\nmain()\n  .catch((error) => {\n    console.error(error);\n    process.exitCode = 1;\n  })\n  .finally(() => prisma.$disconnect());\n";

export function prismaWriter(columns: Column[], model: PrismaModel): TableWriter {
  const write = rowsWriter(columns, model.fields, true, "      ");
  let inBatch = 0;
  return {
    head: () => "",
    rows(rows) {
      let out = "";
      for (let from = 0; from < rows.length; ) {
        const count = Math.min(rows.length - from, PRISMA_BATCH - inBatch);
        if (inBatch === 0) out += `  await prisma.${model.client}.createMany({\n    data: [\n`;
        out += write(rows.slice(from, from + count));
        from += count;
        inBatch += count;
        if (inBatch === PRISMA_BATCH) {
          out += "    ],\n  });\n";
          inBatch = 0;
        }
      }
      return out;
    },
    tail() {
      const end = inBatch ? "    ],\n  });\n" : "";
      inBatch = 0;
      return end;
    },
  };
}
