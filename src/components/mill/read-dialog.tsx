"use client";
import { Reader } from "@/components/read/reader";
import type { Source } from "@/components/read/use-reader";
import { useReader } from "@/components/read/use-reader";
import { tablesFrom } from "@/lib/seedmill/read";
import type { SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { MAX_TABLES } from "@/lib/seedmill/compile";
import { useLocale } from "@/use-locale";
import { closeModal, Modal } from "./modal";

type Props = {
  /** What was dropped or pasted. */
  first: Source;
  /** How many tables there are already, and whether they are somebody's own. */
  tables: number;
  untouched: boolean;
  onPick: () => void;
  onGrow: (tables: TableSpec[], schema: SchemaSpec | undefined) => void;
  onAdd: (tables: TableSpec[]) => void;
  onClose: () => void;
};

/** Reads a schema or a sample, shows which packets fit it, and puts them into the garden. */
export function ReadDialog({ first, tables, untouched, onPick, onGrow, onAdd, onClose }: Props) {
  useLocale();
  const { source, reading, reads, read } = useReader(first, null);
  const found = reading && "read" in reading ? reading.read : null;
  const grown = (): TableSpec[] => (found?.schema ? found.schema.tables : found ? tablesFrom(found.tables) : []);
  const count = found ? (found.schema?.tables.length ?? found.tables.length) : 0;
  const room = MAX_TABLES - tables;
  return (
    <Modal title="Read a schema" about="Paste the schema you have, or a few rows. SeedMill picks a packet for every column, keeps the keys between your tables, and says why it chose what it chose." onClose={onClose} className="read">
      <Reader source={source} reading={reading} reads={reads} onText={read} onPick={onPick}>
        {count ? (
          <div className="read-do">
            <button
              type="button"
              className="btn main"
              disabled={reads}
              onClick={(event) => {
                closeModal(event.currentTarget);
                onGrow(grown(), found?.schema);
              }}
            >
              Grow these tables
            </button>
            {untouched ? null : (
              <button
                type="button"
                className="btn"
                disabled={reads || count > room}
                title={count > room ? "A schema can have at most 12 tables." : undefined}
                onClick={(event) => {
                  closeModal(event.currentTarget);
                  onAdd(grown());
                }}
              >
                Add them to my tables
              </button>
            )}
          </div>
        ) : null}
      </Reader>
    </Modal>
  );
}
