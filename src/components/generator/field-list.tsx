"use client";

import { DndContext, PointerSensor, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { locale, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { listExample } from "./examples";
import { diagnostic } from "./diagnostic";
import { formatCount, isolate } from "./format";
import { useState } from "react";
import { AlertCircle, ChevronDown, Copy, GripVertical, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getFieldType } from "@/lib/seedmill/fields";
import type { FieldSpec, Options, SchemaSpec } from "@/lib/seedmill/types";
import { cn } from "@/lib/utils";
import { NumberField } from "./number-field";
import { OptionEditor } from "./option-editor";

export interface FieldListProps {
  schema: SchemaSpec;
  tableId: string;
  fields: FieldSpec[];
  errors: Map<string, string>;
  expanded: ReadonlySet<string>;
  onToggle: (fieldId: string) => void;
  onReorder: (fields: FieldSpec[]) => void;
  onRename: (fieldId: string, name: string) => void;
  onPatch: (fieldId: string, patch: Partial<Pick<FieldSpec, "blank">>) => void;
  onOptions: (fieldId: string, patch: Options) => void;
  onPickType: (fieldId: string) => void;
  onDuplicate: (fieldId: string) => void;
  onDelete: (fieldId: string) => void;
}

/**
 * Rows differ a lot in height once a settings panel is open, so a dragged row
 * is matched by the nearer of its top and bottom edges rather than its centre.
 */
const closestEdge: CollisionDetection = ({ collisionRect, droppableRects, droppableContainers }) => {
  const found = [];
  for (const container of droppableContainers) {
    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    const value = Math.min(Math.abs(rect.top - collisionRect.top), Math.abs(rect.bottom - collisionRect.bottom));
    found.push({ id: container.id, data: { droppableContainer: container, value } });
  }
  return found.sort((a, b) => a.data.value - b.data.value);
};

export function FieldList(props: FieldListProps) {
  useLocale();
  const { fields, onReorder } = props;
  const [announcement, setAnnouncement] = useState<{ name: string; index: number; count: number }>();
  const nameOf = (id: string | number) => isolate(fields.find((f) => f.id === id)?.name.trim() || t("Field"));
  const position = (index: number, count: number) => ({ index: formatCount(index), count: formatCount(count) });
  // Pointer drags go through dnd-kit. Keyboard moves are handled on the handle
  // itself (arrow keys move one place), which stays predictable with tall rows.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const moveBy = (index: number, step: number) => {
    const to = index + step;
    if (to < 0 || to >= fields.length) return;
    onReorder(arrayMove(fields, index, to));
    setAnnouncement({ name: fields[index].name.trim(), index: to + 1, count: fields.length });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = fields.findIndex((f) => f.id === active.id);
    const to = fields.findIndex((f) => f.id === over.id);
    if (from >= 0 && to >= 0) onReorder(arrayMove(fields, from, to));
  };

  return (
    <DndContext
      id="seedmill-fields"
      sensors={sensors}
      collisionDetection={closestEdge}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: t("Press the up or down arrow key to move this field, or drag it with a pointer.") },
        announcements: {
          onDragStart: ({ active }) => t("Moving {name}", { name: nameOf(active.id) }),
          onDragOver: ({ over }) => over ? t("Position {index} of {count}", position(fields.findIndex((f) => f.id === over.id) + 1, fields.length)) : undefined,
          onDragEnd: ({ active, over }) => over
            ? t("{name} moved to position {index} of {count}.", { name: nameOf(active.id), ...position(fields.findIndex((f) => f.id === over.id) + 1, fields.length) })
            : t("Move cancelled"),
          onDragCancel: () => t("Move cancelled"),
        },
      }}
    >
      <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
        <ol className="divide-y" aria-label="Fields">
          {fields.map((field, index) => (
            <FieldRow key={field.id} field={field} index={index} onMove={moveBy} {...props} />
          ))}
        </ol>
      </SortableContext>
      <p translate="no" className="sr-only" role="status" aria-live="polite">
        {announcement && t("{name} moved to position {index} of {count}.", { ...position(announcement.index, announcement.count), name: isolate(announcement.name || t("Field")) })}
      </p>
    </DndContext>
  );
}

