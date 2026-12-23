import { describe, expect, it } from "vitest";
import { type CompiledTable, compileSchema } from "../compile";
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, normalizeExportOptions, renderText } from "../formats";
import { prismaSchema } from "../formats/code";
import { templateOf } from "../templates";
import type { Options } from "../types";
import { ReadError, type ReadResult, readSchema, tablesFrom } from "./index";

const typesOf = (result: ReadResult, table = 0): Record<string, string> => Object.fromEntries(result.tables[table].columns.map(({ name, type }) => [name, type]));
const column = (result: ReadResult, name: string, table = 0) => {
  const found = result.tables[table].columns.find((one) => one.name === name);
  if (!found) throw new Error(`There is no ${name}`);
  return found;
};
const optionsOf = (result: ReadResult, name: string, table = 0): Options => column(result, name, table).options;
const grows = (result: ReadResult) => compileSchema({ version: 1, seed: "read", locale: "en-US", tables: tablesFrom(result.tables) });

describe("SQL", () => {
  const dump = `
-- PostgreSQL database dump
SET statement_timeout = 0;
CREATE TYPE public.order_status AS ENUM ('new', 'paid', 'on its way');
CREATE TABLE public.customers (
    id integer NOT NULL,
    full_name character varying(120) NOT NULL,
    email text NOT NULL,
    country_code char(2) DEFAULT 'DE'::bpchar,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    note text, -- a comment, with a comma; and more
    tags text[],
    credit numeric(10,2),
    CONSTRAINT credit_range CHECK (((credit >= (0)::numeric) AND (credit <= (5000)::numeric)))
);
CREATE TABLE public.orders (
    id bigint NOT NULL,
    customer_id integer NOT NULL,
    status public.order_status DEFAULT 'new'::public.order_status,
    quantity smallint CHECK (quantity BETWEEN 1 AND 20),
    "Shipping City" varchar(60),
    size varchar(12),
    CONSTRAINT s CHECK (((size)::text = ANY ((ARRAY['S'::character varying, 'M'::character varying, 'one | size'::character varying])::text[])))
);
CREATE SEQUENCE public.orders_id_seq START WITH 1;
ALTER TABLE ONLY public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);
COPY public.customers (id, full_name, email, country_code, note) FROM stdin;
7\tAda Lovelace\tada@example.com\tGB\tone\\ttab
9\tGrace; Hopper\tgrace@example.com\t\\N\t\\N
12\tMary Ann\tmary@example.com\tUS\t
\\.
ALTER TABLE ONLY public.customers ADD CONSTRAINT customers_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.orders ADD CONSTRAINT orders_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.orders ADD CONSTRAINT orders_fk FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE CASCADE;`;

  it("reads a dump of PostgreSQL: types, keys, limits and the rows of COPY", () => {
    const result = readSchema(dump);
    expect(result.kind).toBe("sql");
    expect(result.tables.map((table) => table.name)).toEqual(["customers", "orders"]);
    expect(typesOf(result)).toEqual({ id: "row_number", full_name: "full_name", email: "email", country_code: "country", is_active: "boolean", created_at: "datetime", note: "lorem_sentence", tags: "template", credit: "decimal" });
    expect(typesOf(result, 1)).toEqual({ id: "row_number", customer_id: "foreign_key", status: "custom_list", quantity: "integer", "Shipping City": "city", size: "custom_list" });
    expect(optionsOf(result, "customer_id", 1)).toMatchObject({ table: "customers", field: "id" });
    expect(optionsOf(result, "status", 1).values).toBe("new\npaid\non its way");
    expect(optionsOf(result, "quantity", 1)).toMatchObject({ min: 1, max: 20 });
    expect(optionsOf(result, "credit")).toMatchObject({ min: 0, max: 5000, decimals: 2 });
    expect(optionsOf(result, "country_code").format).toBe("alpha2");
    expect(column(result, "country_code").blank).toBe(33);
    expect(grows(result).ok).toBe(true);
  });

  it("a value with a stroke in it is one value, not a value with a share", () => {
    const { tables } = grows(readSchema(dump));
    const sizes = new Set(Array.from({ length: 300 }, (_, row) => tables[1].cell(row, 5)));
    expect([...sizes].sort()).toEqual(["M", "S", "one | size"]);
  });

  it("reads what MySQL writes, with rows from INSERT", () => {
    const result = readSchema(
      "CREATE TABLE IF NOT EXISTS `kunden` (\n  `id` int(11) unsigned NOT NULL AUTO_INCREMENT,\n  `vorname` varchar(50) NOT NULL,\n  `nachname` varchar(50),\n  `plz` char(5) DEFAULT NULL,\n  `geburtsdatum` date,\n  `anrede` enum('Frau','Herr') DEFAULT NULL,\n  `aktiv` tinyint(1) DEFAULT '1',\n  `umsatz` decimal(12,2) unsigned,\n  `notiz` text COMMENT 'it''s free, text',\n  PRIMARY KEY (`id`),\n  UNIQUE KEY `u` (`plz`), KEY `k` (`nachname`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n" +
        "INSERT INTO `kunden` VALUES (1,'Änne','O\\'Hara','01067','1980-02-01','Frau',1,12.5,'a (b), \\\\ c'),(2,'Jörg','Maß',NULL,'1975-12-31','Herr',0,-99.9,NULL);",
    );
    expect(typesOf(result)).toEqual({ id: "row_number", vorname: "first_name", nachname: "last_name", plz: "postal_code", geburtsdatum: "date", anrede: "custom_list", aktiv: "boolean", umsatz: "decimal", notiz: "lorem_sentence" });
    expect(optionsOf(result, "umsatz")).toMatchObject({ min: -99.9, max: 12.5, decimals: 2 });
    expect(optionsOf(result, "geburtsdatum")).toMatchObject({ from: "1975-12-31", to: "1980-02-01" });
    expect(column(result, "plz").blank).toBe(50);
  });

  it("a backslash is a sign like any other outside of MySQL", () => {
    const result = readSchema("CREATE TABLE files (path text, size int); INSERT INTO files (path, size) VALUES ('C:\\temp\\', 5), ('D:\\', 9);");
    expect(Object.keys(typesOf(result))).toEqual(["path", "size"]);
    expect(optionsOf(result, "size")).toMatchObject({ min: 5, max: 9 });
  });

  it("reads square brackets, GO and keys that stand at the column", () => {
    const result = readSchema("CREATE TABLE [dbo].[Order Items] ([Id] INT IDENTITY(1,1) PRIMARY KEY, [OrderId] INT NOT NULL REFERENCES [dbo].[Orders]([Id]), [UnitPrice] MONEY)\nGO\nCREATE TABLE Orders (Id INTEGER PRIMARY KEY AUTOINCREMENT, Placed DATE, key TEXT)");
    expect(result.tables.map((table) => table.name)).toEqual(["Order Items", "Orders"]);
    expect(typesOf(result)).toEqual({ Id: "row_number", OrderId: "foreign_key", UnitPrice: "currency" });
    expect(typesOf(result, 1)).toEqual({ Id: "row_number", Placed: "date", key: "lorem_words" });
  });

  it("finds keys by their name when nobody declared them, and one each when they are unique", () => {
    const result = readSchema("create table categories (id int primary key, name text); create table users (id uuid primary key); create table profiles (id int primary key, user_id uuid unique, category_id int, legacy_id int);");
    expect(optionsOf(result, "user_id", 2)).toMatchObject({ table: "users", field: "id", distribution: "one" });
    expect(optionsOf(result, "category_id", 2)).toMatchObject({ table: "categories", distribution: "uniform" });
    expect(column(result, "legacy_id", 2).type).toBe("integer");
    // One each: a table of 300 rows cannot find 300 partners among 100.
    expect(grows(result).ok).toBe(true);
  });

  it("two tables that point at each other: one key is let go, and the reader hears of it", () => {
    const result = readSchema("create table users (id int primary key, team_id int references teams(id)); create table teams (id int primary key, owner_id int references users(id), parent_id int references teams(id));");
    expect(typesOf(result)).toEqual({ id: "row_number", team_id: "foreign_key" });
    expect(typesOf(result, 1)).toEqual({ id: "row_number", owner_id: "integer", parent_id: "foreign_key" });
    expect(result.notes[0].values).toEqual({ table: "teams", parent: "users", column: "owner_id" });
    expect(grows(result).ok).toBe(true);
  });

  it("says that there is no table instead of guessing one", () => {
    expect(() => readSchema("create table x")).toThrow(ReadError);
    expect(() => readSchema("CREATE TABLE copy AS SELECT * FROM users;")).toThrow(ReadError);
  });
});

