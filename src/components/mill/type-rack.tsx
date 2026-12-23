"use client";
import { Search } from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useMemo, useRef, useState } from "react";
import { Breaks } from "@/components/breaks";
import { PacketFace } from "@/components/plants/packet";
import { t } from "@/i18n";
import { pickerExample } from "@/lib/examples";
import { FIELD_TYPES, GROUPS } from "@/lib/seedmill/fields";
import { searchTypes } from "@/lib/type-search";
import { useLocale } from "@/use-locale";
import { Modal } from "./modal";

type Props = {
  title: string;
  /** The kind that the field has now. */
  current?: string;
  onPick: (type: string) => void;
  onClose: () => void;
};

/** The whole rack of packets, to add a field or to give one another kind. */
export function TypeRack({ title, current, onPick, onClose }: Props) {
  useLocale();
  const [query, setQuery] = useState("");
  const late = useDeferredValue(query);
  const found = useMemo(() => searchTypes(late), [late]);
  const list = useRef<HTMLDivElement>(null);
  const searching = late.trim() !== "";
  const shelves = searching ? [{ id: "found", label: "", types: found }] : GROUPS.map((group) => ({ ...group, types: FIELD_TYPES.filter((type) => type.group === group.id) }));

  const pick = (element: Element, type: string) => {
    element.closest("dialog")?.close();
    onPick(type);
  };
  /** The arrows go from packet to packet, up and down to the one that stands there. */
  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!event.key.startsWith("Arrow")) return;
    const all = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const from = all.indexOf(event.target as HTMLButtonElement);
    if (from < 0) return;
    event.preventDefault();
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const back = getComputedStyle(event.currentTarget).direction === "rtl";
      all[from + (forward !== back ? 1 : -1)]?.focus();
      return;
    }
    const here = all[from].getBoundingClientRect();
    let best: HTMLButtonElement | null = null;
    let least = Infinity;
    for (const one of all) {
      const box = one.getBoundingClientRect();
      const rows = forward ? box.top - here.top : here.top - box.top;
      if (rows < 8) continue;
      const far = rows * 4 + Math.abs(box.left - here.left);
      if (far < least) {
        least = far;
        best = one;
      }
    }
    best?.focus();
  };

  return (
    <Modal title={title} about="Everything is made up: names from generic lists, and emails, phones and IPs from ranges reserved for examples." onClose={onClose} className="types">
      <form
        className="types-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const first = searchTypes(query)[0];
          if (first) pick(event.currentTarget, first.id);
        }}
      >
        <Search size={20} aria-hidden="true" />
        <input
          type="search"
          className="field"
          data-search-field=""
          autoFocus
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder="Search field types…"
          aria-label="Search field types"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            list.current?.querySelector("button")?.focus();
          }}
        />
      </form>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the keys belong to the buttons inside */}
      <div ref={list} className="types-list" onKeyDown={walk}>
        {searching ? (
          <p className="unseen" role="status">
            {found.length ? t("{name} comes first. Enter takes it.", { name: t(found[0].label) }) : ""}
          </p>
        ) : null}
        {found.length === 0 ? (
          <p className="types-none" translate="no">
            {t("No field type matches “{query}”. Try the Regex pattern or Template type for custom values.", { query: late.trim() })}
          </p>
        ) : null}
        {shelves.map((shelf) =>
          shelf.types.length ? (
            <section key={shelf.id}>
              {shelf.label ? <h3>{shelf.label}</h3> : null}
              <ul>
                {shelf.types.map((type, place) => (
                  <li key={type.id}>
                    <button type="button" className="types-packet" aria-current={type.id === current ? "true" : undefined} data-first={searching && place === 0 ? "" : undefined} onClick={(event) => pick(event.currentTarget, type.id)}>
                      <PacketFace type={type.id} name={type.label} sample={<Breaks text={pickerExample(type.example)} />} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>
    </Modal>
  );
}
