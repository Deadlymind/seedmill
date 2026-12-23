"use client";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

type Props = {
  title: ReactNode;
  /** Stands under the title. */
  about?: ReactNode;
  onClose: () => void;
  className?: string;
  children: ReactNode;
};

/** A window over the page. Escape, the cross and a click beside it close it, and the focus goes back to where it was. */
export function Modal({ title, about, onClose, className = "", children }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={id}
      onClose={onClose}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && event.button === 0) event.currentTarget.close();
      }}
    >
      <div className="modal-body">
        <header className="modal-head">
          <div>
            <h2 id={id}>{title}</h2>
            {about ? <p>{about}</p> : null}
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Closes the window that this element stands in. */
export const closeModal = (element: Element | null): void => element?.closest("dialog")?.close();
