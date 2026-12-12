"use client";

import React, { useSyncExternalStore } from "react";
import { cornerShapeSupported, currentShape, Segmented, setCornerFallback, setShape, type ShapeDirection } from "@/components/ui";

const subscribe = (fn: () => void) => {
  window.addEventListener("lc-shape", fn);
  return () => window.removeEventListener("lc-shape", fn);
};
const readShape = () => currentShape();
const readFallback = () => document.documentElement.dataset.corner === "fallback";

const OPTIONS: readonly { id: ShapeDirection; label: string }[] = [
  { id: "a", label: "A Rounded" },
  { id: "b", label: "B Chamfer" },
  { id: "c", label: "C Hybrid" },
];

/**
 * The shape direction under review, for the whole page (and every page after it this session: the title menu and
 * Settings at /play pick it up). The same as ?shape=a|b|c in the address.
 */
export function ShapeSwitcher() {
  const shape = useSyncExternalStore(subscribe, readShape, () => "a" as ShapeDirection);
  const fallback = useSyncExternalStore(subscribe, readFallback, () => false);
  const supported = useSyncExternalStore(subscribe, cornerShapeSupported, () => true);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="lc-row-label text-lc-fog">Shape</span>
      <Segmented aria-label="Shape direction" size="sm" options={OPTIONS} value={shape} onChange={(id) => setShape(id === "a" ? null : id)} />
      <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-lc-slate hover:text-lc-chalk">
        <input
          type="checkbox"
          className="size-4 accent-lc-volt"
          checked={fallback || !supported}
          disabled={!supported}
          onChange={(e) => setCornerFallback(e.target.checked)}
        />
        {supported ? "Without corner-shape" : "This browser has no corner-shape: cuts fall back to radii"}
      </label>
      <a
        href={`/play?shape=${shape}`}
        className="text-[13px] font-semibold text-lc-slate underline decoration-lc-line underline-offset-4 hover:text-lc-chalk"
      >
        Title menu and Settings in {shape.toUpperCase()}
      </a>
    </div>
  );
}
