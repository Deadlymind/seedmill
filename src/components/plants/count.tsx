"use client";

import { formatCount } from "@/lib/format";
import { useLocale } from "@/use-locale";

/** A number in the spelling of the language, on pages too that were built in English. */
export function Count({ of }: { of: number }) {
  useLocale();
  return formatCount(of);
}
