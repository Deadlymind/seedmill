"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlertCircle, FileJson, LayoutTemplate, Link2, Plus, Save, Table2, Trash2 } from "lucide-react";
import { plural, rtl, t as translate } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Notice } from "./notice";
import { diagnostic } from "./diagnostic";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compileSchema, MAX_FIELDS, MAX_TABLES, type CompiledSchema } from "@/lib/seedmill/compile";
import { defaultOptions, getFieldType } from "@/lib/seedmill/fields";
import { DEFAULT_EXPORT_OPTIONS, exportTables, FORMATS, normalizeExportOptions, renderText, type ExportOptions } from "@/lib/seedmill/formats";
import { createField, createTable, decodeSchema, newId, renameField, renameTable, uniqueName } from "@/lib/seedmill/schema";
import { TEMPLATES, type SchemaTemplate } from "@/lib/seedmill/templates";
import type { FieldSpec, SchemaSpec, TableSpec } from "@/lib/seedmill/types";
import { cn } from "@/lib/utils";
import { ExportPanel } from "./export-panel";
import { FieldList } from "./field-list";
import { formatCount } from "./format";
import { PREVIEW_ROWS, PreviewTable } from "./preview-table";
import { SchemaDialog, type SchemaTab } from "./schema-dialog";
import { loadWork, saveWork, type WorkState } from "./storage";
import { TypePicker } from "./type-picker";

const OUTPUT_PREVIEW_ROWS = 25;

const subscribeNever = () => () => {};

function templateSchema(template: SchemaTemplate, base?: SchemaSpec): SchemaSpec {
  return { version: 1, seed: base?.seed ?? "seedmill", locale: base?.locale ?? "en-US", tables: template.build() };
}

interface Boot {
  work: WorkState;
  /** What was open before a link or template replaced it, so it can be brought back. */
  previous: WorkState | null;
  notice: string | null;
  /** A link that could not be read. */
  problem: string | null;
  cleanUrl: boolean;
}

/** Decides what the page opens with: a shared link, a template from the landing page, the last session, or the Users template. */
function boot(templateId: string | null): Boot {
  const stored = loadWork();
  const exportOptions = stored?.exportOptions ?? normalizeExportOptions(DEFAULT_EXPORT_OPTIONS);
  const hash = /^#s=(.+)$/.exec(window.location.hash);
  let problem: string | null = null;
  if (hash) {
    try {
      return { work: { schema: decodeSchema(hash[1]), activeTable: 0, exportOptions }, previous: stored, notice: "Opened the schema from the link", problem, cleanUrl: true };
    } catch (error) {
      problem = error instanceof Error ? error.message : "The link could not be read.";
    }
  }
  const template = templateId ? TEMPLATES.find((t) => t.id === templateId) : undefined;
  if (template) {
    return { work: { schema: templateSchema(template, stored?.schema), activeTable: 0, exportOptions }, previous: stored, notice: `Started from the ${template.name} template`, problem, cleanUrl: true };
  }
  if (stored && stored.schema.tables.length > 0) return { work: stored, previous: null, notice: null, problem, cleanUrl: Boolean(hash) };
  return { work: { schema: templateSchema(TEMPLATES[0]), activeTable: 0, exportOptions }, previous: null, notice: null, problem, cleanUrl: Boolean(hash) };
}

export function Workspace({ templateId }: { templateId: string | null }) {
  // Everything here depends on local storage and the URL, so it renders in the browser only.
  const ready = useSyncExternalStore(subscribeNever, () => true, () => false);
  if (!ready) return <WorkspaceSkeleton />;
  return <WorkspaceInner templateId={templateId} />;
}

export function WorkspaceSkeleton() {
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6" aria-busy="true">
      <h1 className="text-2xl font-semibold tracking-tight">Mock data generator</h1>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <div className="h-96 animate-pulse rounded-xl border bg-muted/40" />
          <div className="h-80 animate-pulse rounded-xl border bg-muted/40" />
        </div>
        <div className="h-[30rem] animate-pulse rounded-xl border bg-muted/40" />
      </div>
    </div>
  );
}

function clearSelectionUrl() {
  const url = new URL(window.location.href);
  url.hash = "";
  url.searchParams.delete("template");
  window.history.replaceState(window.history.state, "", url.pathname + url.search);
}