describe("TypeScript and Prisma", () => {
  it("reads interfaces, types, unions, enums and types inside of types", () => {
    const result = readSchema(`
export type Role = "admin" | "editor" | "viewer";
enum Color { Red = "red", Blue = "blue" }
/** A user { of the shop } */
export interface User extends Base {
  name: string; // display, name
  email?: string | null
  role: Role
  favourite: Color;
  address: { street: string; city: string; zip: string }
  orders: Order[];
  "last-seen": Date;
  isAdmin: boolean;
}
interface Base { id: string; createdAt: Date }
type Order = {
  id: number,
  buyer: User,
  status:
    | "open"
    | "closed",
  rating: 1 | 2 | 3,
  callback: () => void,
};`);
    expect(result.kind).toBe("typescript");
    expect(result.tables.map((table) => table.name)).toEqual(["User", "Order"]);
    expect(typesOf(result)).toEqual({ id: "uuid_v4", createdAt: "datetime", name: "full_name", email: "email", role: "custom_list", favourite: "custom_list", "address.street": "street_address", "address.city": "city", "address.zip": "postal_code", "last-seen": "datetime", isAdmin: "boolean" });
    expect(typesOf(result, 1)).toEqual({ id: "row_number", buyerId: "foreign_key", status: "custom_list", rating: "custom_list" });
    expect(optionsOf(result, "favourite").values).toBe("red\nblue");
    expect(column(result, "email").blank).toBeGreaterThan(0);
    expect(result.notes).toEqual([{ text: "Lists have no place in a table. Left out: {names}.", values: { names: "orders, callback" } }]);
  });

  it("reads the models of Prisma, with the names of the database", () => {
    const result = readSchema(`
model User {
  id        Int      @id @default(autoincrement())
  email     String   @unique
  role      Role     @default(USER)
  posts     Post[]
  createdAt DateTime @default(now()) @map("created_at")
  @@map("users")
}
model Post {
  id        String   @id @default(uuid())
  title     String   @db.VarChar(255)
  author    User?    @relation(fields: [authorId], references: [id])
  authorId  Int?
}
enum Role {
  USER
  ADMIN
}`);
    expect(result.kind).toBe("prisma");
    expect(result.tables.map((table) => table.name)).toEqual(["users", "Post"]);
    expect(typesOf(result)).toEqual({ id: "row_number", email: "email", role: "custom_list", created_at: "datetime" });
    expect(typesOf(result, 1)).toEqual({ id: "uuid_v4", title: "lorem_words", authorId: "foreign_key" });
    expect(optionsOf(result, "authorId", 1)).toMatchObject({ table: "users", field: "id" });
  });
});

