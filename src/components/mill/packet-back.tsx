"use client";
import { ArrowLeft, ArrowRight, CircleAlert, CopyPlus, Info, Shapes, Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { Plant } from "@/components/plants/plant";
import { PLANTS } from "@/components/plants/shapes";
import { t } from "@/i18n";
import { diagnostic } from "@/lib/diagnostic";
import { faultOf } from "@/lib/faults";
import { isolate } from "@/lib/format";
import { type CompiledTable, MAX_FIELDS } from "@/lib/seedmill/compile";
import { changeField, patchOptions } from "@/lib/seedmill/edit";
import { getFieldType } from "@/lib/seedmill/fields";
import { renameField } from "@/lib/seedmill/schema";
import type { FieldSpec, SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";
import { Act } from "./act";
import { Amount } from "./number-field";
import { OptionFields } from "./option-field";
import { Spread } from "./spread";

type Props = {
  schema: SchemaSpec;
  table: TableSpec;
  field: FieldSpec;
  grown: CompiledTable;
  set: (next: SchemaSpec, label?: string) => void;
  onType: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (to: number) => void;
  /** The field was just added: its name can be typed at once. */
  fresh?: boolean;
};

/** The back of a packet: what the column is called, how its values grow, and what came of it. */
export function PacketBack({ schema, table, field, grown, set, onType, onDuplicate, onDelete, onMove, fresh }: Props) {
  useLocale();
  const id = useId();
  const type = getFieldType(field.type);
  const at = table.fields.findIndex((one) => one.id === field.id);
  const errors = grown.errors.filter((one) => one.fieldId === field.id);
  const notes = grown.notes.filter((one) => one.fieldId === field.id);
  const fault = errors.length ? faultOf(field.type, errors[0].message) : null;
  const name = isolate(field.name.trim() || t("field {index}", { index: at + 1 }));

  // While a name is typed it passes through others. Whatever refers to the field follows from the name it had before,
  // not from every name on the way.
  const typing = useRef<{ base: SchemaSpec; made: SchemaSpec } | null>(null);
  const rename = (next: string) => {
    const base = typing.current?.made === schema ? typing.current.base : schema;
    const made = renameField(base, table.id, field.id, next);
    typing.current = { base, made };
    set(made, `name ${field.id}`);
  };

  const written = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (fresh) written.current?.select();
  }, [fresh]);

  return (
    <section className="back" aria-label={t("Settings for {name}", { name })}>
      <header className="back-head" data-ground={PLANTS[field.type]?.ground ?? "mint"}>
        <Plant type={field.type} />
        <div>
          <h2>{type ? type.label : <span data-user-content="">{field.type}</span>}</h2>
          <button type="button" className="btn small" onClick={onType}>
            <Shapes size={17} aria-hidden="true" />
            Change type
          </button>
        </div>
      </header>
      <div className="back-body">
        {errors.length || notes.length ? (
          <div role="status" id={`${id}-news`}>
            {errors.map((error) => (
              <p key={error.message} className="problem">
                <CircleAlert size={19} aria-hidden="true" />
                <span translate="no">{diagnostic(error.message)}</span>
              </p>
            ))}
            {notes.map((note) => (
              <p key={note.message} className="note">
                <Info size={19} aria-hidden="true" />
                <span translate="no">{diagnostic(note.message)}</span>
              </p>
            ))}
          </div>
        ) : null}
        <div className="option">
          <label className="label" htmlFor={id}>
            Field name
          </label>
          <input ref={written} id={id} className="field" dir="auto" value={field.name} maxLength={100} spellCheck={false} autoComplete="off" autoCapitalize="off" aria-invalid={fault === "name" || undefined} aria-describedby={fault === "name" ? `${id}-news` : undefined} onChange={(event) => rename(event.currentTarget.value)} onBlur={() => (typing.current = null)} />
        </div>
        <OptionFields field={field} schema={schema} table={table} wrong={fault} news={`${id}-news`} onChange={(patch, label) => set(patchOptions(schema, table.id, field.id, patch), label)} />
        <Amount label="Blank" whole value={field.blank} hint="Share of rows without a value." onValue={(blank) => set(changeField(schema, table.id, field.id, (one) => ({ ...one, blank })), `${field.id} blank`)} />
        <Spread table={grown} index={at} />
      </div>
      <footer className="back-foot">
        {/* The table runs from left to right in every language, and so do these two. */}
        <span className="back-move" dir="ltr">
          <button type="button" className="icon-button" aria-label={t("Move {name} to the left", { name })} title="Move to the left" disabled={at <= 0} onClick={() => onMove(at - 1)}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label={t("Move {name} to the right", { name })} title="Move to the right" disabled={at >= table.fields.length - 1} onClick={() => onMove(at + 1)}>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </span>
        <Act className="btn small plain" reason={table.fields.length >= MAX_FIELDS && "A table can have at most 200 fields."} onClick={onDuplicate}>
          <CopyPlus size={18} aria-hidden="true" />
          Duplicate
        </Act>
        <Act className="btn small plain" reason={table.fields.length < 2 && "A table needs at least one field."} onClick={onDelete}>
          <Trash2 size={18} aria-hidden="true" />
          Delete
        </Act>
      </footer>
    </section>
  );
}
