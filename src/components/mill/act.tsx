"use client";
import type { ComponentProps } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";

type Props = ComponentProps<"button"> & {
  /** Why it cannot do its work now, in English. Null or nothing when it can. */
  reason?: string | null | false;
};

/** A button for one thing at a time (see second-press.ts). It says why it does nothing: beside the cursor, to a screen reader, and to a finger that presses it. */
export function Act({ reason, title, onClick, ...rest }: Props) {
  return <button type="button" data-once="" {...rest} aria-disabled={reason ? true : undefined} title={reason || title} onClick={(event) => (reason ? toast(t(reason)) : onClick?.(event))} />;
}
