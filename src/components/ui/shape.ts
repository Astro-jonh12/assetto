/**
 * The shape direction under review (docs/DESIGN.md §4, globals.css "Shape directions"): A refined rounded, B motorsport
 * chamfer, C hybrid. It lives on `<html data-shape>`, so every part, the kit's and a screen's own `rounded-lc-*`
 * corners alike, takes it from the tokens with nothing passed down.
 *
 * `?shape=a|b|c` on any page sets it and keeps it for the session (sessionStorage), so `/kit?shape=b` and then
 * `/play` show the same direction; `?shape=` with nothing clears it. Without either, nothing is set and the page is A.
 * `?corner=fallback` shows how a browser without `corner-shape` draws it.
 *
 * Read when this module first loads in the browser (every kit control imports it through styles.ts), so a screen picks
 * it up without a line of its own. Free of React and safe to import on the server, where it does nothing.
 */

export type ShapeDirection = "a" | "b" | "c";

export const SHAPE_DIRECTIONS: readonly ShapeDirection[] = ["a", "b", "c"];

const KEY = "lc-shape";
const CORNER_KEY = "lc-corner";

const isShape = (v: string | null | undefined): v is ShapeDirection => v === "a" || v === "b" || v === "c";

function store(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Storage off (a private window, a sandboxed frame): the attribute still holds for this page
  }
}

function stored(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The direction the page shows now ("a" when none is set) */
export function currentShape(): ShapeDirection {
  if (typeof document === "undefined") return "a";
  const v = document.documentElement.dataset.shape;
  return isShape(v) ? v : "a";
}

/** Shows a direction and keeps it for the session; `null` goes back to the default */
export function setShape(next: ShapeDirection | null): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (next) root.dataset.shape = next;
  else delete root.dataset.shape;
  store(KEY, next);
  window.dispatchEvent(new Event("lc-shape"));
}

/** Draws the corners as a browser without `corner-shape` would (radii only), or puts the cuts back */
export function setCornerFallback(on: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (on) root.dataset.corner = "fallback";
  else delete root.dataset.corner;
  store(CORNER_KEY, on ? "fallback" : null);
  window.dispatchEvent(new Event("lc-shape"));
}

/** Whether the browser draws the cuts at all */
export const cornerShapeSupported = (): boolean =>
  typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("corner-shape", "bevel");

/** React has taken over <html> (it marks the element it hydrates): from then on an attribute of ours is no mismatch */
const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

/** Longest wait for that mark, in case a future React stops leaving it: the direction then shows anyway */
const HYDRATION_WAIT_MS = 4000;

function applyFromUrl(): void {
  const params = new URLSearchParams(window.location.search);
  if (params.has("shape")) {
    const v = params.get("shape")?.toLowerCase();
    store(KEY, isShape(v) ? v : null);
  }
  if (params.has("corner")) store(CORNER_KEY, params.get("corner") === "fallback" ? "fallback" : null);
  const shape = stored(KEY);
  const fallback = stored(CORNER_KEY) === "fallback";
  if (!isShape(shape) && !fallback) return;
  const root = document.documentElement;
  const apply = () => {
    if (isShape(shape) && !root.dataset.shape) root.dataset.shape = shape;
    if (fallback && !root.dataset.corner) root.dataset.corner = "fallback";
    window.dispatchEvent(new Event("lc-shape"));
  };
  // <html> is React's: an attribute set before it hydrates is reported as a mismatch, so the direction goes on as soon
  // as React holds the element (a page opened with ?shape= shows A for that moment)
  if (hydrated(root)) {
    apply();
    return;
  }
  const since = performance.now();
  const wait = () => {
    if (hydrated(root) || performance.now() - since > HYDRATION_WAIT_MS) apply();
    else requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

if (typeof window !== "undefined" && typeof document !== "undefined") applyFromUrl();
