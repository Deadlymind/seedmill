"use client";
import { ClipboardCopy, Download, Save } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { plural, t } from "@/i18n";
import { copy, save, toast } from "@/kit";
import { formatCount, isolate } from "@/lib/format";
import { listSaved, makeSaved, writeSaved } from "@/lib/kept";
import { encodeSchema, schemaToJson } from "@/lib/seedmill/schema";
import type { SchemaSpec } from "@/lib/seedmill/types";
import { siteConfig } from "@/lib/site";
import type { SavedSchema } from "@/lib/work";
import { useLocale } from "@/use-locale";
import { closeModal, Modal } from "./modal";

/** Chat apps and some mail programs cut longer links. */
const LONG_LINK = 6000;

/** The link opens in this design, also for somebody who has not chosen one yet. */
const linkTo = (schema: SchemaSpec): string => `${typeof window === "undefined" ? siteConfig.url : window.location.origin}/generator/?look=new#s=${encodeSchema(schema)}`;

const schemaFile = (schema: SchemaSpec): string =>
  `${
    schema.tables
      .map((table) => table.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "_"))
      .filter(Boolean)
      .join("-")
      .slice(0, 80) || "schema"
  }.seedmill.json`;

/** Three ways to keep a schema: in this browser, as a file, or as a link. */
export function ShareDialog({ schema, onClose }: { schema: SchemaSpec; onClose: () => void }) {
  useLocale();
  const id = useId();
  const [saved] = useState<SavedSchema[]>(listSaved);
  const [name, setName] = useState(() => schema.tables.map((table) => table.name).join(" + ").slice(0, 80));
  const link = useMemo(() => linkTo(schema), [schema]);
  const title = name.trim() || t("Untitled schema");
  const existing = saved.find((one) => one.name.toLowerCase() === title.toLowerCase());

  return (
    <Modal title="Save or share" onClose={onClose} className="share">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const entry = { ...makeSaved(title, schema), ...(existing ? { id: existing.id } : {}) };
          const now = listSaved();
          const before = now.find((one) => one.id === entry.id);
          if (!writeSaved([entry, ...now.filter((one) => one.id !== entry.id)])) {
            toast.error("This browser would not store the schema. Download it as a file instead.");
            return;
          }
          closeModal(event.currentTarget);
          if (!before) {
            toast.success(t("Saved “{name}” in this browser", { name: isolate(title) }));
            return;
          }
          // The older one is not gone yet.
          const back = () => void writeSaved(listSaved().map((one) => (one.id === before.id ? before : one)));
          toast.success(t("Updated “{name}”", { name: isolate(title) }), { duration: 12_000, action: { label: t("Undo"), onClick: back } });
        }}
      >
        <h3>In this browser</h3>
        <div className="share-line">
          <div className="stack">
            <label className="label" htmlFor={`${id}-name`}>
              Save the current schema as
            </label>
            <input id={`${id}-name`} className="field" dir="auto" value={name} maxLength={80} autoComplete="off" onChange={(event) => setName(event.currentTarget.value)} />
          </div>
          <button type="submit" className="btn">
            <Save size={18} aria-hidden="true" />
            Save
          </button>
        </div>
        <p className="hint" role="status" translate="no">
          {existing ? t("There is a schema with this name already. Saving puts this one in its place.") : t("You will find it under Open, on this device.")}
        </p>
      </form>
      <section>
        <h3>As a file</h3>
        <div className="share-line">
          <p>A small JSON file with the tables, fields, seed and locale.</p>
          <button type="button" data-once="" className="btn" onClick={() => save(new Blob([schemaToJson(schema)], { type: "application/json" }), schemaFile(schema))}>
            <Download size={18} aria-hidden="true" />
            Download JSON
          </button>
        </div>
      </section>
      <section>
        <h3>As a link</h3>
        <div className="share-line">
          <div className="stack">
            <label className="label" htmlFor={`${id}-link`}>
              Link to this schema
            </label>
            <input id={`${id}-link`} className="field code" readOnly dir="ltr" translate="no" value={link} onFocus={(event) => event.currentTarget.select()} />
          </div>
          <button type="button" className="btn" onClick={() => void copy(link, t("Link copied"))}>
            <ClipboardCopy size={18} aria-hidden="true" />
            Copy
          </button>
        </div>
        <p className="hint">The link stores the schema and seed after the # sign. Browsers never send that part to a server. Anyone with the link can read the schema and generate the same rows on their device.</p>
        {link.length > LONG_LINK ? (
          <p className="hint" translate="no">
            {plural(link.length, "The link has {number} character. Some chat and mail apps cut links that long, so the file is safer.", "The link has {number} characters. Some chat and mail apps cut links that long, so the file is safer.", { number: formatCount(link.length) })}
          </p>
        ) : null}
      </section>
    </Modal>
  );
}
