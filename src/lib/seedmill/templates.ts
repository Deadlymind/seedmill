import { createField, newId } from "./schema";
import type { FieldSpec, Options, TableSpec } from "./types";

export interface SchemaTemplate {
  id: string;
  name: string;
  description: string;
  build(): TableSpec[];
}

type FieldTuple = [name: string, type: string, options?: Options, blank?: number];

function table(name: string, rows: number, fields: FieldTuple[]): TableSpec {
  const built: FieldSpec[] = [];
  for (const [fieldName, type, options, blank] of fields) built.push(createField(type, [], fieldName, options, blank));
  return { id: newId("t"), name, rows, fields: built };
}

const users = (rows = 250): TableSpec =>
  table("users", rows, [
    ["id", "row_number"],
    ["first_name", "first_name"],
    ["last_name", "last_name"],
    ["email", "email"],
    ["username", "username"],
    ["phone", "phone", {}, 10],
    ["city", "city"],
    ["region", "region", { format: "code" }],
    ["country", "country", { format: "alpha2" }],
    ["plan", "custom_list", { values: "free | 6\npro | 3\nteam | 1" }],
    ["is_active", "boolean", { probability: 85 }],
    ["created_at", "datetime", { from: "2023-01-01T00:00", to: "2026-12-31T23:59" }],
  ]);

const orders = (rows = 1000, linked = false): TableSpec =>
  table("orders", rows, [
    ["order_id", "auto_increment", { start: 1, prefix: "ORD-", pad: 6 }],
    linked ? ["user_id", "foreign_key", { table: "users", field: "id", distribution: "skewed" }] : ["customer_email", "email"],
    ["ordered_at", "datetime", { from: "2025-01-01T00:00", to: "2026-12-31T23:59" }],
    ["status", "custom_list", { values: "pending | 2\npaid | 5\nshipped | 6\ndelivered | 10\nrefunded | 1" }],
    ["quantity", "integer", { min: 1, max: 6 }],
    ["unit_price", "currency", { min: 4, max: 240 }],
    ["total", "formula", { formula: "round(quantity * unit_price, 2)", result: "number" }],
    ["shipping.street", "street_address"],
    ["shipping.city", "city"],
    ["shipping.postal_code", "postal_code"],
    ["note", "lorem_sentence", { min: 1, max: 1 }, 70],
  ]);

const FIRST_DAY = "2025-01-01";
const LAST_DAY = "2026-12-31";

