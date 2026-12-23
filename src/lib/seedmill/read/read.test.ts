import { describe, expect, it } from "vitest";
import { compileSchema } from "../compile";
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
