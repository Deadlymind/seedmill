export const siteConfig = {
  name: "SeedMill",
  tagline: "Free mock data generator for developers and testers",
  description:
    "Generate realistic mock data in your browser for free. Build a schema from 44 field types, set a seed for repeatable results, and export up to millions of rows as CSV, JSON, SQL, XML or Excel. Nothing is uploaded.",
  /** Set NEXT_PUBLIC_SITE_URL at build time to your production URL. */
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  keywords: [
    "mock data generator",
    "test data generator",
    "fake data generator",
    "generate csv test data",
    "sql insert generator",
    "json mock data",
    "dummy data for testing",
    "seeded random data",
    "sample data generator",
    "database seed data",
  ],
};

export const navLinks = [
  { href: "/#features", label: "Features" },
  { href: "/#templates", label: "Templates" },
  { href: "/faq/", label: "FAQ" },
  { href: "/privacy/", label: "Privacy" },
];
