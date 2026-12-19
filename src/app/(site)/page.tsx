import Link from "next/link";
import {
  ArrowRight,
  Braces,
  Database,
  Dices,
  FileSpreadsheet,
  Globe2,
  Link2,
  ListTree,
  Rows3,
  ShieldCheck,
  Sigma,
  Sparkles,
  Table2,
  Workflow,
} from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { faqs } from "@/lib/faq";
import { compileSchema } from "@/lib/seedmill/compile";
import { FIELD_TYPES, GROUPS } from "@/lib/seedmill/fields";
import { createField } from "@/lib/seedmill/schema";
import { TEMPLATES } from "@/lib/seedmill/templates";
import { siteConfig } from "@/lib/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: siteConfig.name,
  description: siteConfig.description,
  url: siteConfig.url,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

/** The sample in the hero is real output: these rows come from the generator, built with the page. */
function heroSample() {
  const fields = [
    createField("row_number", [], "id"),
    createField("full_name", [], "name"),
    createField("email", [], "email", { domain: "example.com" }),
    createField("custom_list", [], "plan", { values: "free | 6\npro | 3\nteam | 1" }),
    createField("currency", [], "balance", { min: 0, max: 900 }),
  ];
  const table = compileSchema({ version: 1, seed: "barley-2048", locale: "en-US", tables: [{ id: "hero", name: "users", rows: 6, fields }] }).tables[0];
  return { columns: table.columns.map((c) => c.name), rows: Array.from({ length: table.rows }, (_, i) => table.row(i)) };
}

const features = [
  {
    icon: ListTree,
    title: `${FIELD_TYPES.length} field types`,
    body: "Names, emails, phones, addresses, dates, numbers on a bell curve, UUID v4 and v7, IPs, user agents, lorem text, custom lists with weights, regex patterns and more.",
  },
  {
    icon: Dices,
    title: "Seeded and repeatable",
    body: "The same schema and seed always give the same rows, on any machine. Share the seed with a teammate and you both get identical test data.",
  },
  {
    icon: Rows3,
    title: "A million rows and up",
    body: "Big exports are generated in a background thread in chunks, with progress and a cancel button, and can be written straight to disk.",
  },
  {
    icon: Sigma,
    title: "Templates and formulas",
    body: "Combine fields with {{first_name}}.{{last_name}}@example.com, or compute them: round(price * quantity, 2), if(stock > 0, \"in stock\", \"sold out\").",
  },
  {
    icon: Workflow,
    title: "Linked tables",
    body: "Add a second table and a foreign key. Every order gets a user_id that really exists in the users table, evenly or skewed like real customers.",
  },
  {
    icon: Globe2,
    title: "Six locales",
    body: "Names, street formats, regions, postal codes and phone formats for the US, UK, Australia, Germany, France and Spain.",
  },
  {
    icon: Sparkles,
    title: "Live preview",
    body: "A virtualised table updates as you edit the schema, and the Output tab shows the first rows in the exact format you are about to export.",
  },
  {
    icon: Link2,
    title: "Save and share schemas",
    body: "Keep schemas in your browser, move them as JSON files, or send one as a link. The link carries the schema itself, so nothing is stored on a server.",
  },
  {
    icon: ShieldCheck,
    title: "Synthetic by design",
    body: "Emails end in example.com, phone numbers come from ranges reserved for fiction, and IPs from documentation ranges. No ID, card or bank numbers.",
  },
];

const formats = [
  { icon: Table2, name: "CSV and TSV", body: "Delimiter, quoting, header row, line endings, BOM and a custom marker for blanks." },
  { icon: Braces, name: "JSON", body: "An array or newline-delimited, pretty or compact. Dotted names such as address.city become nested objects." },
  { icon: Database, name: "SQL", body: "INSERT statements for PostgreSQL, MySQL and SQLite with the right quoting, a batch size and an optional CREATE TABLE." },
  { icon: FileSpreadsheet, name: "Excel and XML", body: "A real .xlsx workbook with typed cells and one sheet per table, or XML with your own element names." },
];

const steps = [
  { n: "1", title: "Describe your table", body: "Pick a template or add fields one by one. Name each column, choose its type, tune the settings and how many rows should be blank." },
  { n: "2", title: "Check the preview", body: "The first rows appear instantly and change as you edit. Set a seed to pin the data, or roll a new one until you like it." },
  { n: "3", title: "Export", body: "Choose a format and a row count, then download or copy. Large files stream out of a background thread while the page stays responsive." },
];