describe("JSON Schema", () => {
  const order = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Purchase order",
    type: "object",
    properties: {
      code: { type: "string", pattern: "^ORD-\\d{6}$" },
      quantity: { type: "integer", exclusiveMinimum: 0, maximum: 12 },
      price: { type: "number", exclusiveMinimum: 0, maximum: 80, multipleOf: 0.01 },
      rating: { type: "integer", minimum: 5 },
      status: { enum: ["open", "paid", "sent"] },
      size: { enum: [36, 38, 40] },
      contact: { type: "string", format: "email" },
      placedAt: { type: "string", format: "date-time" },
      due: { type: "string", format: "date" },
      note: { type: ["string", "null"], maxLength: 40 },
      gift: { type: "boolean" },
      customer: { $ref: "#/$defs/customer" },
      shipping: { type: "object", properties: { city: { type: "string" }, zip: { type: "string", pattern: "^[0-9]{5}$" } }, required: ["city"] },
      tags: { type: "array", items: { type: "string" } },
    },
    required: ["code", "quantity", "price", "rating", "status", "size", "contact", "placedAt", "due", "gift", "customer", "shipping"],
    $defs: { customer: { type: "object", properties: { id: { type: "string", format: "uuid" }, name: { type: "string" }, website: { type: "string", format: "uri" } }, required: ["id", "name"] } },
  };

  type Part = { type?: string | string[]; enum?: unknown[]; pattern?: string; format?: string; minimum?: number; maximum?: number; exclusiveMinimum?: number; multipleOf?: number; minLength?: number; maxLength?: number; properties?: Record<string, Part>; required?: string[] };
  const FORMATS: Record<string, RegExp> = { email: /^[^@\s]+@[^@\s]+\.[a-z]+$/, uri: /^https?:\/\/\S+$/, uuid: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, date: /^\d{4}-\d\d-\d\d$/, "date-time": /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/ };
  /** Holds a value against its schema, by the rules of the standard. */
  const faults = (value: unknown, part: Part, path: string): string[] => {
    const types = [part.type ?? []].flat();
    const type = value === null ? "null" : typeof value === "number" ? (Number.isInteger(value) && !types.includes("number") ? "integer" : "number") : typeof value;
    const said = (wrong: boolean, what: string) => (wrong ? [`${path} ${what}: ${JSON.stringify(value)}`] : []);
    if (types.length && !types.includes(type)) return said(true, "type");
    const out = said(part.enum !== undefined && !part.enum.includes(value), "enum");
    if (typeof value === "string") out.push(...said(part.pattern !== undefined && !new RegExp(part.pattern).test(value), "pattern"), ...said(part.format !== undefined && !FORMATS[part.format].test(value), "format"), ...said(value.length > (part.maxLength ?? Infinity) || value.length < (part.minLength ?? 0), "length"));
    if (typeof value === "number") out.push(...said(value < (part.minimum ?? -Infinity) || value > (part.maximum ?? Infinity) || value <= (part.exclusiveMinimum ?? -Infinity), "limit"), ...said(part.multipleOf !== undefined && Math.abs(value / part.multipleOf - Math.round(value / part.multipleOf)) > 1e-6, "step"));
    if (part.properties && value && typeof value === "object") for (const [key, inner] of Object.entries(part.properties)) {
      const given = (value as Record<string, unknown>)[key];
      if (given === undefined) out.push(...said(Boolean(part.required?.includes(key)), `has no ${key}`));
      else out.push(...faults(given, inner, `${path}.${key}`));
    }
    return out;
  };

  /** The rows of the finished JSON file, with the tick that the note names. */
  const rowsOf = (table: CompiledTable): Record<string, unknown>[] => JSON.parse(renderText([table], normalizeExportOptions({ ...DEFAULT_EXPORT_OPTIONS, format: "json", json: { ...DEFAULT_EXPORT_OPTIONS.json, omitNull: true } })));

  it("grows rows that the schema itself accepts", () => {
    const read = readSchema(JSON.stringify(order));
    expect(read.kind).toBe("jsonschema");
    expect(read.tables.map((table) => table.name)).toEqual(["Purchase_order", "customer"]);
    expect(column(read, "customerId")).toMatchObject({ type: "foreign_key", options: { table: "customer", field: "id" } });
    expect(read.notes.map((note) => note.text)).toEqual(["Lists have no place in a table. Left out: {names}.", expect.stringContaining("tick “Leave blanks out” under File")]);
    expect(read.notes[0].values).toEqual({ names: "tags" });
    const { tables, ok } = grows(read);
    expect(ok).toBe(true);
    const files = tables.map((table) => rowsOf(table));
    // The customer became a key, and lists are left out.
    const properties = Object.fromEntries(Object.entries(order.properties as unknown as Record<string, Part>).filter(([name]) => name !== "customer" && name !== "tags"));
    const rules: Part = { type: "object", properties, required: order.required.filter((name) => name !== "customer") };
    const wrong = [
      ...files[0].flatMap((row) => faults(row, rules, "order")),
      ...files[1].flatMap((row) => faults(row, order.$defs.customer, "customer")),
    ];
    expect(files.map((rows) => rows.length)).toEqual([300, 100]);
    expect(wrong).toEqual([]);
    // The checker is worth something: other rows do not pass.
    expect(faults({ ...files[0][0], quantity: 13, contact: "nobody", code: null, gift: undefined }, rules, "order").map((fault) => fault.split(":")[0])).toEqual(["order.code type", "order.quantity limit", "order.contact format", "order has no gift"]);
  });

  it("tries a packet out before it is proposed, and names the columns that keep breaking a rule", () => {
    const properties: Record<string, Part> = {
      phone: { type: "string", pattern: "^\\+[1-9]\\d{7,14}$" },
      first_name: { type: "string", pattern: "^[A-Za-z]+$" },
      postal_code: { type: "string", pattern: "^[0-9]{5}$" },
      code: { type: "string", minLength: 3, maxLength: 3 },
      about: { type: "string", minLength: 60 },
      password: { type: "string", format: "password", minLength: 12, maxLength: 64 },
      step: { type: "integer", multipleOf: 5, minimum: 10, maximum: 40 },
      quarter: { type: "number", multipleOf: 0.25 },
      cents: { type: "number", multipleOf: 0.01 },
      ready: { enum: [true, false] },
    };
    const hard: Record<string, Part> = { pointer: { type: "string", format: "json-pointer" }, ahead: { type: "string", pattern: "^(?!x)[a-z]{30}$" }, short_mail: { type: "string", format: "email", maxLength: 6 } };
    const read = readSchema(JSON.stringify({ title: "Account", type: "object", properties: { ...properties, ...hard } }));
    expect(typesOf(read)).toMatchObject({ phone: "regex", first_name: "first_name", postal_code: "postal_code", code: "regex", about: "lorem_sentence", step: "custom_list", cents: "decimal", ready: "boolean", short_mail: "email" });
    expect(read.notes).toEqual([{ text: "These columns do not follow every rule of the definition: {names}.", values: { names: "Account.pointer, Account.ahead, Account.short_mail" } }]);
    const { tables, ok } = grows(read);
    expect(ok).toBe(true);
    const wrong = rowsOf(tables[0]).flatMap((row) => faults(row, { type: "object", properties: Object.fromEntries(Object.entries(properties).map(([name, part]) => [name, part.format === "password" ? { ...part, format: undefined } : part])), required: Object.keys(properties) }, "account"));
    expect(wrong).toEqual([]);
  });

  it("reads the components of an OpenAPI description, with what one takes from another", () => {
    const result = readSchema(JSON.stringify({
      openapi: "3.0.3",
      paths: {},
      components: {
        schemas: {
          NewPet: { type: "object", required: ["tag"], properties: { tag: { type: "string", nullable: true }, photo: { type: "file" }, nick: { type: "string" } } },
          Pet: { allOf: [{ $ref: "#/components/schemas/NewPet" }, { type: "object", required: ["id"], properties: { id: { type: "integer", format: "int64" }, owner: { allOf: [{ $ref: "#/components/schemas/Owner" }], nullable: true } } }] },
          Pets: { type: "array", items: { $ref: "#/components/schemas/Pet" } },
          Owner: { type: "object", properties: { id: { type: "integer" } } },
        },
      },
    }));
    expect(result.tables.map((table) => table.name)).toEqual(["NewPet", "Pet", "Owner"]);
    expect(typesOf(result, 1)).toEqual({ tag: "lorem_words", photo: "url", nick: "lorem_words", id: "row_number", ownerId: "foreign_key" });
    // The nick may be missing, and "Leave blanks out" does that. The tag may be null but has to be there, so it is never blank.
    expect([column(result, "nick").blank, column(result, "tag").blank]).toEqual([10, 0]);
    expect(grows(result).ok).toBe(true);
  });

  it("reads older schemas, lists of rows, and parts that go round in circles", () => {
    const old = readSchema(JSON.stringify({ $ref: "#/definitions/User", definitions: { User: { type: "object", properties: { age: { type: "integer", minimum: 18, exclusiveMinimum: true, maximum: 99, exclusiveMaximum: true }, plan: { $ref: "#/definitions/Plan" } }, required: ["age"] }, Plan: { type: "string", enum: ["free", "pro"] } } }));
    expect(old.tables.map((table) => table.name)).toEqual(["User"]);
    expect(optionsOf(old, "age")).toMatchObject({ min: 19, max: 98 });
    expect(column(old, "plan")).toMatchObject({ type: "custom_list", options: { values: "free\npro" }, blank: 10 });
    const list = readSchema(JSON.stringify({ type: "array", items: { type: "object", properties: { at: { type: "string", format: "date" }, value: { type: "number", minimum: -10, maximum: 10 } } } }), "readings");
    expect(list.tables[0].name).toBe("readings");
    expect(optionsOf(list, "value")).toMatchObject({ min: -10, max: 10 });
    const round = readSchema('{"$defs":{"a":{"allOf":[{"$ref":"#/$defs/b"},{"$ref":"#/$defs/b"}]},"b":{"allOf":[{"$ref":"#/$defs/a"},{"$ref":"#/$defs/a"}]}},"type":"object","properties":{"x":{"$ref":"#/$defs/a"},"y":{"$ref":"#/%zz"},"z":{"type":"integer"}}}');
    expect(Object.keys(typesOf(round))).toEqual(["x", "y", "z"]);
  });

  it("does not take a sample for a definition because it has properties", () => {
    for (const sample of [{ id: 5, properties: { active: true, hidden: false } }, { id: 5, properties: {} }, { type: "Feature", properties: { name: "Harbour", height: 12 } }, { id: "17", properties: { email: { value: "a@example.com" } } }, [{ properties: { a: 1 } }, { properties: { a: 2 } }]]) expect(readSchema(JSON.stringify(sample)).kind).toBe("json");
  });
});

