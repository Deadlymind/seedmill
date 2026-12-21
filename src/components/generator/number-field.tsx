"use client";

import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null;
  onValueChange: (value: number | null) => void;
  /** Allow the field to be empty; reports null. */
  allowEmpty?: boolean;
  /** Round to a whole number. */
  integer?: boolean;
};

const parse = (text: string, integer: boolean): number | null => {
  if (text.trim() === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  return integer ? Math.trunc(n) : n;
};

/**
 * A number input that lets you type freely ("-", "1.", an empty box) and only reports
 * values that are real numbers. It follows the outside value when that changes for another
 * reason, such as undo or loading a template.
 */
export function NumberField({ value, onValueChange, allowEmpty = false, integer = false, min, max, onBlur, onFocus, ...props }: Props) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const [seen, setSeen] = useState(value);
  const [focused, setFocused] = useState(false);
  if (seen !== value) {
    setSeen(value);
    // While typing, leave the text alone: "5" on the way to "50" must not snap to the minimum.
    if (!focused && parse(text, integer) !== value) setText(value === null ? "" : String(value));
  }

  const clamp = (n: number) => {
    let out = n;
    if (typeof min === "number") out = Math.max(min, out);
    if (typeof max === "number") out = Math.min(max, out);
    return out;
  };

  return (
    <Input
      {...props}
      type="text" dir="ltr"
      inputMode={integer ? "numeric" : "decimal"}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const n = parse(next, integer);
        if (n === null) {
          if (allowEmpty && next.trim() === "") onValueChange(null);
          return;
        }
        onValueChange(clamp(n));
      }}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        // Show what is actually in use: the clamped value, or the last valid one.
        setText(value === null ? "" : String(value));
        onBlur?.(event);
      }}
    />
  );
}
