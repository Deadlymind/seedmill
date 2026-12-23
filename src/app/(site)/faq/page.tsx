import type { Metadata } from "next";
import Link from "next/link";
import { Answers } from "@/components/site/answers";
import { faqs } from "@/lib/faq";
import "@/styles/reading.css";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers about SeedMill, the free in-browser mock data generator: privacy, seeds and repeatable data, row limits, output formats, formulas, linked tables and why the data is always synthetic.",
  alternates: { canonical: "/faq/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

export default function FaqPage() {
  return (
    <div className="reading">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1>Frequently asked questions</h1>
      <Answers />
      <p className="reading-end">
        <span>The fastest answer is a garden that grows. This one has four tables, and every key finds its row.</span>
        <Link href="/generator/?template=shop" className="btn main">
          Open the shop
        </Link>
      </p>
    </div>
  );
}
