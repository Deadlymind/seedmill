"use client";
import Link from "next/link";
import { useMemo, useRef } from "react";
import { Reader, READ_FILES } from "@/components/read/reader";
import { sampleOf } from "@/components/read/samples";
import { useReader } from "@/components/read/use-reader";
import { useCommands, useIntake } from "@/kit";
import { FIRST_GARDEN } from "@/lib/garden";
import { useSay } from "@/lib/hooks";
import { type ReadResult, tablesFrom } from "@/lib/seedmill/read";
import { encodeSchema } from "@/lib/seedmill/schema";

const SAMPLE = { text: sampleOf("sql") };

/** A schema that somebody already has, turned into packets. */
export function Paste({ first }: { first: ReadResult }) {
  const say = useSay();
  const section = useRef<HTMLElement>(null);
  const { source, reading, reads, read } = useReader(SAMPLE, first);
  const intake = useIntake({
    accept: READ_FILES,
    dropText: say("Drop a schema or a sample to read its columns"),
    // Somebody who pastes into the field means the field.
    paste: false,
    onFiles: ([file]) => {
      void file.text().then((text) => read(text, file.name));
      section.current?.scrollIntoView({ block: "start" });
    },
  });
  useCommands([{ id: "open", title: say("Open a schema file"), group: say("File"), keys: "mod+o", run: intake.pick }]);
  const address = useMemo(() => {
    if (!reading || "wrong" in reading) return null;
    const { schema, tables } = reading.read;
    return `/generator/#s=${encodeSchema(schema ?? { version: 1, seed: FIRST_GARDEN.seed, locale: FIRST_GARDEN.locale, tables: tablesFrom(tables) })}`;
  }, [reading]);
  return (
    <section ref={section} className="paste" id="paste" aria-labelledby="paste-title">
      {intake.field}
      <div className="paste-head">
        <h2 id="paste-title">Bring your own tables</h2>
        <p>Paste the schema you have. SeedMill picks a packet for every column, keeps the keys between your tables, and says why it chose what it chose.</p>
      </div>
      <Reader source={source} reading={reading} reads={reads} onText={read} onPick={intake.pick}>
        {address ? (
          <Link className="btn main" href={address}>
            Grow these tables
          </Link>
        ) : null}
      </Reader>
    </section>
  );
}