describe("what a column can hold", () => {
  it("never grows a text that is too long, a number that is too large, or one that a rule forbids", () => {
    const lengths = [1, 2, 3, 5, 8, 10, 12, 15, 20, 30, 50, 80, 120, 200, 255, 500];
    const names = ["code", "note", "title", "email", "phone", "body", "full_name", "status", "gender", "state", "country", "sku", "username", "company", "is_admin", "slug", "city", "token", "website", "file_name"];
    const texts = names.flatMap((name) => lengths.map((length) => ({ name, length })));
    for (const { name, length } of texts) {
      const read = readSchema(`CREATE TABLE things (${name} VARCHAR(${length}) NOT NULL);`);
      expect(read.notes, `${name} ${length}`).toEqual([]);
      read.tables[0].rows = 10_000_000;
      const [table] = grows(read).tables;
      // Also at the end of the longest table, where the number of the row has eight digits.
      const long = Array.from({ length: 400 }, (_, i) => String(table.cell(i % 2 ? i : 10_000_000 - i - 1, 0))).filter((text) => text.length > length || !text);
      expect(long, `${name} ${length}`).toEqual([]);
    }
    const numbers: [string, (value: number) => boolean][] = [
      ["discount NUMERIC(4,2) CHECK (discount BETWEEN 0 AND 100)", (n) => n >= 0 && n <= 99.99],
      ["percent NUMERIC(6,4)", (n) => Math.abs(n) < 100],
      ["price NUMERIC(10,2) CHECK (price > 1000)", (n) => n > 1000],
      ["temperature SMALLINT CHECK (temperature <= -5)", (n) => n <= -5 && n >= -32768 && Number.isInteger(n)],
      ["latitude NUMERIC(8,4) CHECK (latitude BETWEEN 47.2 AND 55.1)", (n) => n >= 47.2 && n <= 55.1 && Number(n.toFixed(4)) === n],
      ["age TINYINT CHECK (age < 18)", (n) => n < 18 && n >= 0 && Number.isInteger(n)],
      ["salary NUMERIC(6,2)", (n) => n >= 0 && n <= 9999.99],
    ];
    for (const [text, right] of numbers) {
      const read = readSchema(`CREATE TABLE things (${text});`);
      expect(read.notes, text).toEqual([]);
      const [table] = grows(read).tables;
      expect(Array.from({ length: 500 }, (_, row) => table.cell(row, 0)).filter((value) => typeof value !== "number" || !right(value)), text).toEqual([]);
    }
  });

  it("says so when no value can follow the definition", () => {
    const read = readSchema("CREATE TABLE things (id INTEGER, share NUMERIC(2,1) CHECK (share BETWEEN 20 AND 30));");
    expect(read.notes).toEqual([{ text: "These columns do not follow every rule of the definition: {names}.", values: { names: "things.share" } }]);
  });

  it("knows how long the words, sentences and paragraphs of the generator can get", () => {
    const [table] = compileSchema({ version: 1, seed: "long", locale: "en-US", tables: [{ id: "t", name: "t", rows: 20_000, fields: [["w", "lorem_words", { min: 2, max: 3 }], ["s", "lorem_sentence", { min: 1, max: 2 }], ["p", "lorem_paragraph", { min: 1, max: 1 }]].map(([name, type, options]) => ({ id: String(name), name: String(name), type: String(type), blank: 0, options: options as Options })) }] }).tables;
    const span = (place: number) => Array.from({ length: 20_000 }, (_, row) => String(table.cell(row, place)).length).reduce(([low, high], n) => [Math.min(low, n), Math.max(high, n)], [Infinity, 0]);
    for (const [place, low, high] of [[0, 5, 41], [1, 18, 419], [2, 56, 1262]]) {
      const [shortest, longest] = span(place);
      expect(shortest).toBeGreaterThanOrEqual(low);
      expect(longest).toBeLessThanOrEqual(high);
    }
  });
});

