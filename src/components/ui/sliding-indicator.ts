"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { motionMode } from "./motion";
import { DURATION_MS } from "./styles";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The house curve, for the size of the marker (a spring overshooting a size reads as a wobble) */
const EASE_ENTER = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** The marker's box as drawn this frame, mid-glide included, in its own px */
function drawnBox(el: HTMLElement): Box {
  const cs = getComputedStyle(el);
  const t = cs.translate === "none" ? [0, 0] : cs.translate.split(" ").map(parseFloat);
  const s = cs.scale === "none" ? [1, 1] : cs.scale.split(" ").map(parseFloat);
  const sx = s[0] ?? 1;
  const sy = s[1] ?? sx;
  return { x: t[0] ?? 0, y: t[1] ?? 0, w: parseFloat(cs.width) * sx, h: parseFloat(cs.height) * sy };
}

const same = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

function springCurve(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--ease-lc-spring").trim();
  return v || EASE_ENTER;
}

/**
 * One chosen marker for a group of options (Segmented, Tabs, NavList) that slides from the old choice to the new one,
 * in place of each option switching its own fill. It marks the choice, never the cursor: the volt stays on the option
 * under the cursor and lands at once. It glides when the choice changes by a press or from outside the group (the
 * shoulder buttons switching tabs while the cursor is in the pane); a key or pad move inside the group puts it under
 * the cursor at once, and so do reduced motion and iOS.
 *
 * Placed by the option's layout box (offsetLeft / offsetTop / offsetWidth / offsetHeight): px of the group's own space,
 * so it holds inside a zoomed menu root, right to left, scrolled, and across the rows of a strip that wraps. It moves
 * on transform only (translate, and scale from the old size to the new), with the Web Animations API, and is placed
 * again without a glide when an option or the group changes size (a label swapped by the language, a font arriving).
 *
 * Until it has been placed, `ready` is false and the chosen option keeps its own fill, so the first paint, the server's
 * included, never shows the choice unmarked.
 */
export function useSlidingIndicator(
  trackRef: React.RefObject<HTMLElement | null>,
  /** Finds the chosen option inside the group */
  selector: string,
  /** Changes whenever the choice does (the value) */
  choice: string,
  /** Changes whenever the set of options does, so each is watched for its size */
  itemsKey: string,
): { indicatorRef: React.RefObject<HTMLSpanElement | null>; ready: boolean } {
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const last = useRef<Box | null>(null);
  const [ready, setReady] = useState(false);

  const place = useCallback(
    (glide: boolean): boolean => {
      const track = trackRef.current;
      const marker = indicatorRef.current;
      if (!track || !marker) return false;
      const item = track.querySelector<HTMLElement>(selector);
      // Nothing chosen, or not laid out (a hidden panel): nothing to mark
      if (!item || item.offsetParent === null) {
        marker.style.visibility = "hidden";
        last.current = null;
        return false;
      }
      const box: Box = { x: item.offsetLeft, y: item.offsetTop, w: item.offsetWidth, h: item.offsetHeight };
      const prev = last.current;
      if (prev && same(prev, box) && marker.style.visibility === "visible") return true;
      const running = marker.getAnimations();
      // Mid-glide, a new choice starts from where the marker is drawn now, not from where it was going
      const from = glide && prev ? (running.length ? drawnBox(marker) : prev) : null;
      for (const a of running) a.cancel();
      last.current = box;
      marker.style.width = `${box.w}px`;
      marker.style.height = `${box.h}px`;
      marker.style.translate = `${box.x}px ${box.y}px`;
      marker.style.scale = "1";
      marker.style.visibility = "visible";

      const active = document.activeElement;
      const input = document.documentElement.dataset.input;
      // A key or pad move inside the group: the cursor lands at once, so the choice under it does too
      const cursorMove = Boolean(active && track.contains(active)) && (input === "keyboard" || input === "pad");
      if (!from || same(from, box) || cursorMove || motionMode() !== "full" || typeof marker.animate !== "function") return true;
      const options = { duration: DURATION_MS.base, fill: "none" as const };
      try {
        marker.animate([{ translate: `${from.x}px ${from.y}px` }, { translate: `${box.x}px ${box.y}px` }], {
          ...options,
          easing: springCurve(),
        });
      } catch {
        // A browser without linear() easings: the house curve
        marker.animate([{ translate: `${from.x}px ${from.y}px` }, { translate: `${box.x}px ${box.y}px` }], {
          ...options,
          easing: EASE_ENTER,
        });
      }
      if (from.w !== box.w || from.h !== box.h) {
        marker.animate([{ scale: `${from.w / box.w} ${from.h / box.h}` }, { scale: "1 1" }], { ...options, easing: EASE_ENTER });
      }
      return true;
    },
    [trackRef, selector],
  );

  // The choice changed: glide to it (placed at once the first time)
  const placedOnce = useRef(false);
  useLayoutEffect(() => {
    const placed = place(placedOnce.current);
    if (placed) {
      placedOnce.current = true;
      setReady(true);
    }
  }, [place, choice, itemsKey]);

  // An option or the group changed size, or the display font arrived: placed again where it belongs, without a glide
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    let live = true;
    const ro = new ResizeObserver(() => {
      if (live && place(false)) setReady(true);
    });
    ro.observe(track);
    for (const el of Array.from(track.children)) if (el !== indicatorRef.current) ro.observe(el);
    document.fonts?.ready.then(() => {
      if (live) place(false);
    });
    return () => {
      live = false;
      ro.disconnect();
    };
  }, [trackRef, place, itemsKey]);

  return { indicatorRef, ready };
}
