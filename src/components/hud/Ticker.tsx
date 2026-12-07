"use client";

import { animate } from "animejs";
import { useEffect, useRef } from "react";

/** A number that rolls to its new value instead of jumping. */
export function Ticker({
  value,
  format,
  className,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
}) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const from = shown.current;
    shown.current = value;
    if (from === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.textContent = format(value);
      return;
    }
    const state = { v: from };
    const run = animate(state, {
      v: value,
      duration: 520,
      ease: "outCubic",
      onUpdate: () => {
        node.textContent = format(state.v);
      },
      onComplete: () => {
        node.textContent = format(value);
      },
    });
    return () => {
      run.pause();
    };
  }, [value, format]);

  return (
    <span ref={el} className={className}>
      {format(value)}
    </span>
  );
}
