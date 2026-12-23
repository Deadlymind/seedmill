![The SeedMill home page: a rack of seed packets, one for each kind of column, and rows of made-up people growing in the dark soil under them](.github/screenshot.jpg)

# SeedMill

**[seedmill.deadlymind.com](https://seedmill.deadlymind.com)**

A generator for realistic test data that looks like a garden. Every kind of column is a packet of seeds. Sow a few, turn the mill to the number of rows you need, and take the harvest home as CSV, JSON, SQL, Excel, Parquet and more. The same seed always grows the same rows.

Free, without an account, and everything happens in your browser: no schema and no row is ever sent to a server. The one cookie there is remembers the design if you change it.

## What it does

**Tables that fit together**

- 45 kinds of columns: IDs and keys, people, places, dates, numbers, text, web and tech, and columns worked out from others with a template or a formula.
- One row belongs to one person: first name, last name, username and email agree with each other. The same goes for a city, its region and its postal code.
- Up to twelve tables that refer to each other. Every order belongs to a customer who exists, and you say whether a customer has any number of orders, a steady number, at most one, or a few customers have most of them.
- A column can look up a value of the row it points to, so an order line has the price of its product.
- English (US, UK, Australia), German, French and Spanish names, addresses and phone numbers.

**From a schema you already have**

- Paste a `CREATE TABLE` script, a Prisma schema, TypeScript types or a JSON Schema, or the first rows of a CSV or JSON file. SeedMill picks a kind for every column, says why, and tells you what it left out. Each choice is tried out against the lengths, limits and patterns in the definition, and a column that cannot follow them is named.
- Four ready gardens (a shop, a school, a clinic, weather stations) and seven single beds to start from.

**Weeds, if you want them**

- Blanks, doubled rows, misspelt texts, values out of range and keys that point nowhere, each in the share you choose, to try your clean-up code on.
- An answer key lists every one of them: table, row, column, what was planted and what stood there before.

**The harvest**

- CSV, TSV, JSON (array, lines, nested objects), SQL for PostgreSQL, MySQL and SQLite, Excel, XML, TypeScript, a Prisma seed script and Parquet.
- Up to ten million rows for each table. They are written in a worker while the page stays usable, straight to disk where the browser can do it.
- A picture of each column shows how its values spread before you export anything.
- Links that carry the whole schema in the part after `#`, which browsers never send to a server. Named schemas on your device, or as a file.
- Undo for every change, and your work is there again when you come back.

It works offline after the first visit, on phones, with the keyboard alone, in light and dark, and in 20 languages.

## Nothing in it is real

Names, companies and addresses are put together from generic parts. Email addresses use `example.com`, `example.org` and `example.net`, phone numbers come from ranges kept free for films and books, IP addresses from the ranges reserved for documentation, and MAC addresses are locally administered. There are no types for card numbers, bank accounts or government IDs, on purpose.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/seedmill/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

## How it is built

A static site: Next.js 16 (App Router, `output: "export"`), React 19, TypeScript and plain CSS. No backend, no analytics, no component library.

The interesting parts live in `src/lib/seedmill` and know nothing about the page around them:

| Place | What it is |
| --- | --- |
| `fields.ts`, `compile.ts` | The kinds of columns, and the step that turns a schema into functions. Every cell is worked out from the seed, its column and the number of its row, so row 900,000 costs the same as row 1, and a new column changes none of the others. |
| `relations.ts`, `links.ts` | How keys spread over the rows they point to, and what the tables have to do with each other. |
| `weeds.ts` | Plants mistakes at places that follow from the seed, and writes them down. |
| `stats.ts` | Looks at the rows and draws how the values of a column spread. |
| `read/` | Readers for SQL, Prisma, TypeScript, JSON Schema, CSV and JSON, and the rules that find the right kind for a column. |
| `formats/` | The writers. CSV and SQL are text; Excel and Parquet are written byte by byte, in pieces, without a library for either. |
| `schema.ts` | Checks a schema from a file or a link before anything is done with it, and packs one into a link. |

`src/components/mill/mill.worker.ts` runs the writers in a worker and hands the file over in pieces.

## Development

Node.js 20.9 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # lint, types, unit tests and build
npx playwright test
```

The unit tests read every finished file back: CSV with a reader that follows RFC 4180, JSON with `JSON.parse`, SQL with a real SQLite database, TypeScript and Prisma scripts with the TypeScript compiler, Excel files down to the cells of each sheet, and Parquet with [hyparquet](https://github.com/hyparam/hyparquet).

`npm run build` writes the site to `out/`; any static host can serve it from the root of a domain. Set `NEXT_PUBLIC_SITE_URL` to its address for the build, so that canonical links, the sitemap and the social cards are right.

Next.js writes some files of a static export with Windows path separators when it is built on Windows. `scripts/fix-export.mjs` runs after the build and puts that right.
