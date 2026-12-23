"use client";
import { FileUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { Plots } from "@/components/plants/plots";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { isolate } from "@/lib/format";
import { listSaved, writeSaved } from "@/lib/kept";
import { normalizeSchema } from "@/lib/seedmill/schema";
import { BEDS, GARDENS, type SchemaTemplate } from "@/lib/seedmill/templates";
import type { SchemaSpec } from "@/lib/seedmill/types";
import type { SavedSchema } from "@/lib/work";
import { useLocale } from "@/use-locale";
import { closeModal, Modal } from "./modal";

type Props = {
  onTemplate: (template: SchemaTemplate) => void;
  onSaved: (schema: SchemaSpec, name: string) => void;
  onPick: () => void;
  onClose: () => void;
};

/** Everything that can be opened: saved schemas, a file, and the ready gardens. */
export function OpenDialog({ onTemplate, onSaved, onPick, onClose }: Props) {
  const lang = useLocale();
  const [saved, setSaved] = useState<SavedSchema[]>(listSaved);

  const remove = (item: SavedSchema) => {
    const before = saved;
    const rest = saved.filter((one) => one.id !== item.id);
    if (!writeSaved(rest)) {
      toast.error("This browser does not let SeedMill change what is saved.");
      return;
    }
    setSaved(rest);
    toast(t("Deleted {name}", { name: isolate(item.name) }), {
      duration: 12_000,
      action: {
        label: t("Undo"),
        onClick: () => {
          // Something may have been saved since. It stays, and this one goes back between the others.
          const now = listSaved();
          const back = [...now, item].sort((a, b) => before.findIndex((one) => one.id === a.id) - before.findIndex((one) => one.id === b.id));
          if (!now.some((one) => one.id === item.id) && writeSaved(back)) setSaved(back);
        },
      },
    });
  };

  return (
    <Modal title="Open a garden" about="What you open takes the place of the tables you have now. One step of undo brings them back." onClose={onClose} className="open">
      <section>
        <div className="open-head">
          <h3>Your schemas</h3>
          <button
            type="button"
            className="btn small"
            onClick={(event) => {
              closeModal(event.currentTarget);
              onPick();
            }}
          >
            <FileUp size={18} aria-hidden="true" />
            Open a file
          </button>
        </div>
        {saved.length ? (
          <ul className="open-saved">
            {saved.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="open-one"
                  onClick={(event) => {
                    try {
                      const schema = normalizeSchema(item.schema);
                      closeModal(event.currentTarget);
                      onSaved(schema, item.name);
                    } catch {
                      toast.error("This saved schema is damaged and could not be opened.");
                    }
                  }}
                >
                  <strong data-user-content="" dir="auto">
                    {item.name}
                  </strong>
                  <small translate="no">{t("Saved {date}", { date: new Date(item.savedAt).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) })}</small>
                </button>
                <button type="button" data-once="" className="icon-button" aria-label={t("Delete saved schema {name}", { name: isolate(item.name) })} title="Delete" onClick={() => remove(item)}>
                  <Trash2 size={19} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">Nothing saved yet. Saved schemas stay in this browser&apos;s local storage and are never uploaded.</p>
        )}
      </section>
      <section>
        <h3>Ready gardens</h3>
        <ul className="open-gardens">
          {GARDENS.map((garden) => (
            <li key={garden.id}>
              <button
                type="button"
                onClick={(event) => {
                  closeModal(event.currentTarget);
                  onTemplate(garden);
                }}
              >
                <strong>{garden.name}</strong>
                <span>{garden.description}</span>
                <Plots garden={garden} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Single beds</h3>
        <ul className="open-beds">
          {BEDS.map((bed) => (
            <li key={bed.id}>
              <button
                type="button"
                className="open-one"
                onClick={(event) => {
                  closeModal(event.currentTarget);
                  onTemplate(bed);
                }}
              >
                <strong>{bed.name}</strong>
                <span>{bed.description}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Modal>
  );
}
