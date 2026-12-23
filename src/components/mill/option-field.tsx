"use client";
import { type ReactNode, useId, useRef } from "react";
import { t } from "@/i18n";
import { listExample, optionLabel } from "@/lib/examples";
import { isolate } from "@/lib/format";
import { getFieldType } from "@/lib/seedmill/fields";
import { keyOf } from "@/lib/seedmill/links";
import type { FieldSpec, OptionDef, Options, OptionValue, SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { useLocale } from "@/use-locale";
import { NumberField } from "./number-field";

type Props = {
  field: FieldSpec;
  schema: SchemaSpec;
  table: TableSpec;
  /** The key of the setting that is at fault, and the id of the text that says what is wrong. */
  wrong?: string | null;
  news?: string;
  /** With a label, changes that follow each other quickly are one step to undo. */
  onChange: (patch: Options, label?: string) => void;
};

/** The settings of one field, drawn from the list that its type brings along. */
export function OptionFields(props: Props) {
  useLocale();
  const { field } = props;
  const shown = getFieldType(field.type)?.options.filter((option) => !option.showIf || option.showIf(field.options)) ?? [];
  return shown.map((option) => <OptionField key={option.key} def={option} {...props} />);
}

function OptionField({ def, field, schema, table, wrong, news, onChange }: Props & { def: OptionDef }) {
  const id = useId();
  const writing = useRef<HTMLInputElement>(null);
  const value: OptionValue = field.options[def.key] ?? def.default;
  const set = (next: OptionValue, typed = false) => onChange({ [def.key]: next }, typed ? `${field.id} ${def.key}` : undefined);
  const example = def.key === "values" && typeof value === "string" ? listExample(value) : undefined;
  const help = def.help ? (
    <p id={`${id}-help`} className="hint">
      {def.help}
    </p>
  ) : null;
  const invalid = wrong === def.key || undefined;
  const described = [invalid && news, def.help && `${id}-help`].filter(Boolean).join(" ") || undefined;

  if (def.type === "boolean") {
    return (
      <div className="option">
        <label className="switch">
          <span className="label">{def.label}</span>
          <input type="checkbox" checked={value === true} aria-describedby={described} onChange={(event) => set(event.currentTarget.checked)} />
        </label>
        {help}
      </div>
    );
  }
  const same = { def, field, schema, table, wrong, news, onChange };
  if (def.type === "reference") return <ReferenceField {...same} />;
  if (def.type === "link") return <LinkField {...same} />;

  let control: ReactNode;
  if (def.type === "select") {
    const chosen = typeof value === "string" ? value : def.default;
    // Side by side only as long as all of them fit into one line, also in other languages.
    const letters = def.choices.reduce((sum, choice) => sum + optionLabel(field.type, choice.value, choice.label).length + 3, 0);
    control = letters <= 45 ? (
      <span className="choices" role="radiogroup" aria-labelledby={`${id}-name`} aria-describedby={described} aria-invalid={invalid}>
        {def.choices.map((choice) => (
          <label key={choice.value}>
            <input type="radio" className="unseen" name={id} checked={choice.value === chosen} onChange={() => set(choice.value)} />
            <span translate="no">{optionLabel(field.type, choice.value, choice.label)}</span>
          </label>
        ))}
      </span>
    ) : (
      <select id={id} className="field" value={chosen} aria-describedby={described} aria-invalid={invalid} onChange={(event) => set(event.currentTarget.value)}>
        {def.choices.map((choice) => (
          <option key={choice.value} value={choice.value} translate="no">
            {optionLabel(field.type, choice.value, choice.label)}
          </option>
        ))}
      </select>
    );
  } else if (def.type === "number") {
    control = <NumberField id={id} value={typeof value === "number" ? value : null} onValue={(next) => set(next ?? def.default, true)} empty={def.default === null} whole={def.step === 1} min={def.min} max={def.max} placeholder={def.placeholder && t(def.placeholder)} describedBy={described} />;
  } else if (def.type === "textarea") {
    control = <textarea id={id} className="field code" dir="ltr" rows={6} spellCheck={false} autoCapitalize="off" placeholder={def.placeholder} value={typeof value === "string" ? value : ""} aria-describedby={described} aria-invalid={invalid} onChange={(event) => set(event.currentTarget.value, true)} />;
  } else if (def.type === "date" || def.type === "datetime" || def.type === "time") {
    control = (
      <input
        id={id}
        className="field numbers"
        type={def.type === "datetime" ? "datetime-local" : def.type}
        // Chrome gives the year six places otherwise.
        max={def.type === "date" ? "9999-12-31" : def.type === "datetime" ? "9999-12-31T23:59" : undefined}
        step={def.type === "date" ? undefined : 1}
        value={typeof value === "string" ? value : ""}
        aria-describedby={described}
        aria-invalid={invalid}
        onChange={(event) => event.currentTarget.value && set(event.currentTarget.value, true)}
      />
    );
  } else {
    control = (
      <input
        ref={writing}
        id={id}
        className={def.mono ? "field code" : "field"}
        dir={def.mono ? "ltr" : "auto"}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        placeholder={def.placeholder}
        value={typeof value === "string" ? value : ""}
        aria-describedby={described}
        aria-invalid={invalid}
        onChange={(event) => set(event.currentTarget.value, true)}
      />
    );
  }

  /** Puts the name of a field where the cursor stands. */
  const insert = (name: string) => {
    const input = writing.current;
    if (!input) return;
    const word = def.key === "template" ? `{{${name}}}` : /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `[${name}]`;
    const { selectionStart, selectionEnd, value: text } = input;
    const from = selectionStart ?? text.length;
    set(text.slice(0, from) + word + text.slice(selectionEnd ?? from));
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(from + word.length, from + word.length);
    });
  };
  const others = def.key === "template" || def.key === "formula" ? table.fields.filter((one) => one.id !== field.id && one.name.trim()) : [];

  return (
    <div className="option">
      {def.type === "select" ? (
        <label className="label" id={`${id}-name`} htmlFor={id}>
          {def.label}
        </label>
      ) : (
        <label className="label" htmlFor={id}>
          {def.label}
        </label>
      )}
      {control}
      {others.length ? (
        <p className="option-names">
          <span>Put in</span>
          {others.slice(0, 40).map((one) => (
            <button key={one.id} type="button" className="linklike" data-user-content="" onClick={() => insert(one.name)}>
              {one.name}
            </button>
          ))}
        </p>
      ) : null}
      {help}
      {example ? (
        <p className="hint" translate="no">
          {example}
        </p>
      ) : null}
    </div>
  );
}

