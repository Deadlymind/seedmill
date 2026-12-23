import Link from "next/link";
import { Plant } from "@/components/plants/plant";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader, SkipLink } from "@/components/site/site-header";

export const metadata = {
  title: { absolute: "Page not found · SeedMill" },
  robots: { index: false },
};

export default function NotFound() {
  return (
    <>
      <SkipLink />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="missing">
        <div className="missing-bed" aria-hidden="true">
          {["integer", "decimal", "formula"].map((type) => (
            <Plant key={type} type={type} />
          ))}
          <span />
        </div>
        <div className="missing-words">
          <h1>This page could not be found</h1>
          <p>The link may be broken, or the page may have moved.</p>
          <p className="row">
            <Link href="/generator/" className="btn main">
              Open the generator
            </Link>
            <Link href="/" className="btn">
              Home
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
