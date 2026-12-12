"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { exitDelay, motionMode } from "./motion";
import { cx, DURATION_MS } from "./styles";

/**
 * Which way the content moves on a change. `forward` (the next step, a screen deeper): the new comes in from the end
 * side and the old leaves to the start; `back`: the other way; `lateral` (tabs): forward or back by `index`, a fade
 * when it has none; `rise`: the new rises a few px into place; `fade`: opacity only. Start and end follow the writing
 * direction, so right to left mirrors them.
 */
export type TransitionDirection = "forward" | "back" | "lateral" | "rise" | "fade";

export interface ScreenTransitionProps {
  /** What is shown: a change plays the transition (in place of a `key` that remounted the content) */
  id: string | number;
  direction?: TransitionDirection;
  /** The tab's place in its row, for `lateral` */
  index?: number;
  /**
   * The direct children come in one after another, a quarter of `instant` apart up to the fifth (set `--i` on a
   * child to order it yourself). The child holding the focus shows at once.
   */
  stagger?: boolean;
  /** Classes of the box round both contents (kept `position: relative`, unless you make it absolute) */
  className?: string;
  /** Classes of each content's own box: its layout (`flex flex-col gap-4`) */
  layerClassName?: string;
  children: React.ReactNode;
}

type Side = "start" | "end" | "rise" | undefined;

interface Shown {
  id: string | number;
  index?: number;
  /** Where it comes in from; none on the first mount, which plays nothing */
  from: Side | null;
  /** Counts the changes, so a quick second one restarts the clock */
  turn: number;
}

interface Leaving {
  id: string | number;
  node: React.ReactNode;
  to: Side;
}

function sidesOf(direction: TransitionDirection, delta: number): { from: Side; to: Side } {
  const way = direction === "lateral" ? (delta > 0 ? "forward" : delta < 0 ? "back" : "fade") : direction;
  if (way === "forward") return { from: "end", to: "start" };
  if (way === "back") return { from: "start", to: "end" };
  if (way === "rise") return { from: "rise", to: undefined };
  return { from: undefined, to: undefined };
}

/**
 * A screen's content that changes in place (a title panel, the pause menu's tabs, a settings tab, a wizard step):
 * on a change of `id` the old content fades out over the same box while the new one slides a few px in and fades up,
 * in a quarter of a second at most. The new content is there and takes the focus at once (nothing waits on the
 * motion); the old is inert and hidden from screen readers while it goes, and laid over the box rather than in the
 * flow, so nothing below moves. With less motion asked for it is a plain fade; on iOS, a plain swap.
 */
export function ScreenTransition({
  id,
  direction = "fade",
  index,
  stagger = false,
  className,
  layerClassName,
  children,
}: ScreenTransitionProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>({ id, index, from: null, turn: 0 });
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  // The content as last drawn, which the old layer keeps drawing while it leaves
  const drawn = useRef(children);

  // A change of id, followed in this render so the new content is there in the same commit
  if (id !== shown.id) {
    const { from, to } = sidesOf(direction, (index ?? 0) - (shown.index ?? 0));
    const still = exitDelay("instant") > 0;
    setLeaving(still ? { id: shown.id, node: drawn.current, to } : null);
    setShown({ id, index, from: still ? from : null, turn: shown.turn + 1 });
  }

  useLayoutEffect(() => {
    drawn.current = children;
  });

  const entering = shown.from !== null;
  // Arrived: plain content again (the stagger's rules and the box's clip let go)
  useEffect(() => {
    if (!entering) return;
    const t = window.setTimeout(
      () => setShown((s) => (s.turn === shown.turn ? { ...s, from: null } : s)),
      stagger && motionMode() !== "reduce" ? DURATION_MS.fast + DURATION_MS.instant : DURATION_MS.base,
    );
    return () => window.clearTimeout(t);
  }, [entering, shown.turn, stagger]);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), exitDelay("instant"));
    return () => window.clearTimeout(t);
  }, [leaving]);

  // While they move the box clips the few px of travel, so no scrollbar flashes; a box that scrolls keeps scrolling
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    if (!entering && !leaving) {
      delete box.dataset.busy;
      return;
    }
    const from = shown.from;
    const across = from === "start" || from === "end" || leaving?.to === "start" || leaving?.to === "end";
    const overflow = getComputedStyle(box);
    const scrolls = overflow.overflowY !== "visible" && overflow.overflowY !== "clip";
    const busy = scrolls ? (across ? "scroll" : undefined) : across ? "x" : from === "rise" ? "y" : undefined;
    if (busy) box.dataset.busy = busy;
    else delete box.dataset.busy;
  }, [entering, leaving, shown.from]);

  return (
    <div ref={boxRef} className={cx("lc-st", className)}>
      <div
        key={`lc-st-${shown.id}`}
        className={cx("lc-st-layer", layerClassName)}
        data-state={entering ? "enter" : "open"}
        data-in={entering ? (shown.from ?? undefined) : undefined}
        data-stagger={stagger && entering ? "" : undefined}
      >
        {children}
      </div>
      {leaving ? (
        <div
          key={`lc-st-${leaving.id}`}
          className={cx("lc-st-layer", layerClassName)}
          data-state="exit"
          data-out={leaving.to}
          inert
          aria-hidden
        >
          {leaving.node}
        </div>
      ) : null}
    </div>
  );
}