function summarize(field: FieldSpec): string {
  const o = field.options;
  const text = (key: string) => (typeof o[key] === "string" ? (o[key] as string) : "");
  const number = (key: string) => {
    const value = o[key];
    if (typeof value !== "number") return text(key);
    if (locale() === "en") return String(value);
    return Number.isInteger(value) ? formatCount(value) : value.toLocaleString(locale(), { maximumFractionDigits: 20 });
  };
  const range = (min: string, max: string) => t("{min} to {max}", { min: isolate(min), max: isolate(max) });
  switch (field.type) {
    case "formula":
      return text("formula");
    case "template":
      return text("template");
    case "regex":
      return text("pattern");
    case "foreign_key":
      return o.table && o.field ? `→ ${text("table")}.${text("field")}` : t("not linked yet");
    case "custom_list":
      return listExample(text("values")) ?? text("values")
        .split(/\r?\n/)
        .map((line) => line.replace(/\s*\|.*$/, "").trim())
        .filter(Boolean)
        .join(", ");
    case "integer":
    case "decimal":
    case "currency":
    case "percentage":
    case "latitude":
    case "longitude":
      return o.distribution === "normal"
        ? t("{min} to {max}, bell curve", { min: number("min"), max: number("max") })
        : range(number("min"), number("max"));
    case "date":
      return range(text("from"), text("to"));
    case "datetime":
      return o.mode === "sequence"
        ? t("from {start}, every {step}s", { start: isolate(text("from").replace("T", " ")), step: number("step") })
        : range(text("from").slice(0, 10), text("to").slice(0, 10));
    case "time":
      return range(text("from"), text("to"));
    case "boolean":
      return t("{value}% true", { value: number("probability") });
    case "row_number":
      return t("from {start}", { start: number("start") });
    case "auto_increment":
      return t("{value}, step {step}", { value: isolate(text("prefix") + String(o.start).padStart(Number(o.pad) || 0, "0")), step: number("step") });
    default:
      return "";
  }
}

function FieldRow({ field, index, schema, tableId, errors, expanded, onToggle, onRename, onPatch, onOptions, onPickType, onDuplicate, onDelete, onMove, fields }: FieldListProps & { field: FieldSpec; index: number; onMove: (index: number, step: number) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });
  const type = getFieldType(field.type);
  const error = errors.get(field.id);
  const open = expanded.has(field.id);
  const summary = summarize(field);
  const label = isolate(field.name.trim() || t("field {index}", { index: formatCount(index + 1) }));
  const typeName = type ? t(type.label) : t("Unknown ({type})", { type: isolate(field.type) });
  const hasOptions = (type?.options.length ?? 0) > 0;

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("bg-card", isDragging && "relative z-10 rounded-lg shadow-lg ring-1 ring-brand/40")}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-2 py-1.5 sm:flex-nowrap sm:px-3">
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            onMove(index, e.key === "ArrowUp" ? -1 : 1);
          }}
          aria-label={t("Reorder {name}", { name: label })}
          className="flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
        >
          <GripVertical className="size-4" />
        </button>
        <Input
          value={field.name}
          onChange={(e) => onRename(field.id, e.target.value)}
          dir="auto" aria-label={t("Name of field {index}", { index: formatCount(index + 1) })}
          aria-invalid={Boolean(error) && !field.name.trim()}
          placeholder={t("Field name")}
          spellCheck={false}
          autoComplete="off"
          className="no-ligatures h-9 min-w-0 flex-1 font-mono text-[13px] sm:w-40 sm:flex-none xl:w-52"
        />
        <button
          type="button"
          onClick={() => onPickType(field.id)}
          aria-label={t("Type of {name}: {type}. Change type", { name: label, type: typeName })}
          className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border bg-background px-3 text-start text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:w-44 sm:flex-none xl:w-48"
        >
          <span translate="no" className="truncate" title={typeName}>{typeName}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <button
          type="button"
          onClick={() => hasOptions && onToggle(field.id)}
          translate="no" dir="auto" title={summary}
          tabIndex={-1}
          aria-hidden="true"
          className={cn("no-ligatures hidden min-w-0 flex-1 truncate text-start font-mono text-xs text-muted-foreground xl:block", hasOptions && "hover:text-foreground")}
        >
          {summary}
        </button>
        <div className="ms-auto flex shrink-0 basis-full items-center justify-end gap-1 sm:basis-auto">
          <span className="mr-1 text-xs text-muted-foreground sm:hidden" aria-hidden="true">
            Blank
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="relative">
                <NumberField
                  value={field.blank}
                  onValueChange={(n) => onPatch(field.id, { blank: n ?? 0 })}
                  integer
                  min={0}
                  max={100}
                  aria-label={t("Percent of {name} left blank", { name: label })}
                  className="tabular h-9 w-[4.25rem] pr-6 text-right"
                />
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
              </div>
            </TooltipTrigger>
            <TooltipContent>Percent of rows left blank</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={open ? "secondary" : "ghost"}
                size="icon"
                onClick={() => onToggle(field.id)}
                disabled={!hasOptions}
                aria-expanded={open}
                aria-controls={`options-${field.id}`}
                aria-label={t("Settings for {name}", { name: label })}
              >
                <SlidersHorizontal />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Settings</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => onDuplicate(field.id)} aria-label={t("Duplicate {name}", { name: label })}>
                <Copy />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Duplicate</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => onDelete(field.id)} disabled={fields.length <= 1} aria-label={t("Delete {name}", { name: label })} className="hover:text-destructive">
                <Trash2 />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 px-3 pb-2 pl-10 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" /> <span translate="no" className="wrap-anywhere">{diagnostic(error)}</span>
        </p>
      )}
      {open && hasOptions && (
        <div id={`options-${field.id}`} className="border-t border-dashed bg-muted/40 px-3 py-4 sm:pl-11">
          <OptionEditor field={field} schema={schema} tableId={tableId} onChange={(patch) => onOptions(field.id, patch)} />
        </div>
      )}
    </li>
  );
}
