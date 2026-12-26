"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
export function Panel({
  title,
  close,
  children,
  className = "",
  cancel,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
  cancel?: () => void;
}) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    return () => d.close();
  }, []);
  function done() {
    const d = el.current!;
    if (d.classList.contains("shut")) return;
    d.classList.add("shut");
    setTimeout(
      close,
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 170,
    );
  }
  return (
    <dialog
      ref={el}
      aria-label={title}
      className={"detailSheet " + className}
      onClick={(e) => {
        if (e.target === el.current) done();
      }}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel?.();
        done();
      }}
    >
      <div>
        <header>
          <h3>{title}</h3>
          <button
            type="button"
            aria-label="Done"
            className="icon"
            onClick={done}
          >
            <Check />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
