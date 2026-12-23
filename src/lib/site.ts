export const siteConfig = {
  name: "SeedMill",
  tagline: "Free mock data generator for developers and testers",
  description:
    "Generate realistic mock data in your browser for free. Paste a schema or pick from 45 field types, link tables with keys that hold, set a seed for repeatable results, and export up to millions of rows as CSV, JSON, SQL, Excel, XML, TypeScript, Prisma or Parquet. Nothing is uploaded.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  source: "https://github.com/Deadlymind/seedmill",
  loadout: "https://deadlymind.com/loadout",
  keywords: [
    "mock data generator",
    "test data generator",
    "fake data generator",
    "generate csv test data",
    "sql insert generator",
    "generate data from create table",
    "json mock data",
    "prisma seed generator",
    "parquet test data",
    "dirty data generator",
    "dummy data for testing",
    "seeded random data",
    "sample data generator",
    "database seed data",
  ],
};

/** The pages, in the order of the header. The command palette offers them too. */
export const pages: readonly { href: string; title: string }[] = [
  { href: "/generator/", title: "Generator" },
  { href: "/#templates", title: "Ready gardens" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
];
