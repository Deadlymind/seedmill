"use client";

import { useId, useRef, useState } from "react";
import { Check, Copy, Download, FileUp, FolderOpen, Save, Trash2 } from "lucide-react";
import { plural, rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Notice } from "./notice";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { encodeSchema, normalizeSchema, schemaToJson } from "@/lib/seedmill/schema";
import { TEMPLATES, type SchemaTemplate } from "@/lib/seedmill/templates";
import type { SchemaSpec } from "@/lib/seedmill/types";
import { copyText, formatCount, isolate } from "./format";
import { listSaved, makeSaved, writeSaved, type SavedSchema } from "./storage";
import { downloadBlob } from "./use-export";

export type SchemaTab = "templates" | "saved" | "file" | "share";

interface Props {
  open: boolean;
  tab: SchemaTab;
  onOpenChange: (open: boolean) => void;
  onTab: (tab: SchemaTab) => void;
  schema: SchemaSpec;
  /** Replace the current schema. Keep the translation key and user name separate for the confirmation toast. */
  onLoad: (schema: SchemaSpec, message: string, name?: string) => void;
  onTemplate: (template: SchemaTemplate) => void;
}

export function SchemaDialog({ open, tab, onOpenChange, onTab, schema, onLoad, onTemplate }: Props) {
  useLocale();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(760px,92vh)] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Schemas</DialogTitle>
          <DialogDescription>Start from a template, keep schemas in this browser, move them as files, or share one as a link.</DialogDescription>
        </DialogHeader>
        <Tabs dir={rtl() ? "rtl" : "ltr"} value={tab} onValueChange={(v) => onTab(v as SchemaTab)} className="min-h-0 flex-1">
          <TabsList className="grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto sm:grid-cols-4 [&>button]:min-h-8 [&>button]:whitespace-normal [&>button]:wrap-anywhere">
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="saved">Saved</TabsTrigger>
            <TabsTrigger value="file">File</TabsTrigger>
            <TabsTrigger value="share">Share link</TabsTrigger>
          </TabsList>
          <TabsContent value="templates" className="min-h-0 overflow-y-auto pt-2">
            <ul className="grid gap-2 sm:grid-cols-2">
              {TEMPLATES.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    onClick={() => onTemplate(template)}
                    className="h-full w-full rounded-lg border p-3 text-start transition-colors hover:border-brand/60 hover:bg-brand-soft/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <div className="text-sm font-medium">{template.name}</div>
                    <div className="mt-1 text-sm text-muted-foreground">{template.description}</div>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">A template replaces the current tables. Your seed and locale stay, and you can undo.</p>
          </TabsContent>
          <TabsContent value="saved" className="min-h-0 overflow-y-auto pt-2">
            <SavedTab schema={schema} onLoad={onLoad} />
          </TabsContent>
          <TabsContent value="file" className="min-h-0 overflow-y-auto pt-2">
            <FileTab schema={schema} onLoad={onLoad} />
          </TabsContent>
          <TabsContent value="share" className="min-h-0 overflow-y-auto pt-2">
            <ShareTab schema={schema} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function SavedTab({ schema, onLoad }: Pick<Props, "schema" | "onLoad">) {
  const lang = useLocale();
  const nameId = useId();
  const [saved, setSaved] = useState<SavedSchema[]>(() => listSaved());
  const [name, setName] = useState(() => schema.tables.map((t) => t.name).join(" + "));

  const persist = (next: SavedSchema[]) => {
    if (!writeSaved(next)) {
      toast.error("This browser would not store the schema. Download it as a file instead.");
      return false;
    }
    setSaved(next);
    return true;
  };

  const save = () => {
    const title = name.trim() || t("Untitled schema");
    const existing = saved.find((s) => s.name.toLowerCase() === title.toLowerCase());
    const entry = { ...makeSaved(title, schema), ...(existing ? { id: existing.id } : {}) };
    if (persist([entry, ...saved.filter((s) => s.id !== entry.id)])) toast.success(<Notice message={existing ? "Updated “{name}”" : "Saved “{name}” in this browser"} name={title} />);
  };

  return (
    <div className="space-y-4">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor={nameId}>Save the current schema as</Label>
          <Input id={nameId} dir="auto" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
        </div>
        <Button type="submit">
          <Save /> Save
        </Button>
      </form>
      {saved.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing saved yet. Saved schemas stay in this browser&apos;s local storage and are never uploaded.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {saved.map((item) => (
            <li key={item.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div translate="no" dir="auto" className="truncate text-sm font-medium">{item.name}</div>
                <div translate="no" className="text-xs text-muted-foreground">{t("Saved {date}", { date: new Date(item.savedAt).toLocaleString(lang) })}</div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  try {
                    onLoad(normalizeSchema(item.schema), "Opened “{name}”", item.name);
                  } catch {
                    toast.error("This saved schema is damaged and could not be opened.");
                  }
                }}
              >
                <FolderOpen /> Open
              </Button>
              <Button variant="ghost" size="icon" aria-label={t("Delete saved schema {name}", { name: isolate(item.name) })} onClick={() => persist(saved.filter((s) => s.id !== item.id))} className="hover:text-destructive">
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FileTab({ schema, onLoad }: Pick<Props, "schema" | "onLoad">) {
  const pasteId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasted, setPasted] = useState("");

  const load = (text: string, file?: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      toast.error("That is not valid JSON.");
      return;
    }
    try {
      onLoad(normalizeSchema(parsed), file === undefined ? "Opened pasted JSON" : "Opened {name}", file);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "This is not a SeedMill schema.");
    }
  };

  const fileName = `${schema.tables.map((t) => t.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, "_")).filter(Boolean).join("-") || "schema"}.seedmill.json`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
        <div>
          <div className="text-sm font-medium">Download this schema</div>
          <div className="text-sm text-muted-foreground">A small JSON file with the tables, fields, seed and locale.</div>
        </div>
        <Button variant="outline" onClick={() => downloadBlob(new Blob([schemaToJson(schema)], { type: "application/json" }), fileName)}>
          <Download /> Download JSON
        </Button>
      </div>
      <div className="space-y-3 rounded-lg border p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Open a schema file</div>
            <div className="text-sm text-muted-foreground">The file is read here in the browser. It replaces the current schema.</div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Schema file"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > 5_000_000) {
                toast.error("That file is too large to be a schema.");
                return;
              }
              load(await file.text(), file.name);
            }}
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <FileUp /> Choose file
          </Button>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={pasteId}>Or paste schema JSON</Label>
          <Textarea
            id={pasteId} dir="ltr" translate="no"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder={'{ "tables": [{ "name": "users", "rows": 100, "fields": [{ "name": "id", "type": "row_number" }] }] }'}
            className="no-ligatures max-h-48 font-mono text-[13px]"
          />
          <Button variant="secondary" size="sm" disabled={!pasted.trim()} onClick={() => load(pasted)}>
            Load pasted JSON
          </Button>
        </div>
      </div>
    </div>
  );
}

