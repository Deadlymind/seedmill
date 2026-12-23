"use client";
import { Search } from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useMemo, useRef, useState } from "react";
import { PacketFace } from "@/components/plants/packet";
import { t } from "@/i18n";
import { pickerExample } from "@/lib/examples";
import { FIELD_TYPES, type FieldTypeDef, GROUPS } from "@/lib/seedmill/fields";
import { useLocale } from "@/use-locale";
import { Modal } from "./modal";

/** Other words people look for. */
const ALSO: Record<string, string> = {
  row_number: "id serial primary key counter",
  auto_increment: "id serial sequence number invoice order",
  uuid_v4: "guid id",
  uuid_v7: "guid id ulid",
  foreign_key: "relation link reference parent join",
  full_name: "person customer",
  username: "login handle nickname",
  phone: "mobile telephone",
  company: "business employer organisation",
  job_title: "role position profession",
  street_address: "road house",
  city: "town place",
  region: "county province",
  postal_code: "zip postcode",
  latitude: "gps coordinate geo",
  longitude: "gps coordinate geo",
  date: "birthday day",
  datetime: "timestamp created updated",
  time: "clock hour",
  boolean: "true false flag yes no bit",
  integer: "number whole count quantity age",
  decimal: "number float double",
  currency: "money price amount cost salary",
  percentage: "rate share",
  custom_list: "enum status category choice options",
  regex: "pattern code sku",
  url: "link website address",
  ipv4: "ip address network",
  ipv6: "ip address network",
  mac: "hardware network address",
  user_agent: "browser",
  hex: "hash token secret",
  file_name: "path document",
  product_name: "article item",
  lorem_words: "text title tags",
  lorem_sentence: "text comment note",
  lorem_paragraph: "text description bio body",
  color: "colour hex",
  template: "concatenate combine join",
  formula: "computed calculate expression",
  lookup: "linked value copy join price",
};

const plain = (text: string): string => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** The kinds of fields that fit what somebody looks for, the best ones first. */
function searchTypes(query: string): readonly FieldTypeDef[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return FIELD_TYPES;
  const scored = FIELD_TYPES.flatMap((type) => {
    const names = [plain(t(type.label)), plain(type.label), type.id.replace(/_/g, " ")];
    const others = plain([type.suggestedName, ALSO[type.id] ?? "", t(GROUPS.find((group) => group.id === type.group)?.label ?? ""), type.example].join(" "));
    let score = 0;
    for (const word of words) {
      const best = Math.max(...names.map((name) => (name.startsWith(word) ? 4 : name.split(" ").some((part) => part.startsWith(word)) ? 3 : name.includes(word) ? 2 : 0)), others.split(" ").some((part) => part.startsWith(word)) ? 1.5 : others.includes(word) ? 1 : 0);
      if (!best) return [];
      score += best;
    }
    return [{ type, score }];
  });
  return scored.sort((a, b) => b.score - a.score).map((one) => one.type);
}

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
                      <PacketFace type={type.id} name={type.label} sample={pickerExample(type.example)} />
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
