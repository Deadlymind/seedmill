import { Gardens } from "@/components/home/gardens";
import { HomeGarden } from "@/components/home/garden";
import type { FirstHarvest } from "@/components/home/harvest";
import { Paste } from "@/components/home/paste";
import { sampleOf } from "@/components/read/samples";
import { FIRST_GARDEN, schemaOf } from "@/lib/garden";
import { compileSchema } from "@/lib/seedmill/compile";
import { DEFAULT_EXPORT_OPTIONS, estimateSize, FORMATS, renderText } from "@/lib/seedmill/formats";
import { readSchema } from "@/lib/seedmill/read";
import { siteConfig } from "@/lib/site";
import "@/styles/home.css";
import "@/styles/reader.css";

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

/** The first garden in all formats, made while the page is built. */
function firstHarvest(): FirstHarvest {
  const { tables } = compileSchema(schemaOf(FIRST_GARDEN));
  const options = { ...DEFAULT_EXPORT_OPTIONS, json: { ...DEFAULT_EXPORT_OPTIONS.json, pretty: true } };
  return {
    sizes: Object.fromEntries(FORMATS.map(({ id }) => [id, estimateSize(tables, { ...options, format: id }).bytes])) as FirstHarvest["sizes"],
    text: renderText(tables, options, { rowLimit: 14 }),
  };
}

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <HomeGarden first={firstHarvest()} />
      <Paste first={readSchema(sampleOf("sql"))} />
      <Gardens />
    </>
  );
}