type PickProps = Props & { def: OptionDef };

/** The columns that a key of this field may point to. In its own table that is any plain column but itself. */
export const targetsOf = (target: TableSpec | undefined, table: TableSpec, field: FieldSpec | null): FieldSpec[] =>
  (target?.fields ?? []).filter((one) => one.name.trim() && (target?.id !== table.id || (one.id !== field?.id && one.type !== "foreign_key" && !getFieldType(one.type)?.derived)));

/** The table and the column that a foreign key points to. */
function ReferenceField({ def, field, schema, table, wrong, news, onChange }: PickProps) {
  const id = useId();
  const invalid = wrong === def.key;
  const target = schema.tables.find((one) => one.name === field.options.table && one.name.trim());
  const columns = targetsOf(target, table, field);
  const column = columns.find((one) => one.name === field.options.field);
  return (
    <div className="option">
      <label className="label" htmlFor={id}>
        {def.label}
      </label>
      <span className="option-pair">
        <select
          id={id}
          className="field"
          value={target?.name ?? ""}
          aria-describedby={invalid ? `${news} ${id}-help` : `${id}-help`}
          aria-invalid={(invalid && (!target || column !== undefined)) || undefined}
          onChange={(event) => {
            const next = schema.tables.find((one) => one.name === event.currentTarget.value);
            const able = targetsOf(next, table, field);
            const key = next && able.find((one) => one.id === keyOf(next)?.id);
            onChange({ table: next?.name ?? "", field: (key ?? able[0])?.name ?? "" });
          }}
        >
          {target ? null : <option value="">Choose a table</option>}
          {schema.tables
            .filter((one) => one.name.trim())
            .map((one) => (
              <option key={one.id} value={one.name} translate="no">
                {one.id === table.id ? `${one.name} ${t("(this table)")}` : one.name}
              </option>
            ))}
        </select>
        <select className="field" aria-label="Column" value={column?.name ?? ""} disabled={!target} aria-invalid={(invalid && target !== undefined && !column) || undefined} onChange={(event) => onChange({ field: event.currentTarget.value })}>
          {column ? null : <option value="">Choose a column</option>}
          {columns.map((one) => (
            <option key={one.id} value={one.name} data-user-content="">
              {one.name}
            </option>
          ))}
        </select>
      </span>
      <p id={`${id}-help`} className="hint">
        {def.help}
      </p>
    </div>
  );
}

/** The key that a linked value follows, and the column that it copies from there. */
function LinkField({ def, field, schema, table, wrong, news, onChange }: PickProps) {
  const id = useId();
  const invalid = wrong === def.key;
  const keys = table.fields.filter((one) => one.type === "foreign_key" && one.name.trim());
  const key = keys.find((one) => one.name === field.options.via);
  const target = schema.tables.find((one) => one.name === key?.options.table);
  const columns = targetsOf(target, table, field);
  const column = columns.find((one) => one.name === field.options.field);
  return (
    <div className="option">
      <label className="label" htmlFor={id}>
        {def.label}
      </label>
      {keys.length ? (
        <span className="option-pair">
          <select
            id={id}
            className="field"
            value={key?.name ?? ""}
            aria-describedby={invalid ? `${news} ${id}-help` : `${id}-help`}
            aria-invalid={(invalid && (!target || column !== undefined)) || undefined}
            onChange={(event) => {
              const next = keys.find((one) => one.name === event.currentTarget.value);
              const parent = schema.tables.find((one) => one.name === next?.options.table);
              const able = targetsOf(parent, table, field);
              const same = able.find((one) => one.name === field.options.field);
              onChange({ via: next?.name ?? "", field: (same ?? able.find((one) => !getFieldType(one.type)?.unique) ?? able[0])?.name ?? "" });
            }}
          >
            {key ? null : <option value="">Choose a foreign key</option>}
            {keys.map((one) => (
              <option key={one.id} value={one.name} data-user-content="">
                {typeof one.options.table === "string" && one.options.table ? t("{name}, leads to {table}", { name: isolate(one.name), table: isolate(one.options.table) }) : one.name}
              </option>
            ))}
          </select>
          <select className="field" aria-label="Column" value={column?.name ?? ""} disabled={!target} aria-invalid={(invalid && target !== undefined && !column) || undefined} onChange={(event) => onChange({ field: event.currentTarget.value })}>
            {column ? null : <option value="">Choose a column</option>}
            {columns.map((one) => (
              <option key={one.id} value={one.name} data-user-content="">
                {one.name}
              </option>
            ))}
          </select>
        </span>
      ) : (
        <p className="hint">This table has no foreign key yet. Link it to another table first.</p>
      )}
      <p id={`${id}-help`} className="hint">
        {def.help}
      </p>
    </div>
  );
}
