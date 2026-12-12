"use client";

import React, { useEffect, useRef, useState } from "react";
import { motionMode } from "./motion";
import { cx, DURATION_MS, type DurationToken } from "./styles";

/**
 * Two ways a changing number moves (docs/DESIGN.md §10). Both draw with tabular numerals, so the width holds while the
 * digits change, and a screen reader hears only the value it ends on.
 *
 * - `RollingText`: each character that changed rolls in on its own (up when the value rose, down when it fell), the
 *   others stand still. For a value stepped one notch at a time: a stepper, a slider's read-out, a position, a lap.
 * - `CountingNumber`: the number counts from the old value to the new one. For a total that jumps: credits earned,
 *   points, a percentage filling up.
 *
 * Reduced motion: the roll fades and the count jumps. iOS, or motion off: both just change.
 */

interface Rolled {
  text: string;
  /** Per character, counted from the end, how many times it has changed (its key: a new one replays the roll) */
  turns: number[];
  dir: "up" | "down";
  /** False until the first change, so a mount never rolls */
  moved: boolean;
}

function roll(prev: Rolled, text: string, dir: "up" | "down"): Rolled {
  const turns: number[] = [];
  for (let r = 0; r < text.length; r += 1) {
    const now = text[text.length - 1 - r];
    const was = prev.text[prev.text.length - 1 - r];
    turns.push((prev.turns[r] ?? 0) + (now === was ? 0 : 1));
  }
  return { text, turns, dir, moved: true };
}

export interface RollingTextProps {
  /** What to show: the formatted value ("12", "1:23.456", "P3") */
  text: string;
  /** The value behind it, so the roll knows its way (rising rolls up); or give `dir` */
  value?: number;
  dir?: "up" | "down";
  /** Hidden from screen readers (where the control already speaks the value, as a slider's read-out) */
  decorative?: boolean;
  className?: string;
}

/**
 * The characters of a value, each that changes rolling in; aligned from the end, so units and decimals line up. A value
 * reads left to right in every language (digits, a time, a unit), so the characters keep that order right to left too.
 */
export function RollingText({ text, value, dir, decorative, className }: RollingTextProps) {
  const [state, setState] = useState<Rolled>({ text, turns: Array.from(text, () => 0), dir: "up", moved: false });
  const lastValue = useRef(value);
  if (state.text !== text) {
    const way = dir ?? (value !== undefined && lastValue.current !== undefined && value < lastValue.current ? "down" : "up");
    setState(roll(state, text, way));
  }
  useEffect(() => {
    lastValue.current = value;
  }, [value]);

  const chars = Array.from(state.text);
  return (
    <span className={cx("inline-flex tabular-nums", className)}>
      <span aria-hidden dir="ltr" className="inline-flex">
        {chars.map((c, i) => {
          const r = chars.length - 1 - i;
          const turn = state.turns[r] ?? 0;
          return (
            <span key={`${r}:${turn}`} className="lc-roll-slot whitespace-pre">
              <span className={state.moved && turn > 0 ? "lc-roll-in" : "inline-block"} data-dir={state.dir}>
                {c}
              </span>
            </span>
          );
        })}
      </span>
      {decorative ? null : <span className="sr-only">{text}</span>}
    </span>
  );
}

export interface CountingNumberProps {
  value: number;
  /** Turns the number in flight into text (default: `decimals` places) */
  format?: (value: number) => string;
  decimals?: number;
  /** Where it counts from when it first shows (a total earned counts up from 0); by default it shows the value at once */
  from?: number;
  /** How long a count takes (default `slow`, 300 ms; `scene` for a results total) */
  duration?: DurationToken;
  /** Hidden from screen readers (where the words around it already say the value) */
  decorative?: boolean;
  className?: string;
}

/** The house curve's shape for a count: fast off the mark, settling into the value */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * A number that counts to its new value. It writes straight to the page while it counts (no render per frame) and
 * stops the moment it lands: nothing runs while the value stands still.
 */
export function CountingNumber({ value, format, decimals = 0, from, duration = "slow", decorative, className }: CountingNumberProps) {
  const show = (n: number) => (format ? format(n) : n.toFixed(decimals));
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? value);
  const frame = useRef(0);
  const fmt = useRef(show);
  fmt.current = show;
  // React renders the first text only and never touches it again; the count rewrites that same text node
  const [initial] = useState(() => show(from ?? value));
  const write = (n: number) => {
    const node = ref.current?.firstChild;
    if (node) node.nodeValue = fmt.current(n);
  };

  // A new format (the language changed) redraws the number where it stands
  useEffect(() => {
    if (!frame.current) write(shown.current);
  });

  useEffect(() => {
    const start = shown.current;
    const target = value;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (start === target || motionMode() !== "full") {
      shown.current = target;
      write(target);
      return;
    }
    const ms = DURATION_MS[duration];
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / ms);
      const n = t >= 1 ? target : start + (target - start) * easeOut(t);
      shown.current = n;
      write(n);
      frame.current = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `write` reads refs only
  }, [value, duration]);

  return (
    <span className={cx("tabular-nums", className)}>
      {/* The first paint, the server's too, shows where it starts; the effect counts from there */}
      <span ref={ref} aria-hidden>
        {initial}
      </span>
      {decorative ? null : <span className="sr-only">{show(value)}</span>}
    </span>
  );
}
