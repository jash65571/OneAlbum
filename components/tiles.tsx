"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Media } from "./model";

// Every responsive column count divides 36, so a batch always ends on a row.
// Filtering, range selection and the viewer keep using the complete ordered list.
const batchSize = 36;
export const windowThreshold = 180;
type Props = { items: Media[]; children: (item: Media) => ReactNode };

function Batch({ items, children, first }: { first: number } & Props) {
  const root = useRef<HTMLDivElement>(null);
  const [near, show] = useState(first === 0);
  const [focused, keep] = useState(false);
  useEffect(() => {
    const el = root.current!;
    if (!("IntersectionObserver" in window)) {
      show(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => show(entry.isIntersecting),
      { rootMargin: "1100px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={root}
      className="tiles tileBatch"
      role="group"
      aria-label={`Files ${first + 1} to ${first + items.length}`}
      onFocusCapture={() => keep(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) keep(false);
      }}
    >
      {near || focused ? (
        items.map(children)
      ) : (
        <button
          type="button"
          className="batchPlaceholder"
          aria-label={"Show files starting at " + (first + 1)}
          onFocus={() =>
            requestAnimationFrame(() =>
              root.current
                ?.querySelector<HTMLButtonElement>(".mediaBtn")
                ?.focus({ preventScroll: true }),
            )
          }
        />
      )}
    </div>
  );
}
export function Tiles({
  items,
  featured,
  children,
}: Props & { featured: boolean }) {
  if (items.length < windowThreshold)
    return (
      <div className={"tiles" + (featured ? " featured" : "")}>
        {items.map(children)}
      </div>
    );
  const batches = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    // The last partial batch is small and uses its natural row count.
    batches.push(
      batch.length < batchSize ? (
        <div className="tiles tileBatch" key={i}>
          {batch.map(children)}
        </div>
      ) : (
        <Batch key={i} first={i} items={batch}>
          {children}
        </Batch>
      ),
    );
  }
  return <div className="tileWindow">{batches}</div>;
}
