"use client";

import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { formatCount, isolate } from "./format";

/** Toast content lives outside the editor and can outlast a change of language. */
export function Notice({ message, name }: { message: string; name?: string }) {
  useLocale();
  return <span translate="no" className="wrap-anywhere">{t(message, name === undefined ? undefined : { name: isolate(name) })}</span>;
}

export function CopyNotice({ count, format }: { count: number; format: string }) {
  useLocale();
  return <span translate="no">{plural(count, "Copied {number} row as {format}", "Copied {number} rows as {format}", { number: formatCount(count), format })}</span>;
}
