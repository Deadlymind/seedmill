# SeedMill

**Live site: [seedmill.deadlymind.com](https://seedmill.deadlymind.com)**

A free mock data generator for developers and testers that runs entirely in the browser. There is no backend, database, authentication or paid API: schemas are built, rows are generated and files are written on the user's device.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and the new one. The button in the header changes between them, and a cookie remembers the choice. This branch holds the classic design; the new one is in the branch [`new-design`](https://github.com/Deadlymind/seedmill/tree/new-design). `.github/workflows/publish.yml` builds both and publishes them together, and `src/design/` explains how the change works.

## Features

- **Schema builder**: a list of fields, each with a name, a type, its own options and a "percent blank" setting. Reorder by dragging the handle, or focus the handle and press the up or down arrow key.
- **44 field types**
  - IDs and keys: row number, auto-increment (prefix, padding, step), UUID v4, UUID v7 (time-ordered), foreign key
  - People: first name, last name, full name, username, email, phone number, company, job title
  - Places: street address, city, state or region, postal code, country, latitude, longitude
  - Dates: date, date and time (random in a range, or an evenly spaced sequence), time, each with a format string
  - Numbers: boolean with a probability, integer and decimal in a range (uniform or bell curve), currency amount, percentage
  - Text: pick from a custom list (optional weights), lorem words, sentences and paragraphs, product name, colour, regex-pattern string
  - Tech: URL, IPv4, IPv6, MAC address, user agent, file name, hex string
  - Derived: template (`{{first_name}}.{{last_name}}@example.com`, with filters such as `lower` and `slug`) and formula (`round(price * quantity, 2)`)
- **Clearly synthetic values**: names, companies and addresses are assembled from generic parts. Emails always use the reserved `example.com`, `example.org` and `example.net` domains, phone numbers use ranges reserved for fiction (such as 555-01xx), IP addresses come from the documentation ranges and MAC addresses are locally administered. There are deliberately no field types for government IDs, payment card numbers or bank details.
- **Coherent rows**: first name, last name, username and email in one row belong to the same made-up person, and city, region and postal code to the same made-up place.
- **Locales**: English (US, UK, Australia), German, French and Spanish name, address, postal code and phone formats.
- **Seeded randomness**: a seed field and a "new seed" button. The same schema and seed always give the same data, in every format and on every device. Each cell is derived from the seed, the field and the row number, so adding or reordering columns never changes the others.
- **Up to 10,000,000 rows per table**: generated in a Web Worker in chunks, with progress and cancel. A million rows of a 12-column table is about 125 MB of CSV and takes a few seconds on a laptop.
- **Live preview**: a virtualised table of the first 10,000 rows that updates as you edit, and an "Output" view showing the first rows in the chosen format. The preview shows exactly the rows the export will contain.
- **Output formats**
  - CSV: delimiter, quoting (only where needed, all text, everything), header row, line endings, text for blanks, optional byte order mark
  - TSV
  - JSON: array of objects or NDJSON, pretty-printing, nested objects from dotted names (`shipping.city`)
  - SQL `INSERT`: table name, identifier and string quoting for PostgreSQL, MySQL and SQLite, rows per statement, optional `CREATE TABLE`, `DROP TABLE` and transaction
  - XML
  - Excel `.xlsx`: one sheet per table, real number and boolean cells, written as a stream
- **Copy or download**: copy small outputs to the clipboard, download big ones. In Chromium browsers large files can be streamed straight to disk without being held in memory.
- **Relationships**: several tables in one schema. A foreign key field picks values from a column of another generated table (or the same table, for example a manager), so every reference exists. SQL, Excel and JSON can hold all tables in one file.
- **Templates**: users, orders, products, blog posts, sensor readings, employees, and linked users + orders.
- **Save, load and share**: the working schema is kept in `localStorage`; named schemas can be saved in the browser, downloaded and opened as JSON files, or shared as a link that carries the whole schema after the `#`.
- **Pages and SEO**: landing page, FAQ (with FAQPage JSON-LD), privacy policy, light and dark mode, Open Graph image, `sitemap.xml`, `robots.txt` and a web manifest. Responsive and keyboard accessible.

## Tech stack

Next.js 16 (App Router, static export) · TypeScript · Tailwind CSS v4 · shadcn/ui (Radix) · dnd-kit · fflate · Lucide icons · next-themes · Sonner · Vitest

## Getting started

Requirements: Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Try http://localhost:3000/generator/?template=users-orders to start from the two linked tables.

### Scripts

| Script              | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `npm run dev`       | Starts the development server                                        |
| `npm run build`     | Builds the static site into `out/`                                   |
| `npm start`         | Serves `out/` locally (runs `npx serve`)                             |
| `npm run lint`      | Runs ESLint                                                          |
| `npm run typecheck` | Generates route types and runs `tsc --noEmit`                        |
| `npm test`          | Runs the unit tests (Vitest)                                         |
| `npm run check`     | Runs lint, type check, tests and build together                      |

`node scripts/make-assets.mjs` regenerates `public/og.png` and `public/favicon.ico` from the logo.

## Configuration

| Variable               | Purpose                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL` | Your production URL, for example `https://seedmill.example.com`. Used for canonical URLs, Open Graph, the sitemap and robots.txt. Defaults to `http://localhost:3000`. **Set it at build time.** |

```bash
NEXT_PUBLIC_SITE_URL=https://your-domain.com npm run build
```

On Windows PowerShell:

```powershell
$env:NEXT_PUBLIC_SITE_URL="https://your-domain.com"; npm run build
```

## Deployment

`next.config.ts` sets `output: "export"`, so `npm run build` produces a fully static site in `out/` that any static host can serve. The site uses trailing slashes (`/generator/` maps to `/generator/index.html`), so no rewrites are needed.

`scripts/fix-export.mjs` runs after every build (npm `postbuild`). Next.js 16 writes the per-segment link-prefetch files into nested folders when the build runs on Windows, which makes in-site link clicks request files that are not there. The script renames them to the file names the browser asks for. It does nothing on macOS and Linux, where the export is already correct.

### Vercel

1. Import the repository in Vercel. The Next.js preset is detected automatically.
2. Add the `NEXT_PUBLIC_SITE_URL` environment variable.
3. Deploy. Vercel serves the static export.

### Netlify

- Build command: `npm run build`
- Publish directory: `out`
- Environment variable: `NEXT_PUBLIC_SITE_URL`

### Cloudflare Pages

- Framework preset: None
- Build command: `npm run build`
- Build output directory: `out`
- Environment variables: `NEXT_PUBLIC_SITE_URL`, and `NODE_VERSION=20` if needed

### GitHub Pages

Deploy the `out/` folder, for example with the `actions/upload-pages-artifact` and `actions/deploy-pages` actions after running `npm ci && npm run build`. Add an empty `out/.nojekyll` file so the `_next` folder is served.

The site expects to be served from the root of a domain (a custom domain or a `username.github.io` repository). To serve it from a project subpath such as `/seedmill`, add `basePath: "/seedmill"` to `next.config.ts`, include the subpath in `NEXT_PUBLIC_SITE_URL`, and update the absolute asset paths in `src/app/manifest.ts` and the sitemap link in `src/components/site/site-footer.tsx`.

### Any other static host (S3, nginx, Apache, …)

Upload the contents of `out/`. Serve `404.html` for unknown paths. For nginx:

```nginx
location / {
  try_files $uri $uri/ $uri.html =404;
}
error_page 404 /404.html;
```

## Project structure

```
src/
  app/
    (site)/               Landing page, generator, FAQ and privacy (shared header and footer)
    layout.tsx            Root layout, metadata, theme and toasts
    sitemap.ts, robots.ts, manifest.ts, icon.svg
  components/
    generator/            Workspace: field list, type picker, option editors, preview,
                          export panel, schema dialog, the Web Worker and its hook
    site/                 Header, footer, logo, theme toggle
    ui/                   shadcn/ui components
  lib/
    seedmill/
      rng.ts              Seeded generator and the per-cell seed derivation
      fields.ts           The field type registry: options, defaults and generators
      compile.ts          Turns a schema into row functions; validation, dependency order, foreign keys
      formula.ts          Formula parser and template placeholders (no eval)
      regexgen.ts         Strings from a regular-expression pattern
      datefmt.ts          Date format strings
      schema.ts           Create, normalise, rename, JSON and share-link encoding
      templates.ts        Built-in schema templates
      data/               Locale data and word lists
      formats/            CSV/TSV, JSON, SQL and XML writers, the streaming XLSX writer, size estimate
      *.test.ts           Unit tests
public/og.png             Open Graph image
scripts/                  Post-build export fix and the asset generator
```

Generation is random-access: a cell's value depends only on the seed, the table, the field name and the row number. That is why the preview can show any row without generating the ones before it, why the worker can produce a file in independent chunks, and why a foreign key can read the parent table's column directly.

The unit tests cover determinism for a fixed seed, every field type in every locale, the safety properties (reserved email domains, fiction-only phone ranges, documentation IP ranges), formulas and templates, CSV round trips through an independent RFC 4180 parser, SQL escaping for each dialect, and loading generated SQL (including strings with quotes) into a real SQLite database.

## Privacy

Nothing a user types or generates is sent anywhere. The app is static HTML, CSS and JavaScript. Rows are generated in a Web Worker and exports are written as local downloads. The working schema, any schemas saved by name and the light or dark theme preference are stored in `localStorage` on the device. A share link keeps the schema in the part of the URL after the `#`, which browsers do not send to the server.

## Limitations

- The data is random and made up. It follows the shape of real data (formats, lengths, distributions) but is not statistically modelled on any real population, and postal codes, cities and streets do not correspond to real places.
- A regular download holds the whole file in memory before saving it, so files of several hundred megabytes depend on the browser's memory. Streaming straight to disk needs the File System Access API (Chromium browsers).
- The regex-pattern type supports a practical subset of regular expressions: literals, character classes, groups, alternation and quantifiers. Lookarounds and backreferences are not supported.
- An Excel sheet holds 1,048,575 data rows; longer tables continue on further sheets. Dates are written to Excel as text in the chosen format.
- Copying to the clipboard is limited to 5,000 rows; larger outputs are downloaded.
- Share links grow with the schema, so very large schemas are better shared as JSON files.
