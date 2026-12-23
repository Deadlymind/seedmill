"use client";
import { useCallback, useEffect, useState } from "react";
import type { ReadResult } from "@/lib/seedmill/read";

export interface Source {
  text: string;
  /** The name of the file it came from. */
  file?: string;
}
export type Reading = { read: ReadResult } | { wrong: string } | null;

/** Reads a schema while somebody types it. The reader itself only comes along when it is needed. */
export function useReader(first: Source, firstRead: ReadResult | null) {
  const [source, setSource] = useState<Source>(first);
  // Text that nobody has read yet is read at once.
  const [done, setDone] = useState<{ of: Source; reading: Reading }>(firstRead || !first.text.trim() ? { of: first, reading: firstRead && { read: firstRead } } : { of: { text: "" }, reading: null });
  useEffect(() => {
    if (done.of === source) return;
    let active = true;
    const wait = setTimeout(async () => {
      let reading: Reading = null;
      if (source.text.trim()) {
        const { ReadError, readSchema } = await import("@/lib/seedmill/read");
        const name = source.file?.replace(/\.[^.]+$/, "");
        try {
          reading = { read: readSchema(source.text, name || undefined) };
        } catch (error) {
          reading = { wrong: error instanceof ReadError ? error.message : "This text could not be read." };
        }
      }
      if (active) setDone({ of: source, reading });
    }, 160);
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [source, done]);
  const read = useCallback((text: string, file?: string) => setSource({ text, file }), []);
  return { source, reading: done.reading, reads: done.of !== source, read };
}
