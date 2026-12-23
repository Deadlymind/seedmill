"use client";
import { useEffect } from "react";

/** A press belongs to the one before when it comes this soon after it (ms) and this close to it (px). */
const SOON = 500;
const CLOSE = 24;
const PRESSABLE = "button, a, summary, label, input, select, textarea, [role=button], dialog";

const pressable = (target: Element | EventTarget | null): Element | null => (target instanceof Element ? target.closest(PRESSABLE) : null);
/** A button that opens a menu would close it again with the second click. */
const once = (element: Element | null): boolean => element?.matches("[data-once], [popovertarget]") ?? false;
const nameOf = (element: Element): string => element.getAttribute("aria-label") ?? element.textContent ?? "";
/** The same button, also when the page has made it anew in the meantime, for the next column for instance. */
const same = (one: Element | null, other: Element | null): boolean => one === other || (one !== null && other !== null && one.tagName === other.tagName && nameOf(one) === nameOf(other));

/**
 * Many people click everything twice, and some hands do so without wanting to. The second click must not reach what has
 * taken the place of the first button in the meantime: "Cancel" stands where "Download" was, and a page appears below a
 * window that has just closed. And where one press is meant (data-once: delete, duplicate, download; and all that open
 * a menu), the second one must not do it again. Buttons that count every press, such as "Undo" or "Move to the right",
 * carry no mark.
 * The same goes for the Enter key when it is held down.
 */
export function useSecondPress(): void {
  useEffect(() => {
    let time = Number.NEGATIVE_INFINITY;
    let x = 0;
    let y = 0;
    let first: Element | null = null;
    /** Between the press and its click. A field that loses the focus reports its change here. */
    let down = false;
    let spare = false;
    let held: Element | null = null;
    const stop = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onPointer = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const element = pressable(event.target);
      const again = event.timeStamp - time < SOON && Math.hypot(event.clientX - x, event.clientY - y) < CLOSE;
      time = event.timeStamp;
      down = true;
      spare = false;
      if (!again) {
        first = element;
        x = event.clientX;
        y = event.clientY;
      } else if (!same(element, first)) {
        // Somebody who has missed a button and corrects that finds the first one still in its place.
        spare = first !== null && pressable(document.elementFromPoint(x, y)) !== first;
      } else if (once(element)) {
        spare = true;
        // Only this one is ignored: whoever wants to delete five columns in a hurry can do so.
        time = Number.NEGATIVE_INFINITY;
      }
    };
    const onClick = (event: MouseEvent) => {
      // A click that comes from the keyboard or from the page itself has no count. The page clicks on a file that is
      // ready, and that may be just between a press and its click.
      if (!event.detail) return;
      if (spare) stop(event);
      spare = false;
      down = false;
    };
    // Whoever has chosen or typed something in between begins anew.
    const onChange = () => {
      if (!down) time = Number.NEGATIVE_INFINITY;
    };
    const onKey = (event: KeyboardEvent) => {
      time = Number.NEGATIVE_INFINITY;
      if (event.key !== "Enter") return;
      const element = pressable(event.target);
      if (!event.repeat) held = element;
      else if (!same(element, held) || once(element)) stop(event);
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("input", onChange, true);
    window.addEventListener("change", onChange, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("input", onChange, true);
      window.removeEventListener("change", onChange, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
}