describe("samples", () => {
  it("reads a German CSV: semicolons, decimal commas, quotes, dates with points", () => {
    const result = readSchema("\uFEFFid;Name;E-Mail;Betrag;Datum;Status;Code\r\n1;Ada Meyer;ada@example.com;12,50;01.02.2024;offen;AB-1234\r\n2;\"Müller; Jan\";jan@example.com;1.200,00;15.03.2024;offen;AC-2234\r\n3;Eva Kurz;eva@example.com;7,25;31.12.2023;bezahlt;ZB-0034\r\n4;Tom Lang;;8,00;31.12.2023;bezahlt;ZB-9934\r\n", "rechnungen");
    expect(result.kind).toBe("csv");
    expect(result.tables[0].name).toBe("rechnungen");
    expect(typesOf(result)).toEqual({ id: "row_number", Name: "full_name", "E-Mail": "email", Betrag: "currency", Datum: "date", Status: "custom_list", Code: "regex" });
    expect(optionsOf(result, "Betrag")).toMatchObject({ min: 7.25, max: 1200 });
    expect(optionsOf(result, "Datum")).toMatchObject({ from: "2023-12-31", to: "2024-03-15", format: "DD.MM.YYYY" });
    expect(optionsOf(result, "Code").pattern).toBe("[A-Z]{2}-\\d{4}");
    expect(column(result, "E-Mail").blank).toBe(25);
  });

  it("tells American dates from others by a day after the twelfth", () => {
    expect(optionsOf(readSchema("a,when\n1,03/25/2024\n2,04/01/2024"), "when")).toMatchObject({ format: "MM/DD/YYYY", from: "2024-03-25", to: "2024-04-01" });
    expect(optionsOf(readSchema("a,when\n1,25/03/2024\n2,01/04/2024"), "when")).toMatchObject({ format: "DD/MM/YYYY", from: "2024-03-25", to: "2024-04-01" });
  });

  it("numbers the columns when the first line is no header", () => {
    const result = readSchema("4,red\n8,blue\n15,red");
    expect(Object.keys(typesOf(result))).toEqual(["column_1", "column_2"]);
    expect(optionsOf(result, "column_1")).toMatchObject({ min: 4, max: 15 });
    expect(result.notes).toHaveLength(1);
  });

  it("keeps leading zeros: a postcode is no number", () => {
    const result = readSchema("zip,shelf\n01067,007\n10115,012\n99084,101");
    expect(column(result, "zip").type).toBe("postal_code");
    expect(column(result, "shelf")).toMatchObject({ type: "regex", options: { pattern: "\\d{3}" } });
  });

  it("reads JSON with objects inside of objects, and one object per line", () => {
    const result = readSchema(JSON.stringify({ users: [{ id: 1, name: "A", address: { city: "X", geo: null }, tags: ["a"] }, { id: 2, name: "B", address: { city: "Y", geo: { lat: 1.5, lng: 2.25 } } }, { id: 3, name: "C" }], orders: [{ id: "7b1f0c2e-9d4a-4e7b-a1c6-0123456789ab", user_id: 1, paid: true, at: "2024-02-03T10:00:00Z" }] }));
    expect(typesOf(result)).toEqual({ id: "row_number", name: "full_name", "address.city": "city", "address.geo.lat": "latitude", "address.geo.lng": "longitude" });
    expect(column(result, "address.city").blank).toBe(33);
    expect(typesOf(result, 1)).toEqual({ id: "uuid_v4", user_id: "foreign_key", paid: "boolean", at: "datetime" });
    expect(result.notes[0].values?.names).toBe("tags");
    expect(readSchema('{"a":1,"b":"x"}\n{"a":2,"b":"y"}\n{"a":3}').tables[0].columns.map(({ name, blank }) => [name, blank])).toEqual([["a", 0], ["b", 33]]);
  });

  it("takes shares from the sample", () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ plan: i % 10 < 7 ? "free" : i % 10 < 9 ? "pro" : "team", ok: i % 4 !== 0 }));
    const result = readSchema(JSON.stringify(rows));
    expect(result.tables[0].rows).toBe(200);
    expect(optionsOf(result, "plan").values).toBe("free | 7\npro | 2\nteam | 1");
    expect(optionsOf(result, "ok").probability).toBe(75);
  });

  it("gives a reason that is true for this very column", () => {
    const rows = Array.from({ length: 6 }, (_, i) => ({ shelf: "B", spot: `Hall ${i}\nRow ${i * 3}`, size: i % 2 ? "S" : "L" }));
    const result = readSchema(JSON.stringify(rows));
    expect(column(result, "shelf").why).toEqual({ text: "The same value in every row.", values: undefined });
    expect(column(result, "spot").why?.text).toBe("Some of the texts have line breaks.");
    expect(column(result, "size").why).toEqual({ text: "Only {count} different values.", values: { count: 2 } });
  });

  it("opens a schema of this app as it is", () => {
    const result = readSchema('{"version":1,"seed":"mine","tables":[{"name":"x","rows":7,"fields":[{"name":"a","type":"email"}]}]}');
    expect(result.kind).toBe("seedmill");
    expect(result.schema?.tables[0]).toMatchObject({ name: "x", rows: 7 });
  });

  it("says what is wrong instead of opening something odd", () => {
    for (const text of ["", "   ", "hello", "[]", "{}", "[1,2,3]", '{"a":1,', "[[1,2],[3,4]]"]) expect(() => readSchema(text), text).toThrow(ReadError);
  });

  it("gets along with anything: bits of files, other languages, long lines", () => {
    const texts = [";;;\n;;;", "a\n\n\nb", "a,b\n\"never closed", "name,name\nx,y", "日本語,名前\nあ,い", `a,b\n${"x".repeat(100_000)},1`, "interface A { b: ", "model X {\n a\n}", "create table (a int)", "{\"a\":{\"b\":{\"c\":{\"d\":{\"e\":{\"f\":{\"g\":1}}}}}}}", "<html><body>no</body></html>", "\u0000\u0001", "a\tb\n1\t2\n3"];
    for (const text of texts) {
      try {
        const result = readSchema(text);
        expect(grows(result).ok, text.slice(0, 30)).toBe(true);
      } catch (error) {
        expect(error, `${text.slice(0, 30)}: ${String(error)}`).toBeInstanceOf(ReadError);
      }
    }
  });
});

