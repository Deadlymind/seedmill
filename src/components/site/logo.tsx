import Link from "next/link";
import { cn } from "@/lib/utils";

/** A seed on the left, the rows it grows into on the right. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7 shrink-0", className)}>
      <rect width="32" height="32" rx="8" className="fill-brand" />
      <path d="M11.5 5.5c3.9 2.9 5.8 6.4 5.8 10.5s-1.9 7.6-5.8 10.5c-3.900-2.900-5.800-6.400-5.800-10.500s1.900-7.600 5.800-10.500z" className="fill-brand-foreground" />
      <path d="M11.500 10.500v11" className="stroke-brand" strokeWidth="1.600" strokeLinecap="round" />
      <rect x="20" y="9" width="7" height="3.200" rx="1.600" className="fill-brand-foreground" />
      <rect x="20" y="14.400" width="7" height="3.200" rx="1.600" className="fill-brand-foreground" opacity=".8" />
      <rect x="20" y="19.800" width="7" height="3.200" rx="1.600" className="fill-brand-foreground" opacity=".6" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link translate="no" href="/" className={cn("flex items-center gap-2 font-heading text-[17px] font-bold tracking-tight", className)}>
      <LogoMark />
      <span>
        Seed<span className="text-brand">Mill</span>
      </span>
    </Link>
  );
}