/** Several tables that belong together, with keys between them. */
export const GARDENS: SchemaTemplate[] = [
  {
    id: "shop",
    name: "Shop",
    description: "Customers, products and orders. Every order line takes its price from the product it points to.",
    build: () => [
      table("customers", 200, [
        ["id", "row_number"],
        ["name", "full_name"],
        ["email", "email"],
        ["city", "city"],
        ["postal_code", "postal_code"],
        ["joined_on", "date", { from: "2021-01-01", to: "2024-12-31" }],
      ]),
      table("products", 60, [
        ["id", "auto_increment", { start: 1, prefix: "P-", pad: 4 }],
        ["name", "product_name"],
        ["category", "custom_list", { values: "Kitchen | 4\nGarden | 3\nOffice | 2\nTravel | 2\nAudio" }],
        ["price", "currency", { min: 4, max: 240 }],
        ["stock", "integer", { min: 0, max: 400, distribution: "normal", mean: 90, stddev: 80 }],
      ]),
      table("orders", 600, [
        ["id", "auto_increment", { start: 1001 }],
        ["customer_id", "foreign_key", { table: "customers", field: "id", distribution: "skewed" }],
        ["ordered_at", "datetime", { from: `${FIRST_DAY}T00:00`, to: `${LAST_DAY}T23:59` }],
        ["status", "custom_list", { values: "delivered | 12\nshipped | 5\npaid | 3\npending | 2\nrefunded" }],
        ["gift_note", "lorem_sentence", { min: 1, max: 1 }, 85],
      ]),
      table("order_lines", 1500, [
        ["id", "row_number"],
        ["order_id", "foreign_key", { table: "orders", field: "id", distribution: "grouped" }],
        ["product_id", "foreign_key", { table: "products", field: "id", distribution: "skewed" }],
        ["quantity", "integer", { min: 1, max: 5 }],
        ["unit_price", "lookup", { via: "product_id", field: "price" }],
        ["line_total", "formula", { formula: "round(quantity * unit_price, 2)", result: "number" }],
      ]),
    ],
  },
  {
    id: "school",
    name: "School",
    description: "Teachers, courses and pupils, with a list of grades that belongs to all of them.",
    build: () => [
      table("teachers", 24, [
        ["id", "row_number"],
        ["name", "full_name"],
        ["email", "email"],
        ["room", "regex", { pattern: "[A-C][0-3]\\d{2}" }],
      ]),
      table("courses", 40, [
        ["id", "auto_increment", { start: 1, prefix: "C-", pad: 3 }],
        ["title", "custom_list", { values: "Algebra\nBiology\nChemistry\nDrama\nGeography\nHistory\nMusic\nPhysics\nSwimming", mode: "sequence" }],
        ["teacher_id", "foreign_key", { table: "teachers", field: "id" }],
        ["weekday", "custom_list", { values: "Monday\nTuesday\nWednesday\nThursday\nFriday" }],
        ["starts_at", "time", { from: "08:00", to: "15:00", format: "HH:mm" }],
      ]),
      table("pupils", 420, [
        ["id", "row_number"],
        ["first_name", "first_name"],
        ["last_name", "last_name"],
        ["born_on", "date", { from: "2009-08-01", to: "2016-07-31" }],
        ["school_year", "integer", { min: 5, max: 11 }],
        ["guardian", "full_name", { person: "2" }],
        ["guardian_phone", "phone"],
      ]),
      table("grades", 2500, [
        ["id", "row_number"],
        ["pupil_id", "foreign_key", { table: "pupils", field: "id", distribution: "grouped" }],
        ["course_id", "foreign_key", { table: "courses", field: "id" }],
        ["course", "lookup", { via: "course_id", field: "title" }],
        ["graded_on", "date", { from: "2025-09-01", to: "2026-07-15" }],
        ["points", "integer", { min: 0, max: 100, distribution: "normal", mean: 68, stddev: 17 }],
        ["passed", "formula", { formula: "points >= 50", result: "boolean" }],
      ]),
    ],
  },
  {
    id: "clinic",
    name: "Clinic",
    description: "Patients, doctors and appointments. At most one prescription for each appointment.",
    build: () => [
      table("doctors", 12, [
        ["id", "row_number"],
        ["name", "full_name"],
        ["specialty", "custom_list", { values: "General practice | 4\nPaediatrics | 2\nDermatology\nCardiology\nOrthopaedics", mode: "sequence" }],
        ["phone", "phone"],
      ]),
      table("patients", 300, [
        ["id", "uuid_v4"],
        ["first_name", "first_name"],
        ["last_name", "last_name"],
        ["born_on", "date", { from: "1938-01-01", to: "2024-12-31" }],
        ["blood_group", "custom_list", { values: "O+ | 38\nA+ | 34\nB+ | 9\nO- | 7\nA- | 6\nAB+ | 3\nB- | 2\nAB- | 1" }, 8],
        ["phone", "phone", {}, 5],
      ]),
      table("appointments", 1200, [
        ["id", "row_number"],
        ["patient_id", "foreign_key", { table: "patients", field: "id", distribution: "skewed" }],
        ["doctor_id", "foreign_key", { table: "doctors", field: "id" }],
        ["starts_at", "datetime", { from: "2026-01-02T08:00", to: "2026-12-18T17:00" }],
        ["minutes", "custom_list", { values: "15 | 4\n30 | 5\n45 | 1" }],
        ["reason", "custom_list", { values: "check-up | 8\nvaccination | 4\nrepeat visit | 3\nsprained ankle | 2\nmysterious itch" }],
        ["showed_up", "boolean", { probability: 93 }],
      ]),
      table("prescriptions", 450, [
        ["id", "row_number"],
        ["appointment_id", "foreign_key", { table: "appointments", field: "id", distribution: "one" }],
        ["medicine", "custom_list", { values: "Placebex 20 mg | 3\nSneezal 10 ml | 2\nItchnomore 1 % | 2\nHeadacute 400 mg | 4" }],
        ["days", "integer", { min: 3, max: 21 }],
        ["refills", "integer", { min: 0, max: 3 }],
      ]),
    ],
  },
  {
    id: "stations",
    name: "Weather stations",
    description: "Stations with four sensors each and a long series of readings that fit the kind of sensor.",
    build: () => [
      table("stations", 20, [
        ["id", "auto_increment", { start: 1, prefix: "ST-", pad: 3 }],
        ["place", "city"],
        ["latitude", "latitude", { min: 47.3, max: 54.8, decimals: 4 }],
        ["longitude", "longitude", { min: 6.1, max: 14.8, decimals: 4 }],
        ["altitude_m", "integer", { min: 2, max: 1400, distribution: "normal", mean: 260, stddev: 240 }],
        ["installed_on", "date", { from: "2015-03-01", to: "2025-10-31" }],
      ]),
      table("sensors", 80, [
        ["id", "row_number"],
        ["station_id", "foreign_key", { table: "stations", field: "id", distribution: "grouped" }],
        ["kind", "custom_list", { values: "temperature\nhumidity\nwind\nrain", mode: "sequence" }],
        ["unit", "formula", { formula: 'if(kind == "temperature", "°C", if(kind == "humidity", "%", if(kind == "wind", "m/s", "mm")))', result: "string" }],
        ["mac_address", "mac"],
      ]),
      table("readings", 10000, [
        ["id", "uuid_v7", { start: "2026-01-01T00:00", step: 60000 }],
        ["sensor_id", "foreign_key", { table: "sensors", field: "id" }],
        ["recorded_at", "datetime", { mode: "sequence", from: "2026-01-01T00:00", step: 60, format: "YYYY-MM-DD[T]HH:mm:ss[Z]" }],
        ["kind", "lookup", { via: "sensor_id", field: "kind" }],
        ["value", "formula", { formula: 'if(kind == "temperature", round(4 + 18 * random(), 1), if(kind == "humidity", randint(35, 98), if(kind == "wind", round(14 * random(), 1), max(0, round(9 * random() - 5, 1)))))', result: "number" }],
        ["battery", "percentage", { min: 12, max: 100, decimals: 0 }],
      ]),
    ],
  },
];