function WorkspaceInner({ templateId }: { templateId: string | null }) {
  useLocale();
  const [initial] = useState(() => boot(templateId));
  const [work, setWork] = useState<WorkState>(initial.work);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [picker, setPicker] = useState<{ mode: "add" } | { mode: "change"; fieldId: string } | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; tab: SchemaTab }>({ open: false, tab: "templates" });
  const [view, setView] = useState("table");
  const announced = useRef(false);

  const schema = work.schema;
  const activeIndex = Math.min(Math.max(0, work.activeTable), schema.tables.length - 1);
  const table = schema.tables[activeIndex];
  const compiled = useMemo(() => compileSchema(schema), [schema]);
  const compiledTable = compiled.tables[activeIndex];
  const errors = useMemo(() => new Map(compiledTable.errors.map((e) => [e.fieldId, e.message])), [compiledTable]);

  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    if (initial.cleanUrl) clearSelectionUrl();
    if (initial.problem) toast.error(<Notice message={initial.problem} />);
    if (initial.notice) {
      const previous = initial.previous;
      // A long life for this one: Undo is the only way back to the work the link or template replaced.
      toast.success(<Notice message={initial.notice} />, previous ? { duration: 60_000, action: { label: "Undo", onClick: () => setWork(previous) } } : undefined);
    }
  }, [initial]);

  // Autosave, a moment after the last change.
  useEffect(() => {
    const timer = setTimeout(() => saveWork(work), 300);
    return () => clearTimeout(timer);
  }, [work]);

  const setSchema = (change: (schema: SchemaSpec) => SchemaSpec) => setWork((w) => ({ ...w, schema: change(w.schema) }));
  const updateTable = (change: (table: TableSpec) => TableSpec) => setSchema((s) => ({ ...s, tables: s.tables.map((t) => (t.id === table.id ? change(t) : t)) }));
  const updateField = (fieldId: string, change: (field: FieldSpec) => FieldSpec) => updateTable((t) => ({ ...t, fields: t.fields.map((f) => (f.id === fieldId ? change(f) : f)) }));

  /** Swaps in a whole new state and offers the way back. */
  const replaceWork = (next: WorkState, message: string, name?: string) => {
    const previous = work;
    setWork(next);
    setExpanded(new Set());
    toast.success(<Notice message={message} name={name} />, { action: { label: "Undo", onClick: () => setWork(previous) } });
  };

  // A share link pasted into a tab that is already on this page only changes the hash, which does not reload
  // the page: open it here too.
  useEffect(() => {
    const onHash = () => {
      const hash = /^#s=(.+)$/.exec(window.location.hash);
      if (!hash) return;
      clearSelectionUrl();
      try {
        replaceWork({ ...work, schema: decodeSchema(hash[1]), activeTable: 0 }, "Opened the schema from the link");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "The link could not be read.");
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  });

  const toggle = (fieldId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(fieldId)) next.add(fieldId);
      return next;
    });

  /** Types whose main setting cannot be guessed open their settings straight away. */
  const needsSetup = (typeId: string) => Boolean(getFieldType(typeId)?.options.some((o) => o.type === "textarea" || o.type === "reference" || (o.type === "text" && o.wide)));

  const pickType = (typeId: string) => {
    const current = picker;
    setPicker(null);
    if (!current) return;
    const names = table.fields.map((f) => f.name);
    if (current.mode === "add") {
      const field = createField(typeId, names);
      updateTable((t) => ({ ...t, fields: [...t.fields, field] }));
      if (needsSetup(typeId)) setExpanded((e) => new Set(e).add(field.id));
      return;
    }
    const field = table.fields.find((f) => f.id === current.fieldId);
    if (!field || field.type === typeId) return;
    // A name that still is the old type's suggestion follows the type; a name the user chose stays.
    const oldSuggestion = getFieldType(field.type)?.suggestedName ?? "";
    const untouched = field.name === "" || new RegExp(`^${oldSuggestion}(_\\d+)?$`).test(field.name);
    const suggestion = getFieldType(typeId)?.suggestedName ?? field.name;
    const name = untouched ? uniqueName(suggestion, names.filter((n) => n !== field.name)) : field.name;
    if (name !== field.name) setSchema((s) => renameField(s, table.id, field.id, name));
    updateField(field.id, (f) => ({ ...f, type: typeId, options: defaultOptions(typeId) }));
    setExpanded((e) => {
      const next = new Set(e);
      if (needsSetup(typeId)) next.add(field.id);
      else next.delete(field.id);
      return next;
    });
  };

  const duplicateField = (fieldId: string) =>
    updateTable((t) => {
      const index = t.fields.findIndex((f) => f.id === fieldId);
      if (index < 0 || t.fields.length >= MAX_FIELDS) return t;
      const source = t.fields[index];
      const copy: FieldSpec = { ...source, id: newId("f"), name: uniqueName(source.name || "field", t.fields.map((f) => f.name)), options: { ...source.options } };
      return { ...t, fields: [...t.fields.slice(0, index + 1), copy, ...t.fields.slice(index + 1)] };
    });

  const deleteField = (fieldId: string) => {
    const field = table.fields.find((f) => f.id === fieldId);
    if (!field || table.fields.length <= 1) return;
    replaceWork({ ...work, schema: { ...schema, tables: schema.tables.map((t) => (t.id === table.id ? { ...t, fields: t.fields.filter((f) => f.id !== fieldId) } : t)) } }, field.name.trim() ? "Deleted {name}" : "Deleted the field", field.name.trim());
  };

  const addTable = () => {
    if (schema.tables.length >= MAX_TABLES) return;
    const added = createTable("table", schema.tables.map((t) => t.name));
    setWork((w) => ({ ...w, schema: { ...w.schema, tables: [...w.schema.tables, added] }, activeTable: w.schema.tables.length }));
  };

  const deleteTable = () => {
    if (schema.tables.length <= 1) return;
    replaceWork({ ...work, schema: { ...schema, tables: schema.tables.filter((t) => t.id !== table.id) }, activeTable: Math.max(0, activeIndex - 1) }, table.name.trim() ? "Deleted the {name} table" : "Deleted the unnamed table", table.name.trim());
  };

  const loadSchema = (next: SchemaSpec, message: string, name?: string) => {
    setDialog((d) => ({ ...d, open: false }));
    replaceWork({ ...work, schema: next, activeTable: 0 }, message, name);
  };

  const openDialog = (tab: SchemaTab) => setDialog({ open: true, tab });
  const tableProblems = compiledTable.tableErrors;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mock data generator</h1>
          <p className="mt-1 text-sm text-muted-foreground">Build a schema, check the preview, export. Everything is generated on this device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => openDialog("templates")}>
            <LayoutTemplate /> Templates
          </Button>
          <Button variant="outline" onClick={() => openDialog("saved")}>
            <Save /> Save / open
          </Button>
          <Button variant="outline" onClick={() => openDialog("file")}>
            <FileJson /> JSON file
          </Button>
          <Button variant="outline" onClick={() => openDialog("share")}>
            <Link2 /> Share
          </Button>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section aria-label="Schema" className="rounded-xl border bg-card shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5 border-b p-2" role="tablist" aria-label="Tables">
              {schema.tables.map((t, index) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  onClick={() => setWork((w) => ({ ...w, activeTable: index }))}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    index === activeIndex ? "bg-brand-soft font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Table2 className="size-4" />
                  <bdi translate="no" className="no-ligatures max-w-40 truncate font-mono text-[13px]">{t.name.trim() || translate("unnamed")}</bdi>
                  <span className="tabular text-xs text-muted-foreground">{formatCount(t.rows)}</span>
                  {compiled.tables[index].errors.length + compiled.tables[index].tableErrors.length > 0 && <AlertCircle className="size-3.5 text-destructive" aria-label="has problems" />}
                </button>
              ))}
              <Button variant="ghost" size="sm" onClick={addTable} disabled={schema.tables.length >= MAX_TABLES} className="text-muted-foreground">
                <Plus /> Add table
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-3 border-b p-3">
              <div className="space-y-1.5">
                <Label htmlFor="table-name">Table name</Label>
                <Input
                  id="table-name" dir="auto"
                  value={table.name}
                  onChange={(e) => setSchema((s) => renameTable(s, table.id, e.target.value))}
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={64}
                  className="no-ligatures w-56 font-mono text-[13px]"
                />
              </div>
              <p className="pb-2 text-sm text-muted-foreground" translate="no">
                {plural(table.fields.length, "{number} field", "{number} fields", { number: formatCount(table.fields.length) })} {translate("· used for SQL, sheet and file names")}
              </p>
              {schema.tables.length > 1 && (
                <Button variant="ghost" size="sm" onClick={deleteTable} className="ms-auto text-muted-foreground hover:text-destructive">
                  <Trash2 /> Delete table
                </Button>
              )}
            </div>

            {tableProblems.length > 0 && (
              <div role="alert" className="space-y-1 border-b bg-destructive/5 px-4 py-3 text-sm text-destructive">
                {tableProblems.map((message) => (
                  <p key={message} translate="no" className="flex items-start gap-2 wrap-anywhere">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" /> {diagnostic(message)}
                  </p>
                ))}
              </div>
            )}

            <div className="hidden items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground sm:flex">
              <span className="w-6" />
              <span className="w-40 xl:w-52">Field name</span>
              <span className="w-44 xl:w-48">Type</span>
              <span className="hidden flex-1 xl:block">Settings</span>
              <span className="ms-auto w-[11.75rem]">Blank</span>
            </div>

            <FieldList
              schema={schema}
              tableId={table.id}
              fields={table.fields}
              errors={errors}
              expanded={expanded}
              onToggle={toggle}
              onReorder={(fields) => updateTable((t) => ({ ...t, fields }))}
              onRename={(fieldId, name) => setSchema((s) => renameField(s, table.id, fieldId, name))}
              onPatch={(fieldId, patch) => updateField(fieldId, (f) => ({ ...f, ...patch }))}
              onOptions={(fieldId, patch) => updateField(fieldId, (f) => ({ ...f, options: { ...f.options, ...patch } }))}
              onPickType={(fieldId) => setPicker({ mode: "change", fieldId })}
              onDuplicate={duplicateField}
              onDelete={deleteField}
            />

            <div className="flex flex-wrap items-center gap-3 border-t p-3">
              <Button onClick={() => setPicker({ mode: "add" })} disabled={table.fields.length >= MAX_FIELDS}>
                <Plus /> Add field
              </Button>
              <p className="text-sm text-muted-foreground">Drag the handle to reorder, or focus it and press the up or down arrow key.</p>
            </div>
          </section>

          <section aria-label="Preview" className="rounded-xl border bg-card shadow-xs">
            <Tabs dir={rtl() ? "rtl" : "ltr"} value={view} onValueChange={setView} className="gap-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b p-2 pl-4">
                <h2 className="text-base font-semibold">Preview</h2>
                <TabsList>
                  <TabsTrigger value="table">Table</TabsTrigger>
                  <TabsTrigger value="output">Output</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="table">
                <PreviewTable table={compiledTable} fields={table.fields} />
                <p className="tabular border-t px-4 py-2 text-xs text-muted-foreground">
                  <span translate="no">{compiledTable.rows > PREVIEW_ROWS
                    ? translate("Showing the first {limit} of {total} rows.", { limit: formatCount(PREVIEW_ROWS), total: formatCount(compiledTable.rows) })
                    : plural(compiledTable.rows, "{number} row.", "{number} rows.", { number: formatCount(compiledTable.rows) })}</span>{" "}
                  These are exactly the rows the export will contain.
                </p>
              </TabsContent>
              <TabsContent value="output">
                <OutputPreview compiled={compiled} activeIndex={activeIndex} options={work.exportOptions} />
              </TabsContent>
            </Tabs>
          </section>
        </div>

        <aside className="self-start lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:rounded-xl">
          <ExportPanel
            schema={schema}
            compiled={compiled}
            activeIndex={activeIndex}
            options={work.exportOptions}
            onOptions={(exportOptions: ExportOptions) => setWork((w) => ({ ...w, exportOptions }))}
            onRows={(rows) => updateTable((t) => ({ ...t, rows }))}
            onSeed={(seed) => setSchema((s) => ({ ...s, seed }))}
            onLocale={(locale) => setSchema((s) => ({ ...s, locale }))}
          />
        </aside>
      </div>

      <TypePicker
        open={picker !== null}
        onOpenChange={(open) => !open && setPicker(null)}
        current={picker?.mode === "change" ? table.fields.find((f) => f.id === picker.fieldId)?.type : undefined}
        title={picker?.mode === "change" ? "Change field type" : "Add a field"}
        onPick={pickType}
      />
      <SchemaDialog
        open={dialog.open}
        tab={dialog.tab}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onTab={(tab) => setDialog((d) => ({ ...d, tab }))}
        schema={schema}
        onLoad={loadSchema}
        onTemplate={(template) => {
          setDialog((d) => ({ ...d, open: false }));
          replaceWork({ ...work, schema: templateSchema(template, schema), activeTable: 0 }, `Started from the ${template.name} template`);
        }}
      />
    </div>
  );
}

/** The first rows written in the chosen format, so the options can be checked before a big export. */
function OutputPreview({ compiled, activeIndex, options }: { compiled: CompiledSchema; activeIndex: number; options: ExportOptions }) {
  useLocale();
  const format = FORMATS.find((f) => f.id === options.format) ?? FORMATS[0];
  const text = useMemo(() => {
    if (format.binary) return null;
    return renderText(exportTables(compiled, activeIndex, options), options, { rowLimit: OUTPUT_PREVIEW_ROWS });
  }, [compiled, activeIndex, options, format.binary]);

  if (text === null) {
    return <p className="p-8 text-center text-sm text-muted-foreground">Excel files are binary, so there is no text to show. The Table tab shows the same rows the workbook will contain.</p>;
  }
  return (
    <>
      <pre tabIndex={0} translate="no" dir="ltr" aria-label={translate(`${format.label} output preview`)} className="no-ligatures max-h-[420px] overflow-auto p-4 font-mono text-[12.5px] leading-relaxed focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset">
        {text}
      </pre>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        <span translate="no">{translate(`The first ${OUTPUT_PREVIEW_ROWS} rows as ${format.label}, with the options on the right applied.`)}</span>
      </p>
    </>
  );
}
