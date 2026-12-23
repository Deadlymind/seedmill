"use client";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { type PointerEvent, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PacketFace } from "@/components/plants/packet";
import { cellText, FIRST_GARDEN, type Garden, RACK, schemaOf } from "@/lib/garden";
import { calm } from "@/lib/hooks";
import { compileSchema } from "@/lib/seedmill/compile";
import { type FieldGroup } from "@/lib/seedmill/types";

/** The shelves of the rack, with what people sow first in front. */
const SHELVES: readonly { group: FieldGroup; name: string }[] = [
  { group: "person", name: "People" },
  { group: "location", name: "Places" },
  { group: "datetime", name: "Date and time" },
  { group: "number", name: "Numbers" },
  { group: "text", name: "Text" },
  { group: "internet", name: "Web and tech" },
  { group: "ids", name: "IDs and keys" },
  { group: "derived", name: "Derived" },
];
const PACKETS = SHELVES.flatMap(({ group }) => RACK.filter((type) => type.group === group));
const FIRST_OF = new Map(SHELVES.map(({ group }) => [PACKETS.findIndex((type) => type.group === group), group]));

/** Row one of every kind of field, from the seed on the label. */
export function samplesOf({ seed, locale }: Pick<Garden, "seed" | "locale">): Record<string, string> {
  const kinds = PACKETS.map((type) => type.id);
  const [table] = compileSchema(schemaOf({ ...FIRST_GARDEN, seed, locale, sown: kinds })).tables;
  return Object.fromEntries(table.row(0).map((value, index) => [kinds[index], cellText(value, table.columns[index].fixed ? table.columns[index].decimals : undefined)]));
}

interface Drag {
  type: string;
  x: number;
  y: number;
  /** The place in the bed it would go to. Null outside of the bed. */
  place: number | null;
}

type Props = {
  garden: Garden;
  bed: RefObject<HTMLElement | null>;
  /** Puts a packet into the bed, at the end or at a place, or takes it out. */
  onSow: (type: string, place?: number) => void;
  onPull: (type: string) => void;
  /** Where the packet that is being carried would go. */
  onHover: (place: number | null) => void;
};

export function Rack({ garden, bed, onSow, onPull, onHover }: Props) {
  const { seed, locale, sown } = garden;
  const samples = useMemo(() => samplesOf({ seed, locale }), [seed, locale]);
  const shelf = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const start = useRef<{ type: string; x: number; y: number } | null>(null);
  const carried = useRef(false);

  const placeAt = (x: number, y: number): number | null => {
    const box = bed.current?.getBoundingClientRect();
    if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
    const heads = [...(bed.current?.querySelectorAll("[data-column]") ?? [])].map((head) => head.getBoundingClientRect());
    const turned = document.documentElement.dir === "rtl";
    const before = heads.filter((head) => (turned ? x < head.left + head.width / 2 : x > head.left + head.width / 2)).length;
    return Math.min(before, sown.length);
  };

  const move = (event: PointerEvent, type: string) => {
    const from = start.current;
    if (!from || from.type !== type) return;
    if (!carried.current && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8) return;
    if (!carried.current) event.currentTarget.setPointerCapture(event.pointerId);
    carried.current = true;
    const place = placeAt(event.clientX, event.clientY);
    setDrag({ type, x: event.clientX, y: event.clientY, place });
    onHover(place);
  };
  const end = (drop: boolean) => {
    if (drop && drag && drag.place !== null) onSow(drag.type, drag.place);
    start.current = null;
    setDrag(null);
    onHover(null);
  };
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const quit = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      start.current = null;
      setDrag(null);
      onHover(null);
    };
    window.addEventListener("keydown", quit);
    return () => window.removeEventListener("keydown", quit);
  }, [dragging, onHover]);

  const scrollTo = (left: number) => shelf.current?.scrollTo({ left, behavior: calm() ? "auto" : "smooth" });
  const show = (group: FieldGroup) => {
    const list = shelf.current;
    const first = list?.querySelector<HTMLElement>(`[data-shelf="${group}"]`);
    if (!list || !first) return;
    const from = list.firstElementChild as HTMLElement;
    scrollTo(first.offsetLeft - from.offsetLeft);
  };
  const push = (way: number) => {
    const list = shelf.current;
    if (list) scrollTo(list.scrollLeft + way * list.clientWidth * 0.8 * (document.documentElement.dir === "rtl" ? -1 : 1));
  };

  const carriedType = drag && RACK.find((type) => type.id === drag.type);
  return (
    <section className="rack" aria-label="Seed packets">
      <div className="rack-index">
        <p>Sow a packet, get a column</p>
        <div className="rack-shelves">
          {SHELVES.map(({ group, name }) => (
            <button key={group} type="button" onClick={() => show(group)}>
              {name}
            </button>
          ))}
        </div>
        <div className="rack-push">
          <button type="button" className="icon-button" aria-label="Earlier packets" title="Earlier packets" onClick={() => push(-1)}>
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label="More packets" title="More packets" onClick={() => push(1)}>
            <ChevronRight size={24} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul ref={shelf} className="rack-packets">
        {PACKETS.map((type, index) => {
          const inBed = sown.includes(type.id);
          return (
            <li key={type.id} data-shelf={FIRST_OF.get(index)}>
              <button
                type="button"
                data-once=""
                className="packet"
                aria-pressed={inBed}
                data-carried={drag?.type === type.id ? "" : undefined}
                onPointerDown={(event) => {
                  carried.current = false;
                  // A finger scrolls the rack. It sows with a tap.
                  if (event.pointerType !== "touch" && event.button === 0) start.current = { type: type.id, x: event.clientX, y: event.clientY };
                }}
                onPointerMove={(event) => move(event, type.id)}
                onPointerUp={() => end(true)}
                onPointerCancel={() => end(false)}
                onClick={() => {
                  // The end of a carry is no click.
                  if (carried.current) carried.current = false;
                  else if (inBed) onPull(type.id);
                  else onSow(type.id);
                }}
              >
                <PacketFace type={type.id} name={type.label} sample={samples[type.id]}>
                  {inBed ? (
                    <span className="packet-mark">
                      <Check size={17} strokeWidth={3} aria-hidden="true" />
                    </span>
                  ) : null}
                </PacketFace>
              </button>
            </li>
          );
        })}
        <li className="rack-rest">
          <p>Foreign keys and linked values need a second table. They grow in the generator.</p>
          <Link href="/generator/?template=shop">Open a garden with four tables</Link>
        </li>
      </ul>
      {drag && carriedType
        ? createPortal(
            <span className="packet carried" style={{ left: drag.x, top: drag.y }} data-over={drag.place === null ? undefined : ""}>
              <PacketFace type={drag.type} name={carriedType.label} sample={samples[drag.type]} />
            </span>,
            document.body,
          )
        : null}
    </section>
  );
}