/** One table each, and the first garden there was: two tables. */
export const BEDS: SchemaTemplate[] = [
  { id: "users", name: "Users", description: "Accounts with names, matching emails, phone numbers and a plan.", build: () => [users()] },
  { id: "orders", name: "Orders", description: "Order lines with a computed total and a nested shipping address.", build: () => [orders()] },
  {
    id: "products",
    name: "Products",
    description: "A catalogue with SKUs, prices, stock levels and ratings.",
    build: () => [
      table("products", 200, [
        ["sku", "regex", { pattern: "[A-Z]{3}-\\d{5}" }],
        ["name", "product_name"],
        ["category", "custom_list", { values: "Home\nOffice\nOutdoor\nKitchen\nTravel\nAudio" }],
        ["price", "currency", { min: 5, max: 400 }],
        ["stock", "integer", { min: 0, max: 500, distribution: "normal", mean: 120, stddev: 90 }],
        ["in_stock", "formula", { formula: "stock > 0", result: "boolean" }],
        ["rating", "decimal", { min: 1, max: 5, decimals: 1, distribution: "normal", mean: 4.1, stddev: 0.6 }],
        ["color", "color", { format: "name" }],
        ["image_url", "url", { kind: "image" }],
        ["added_on", "date", { from: "2022-01-01", to: "2026-12-31" }],
      ]),
    ],
  },
  {
    id: "blog",
    name: "Blog posts",
    description: "Titles, slugs derived from them, authors, tags and body text.",
    build: () => [
      table("posts", 120, [
        ["id", "row_number"],
        ["title", "lorem_words", { min: 4, max: 8 }],
        ["slug", "formula", { formula: "slug(title)", result: "string" }],
        ["url", "template", { template: "https://blog.example.com/posts/{{slug}}" }],
        ["author", "full_name"],
        ["tag", "custom_list", { values: "news\nhow-to\nopinion\nrelease notes\ninterview" }],
        ["published_at", "datetime", { from: "2021-01-01T00:00", to: "2026-12-31T23:59", format: "YYYY-MM-DD[T]HH:mm:ss[Z]" }],
        ["is_draft", "boolean", { probability: 15 }],
        ["views", "integer", { min: 0, max: 50000, distribution: "normal", mean: 4000, stddev: 6000 }],
        ["excerpt", "lorem_sentence", { min: 1, max: 2 }],
        ["body", "lorem_paragraph", { min: 2, max: 4 }],
      ]),
    ],
  },
  {
    id: "sensors",
    name: "Sensor readings",
    description: "A time series: evenly spaced timestamps with bell-curve measurements.",
    build: () => [
      table("readings", 5000, [
        ["reading_id", "uuid_v7", { start: "2026-01-01T00:00", step: 60000 }],
        ["sensor", "custom_list", { values: "sensor-01\nsensor-02\nsensor-03\nsensor-04", mode: "sequence" }],
        ["recorded_at", "datetime", { mode: "sequence", from: "2026-01-01T00:00", step: 60, format: "YYYY-MM-DD[T]HH:mm:ss[Z]" }],
        ["temperature_c", "decimal", { min: -10, max: 45, decimals: 2, distribution: "normal", mean: 21.5, stddev: 3.2 }],
        ["humidity", "percentage", { min: 20, max: 95, decimals: 1, distribution: "normal", mean: 55, stddev: 12 }],
        ["battery", "formula", { formula: "round(max(5, 100 - row * 0.015), 1)", result: "number" }],
        ["status", "custom_list", { values: "ok | 40\nwarn | 3\nerror | 1" }],
        ["ip", "ipv4"],
        ["latitude", "latitude", { min: 45.4, max: 45.6, decimals: 5 }],
        ["longitude", "longitude", { min: -122.8, max: -122.5, decimals: 5 }],
      ]),
    ],
  },
  {
    id: "employees",
    name: "Employees",
    description: "Staff records with salaries on a bell curve and a manager from the same table.",
    build: () => [
      table("employees", 300, [
        ["employee_id", "auto_increment", { start: 1, prefix: "E", pad: 5 }],
        ["first_name", "first_name"],
        ["last_name", "last_name"],
        ["email", "template", { template: "{{first_name|slug}}.{{last_name|slug}}{{row}}@example.com" }],
        ["job_title", "job_title"],
        ["department", "custom_list", { values: "Engineering | 5\nSales | 3\nMarketing | 2\nSupport | 3\nFinance | 1\nPeople | 1" }],
        ["salary", "integer", { min: 32000, max: 190000, distribution: "normal", mean: 74000, stddev: 23000 }],
        ["hired_on", "date", { from: "2012-01-01", to: "2026-12-31" }],
        ["is_remote", "boolean", { probability: 30 }],
        ["office", "city"],
        ["manager_id", "foreign_key", { table: "employees", field: "employee_id" }, 4],
      ]),
    ],
  },
  {
    id: "users-orders",
    name: "Users + orders (linked)",
    description: "Two tables. Every order carries a user_id that exists in the users table.",
    build: () => [users(200), orders(1000, true)],
  },
];

export const TEMPLATES: readonly SchemaTemplate[] = [...GARDENS, ...BEDS];

export const templateOf = (id: string): SchemaTemplate | undefined => TEMPLATES.find((template) => template.id === id);