export default function LandingPage() {
  const sample = heroSample();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <section className="relative overflow-hidden border-b">
        <div className="bg-dots absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5 text-brand" /> Free · no sign-up · runs in your browser
            </p>
            <h1 className="mt-5 text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Mock data, milled <span className="text-brand">from a seed</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Design a schema, set a seed, and get realistic test data as CSV, JSON, SQL, XML or Excel. The same seed gives the same rows every time, from ten rows to millions, and nothing leaves your
              device.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/generator/">
                  Open the generator <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/#templates">Start from a template</Link>
              </Button>
            </div>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Field types</dt>
                <dd className="tabular font-heading text-2xl font-semibold">{FIELD_TYPES.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Formats</dt>
                <dd className="tabular font-heading text-2xl font-semibold">6</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Rows per table</dt>
                <dd className="tabular font-heading text-2xl font-semibold">10M</dd>
              </div>
            </dl>
          </div>

          <figure className="min-w-0">
            <div className="overflow-hidden rounded-2xl border bg-card shadow-xl shadow-black/5">
              <div className="no-ligatures flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/60 px-4 py-2.5 font-mono text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5 text-foreground">
                  <Dices className="size-3.5 text-brand" /> seed: barley-2048
                </span>
                <span>locale: en-US</span>
                <span>table: users</span>
              </div>
              <div className="overflow-x-auto">
                <table className="no-ligatures w-full font-mono text-[12.5px]">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      {sample.columns.map((name) => (
                        <th key={name} scope="col" className="px-4 py-2 font-medium">
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sample.rows.map((row, r) => (
                      <tr key={r} className="border-b border-border/60 last:border-b-0">
                        {row.map((value, c) => (
                          <td key={c} className={`px-4 py-2 whitespace-nowrap ${typeof value === "number" ? "tabular text-right" : ""}`}>
                            {typeof value === "number" && c > 0 ? value.toFixed(2) : String(value)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <figcaption className="mt-3 text-center text-xs text-muted-foreground">Real output, generated from the seed barley-2048 when this page was built.</figcaption>
          </figure>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
        <p className="text-sm font-medium text-brand">Features</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Everything you need to fill a database, a spreadsheet or a demo</h2>
        <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <div key={feature.title} className="bg-card p-6">
              <feature.icon className="size-5 text-brand" />
              <h3 className="mt-4 text-base font-semibold">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="templates" className="scroll-mt-20 border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-sm font-medium text-brand">Templates</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Start with a schema that already works</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">Open one, then rename, add and remove fields until it matches your own tables.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.map((template) => (
              <Link
                key={template.id}
                href={`/generator/?template=${template.id}`}
                className="group rounded-xl border bg-card p-5 transition-colors hover:border-brand/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold">{template.name}</h3>
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{template.description}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-brand">How it works</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">From empty table to full file in three steps</h2>
            <ol className="mt-8 space-y-6">
              {steps.map((step) => (
                <li key={step.n} className="flex gap-4">
                  <span className="tabular flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft font-heading text-sm font-semibold text-foreground">{step.n}</span>
                  <div>
                    <h3 className="text-base font-semibold">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <p className="text-sm font-medium text-brand">Output formats</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Ready for wherever the data is going</h2>
            <ul className="mt-8 space-y-3">
              {formats.map((format) => (
                <li key={format.name} className="flex gap-4 rounded-xl border bg-card p-4">
                  <format.icon className="mt-0.5 size-5 shrink-0 text-brand" />
                  <div>
                    <h3 className="text-sm font-semibold">{format.name}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{format.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-sm font-medium text-brand">Field types</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">All {FIELD_TYPES.length} types</h2>
          <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {GROUPS.map((group) => (
              <div key={group.id}>
                <h3 className="text-sm font-semibold">{group.label}</h3>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {FIELD_TYPES.filter((t) => t.group === group.id).map((t) => (
                    <li key={t.id}>{t.label}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <p className="text-sm font-medium text-brand">FAQ</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Common questions</h2>
        <Accordion type="single" collapsible className="mt-8 rounded-2xl border px-5">
          {faqs.slice(0, 5).map((f, i) => (
            <AccordionItem key={f.q} value={`item-${i}`}>
              <AccordionTrigger className="text-base">{f.q}</AccordionTrigger>
              <AccordionContent className="text-[15px] leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <p className="mt-4 text-sm text-muted-foreground">
          More answers on the{" "}
          <Link href="/faq/" className="font-medium text-foreground underline underline-offset-4 hover:text-brand">
            FAQ page
          </Link>
          .
        </p>
      </section>

      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Need test data now?</h2>
            <p className="mt-1 text-muted-foreground">The generator opens with a users table ready to export.</p>
          </div>
          <Button asChild size="lg">
            <Link href="/generator/">
              Open the generator <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
