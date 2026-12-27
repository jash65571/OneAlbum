"use client";
import { useState, useRef, useEffect, useMemo, type MouseEvent } from "react";
import { type Media } from "./model";

export function spanSelection(
  previous: Set<string>,
  ids: string[],
  first: number,
  last: number,
  add: boolean,
) {
  const result = new Set(previous);
  for (let i = Math.min(first, last); i <= Math.max(first, last); i++) {
    if (add) result.add(ids[i]);
    else result.delete(ids[i]);
  }
  return result;
}

export function usePicking(
  list: Media[],
  onDelete: (files: Media[]) => void,
  disabled = false,
) {
  const [picked, set] = useState(new Set<string>()),
    [active, activate] = useState(false);
  const anchor = useRef(""),
    root = useRef<HTMLDivElement>(null);
  const ids = useMemo(() => list.map((m) => m.id), [list]);
  const selected = useMemo(
    () => list.filter((m) => picked.has(m.id)),
    [list, picked],
  );
  const latest = useRef({ ids, picked, active });
  latest.current = { ids, picked, active };
  // Only visible results can participate in a bulk action.
  useEffect(() => {
    if (picked.size !== selected.length)
      set(new Set(selected.map((m) => m.id)));
    if (!ids.includes(anchor.current)) anchor.current = "";
    if (!ids.length && active) activate(false);
  }, [picked, selected.length, ids, active]);
  function clear() {
    activate(false);
    set(new Set());
    anchor.current = "";
  }
  function group(entries: Media[]) {
    const next = new Set(picked);
    const all = entries.every((m) => next.has(m.id));
    for (const m of entries) all ? next.delete(m.id) : next.add(m.id);
    activate(true);
    set(next);
    anchor.current = entries[0]?.id || "";
  }
  function toggle(m: Media, e: MouseEvent) {
    const start = ids.indexOf(anchor.current);
    if (e.shiftKey && start >= 0) {
      set(spanSelection(picked, ids, start, ids.indexOf(m.id), true));
      activate(true);
    } else group([m]);
  }
  const cancel = useRef<null | (() => void)>(null);
  useEffect(() => {
    if (disabled) return;
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector("dialog[open],.menuOpen") ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            e.target.closest("input,select,textarea")))
      )
        return;
      if (e.key === "Escape") {
        cancel.current?.();
        clear();
      }
      if (
        e.key.toLowerCase() === "a" &&
        (e.ctrlKey || e.metaKey) &&
        ids.length
      ) {
        e.preventDefault();
        activate(true);
        set(new Set(ids));
        anchor.current = ids[0];
      }
      if (e.key === "Delete" && selected.length && !e.repeat)
        onDelete(selected);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (disabled) return;
    const el = root.current!;
    let drag: {
      from: number;
      last: number;
      ids: string[];
      base: Set<string>;
      add: boolean;
      x: number;
      y: number;
      live: boolean;
      touch: boolean;
      pointer: number;
    } | null = null;
    let timer = 0,
      frame = 0,
      beforeFrame = 0,
      moved = false,
      block = false;
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      moved = false;
      beforeFrame = 0;
      drag = null;
      el.classList.remove("sweeping");
    };
    cancel.current = stop;
    const paint = (index: number) => {
      if (!drag || index < 0 || drag.last === index) return;
      drag.last = index;
      set(spanSelection(drag.base, drag.ids, drag.from, index, drag.add));
    };
    const hit = () => {
      if (!drag) return;
      const { x, y, ids } = drag;
      for (const element of document.elementsFromPoint(
        x,
        Math.max(0, Math.min(y, innerHeight - 1)),
      )) {
        if (
          element instanceof HTMLElement &&
          element.dataset.pick &&
          el.contains(element)
        ) {
          paint(ids.indexOf(element.dataset.pick));
          return;
        }
      }
    };
    const scroll = (time: number) => {
      if (!drag?.live) return;
      const ratio = beforeFrame
        ? Math.min(2, (time - beforeFrame) / (1000 / 60))
        : 1;
      beforeFrame = time;
      const speed =
        drag.y < 114 ? drag.y - 114 : Math.max(0, drag.y - innerHeight + 84);
      if (speed) {
        const before = scrollY;
        window.scrollBy({
          top: ratio * Math.max(-22, Math.min(22, speed * 0.27)),
          behavior: "instant",
        });
        if (before !== scrollY) moved = true;
      }
      if (moved) hit();
      moved = false;
      frame = requestAnimationFrame(scroll);
    };
    const begin = () => {
      if (!drag || drag.live) return;
      block = true;
      drag.live = true;
      el.classList.add("sweeping");
      anchor.current = drag.ids[drag.from];
      activate(true);
      paint(drag.from);
      frame = requestAnimationFrame(scroll);
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary) {
        stop();
        return;
      }
      stop();
      block = false;
      if (
        e.button !== 0 ||
        !(e.target instanceof Element) ||
        !e.target.closest(".mediaBtn,.pickDot")
      )
        return;
      const id = e.target.closest<HTMLElement>("[data-pick]")?.dataset.pick;
      if (!id) return;
      const { ids, picked } = latest.current,
        from = ids.indexOf(id);
      if (from < 0) return;
      const touch = e.pointerType === "touch";
      drag = {
        from,
        last: -1,
        ids,
        base: picked,
        add: !picked.has(id),
        x: e.clientX,
        y: e.clientY,
        live: false,
        touch,
        pointer: e.pointerId,
      };
      if (touch) timer = window.setTimeout(begin, 350);
    };
    const move = (x: number, y: number) => {
      if (!drag) return;
      if (!drag.live) {
        const dx = Math.abs(drag.x - x),
          dy = Math.abs(drag.y - y);
        if (dx + dy < 8) return;
        if (drag.touch && (!latest.current.active || dy > dx)) {
          stop();
          return;
        }
        begin();
      }
      drag.x = x;
      drag.y = y;
      moved = true;
    };
    const pointer = (e: PointerEvent) => {
      if (!drag || drag.pointer !== e.pointerId || drag.touch) return;
      if (!e.buttons) {
        stop();
        return;
      }
      move(e.clientX, e.clientY);
    };
    // Wait for a deliberate hold or a horizontal sweep in Select mode.
    // Ordinary vertical swipes remain native page scrolling.
    const touch = (e: TouchEvent) => {
      if (!drag?.touch) return;
      if (e.touches.length !== 1 || !e.cancelable) {
        stop();
        return;
      }
      move(e.touches[0].clientX, e.touches[0].clientY);
      if (drag?.live) e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (drag?.pointer !== e.pointerId) return;
      if (drag.live && moved) hit();
      stop();
    };
    const click = (e: globalThis.MouseEvent) => {
      if (block && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        block = false;
      }
    };
    const context = (e: Event) => {
      if (drag?.touch || drag?.live) e.preventDefault();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("touchmove", touch, { passive: false });
    el.addEventListener("click", click, true);
    el.addEventListener("contextmenu", context);
    window.addEventListener("pointermove", pointer);
    window.addEventListener("pointercancel", up);
    window.addEventListener("pointerup", up);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("touchmove", touch);
      el.removeEventListener("click", click, true);
      el.removeEventListener("contextmenu", context);
      window.removeEventListener("pointermove", pointer);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("blur", stop);
    };
  }, [disabled]);
  return { picked, selected, root, active, clear, activate, toggle, group };
}
