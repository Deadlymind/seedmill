"use client";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { locale, t } from "@/i18n";
import { formatCount } from "@/lib/format";
import { decimalSign, readNumber } from "@/lib/numbers";
import { useLocale } from "@/use-locale";

type Props = {
  id?: string;
  value: number | null;
  onValue: (value: number | null) => void;
  /** The field may be empty. That means something of its own and comes back as null. */
  empty?: boolean;
  /** Whole numbers only. */
  whole?: boolean;
  min?: number;
  max?: number;
  placeholder?: string;
  /** The name of the field, where no label stands next to it. */
  label?: string;
  describedBy?: string;
  className?: string;
  /** Digits stand in groups as long as nobody types here. */
  grouped?: boolean;
};

/** Without groups of digits, so that nobody has to type around them. With the decimal sign of the language. */
const print = (value: number | null): string => (value === null ? "" : String(value).replace(".", decimalSign(locale())));

/**
 * A field for a number, to be typed or moved with the arrow keys. What somebody types stays as it is while they type, and only numbers that fit are used.
 * On leaving, the field shows the number that is in use, and says so when that is another one.
 */
export function NumberField({ id, value, onValue, empty = false, whole = false, min = -Infinity, max = Infinity, placeholder, label, describedBy, className = "", grouped = false }: Props) {
  useLocale();
  const own = useId();
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [here, setHere] = useState(false);
  const begun = useRef(false);

  const read = (typed: string): number | null => {
    const number = readNumber(typed, locale(), whole);
    return number === null ? null : whole ? Math.trunc(number) : number;
  };
  const fits = (number: number): boolean => number >= min && number <= max;
  const say = (number: number): string => (number < min ? t("The smallest number here is {min}.", { min: numeral(min) }) : t("The largest number here is {max}.", { max: numeral(max) }));

  /** Uses what was typed, as far as it can be used. */
  const settle = (typed: string) => {
    const number = read(typed);
    if (number === null) {
      if (typed.trim() === "" && empty) return;
      if (typed.trim() !== print(value)) setNote(t("That is no number, so {value} stays.", { value: print(value) || "–" }));
      return;
    }
    if (fits(number)) {
      if (number !== readNumber(typed, locale(), whole)) setNote(t("Only whole numbers fit here, so {value} is used.", { value: numeral(number) }));
      return;
    }
    onValue(Math.min(max, Math.max(min, number)));
    setNote(say(number));
  };
  const step = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && text !== null) {
      settle(text);
      setText(null);
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const by = (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1);
    const from = (text === null ? null : read(text)) ?? value ?? 0;
    // Tenths added to tenths leave a long tail of digits behind.
    const next = Math.min(max, Math.max(min, Number((from + by).toPrecision(15))));
    setText(null);
    setNote("");
    if (next !== value) onValue(next);
  };

  return (
    <span className={`number ${className}`}>
      <input
        id={id}
        className="field numbers"
        type="text"
        role="spinbutton"
        aria-valuemin={Number.isFinite(min) ? min : undefined}
        aria-valuemax={Number.isFinite(max) ? max : undefined}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? undefined : numeral(value)}
        inputMode={whole && min >= 0 ? "numeric" : "text"}
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        aria-describedby={[describedBy, note ? `${own}-note` : ""].filter(Boolean).join(" ") || undefined}
        placeholder={placeholder}
        value={text ?? (grouped && !here && value !== null ? numeral(value) : print(value))}
        onChange={(event) => {
          const now = event.currentTarget.value;
          begun.current = true;
          setText(now);
          setNote("");
          if (now.trim() === "") {
            if (empty && value !== null) onValue(null);
            return;
          }
          const number = read(now);
          if (number !== null && fits(number) && number !== value) onValue(number);
        }}
        onKeyDown={step}
        onFocus={(event) => {
          setHere(true);
          if (!grouped) return;
          // All digits are chosen, ready to be typed over. Their groups go first, because a field that gets another text lets go of the choice.
          const field = event.currentTarget;
          if (text === null) field.value = print(value);
          field.select();
          // A click sets the cursor after this. Whoever has typed by then keeps what is there.
          begun.current = false;
          requestAnimationFrame(() => begun.current || field.select());
        }}
        onBlur={() => {
          if (text !== null) settle(text);
          setText(null);
          setHere(false);
        }}
      />
      <span id={`${own}-note`} className="number-note wrong" role="status">
        {note}
      </span>
    </span>
  );
}

const numeral = (value: number): string => (Number.isInteger(value) ? formatCount(value) : new Intl.NumberFormat(locale(), { maximumFractionDigits: 6 }).format(value));

type AmountProps = {
  label: string;
  value: number;
  onValue: (value: number) => void;
  max?: number;
  /** How far one step of the slider goes. */
  step?: number;
  hint?: string;
  disabled?: boolean;
  whole?: boolean;
};

/** A share in percent, to be moved or to be typed. */
export function Amount({ label, value, onValue, max = 100, step = 1, hint, disabled, whole }: AmountProps) {
  const id = useId();
  return (
    <div className="amount">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input type="range" id={id} min={0} max={max} step={step} value={Math.min(max, value)} disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(event) => onValue(Number(event.currentTarget.value))} style={{ ["--part" as string]: `${(Math.min(max, value) / max) * 100}%` }} />
      <span className="amount-number">
        <NumberField value={value} onValue={(next) => onValue(next ?? 0)} whole={whole} min={0} max={max} label={t("{name} in percent", { name: t(label) })} />
        <span aria-hidden="true">%</span>
      </span>
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
