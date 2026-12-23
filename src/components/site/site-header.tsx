import { LanguageMenu } from "../../app/language";
import Link from "next/link";
import { ArrowRight, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { navLinks } from "@/lib/site";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
      {/* Russian and Ukrainian fill the row once the design button is in it, so there its gaps are narrower. */}
      <div className="mx-auto flex min-h-14 max-w-6xl items-center gap-6 px-4 sm:px-6 lg:[&:is(:lang(ru),:lang(uk))]:gap-3">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {navLinks.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:[&:is(:lang(ru),:lang(uk))]:px-2"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-1.5">
          <LanguageMenu />
          <ThemeToggle />
          <Button asChild size="lg" className="hidden sm:inline-flex">
            <Link href="/generator/">
              Open the generator <ArrowRight />
            </Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label="Mobile">
                {navLinks.map((l) => (
                  <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm hover:bg-muted">
                    {l.label}
                  </Link>
                ))}
                <Button asChild className="mt-3 h-auto min-h-9 whitespace-normal">
                  <Link href="/generator/">
                    Open the generator <ArrowRight />
                  </Link>
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
