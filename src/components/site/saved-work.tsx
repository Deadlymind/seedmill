"use client";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { isolate } from "@/lib/format";
import { clearWork, type Kept, keptWork, NOTHING_KEPT } from "@/lib/kept";
import { useLocale } from "@/use-locale";

/** Says what this browser keeps, and deletes it on request. */
export function SavedWork() {
  useLocale();
  const [kept, setKept] = useState<Kept | null>(null);

  useEffect(() => {
    let active = true;
    keptWork()
      .catch(() => NOTHING_KEPT)
      .then((state) => {
        if (active) setKept(state);
      });
    return () => {
      active = false;
    };
  }, []);

  const clear = async () => {
    try {
      const restore = await clearWork();
      setKept(NOTHING_KEPT);
      const undo = async () => {
        await restore();
        setKept(await keptWork());
      };
      toast.success(t("Deleted the saved work"), { action: { label: t("Undo"), onClick: () => void undo() } });
    } catch {
      toast.error(t("This browser did not let the page delete it. Clear the site data in your browser settings."));
    }
  };

  const namesOf = (tables: string[]) => isolate(tables.filter(Boolean).join(", ") || "…");
  const parts = kept
    ? [
        kept.work ? t("The schema in the generator: {tables}", { tables: namesOf(kept.work) }) : "",
        kept.other ? t("Another version of it, from a second tab") : "",
        ...kept.saved.map((name) => t("The saved schema {name}", { name: isolate(name) })),
        kept.home ? t("The garden on the home page") : "",
        kept.classicWork ? t("Open in the classic design: {tables}", { tables: namesOf(kept.classicWork) }) : "",
        ...kept.classicSaved.map((name) => t("Saved in the classic design: {name}", { name: isolate(name) })),
      ].filter(Boolean)
    : [];
  return (
    <section className="answers kept" aria-labelledby="kept-title">
      <h2 id="kept-title">Saved in this browser</h2>
      <div>
        {kept === null ? (
          <p className="quiet">Looking…</p>
        ) : parts.length ? (
          <ul data-user-content="">
            {parts.map((part, index) => (
              <li key={index}>{part}</li>
            ))}
          </ul>
        ) : (
          <p className="quiet">There is no work in this browser.</p>
        )}
        <button type="button" className="btn" disabled={!parts.length} onClick={() => void clear()}>
          Delete the saved work
        </button>
        <p className="hint">This deletes what both designs of SeedMill keep in this browser.</p>
      </div>
    </section>
  );
}
