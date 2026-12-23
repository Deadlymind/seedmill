"use client";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from "react";
import { NumberField } from "@/components/mill/number-field";
import { t } from "@/i18n";
import { formatBytes, rowCount } from "@/lib/format";
import { FEWEST_ROWS, MOST_ROWS, ROWS_PER_TURN } from "@/lib/garden";
import { calm } from "@/lib/hooks";
import { useLocale } from "@/use-locale";

const PADDLES = 12;
const SPOKES = 6;
const clamp = (rows: number) => Math.min(MOST_ROWS, Math.max(FEWEST_ROWS, rows));

/** The mill wheel. A turn sows a thousand rows, a turn back takes them out again. The number in its hub can be typed. */
export function Wheel({ rows, bytes, onRows }: { rows: number; bytes: number | null; onRows: (rows: number) => void }) {
  useLocale();
  const wheel = useRef<HTMLDivElement>(null);
  const hold = useRef<{ angle: number; rows: number } | null>(null);
  const spin = useRef(0);
  /** Where it stops, while it turns by itself. */
  const goal = useRef<number | null>(null);
  const latest = useRef({ rows, onRows });
  useEffect(() => {
    latest.current = { rows, onRows };
  });
  useEffect(() => () => cancelAnimationFrame(spin.current), []);

  const angleOf = (event: PointerEvent) => {
    const box = wheel.current?.getBoundingClientRect();
    return box ? (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI : 0;
  };
  const halt = () => {
    cancelAnimationFrame(spin.current);
    goal.current = null;
  };
  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    halt();
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current = { angle: angleOf(event), rows };
  };
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const held = hold.current;
    if (!held) return;
    const angle = angleOf(event);
    // The short way round, so that the step across the left side is no jump.
    const turned = ((angle - held.angle + 540) % 360) - 180;
    held.angle = angle;
    held.rows = clamp(held.rows + (turned / 360) * ROWS_PER_TURN);
    onRows(clamp(Math.round(held.rows / 10) * 10));
  };
  const release = () => {
    hold.current = null;
  };

  const press = (event: KeyboardEvent) => {
    const big = event.shiftKey ? 10 : 1;
    const steps: Record<string, number> = { ArrowUp: 100 * big, ArrowRight: 100 * big, ArrowDown: -100 * big, ArrowLeft: -100 * big, PageUp: 10_000, PageDown: -10_000, Home: -MOST_ROWS, End: MOST_ROWS };
    const step = steps[event.key];
    if (step === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    halt();
    // To the next full hundred, also after somebody has typed a number in between.
    onRows(clamp((step > 0 ? Math.floor((rows + step) / 100) : Math.ceil((rows + step) / 100)) * 100));
  };

  const type = (next: number) => {
    halt();
    onRows(next);
  };

  const turnOnce = () => {
    cancelAnimationFrame(spin.current);
    const from = latest.current.rows;
    // Pressed again while it still turns, it makes two whole turns.
    const to = clamp((goal.current ?? from) + ROWS_PER_TURN);
    if (calm()) {
      onRows(to);
      return;
    }
    goal.current = to;
    const start = performance.now();
    const step = (now: number) => {
      const part = Math.min(1, (now - start) / 1100);
      const eased = part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2;
      latest.current.onRows(part === 1 ? to : Math.round((from + (to - from) * eased) / 10) * 10);
      if (part < 1) spin.current = requestAnimationFrame(step);
      else goal.current = null;
    };
    spin.current = requestAnimationFrame(step);
  };

  const size = bytes === null ? t("counting") : t("{size} as CSV", { size: formatBytes(bytes) });
  return (
    <div className="mill">
      <div className="wheel-frame">
        <div
          ref={wheel}
          className="wheel"
          role="slider"
          tabIndex={0}
          aria-label="Rows"
          aria-orientation="vertical"
          aria-valuemin={FEWEST_ROWS}
          aria-valuemax={MOST_ROWS}
          aria-valuenow={rows}
          aria-valuetext={`${rowCount(rows)}, ${size}`}
          onPointerDown={grab}
          onPointerMove={pull}
          onPointerUp={release}
          onPointerCancel={release}
          onKeyDown={press}
        >
          <svg viewBox="-150 -150 300 300" aria-hidden="true" style={{ rotate: `${(rows / ROWS_PER_TURN) * 360}deg` }}>
            <g className="wheel-paddles">
              {Array.from({ length: PADDLES }, (_, i) => (
                <path key={i} d="M-11 -147H9L12 -112H-9Z" transform={`rotate(${(i * 360) / PADDLES})`} />
              ))}
            </g>
            <g className="wheel-spokes">
              {Array.from({ length: SPOKES }, (_, i) => (
                <path key={i} d="M0 -118V-60" transform={`rotate(${(i * 360) / SPOKES})`} />
              ))}
            </g>
            <circle className="wheel-rim" r="116" />
            <circle className="wheel-line" r="116" />
            <circle className="wheel-knob" cx="0" cy="-116" r="17" />
            <circle className="wheel-pin" cx="0" cy="-116" r="5" />
          </svg>
        </div>
        <div className="wheel-hub">
          <label>
            Rows
            <NumberField className="wheel-count" label="Rows" grouped whole min={FEWEST_ROWS} max={MOST_ROWS} value={rows} onValue={(next) => next !== null && type(next)} />
          </label>
          <span className="wheel-size" translate="no">
            {size}
          </span>
        </div>
      </div>
      <button type="button" className="btn" onClick={turnOnce} disabled={rows >= MOST_ROWS}>
        Turn the wheel once
      </button>
      <p>{rows >= MOST_ROWS ? "The wheel stops here. The generator goes up to 10 million rows." : "Each turn sows 1,000 more rows."}</p>
    </div>
  );
}
