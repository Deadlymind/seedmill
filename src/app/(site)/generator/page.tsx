import type { Metadata } from "next";
import { GeneratorLoader } from "@/components/generator/loader";

export const metadata: Metadata = {
  title: "Mock data generator",
  description:
    "Build a schema from 44 field types, preview it live and export CSV, TSV, JSON, SQL, XML or Excel with up to millions of rows. Seeded, repeatable and generated in your browser.",
  alternates: { canonical: "/generator/" },
};

export default function GeneratorPage() {
  return <GeneratorLoader />;
}
