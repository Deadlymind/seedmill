"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FIELD_TYPES, GROUPS } from "@/lib/seedmill/fields";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The type that is selected now, when changing an existing field. */
  current?: string;
  title: string;
  onPick: (typeId: string) => void;
}

/** A searchable list of every field type, grouped, with a sample value for each. */
export function TypePicker({ open, onOpenChange, current, title, onPick }: Props) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = FIELD_TYPES.filter((t) => !needle || `${t.label} ${t.id} ${t.example}`.toLowerCase().includes(needle));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[min(720px,90vh)] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b p-5 pb-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Everything is made up: names from generic lists, and emails, phones and IPs from ranges reserved for examples.</DialogDescription>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches.length > 0) {
                  e.preventDefault();
                  setQuery("");
                  onPick(matches[0].id);
                }
              }}
              placeholder="Search field types…"
              aria-label="Search field types"
              className="pl-9"
            />
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {matches.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No field type matches “<bdi translate="no">{query}</bdi>”. Try the Regex pattern or Template type for custom values.</p>}
          {GROUPS.map((group) => {
            const types = matches.filter((t) => t.group === group.id);
            if (types.length === 0) return null;
            return (
              <section key={group.id} aria-label={group.label}>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{group.label}</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {types.map((type) => (
                    <button
                      key={type.id}
                      type="button"
                      onClick={() => {
                        // Start the next search empty: the box used to keep the last word.
                        setQuery("");
                        onPick(type.id);
                      }}
                      aria-pressed={type.id === current}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left transition-colors hover:border-brand/60 hover:bg-brand-soft/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        type.id === current && "border-brand bg-brand-soft/60",
                      )}
                    >
                      <div className="text-sm font-medium">{type.label}</div>
                      <div className="no-ligatures mt-0.5 truncate font-mono text-xs text-muted-foreground">{type.example}</div>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
