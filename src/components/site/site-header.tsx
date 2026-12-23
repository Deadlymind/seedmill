"use client";
import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LanguageMenu } from "@/app/language";
import { DesignSwitch } from "@/design/DesignSwitch";
import { LoadoutButton } from "@/kit";
import { pages } from "@/lib/site";
import { closeFlyout, Flyout } from "./flyout";
import { ThemeButton } from "./theme-button";

/** The head of every page. On a phone the pages fold into a menu. */
export function SiteHeader() {
  const here = usePathname();
  return (
    <header className="site-head">
      <Link href="/" className="brand" aria-current={here === "/" ? "page" : undefined} translate="no">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small drawing that is its own best size */}
        <img src="/kit/icons/seedmill.svg" alt="" width={34} height={34} />
        <span>SeedMill</span>
      </Link>
      <nav className="site-pages" aria-label="Main">
        {pages.map(({ href, title }) => (
          <Link key={href} href={href} aria-current={here === href ? "page" : undefined}>
            {title}
          </Link>
        ))}
      </nav>
      <div className="site-tools">
        <DesignSwitch here="new" />
        <LanguageMenu />
        <ThemeButton />
        <Flyout className="icon-button pages-button" label="Menu" title="Menu" button={<Menu size={22} aria-hidden="true" />}>
          <nav aria-label="Main">
            {pages.map(({ href, title }) => (
              <Link key={href} href={href} className="choice" aria-current={here === href ? "page" : undefined} onClick={(event) => closeFlyout(event.currentTarget)}>
                {title}
              </Link>
            ))}
          </nav>
          <DesignSwitch here="new" row className="choice" />
        </Flyout>
        <LoadoutButton />
      </div>
    </header>
  );
}

export function SkipLink() {
  return (
    <a className="skip" href="#main">
      Skip to the content
    </a>
  );
}
