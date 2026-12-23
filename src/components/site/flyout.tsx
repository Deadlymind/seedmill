"use client";
import { type ReactNode, useId, useRef } from "react";

type Props = {
  /** Name of the button when it shows only an icon. */
  label?: string;
  button: ReactNode;
  className?: string;
  sheetClass?: string;
  /** Name of the sheet, for screen readers. */
  title: string;
  disabled?: boolean;
  children: ReactNode;
};

/** A button with a sheet below it. The browser closes the sheet on Escape and on a click elsewhere. */
export function Flyout({ label, button, className, sheetClass = "", title, disabled, children }: Props) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  const place = () => {
    const box = opener.current?.getBoundingClientRect();
    const element = sheet.current;
    if (!box || !element) return;
    const { innerWidth: width, innerHeight: height } = window;
    const { style } = element;
    // Below the button, or above it when it stands at the foot of the window.
    const above = box.top > height * 0.6;
    style.top = above ? "auto" : `${box.bottom + 6}px`;
    style.bottom = above ? `${height - box.top + 6}px` : "auto";
    style.maxHeight = `${Math.max(200, (above ? box.top : height - box.bottom) - 14)}px`;
    // It hangs from the side of the button that is closer to the edge of the window. On a phone it may need all the width there is.
    const fromRight = box.left + box.width / 2 > width / 2;
    const edge = width < 520 ? 8 : Math.max(8, fromRight ? width - box.right : box.left);
    style.left = fromRight ? "auto" : `${edge}px`;
    style.right = fromRight ? `${edge}px` : "auto";
  };

  return (
    <>
      <button ref={opener} type="button" className={className} popoverTarget={id} aria-label={label} title={label} aria-haspopup="dialog" disabled={disabled}>
        {button}
      </button>
      <div
        ref={sheet}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title}
        className={`flyout ${sheetClass}`}
        onBeforeToggle={(event) => {
          if (event.newState === "open") place();
        }}
      >
        {children}
      </div>
    </>
  );
}

/** Closes the sheet that contains this element. */
export function closeFlyout(element: Element): void {
  element.closest<HTMLElement>("[popover]")?.hidePopover();
}
