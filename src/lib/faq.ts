export const faqs: { q: string; a: string }[] = [
  {
    q: "Is SeedMill really free?",
    a: "Yes. SeedMill is free to use with no account, no row limit behind a paywall, no watermark and no ads. There are no paid tiers.",
  },
  {
    q: "Is my schema or data uploaded anywhere?",
    a: "No. The schema you build and every row that is generated stay in your browser. Generation runs in a background thread on your own device, and files are saved through your browser's normal download mechanism. Once the page has loaded you can disconnect from the internet and keep working.",
  },
  {
    q: "What does the seed do?",
    a: "The seed is the starting point for all randomness. The same schema with the same seed always produces exactly the same rows, on any computer and in any browser, so test data can be recreated instead of stored. Change the seed, or press the dice button, to get a different set. Each column draws its values from the seed, the column name and the row number, so adding, removing or reordering other columns does not change it.",
  },
  {
    q: "How many rows can I generate?",
    a: "Up to 10 million rows per table. Exports are produced in chunks in a Web Worker, with a progress bar and a cancel button, so the page stays responsive. The practical limit is memory and disk space: in Chrome and Edge you can tick \"Save straight to disk\" to write rows into the file as they are made, which is the best choice for very large exports.",
  },
  {
    q: "Is the generated data real?",
    a: "No, and it is built so it cannot be mistaken for real records. Names are drawn from lists of common given and family names, companies and towns are assembled from generic parts, emails use example.com, example.org and example.net, phone numbers come only from ranges that regulators reserve for fiction, and IP addresses come from documentation ranges. Any resemblance to a real person is a coincidence.",
  },
  {
    q: "Can it generate credit card numbers, bank accounts or national ID numbers?",
    a: "No. SeedMill deliberately has no field types for payment card numbers, bank details or government identifiers such as social security or passport numbers. If your tests need a value in that shape, use the documented test numbers that your payment provider or the relevant authority publishes.",
  },
  {
    q: "Which output formats are supported?",
    a: "CSV and TSV (with delimiter, quoting, header, line ending and BOM options), JSON as an array or newline-delimited with nested objects from dotted field names, SQL INSERT statements for PostgreSQL, MySQL and SQLite with an optional CREATE TABLE, XML, and Excel .xlsx with typed cells.",
  },
  {
    q: "How do templates and formulas work?",
    a: "A Template field combines other fields of the same row: {{first_name}}.{{last_name}}@example.com. Filters such as {{name|lower}} or {{title|slug}} change the text. A Formula field computes a value: round(price * quantity, 2), or if(stock > 0, \"in stock\", \"sold out\"). Formulas support arithmetic, comparisons, and functions for rounding, text and conditions. They are parsed by SeedMill itself and never executed as JavaScript.",
  },
  {
    q: "How do I link two tables?",
    a: "Add a second table with \"Add table\", then add a Foreign key field and choose the table and column it refers to. Each row picks a value that really exists in that column of the other table. The \"Skewed\" spread gives a few parent rows many children, which is closer to real data. SQL, Excel and JSON exports can put all tables into one file.",
  },
  {
    q: "Which locales are available?",
    a: "English (United States, United Kingdom, Australia), German (Germany), French (France) and Spanish (Spain). The locale changes names, street address formats, regions, postal code formats, company suffixes and phone number formats. Spain has no phone range reserved for fiction, so Spanish data uses the North American 555-01xx block.",
  },
  {
    q: "How do I save or share a schema?",
    a: "Your current schema is saved automatically in this browser. You can also save named schemas in the browser, download a schema as a small JSON file, or copy a share link. The link holds the whole schema after the # sign, a part of the address that browsers do not send to servers, so the schema goes straight from your link to the other person's browser.",
  },
  {
    q: "Why does the Excel export split a big table over several sheets?",
    a: "An Excel sheet can hold 1,048,576 rows, including the header. When a table is longer, SeedMill continues it on a second sheet rather than cutting it off. For very large data sets CSV is usually the better format.",
  },
  {
    q: "Will two fields in a row match each other?",
    a: "Yes. First name, last name, full name, username and email on one row belong to the same made-up person, and city, region and postal code belong to the same address. If you need a second, different person on the same row, such as a customer and a sales rep, set that field's \"Person\" option to Person B.",
  },
  {
    q: "Is SeedMill a replacement for anonymising production data?",
    a: "No. SeedMill creates data from nothing; it never reads your real data. That makes it safe by construction, but it will not reproduce the exact distributions and edge cases of a production database. Use it for development, demos, load tests and teaching.",
  },
];
