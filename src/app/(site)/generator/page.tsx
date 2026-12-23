import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mock data generator",
  description:
    "Build a schema from 45 field types or paste the one you have, preview it live and export CSV, JSON, SQL, Excel, XML, TypeScript, Prisma or Parquet with up to millions of rows. Seeded, repeatable and generated in your browser.",
  alternates: { canonical: "/generator/" },
};

export default function GeneratorPage() {
  return (
    <div className="reading">
      <h1>Mock data generator</h1>
    </div>
  );
}
