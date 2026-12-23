"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCommands, useDraft, useHistory } from "@/kit";
import { CsvMeter } from "@/lib/csv-meter";
import { FIRST_GARDEN, type Garden, MOST_ROWS, readGarden, sameGarden, schemaOf } from "@/lib/garden";
import { useSay } from "@/lib/hooks";
import { homeDraft } from "@/lib/kept";
import { CHECKED_ROWS, gardenChecksum } from "@/lib/seedmill/checksum";
import { compileSchema } from "@/lib/seedmill/compile";
import { randomSeed } from "@/lib/seedmill/rng";
import { encodeSchema } from "@/lib/seedmill/schema";
import { Bed } from "./bed";
import { type FirstHarvest, Harvest } from "./harvest";
import { Rack } from "./rack";
import { Roots } from "./roots";
import { SeedLabel } from "./seed-label";
import { Wheel } from "./wheel";

/** The size as CSV. It is counted from the real rows, a few milliseconds at a time. */
function useSize(meter: CsvMeter, rows: number): number | null {
  const [size, setSize] = useState<{ meter: CsvMeter; rows: number; bytes: number } | null>(null);
  // The first thousand rows are counted at once, so that the page shows a size from the start.
  const now = useMemo(() => (rows <= CHECKED_ROWS ? meter.bytes(rows) : null), [meter, rows]);
  useEffect(() => {
    if (now !== null) return;
    let frame = 0;
    const count = () => {
      const bytes = meter.bytes(rows, performance.now() + 6);
      if (bytes === null) frame = requestAnimationFrame(count);
      else setSize({ meter, rows, bytes });
    };
    frame = requestAnimationFrame(count);
    return () => cancelAnimationFrame(frame);
  }, [meter, rows, now]);
  if (now !== null) return now;
  // While it still counts, the last size of the same garden stays.
  return size?.meter === meter ? size.bytes : null;
}

/** Leads to the generator. It is as wide as the longer of its two names, so nothing moves when the first packet is sown. */
function WayIn({ address, touched }: { address: string; touched: boolean }) {
  return (
    <Link className="btn main" href={address}>
      <span className="either">
        <span data-off={touched ? "" : undefined}>Open the generator</span>
        <span data-off={touched ? undefined : ""}>Open this garden</span>
      </span>
    </Link>
  );
}

/** The page's product at work: a rack of packets, a bed that grows real rows, and what comes out of it. */
export function HomeGarden({ first }: { first: FirstHarvest }) {
  const say = useSay();
  const { value: garden, set, amend, undo, redo, canUndo, canRedo } = useHistory<Garden>(FIRST_GARDEN);
  const { seed, rows, locale, sown } = garden;
  const touched = !sameGarden(garden, FIRST_GARDEN);
  useDraft<Garden>(homeDraft, touched ? garden : null, (kept) => {
    const known = readGarden(kept);
    if (known) amend(known);
  });

  const bed = useRef<HTMLElement>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [young, setYoung] = useState(false);
  const [gap, setGap] = useState<number | null>(null);

  const sow = useCallback(
    (type: string, place?: number) => {
      setFresh(type);
      set((now) => {
        const others = now.sown.filter((one) => one !== type);
        const was = now.sown.indexOf(type);
        const at = place === undefined ? others.length : place - (was >= 0 && was < place ? 1 : 0);
        return { ...now, sown: [...others.slice(0, at), type, ...others.slice(at)] };
      });
    },
    [set],
  );
  const pull = useCallback(
    (type: string) => {
      setFresh(null);
      set((now) => ({ ...now, sown: now.sown.filter((one) => one !== type) }));
    },
    [set],
  );
  const reseed = useCallback(
    (next: string, typed = false) => {
      setFresh("all");
      set((now) => ({ ...now, seed: next }), typed ? "seed" : undefined);
    },
    [set],
  );
  const mill = useCallback(
    (next: number) => {
      setFresh(null);
      setYoung(true);
      set((now) => (now.rows === next ? now : { ...now, rows: next }), "rows");
    },
    [set],
  );

  useCommands([
    { id: "undo", title: say("Undo"), group: say("Edit"), keys: "mod+z", run: undo, when: canUndo },
    { id: "redo", title: say("Redo"), group: say("Edit"), keys: ["mod+shift+z", "mod+y"], run: redo, when: canRedo },
    { id: "seed", title: say("New seed"), group: say("Edit"), run: () => reseed(randomSeed()) },
  ]);

  // A row is the same in a small garden and in a large one, so the table is only built when its seeds change.
  const table = useMemo(() => compileSchema(schemaOf({ seed, locale, sown, rows: MOST_ROWS })).tables[0], [seed, locale, sown]);
  const meter = useMemo(() => new CsvMeter(table), [table]);
  const bytes = useSize(meter, rows);
  const checked = Math.min(rows, CHECKED_ROWS);
  const sum = useMemo(() => gardenChecksum([table], checked), [table, checked]);
  const schema = useMemo(() => schemaOf({ seed, locale, sown, rows }), [seed, locale, sown, rows]);
  const address = touched ? `/generator/#s=${encodeSchema(schema)}` : "/generator/";

  return (
    <>
      <div className="hero">
        <h1>Realistic test data, grown from a seed</h1>
        <div className="hero-side">
          <p>Sow a packet for each column. Names, mail addresses, dates and prices grow row by row in this browser tab, and the same seed always grows the same rows.</p>
          <p className="row">
            <WayIn address={address} touched={touched} />
            <a className="btn" href="#paste">
              Paste a schema
            </a>
          </p>
        </div>
      </div>
      <Rack garden={garden} bed={bed} onSow={sow} onPull={pull} onHover={setGap} />
      <section ref={bed} className="bed" aria-label="Your garden">
        <SeedLabel seed={seed} sum={sum} onSeed={reseed} />
        <Bed garden={garden} table={table} young={young} fresh={fresh} gap={gap} onPull={pull} />
        <Wheel rows={rows} bytes={sown.length ? bytes : 0} onRows={mill} />
        <p className="bed-foot">
          <WayIn address={address} touched={touched} />
        </p>
      </section>
      <Roots seed={seed} locale={locale} rows={rows} onLocale={(next) => set((now) => ({ ...now, locale: next }))} />
      <Harvest schema={schema} first={first} touched={touched} />
    </>
  );
}