function ShareTab({ schema }: { schema: SchemaSpec }) {
  useLocale();
  const urlId = useId();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/generator/#s=${encodeSchema(schema)}`;
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={urlId}>Link to this schema</Label>
        <div className="flex gap-2">
          <Input id={urlId} readOnly dir="ltr" translate="no" value={url} onFocus={(e) => e.currentTarget.select()} className="no-ligatures min-w-0 font-mono text-[13px]" />
          <Button
            onClick={async () => {
              const ok = await copyText(url);
              setCopied(ok);
              if (ok) toast.success("Link copied");
              else toast.error("The browser blocked the clipboard. Select the link and copy it by hand.");
            }}
          >
            {copied ? <Check /> : <Copy />} Copy
          </Button>
        </div>
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        The whole schema, with its seed, is packed into the part of the link after the <span className="font-mono">#</span>. Browsers do not send that part to any server, so whoever opens the link gets
        the schema straight from the link and generates the very same rows on their own device.
      </p>
      <p className="tabular text-xs text-muted-foreground">
        <span translate="no">{plural(url.length, "{number} character.", "{number} characters.", { number: formatCount(url.length) })}</span>{url.length > 6000 ? " This is long for some chat and email apps; for big schemas the JSON file is safer." : ""}
      </p>
    </div>
  );
}
