"use client";

import { rtl, t as translate } from "@/i18n";
import { useLocale } from "@/use-locale";
import { listExample, optionLabel } from "./examples";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { getFieldType } from "@/lib/seedmill/fields";
import type { FieldSpec, OptionDef, Options, OptionValue, SchemaSpec } from "@/lib/seedmill/types";
import { cn } from "@/lib/utils";
import { NumberField } from "./number-field";

interface Props {
  field: FieldSpec;
  schema: SchemaSpec;
  tableId: string;
  onChange: (patch: Options) => void;
}

/** The settings of one field, drawn from the option list of its type. */
export function OptionEditor({ field, schema, tableId, onChange }: Props) {
  useLocale();
  const type = getFieldType(field.type);
  const visible = type?.options.filter((o) => !o.showIf || o.showIf(field.options)) ?? [];
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">This type has no settings.</p>;
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {visible.map((def) => (
        <OptionControl key={def.key} def={def} field={field} schema={schema} tableId={tableId} onChange={onChange} />
      ))}
    </div>
  );
}

function OptionControl({ def, field, schema, tableId, onChange }: Props & { def: OptionDef }) {
  const id = useId();
  const value: OptionValue = field.options[def.key] ?? def.default;
  const set = (next: OptionValue) => onChange({ [def.key]: next });
  const example = def.key === "values" && typeof value === "string" ? listExample(value) : undefined;
  const help = def.help ? (
    <p id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">
      {def.help}
      {example && <span className="mt-1 block" translate="no">{example}</span>}
    </p>
  ) : null;
  const described = def.help ? `${id}-help` : undefined;
  const wide = def.type === "textarea" || def.type === "reference" || (def.type === "text" && def.wide);

  if (def.type === "boolean") {
    return (
      <div className="space-y-1.5 self-end">
        <div className="flex min-h-9 items-center gap-2.5">
          <Switch id={id} checked={value === true} onCheckedChange={set} aria-describedby={described} />
          <Label htmlFor={id} className="font-normal">
            {def.label}
          </Label>
        </div>
        {help}
      </div>
    );
  }

  let control: React.ReactNode;
  switch (def.type) {
    case "number":
      control = (
        <NumberField
          id={id}
          value={typeof value === "number" ? value : null}
          onValueChange={(n) => set(n ?? def.default)}
          allowEmpty={def.default === null}
          integer={def.step === 1}
          min={def.min}
          max={def.max}
          placeholder={def.placeholder}
          aria-describedby={described}
          className="tabular"
        />
      );
      break;
    case "select":
      control = (
        <Select dir={rtl() ? "rtl" : "ltr"} value={typeof value === "string" ? value : def.default} onValueChange={set}>
          <SelectTrigger id={id} className="w-full whitespace-normal wrap-anywhere data-[size=default]:h-auto data-[size=default]:min-h-8 *:data-[slot=select-value]:line-clamp-none" aria-describedby={described}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {def.choices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                <span translate="no">{optionLabel(field.type, choice.value, choice.label)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
      break;
    case "textarea":
      control = (
        <Textarea dir="ltr"
          id={id}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => set(e.target.value)}
          placeholder={def.placeholder}
          rows={5}
          spellCheck={false}
          aria-describedby={described}
          className="no-ligatures min-h-28 font-mono text-[13px]"
        />
      );
      break;
    case "reference":
      control = <ReferencePicker id={id} field={field} schema={schema} tableId={tableId} onChange={onChange} />;
      break;
    case "date":
    case "datetime":
    case "time":
      control = (
        <Input
          id={id}
          type={def.type === "datetime" ? "datetime-local" : def.type}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => e.target.value && set(e.target.value)}
          aria-describedby={described}
          className="tabular"
        />
      );
      break;
    default:
      control = (
        <Input
          id={id}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => set(e.target.value)}
          placeholder={def.placeholder}
          spellCheck={false}
          autoComplete="off"
          aria-describedby={described}
          dir={def.mono ? "ltr" : "auto"}
          className={cn(def.mono && "no-ligatures font-mono text-[13px]")}
        />
      );
  }

  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2 lg:col-span-3")}>
      <Label htmlFor={id}>{def.label}</Label>
      {control}
      {help}
    </div>
  );
}

/** Table and column pickers for a foreign key. */
function ReferencePicker({ id, field, schema, tableId, onChange }: Props & { id: string }) {
  const tableName = typeof field.options.table === "string" ? field.options.table : "";
  const fieldName = typeof field.options.field === "string" ? field.options.field : "";
  const target = schema.tables.find((t) => t.name === tableName);
  // In its own table a key can point at any plain column except itself.
  const columns = (target?.fields ?? []).filter((f) => {
    if (!f.name.trim()) return false;
    if (target?.id !== tableId) return true;
    return f.id !== field.id && f.type !== "foreign_key" && !getFieldType(f.type)?.derived;
  });
  const idTypes = ["row_number", "auto_increment", "uuid_v4", "uuid_v7"];

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Select dir={rtl() ? "rtl" : "ltr"}
        value={target ? tableName : undefined}
        onValueChange={(name) => {
          const next = schema.tables.find((t) => t.name === name);
          const key = next?.fields.find((f) => idTypes.includes(f.type) && f.id !== field.id) ?? next?.fields.find((f) => f.id !== field.id);
          onChange({ table: name, field: key?.name ?? "" });
        }}
      >
        <SelectTrigger id={id} className="w-full" aria-label="Table">
          <SelectValue placeholder="Choose a table" />
        </SelectTrigger>
        <SelectContent>
          {schema.tables
            .filter((t) => t.name.trim())
            .map((t) => (
              <SelectItem translate="no" key={t.id} value={t.name}>
                <span translate="no"><bdi>{t.name}</bdi>{t.id === tableId ? " " + translate("(this table)") : ""}</span>
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <Select dir={rtl() ? "rtl" : "ltr"} value={columns.some((f) => f.name === fieldName) ? fieldName : undefined} onValueChange={(name) => onChange({ field: name })} disabled={!target}>
        <SelectTrigger className="w-full" aria-label="Column">
          <SelectValue placeholder="Choose a column" />
        </SelectTrigger>
        <SelectContent>
          {columns.map((f) => (
            <SelectItem translate="no" key={f.id} value={f.name}>
              <bdi translate="no">{f.name}</bdi>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
