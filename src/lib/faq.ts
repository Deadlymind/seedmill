export interface Answer {
  q: string;
  a: string;
}

/** Questions and answers, in groups. The search and the data for search engines use the same list. */
export const faqGroups: readonly { title: string; answers: readonly Answer[] }[] = [
  {
    title: "The data",
    answers: [
      {
        q: "Is the generated data real?",
        a: "No, and it is built so it cannot be mistaken for real records. Names are drawn from lists of common given and family names, companies and towns are assembled from generic parts, emails use example.com, example.org and example.net, phone numbers come only from ranges that regulators reserve for fiction, and IP addresses come from documentation ranges. Any resemblance to a real person is a coincidence."
      },
      {
        q: "What does the seed do?",
        a: "The seed is the starting point for all randomness. The same schema with the same seed always produces exactly the same rows, on any computer and in any browser, so test data can be recreated instead of stored. Change the seed, or press the dice button, to get a different set. Each column draws its values from the seed, the place of its table, its own name and the number of the row. So other columns can come and go without changing it."
      },
      {
        q: "Will two fields in a row match each other?",
        a: "Yes. First name, last name, full name, username and email on one row belong to the same made-up person, and city, region and postal code belong to the same address. If you need a second, different person on the same row, such as a customer and a sales rep, set that field's \"Person\" option to Person B."
      },
      {
        q: "Which locales are available?",
        a: "English (United States, United Kingdom, Australia), German (Germany), French (France) and Spanish (Spain). The locale changes names, street address formats, regions, postal code formats, company suffixes and phone number formats. Spain has no phone range reserved for fiction, so Spanish data uses the North American 555-01xx block."
      },
      {
        q: "Can it generate credit card numbers, bank accounts or national ID numbers?",
        a: "No. SeedMill deliberately has no field types for payment card numbers, bank details or government identifiers such as social security or passport numbers. If your tests need a value in that shape, use the documented test numbers that your payment provider or the relevant authority publishes."
      },
      {
        q: "Is SeedMill a replacement for anonymising production data?",
        a: "No. SeedMill creates data from nothing. Even when you paste a sample, it only takes the kind of each column from it, with ranges and the few values that repeat, never whole rows. So it will not reproduce the exact distributions and edge cases of a production database. Use it for development, demos, load tests and teaching."
      }
    ]
  },
  {
    title: "Your schema",
    answers: [
      {
        q: "Can SeedMill read a schema I already have?",
        a: "Yes. Paste a CREATE TABLE script, a Prisma model, a TypeScript type, a JSON Schema, or a few rows of CSV or JSON, or drop the file onto the page. SeedMill proposes a field for every column from its type, its rules, its name and its values, and says for each one why. It tries the choice out against the lengths, limits and patterns in the definition and names the columns that cannot follow them. Keys between tables become foreign keys. You can change every choice afterwards."
      },
      {
        q: "How do I link two tables?",
        a: "Add a second table with \"Add table\", then add a Foreign key field and choose the table and column it refers to. Each row picks a value that really exists in that column of the other table. The spread decides how many children a parent gets: about the same for all, a few parents with many, neighbours side by side, or one each. A Linked value field copies another column of the same parent, such as the price of the product an order line points to. The Relations view draws the tables and counts whether every key finds its row. All tables can leave in one file, or in a ZIP with a file for each."
      },
      {
        q: "How do templates and formulas work?",
        a: "A Template field combines other fields of the same row: {{first_name}}.{{last_name}}@example.com. Filters such as {{name|lower}} or {{title|slug}} change the text. A Formula field computes a value: round(price * quantity, 2), or if(stock > 0, \"in stock\", \"sold out\"). Formulas support arithmetic, comparisons, and functions for rounding, text and conditions. They are parsed by SeedMill itself and never executed as JavaScript."
      },
      {
        q: "What are weeds?",
        a: "Errors that are planted on purpose, so that you can test how your code copes with dirty data: missing values, repeated rows, spelling mistakes, numbers and dates outside their range, and foreign keys that lead to no row. You choose how much of each, in percent. The same seed always plants the same weeds, and you can download a list of every one with its row, its column and the value that stood there before."
      },
      {
        q: "How do I save or share a schema?",
        a: "Your current schema is saved automatically in this browser. You can also save named schemas in the browser, download a schema as a small JSON file, or copy a share link. The link holds the whole schema after the # sign, a part of the address that browsers do not send to servers, so the schema goes straight from your link to the other person's browser."
      }
    ]
  },
  {
    title: "Files",
    answers: [
      {
        q: "Which output formats are supported?",
        a: "CSV and TSV (with delimiter, quoting, header, line ending and BOM options), JSON as an array or newline-delimited with nested objects from dotted field names, SQL for PostgreSQL, MySQL and SQLite with CREATE TABLE, keys and INSERT statements, Excel .xlsx with typed cells, XML, TypeScript with an interface and a typed array, a Prisma seed script with its models, and Parquet with typed columns."
      },
      {
        q: "How many rows can I generate?",
        a: "Up to 10 million rows per table. Exports are produced in chunks in a Web Worker, with a progress bar and a cancel button, so the page stays responsive. The practical limit is memory and disk space: in Chrome and Edge you can tick \"Save straight to disk\" to write rows into the file as they are made, which is the best choice for very large exports."
      },
      {
        q: "Why does the Excel export split a big table over several sheets?",
        a: "An Excel sheet can hold 1,048,576 rows, including the header. When a table is longer, SeedMill continues it on a second sheet rather than cutting it off. For very large data sets CSV is usually the better format."
      }
    ]
  },
  {
    title: "About SeedMill",
    answers: [
      {
        q: "Is SeedMill really free?",
        a: "Yes. SeedMill is free to use with no account, no row limit behind a paywall, no watermark and no ads. There are no paid tiers."
      },
      {
        q: "Is my schema or data uploaded anywhere?",
        a: "No. The schema you build and every row that is generated stay in your browser. Generation runs in a background thread on your own device, and files are saved through your browser's normal download mechanism. Once the page has loaded you can disconnect from the internet and keep working."
      }
    ]
  }
];

export const faqs: readonly Answer[] = faqGroups.flatMap((group) => group.answers);

/** Where an answer stands on the page: "What does the seed do?" is at #what-does-the-seed-do. */
export const anchorOf = (question: string): string =>
  question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
