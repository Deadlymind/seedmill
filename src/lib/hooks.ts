"use client";
import { type RefObject, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";

const never = () => () => undefined;

/** False on the server and while the page wakes up, true from then on. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}

/** Whether a media query matches. False on the server. */
export function useMedia(query: string): boolean {
  const listen = useCallback(
    (changed: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(
    listen,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Turns true when something has gone on for a while. What is over sooner needs no news. */
export function useLasting(on: boolean, ms = 160): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!on) return;
    const wait = setTimeout(() => setLong(true), ms);
    return () => {
      clearTimeout(wait);
      setLong(false);
    };
  }, [on, ms]);
  return on && long;
}

export const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Turns true when the element comes near the window. */
export function useSeen(ref: RefObject<Element | null>, margin = "400px"): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || seen) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { rootMargin: margin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, seen, margin]);
  return seen;
}

/** Translates, and is another function after the language has changed, so that memos and effects notice. */
export function useSay(): (text: string, values?: Record<string, string | number>) => string {
  const lang = useLocale();
  // The language is not used in here: t() reads it. It makes the function a new one.
  return useCallback((text, values) => (lang ? t(text, values) : text), [lang]);
}