describe("the files of this app can be read by this app", () => {
  const garden = (id: string) => compileSchema({ version: 1, seed: "round", locale: "en-US", tables: (templateOf(id)?.build() ?? []).map((table) => ({ ...table, rows: Math.min(table.rows, 300) })) }).tables;
  const keys = (result: ReadResult): string[] => result.tables.flatMap((table) => table.columns.filter(({ type }) => type === "foreign_key").map(({ name, options }) => `${table.name}.${name} > ${options.table as string}.${options.field as string}`)).sort();
  const wanted: Record<string, string[]> = {
    shop: ["order_lines.order_id > orders.id", "order_lines.product_id > products.id", "orders.customer_id > customers.id"],
    school: ["courses.teacher_id > teachers.id", "grades.course_id > courses.id", "grades.pupil_id > pupils.id"],
    clinic: ["appointments.doctor_id > doctors.id", "appointments.patient_id > patients.id", "prescriptions.appointment_id > appointments.id"],
  };
  const write = (id: string, patch: Partial<ExportOptions>): string => renderText(garden(id), { ...normalizeExportOptions(DEFAULT_EXPORT_OPTIONS), allTables: true, ...patch });

  it.each(Object.keys(wanted))("%s: tables, columns and keys survive SQL, JSON, TypeScript and Prisma", (id) => {
    const tables = garden(id);
    const names = tables.map((table) => [table.name, table.columns.map((one) => one.name)]);
    const sorted = (result: ReadResult) => tables.map(({ name }) => result.tables.find((table) => table.name === name)).map((table) => [table?.name, table?.columns.map((one) => one.name)]);
    const files = {
      postgres: write(id, { format: "sql" }),
      mysql: write(id, { format: "sql", sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "mysql" } }),
      sqlite: write(id, { format: "sql", sql: { ...DEFAULT_EXPORT_OPTIONS.sql, dialect: "sqlite" } }),
      json: write(id, { format: "json" }),
      prisma: prismaSchema(tables),
    };
    for (const [format, text] of Object.entries(files)) {
      const result = readSchema(text);
      expect(sorted(result), format).toEqual(names);
      expect(keys(result), format).toEqual(wanted[id]);
      expect(grows(result).ok, format).toBe(true);
    }
    // A type has its own name for the table: OrderLine for order_lines.
    const types = readSchema(write(id, { format: "typescript", typescript: { values: false, dates: false } }));
    expect(types.tables.map((table) => table.columns.map((one) => one.name))).toEqual(tables.map((table) => table.columns.map((one) => one.name)));
    expect(keys(types)).toHaveLength(3);
  });

  it("a CSV of people comes back as people", () => {
    const result = readSchema(renderText(garden("users"), { ...normalizeExportOptions(DEFAULT_EXPORT_OPTIONS), format: "csv" }), "users");
    const original = Object.fromEntries((templateOf("users")?.build()[0].fields ?? []).map(({ name, type }) => [name, type]));
    const found = typesOf(result);
    const same = Object.keys(original).filter((name) => found[name] === original[name]);
    expect(same.length / Object.keys(original).length, JSON.stringify({ original, found })).toBeGreaterThan(0.7);
  });
});
