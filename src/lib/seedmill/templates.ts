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

export const TEMPLATES: SchemaTemplate[] = [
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
