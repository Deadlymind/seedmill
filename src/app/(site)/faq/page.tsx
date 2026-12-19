import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { faqs } from "@/lib/faq";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Answers about SeedMill, the free in-browser mock data generator: privacy, seeds and repeatable data, row limits, output formats, formulas, linked tables and why the data is always synthetic.",
  alternates: { canonical: "/faq/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <p className="text-sm font-medium text-brand">FAQ</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight">Frequently asked questions</h1>
      <p className="mt-4 text-lg text-muted-foreground">Everything you need to know about generating mock data with SeedMill.</p>
      <Accordion type="single" collapsible defaultValue="item-0" className="mt-10 rounded-2xl border px-5">
        {faqs.map((f, i) => (
          <AccordionItem key={f.q} value={`item-${i}`}>
            <AccordionTrigger className="text-base">{f.q}</AccordionTrigger>
            <AccordionContent className="text-[15px] leading-relaxed text-muted-foreground">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <div className="mt-12 flex flex-col items-start gap-3 rounded-2xl border bg-muted/30 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-medium">Still curious?</div>
          <div className="text-sm text-muted-foreground">The fastest way to find out is to open a template and look at the preview.</div>
        </div>
        <Button asChild>
          <Link href="/generator/?template=users-orders">
            Try linked tables <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
