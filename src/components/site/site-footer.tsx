import Link from "next/link";
import { pages, siteConfig } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="site-foot">
      <p>
        <strong>Your schemas and data stay on your device.</strong>
        <span>Every row grows in this browser tab. Nothing is uploaded.</span>
      </p>
      <nav aria-label="Footer">
        {pages.map(({ href, title }) => (
          <Link key={href} href={href}>
            {title}
          </Link>
        ))}
        <a href={siteConfig.source}>Source on GitHub</a>
        <a href={siteConfig.loadout} translate="no">
          Loadout
        </a>
      </nav>
    </footer>
  );
}
