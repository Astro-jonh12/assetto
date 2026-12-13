import type React from "react";
import type { PadButtonName } from "./prompts/PadGlyph";

/*
 * The notification store (docs/DESIGN.md "Notifications and prompts"): one queue for status toasts, notices and
 * one-time prompts, with slots, priorities, dedupe and timing. Plain TypeScript, so the session and other non-React
 * code can call `notify()`; React reads it through `useNotifications` and draws it with `NotificationCentre`.
 *
 * Nothing runs while idle: one timer for the soonest thing due (an expiry, a stale wait, a slot freeing up) and a
 * `visibilitychange` listener, both only while the store holds something. Safe to import on the server: no window,
 * document or storage is touched until something is shown.
 */

/** What a message means, by icon and hairline (never by fill): the semantic tokens follow the colour-blind palettes */
export type NotificationTone = "neutral" | "info" | "success" | "caution" | "danger";
/** `urgent` jumps a full queue; `low` never displaces anything and is dropped when it goes stale */
export type NotificationPriority = "low" | "normal" | "urgent";
/** `top`: status toasts; `bottom`: one prompt at a time; any other name is a slot a host draws in its own container */
export type NotificationSlotName = "top" | "bottom" | (string & {});
/** How it went: the timer, the player (close, Esc, Back), an action, a swipe, a newer one taking its place, ... */
export type DismissReason = "timeout" | "user" | "action" | "swipe" | "replaced" | "stale" | "program";

export interface NotificationAction {
  label: string;
  /**
   * Runs inside the press itself (a pointer click, Enter, pad A), so it keeps the press's user activation: WebHID's
   * `requestDevice` and fullscreen need that
   */
  onPress: () => void;
  /** Default: the first action `secondary` in a toast and `primary` in a prompt, the second `ghost` */
  variant?: "primary" | "secondary" | "ghost";
  /** Stays up after the press (default: the press dismisses it, as "action") */
  keepOpen?: boolean;
}

/** A key cap or pad glyph shown in a prompt, following the input in use ("Hold [C]" / "Hold [Y]") */
export interface InputHintSpec {
  /** Keys as text ("C", "Alt + N", "← →"); letters name physical keys and show as printed on this keyboard */
  keys?: string;
  /** The pad button for the same thing */
  pad?: PadButtonName;
  /** A verb before the glyph ("Hold") */
  label?: string;
}

export interface NotificationInput {
  /** A stable id: notifying again with an id that is still up updates it in place (a download's progress) */
  id?: string;
  /** Dedupe: firing again while one with this key is up refreshes its timer and counts it (×2) instead of stacking */
  key?: string;
  /** After one with this key has gone, firing it again within this long (ms) is dropped (a low frame rate repeating) */
  cooldownMs?: number;
  slot?: NotificationSlotName;
  tone?: NotificationTone;
  priority?: NotificationPriority;
  title: React.ReactNode;
  /** A second line, quieter */
  detail?: React.ReactNode;
  /** Replaces the tone's own icon (an `<Icon>`) */
  icon?: React.ReactNode;
  /** 0..1, or `"indeterminate"` for work with no measure yet */
  progress?: number | "indeterminate" | null;
  /** Up to two (a third is ignored): "Cap to 30 fps", "Not now" */
  actions?: readonly NotificationAction[];
  /** Key cap or pad glyph hint (prompts) */
  hint?: InputHintSpec;
  /** ms on screen (the timer runs only while it shows and nothing holds it); `null` stays until dismissed */
  duration?: number | null;
  /** ms it may wait in a queue before it is dropped as stale (default: 10 s for low priority, else no limit) */
  ttl?: number | null;
  /**
   * May show while driving (`setQuiet(true)`): compact, in the top slot, without its actions. Default: a top-slot
   * message with no actions that is not low priority. A prompt held back meanwhile shows once the drive is paused.
   */
  driving?: boolean;
  /** A close button, or "Not now" on a prompt (default: on for a prompt, and for a toast nothing else would end) */
  dismissible?: boolean;
  /**
   * Shown once on this device: a localStorage key (`onceSeen`). `when: "dismissed"` (default) marks it as the player
   * ends it (close, Esc, a swipe or an action); `"shown"` as soon as it shows (it goes by itself and is not offered again)
   */
  once?: string | { key: string; when?: "dismissed" | "shown" };
  onDismiss?: (reason: DismissReason) => void;
  /** What a screen reader says, when the title is not plain text */
  announce?: string;
}

/** One message as the renderer reads it: immutable, replaced whenever it changes */
export interface NotificationItem {
  readonly id: string;
  readonly key: string | null;
  /** The slot it asked for */
  readonly slot: NotificationSlotName;
  /** Where it is drawn now: a driving-friendly prompt moves to the top while quiet */
  readonly place: NotificationSlotName;
  readonly tone: NotificationTone;
  readonly priority: NotificationPriority;
  readonly title: React.ReactNode;
  readonly detail: React.ReactNode;
  readonly icon: React.ReactNode;
  readonly progress: number | "indeterminate" | null;
  readonly actions: readonly NotificationAction[];
  readonly hint: InputHintSpec | null;
  readonly dismissible: boolean;
  readonly driving: boolean;
  readonly announce: string | null;
  readonly status: "shown" | "waiting";
  /** Times it has fired while up (dedupe) */
  readonly count: number;
  /** Bumped when its title changes, so the renderer announces it again (never on a timer, a detail or progress tick) */
  readonly said: number;
  /** Order it came to the front in: the stack draws the highest first */
  readonly order: number;
  /** Its timer: the whole run (ms), what was left (ms) as of `at`, and whether it is counting down now */
  readonly total: number | null;
  readonly left: number | null;
  readonly running: boolean;
}

export interface NotificationSnapshot {
  readonly version: number;
  /** Everything up or waiting, oldest first */
  readonly items: readonly NotificationItem[];
  readonly quiet: boolean;
  readonly covered: boolean;
}

export interface SlotConfig {
  /** How many show at once */
  max: number;
  /** While quiet (driving) */
  quietMax: number;
  /** `stack`: a newer message retires the oldest once it has been seen; `queue`: one at a time, the rest wait */
  kind: "stack" | "queue";
}

/** The clock and timers the store runs on (a test passes its own) */
export interface NotificationClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** The page is hidden (another tab, a minimised window): timers hold */
  hidden(): boolean;
  /** Calls back when that changes; returns the unsubscribe */
  onHiddenChange(fn: () => void): () => void;
}

/** Ms a status toast stays by tone; long words get longer (READ_MS_PER_CHAR) */
export const TONE_DURATION_MS: Record<NotificationTone, number> = {
  neutral: 4000,
  info: 4000,
  success: 3000,
  caution: 6000,
  danger: 8000,
};
/** A message with something to press stays at least this long */
const ACTION_MIN_MS = 8000;
/** About 15 characters a second, on top of a base, for text that runs long */
const READ_BASE_MS = 1500;
const READ_MS_PER_CHAR = 65;
const READ_MAX_MS = 12000;
/** A timer that resumes (the pointer left, the tab came back) has at least this long left, so nothing vanishes at once */
export const RESUME_MIN_MS = 1200;
/** A shown toast is retired for a newer one only once it has been on screen this long */
export const MIN_SEEN_MS = 1500;
/** A low-priority message waits this long at most */
const LOW_TTL_MS = 10000;
/** At most this many actions */
const MAX_ACTIONS = 2;
/** Ended keys are remembered this long at most (cooldowns) */
const COOLDOWN_KEEP_MS = 10 * 60 * 1000;

const DEFAULT_SLOTS: Record<string, SlotConfig> = {
  top: { max: 3, quietMax: 2, kind: "stack" },
  bottom: { max: 1, quietMax: 1, kind: "queue" },
};
const OTHER_SLOT: SlotConfig = { max: 3, quietMax: 2, kind: "stack" };

const RANK: Record<NotificationPriority, number> = { low: 0, normal: 1, urgent: 2 };

/* ---- Shown once: the caller's own "don't show again" ------------------------------------------------------------ */

/** The player has seen (or dismissed) the message kept under `key` on this device */
export function onceSeen(key: string): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
/** Remembers it on this device (storage unavailable: it is offered again next visit) */
export function markOnceSeen(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Storage unavailable: offered again next visit
  }
}
/** Forgets it (a "show tips again" setting) */
export function clearOnceSeen(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing to forget
  }
}

/* ---- The store ---------------------------------------------------------------------------------------------- */

interface Rec {
  id: string;
  seq: number;
  input: NotificationInput;
  slot: NotificationSlotName;
  tone: NotificationTone;
  priority: NotificationPriority;
  driving: boolean;
  status: "shown" | "waiting";
  /** Displaced by an urgent one: it goes back first among its equals */
  deferred: boolean;
  count: number;
  said: number;
  order: number;
  total: number | null;
  left: number | null;
  /** When `left` was last measured */
  at: number;
  running: boolean;
  /** Time on screen while the page could be seen (for MIN_SEEN_MS), and since when it is counting */
  seen: number;
  seenSince: number | null;
  queuedAt: number;
  ttl: number | null;
  view: NotificationItem | null;
}

const textOf = (node: React.ReactNode): string =>
  typeof node === "string" ? node : typeof node === "number" ? String(node) : "";

/** The default run for a message: by tone, longer for long words, at least ACTION_MIN_MS with something to press */
export function defaultDuration(input: Pick<NotificationInput, "tone" | "title" | "detail" | "actions" | "slot">): number | null {
  // A prompt stays until it is answered unless it says otherwise
  if ((input.slot ?? "top") === "bottom") return null;
  const base = TONE_DURATION_MS[input.tone ?? "neutral"];
  const chars = textOf(input.title).length + textOf(input.detail).length;
  const reading = Math.min(READ_MAX_MS, READ_BASE_MS + chars * READ_MS_PER_CHAR);
  const withActions = input.actions?.length ? ACTION_MIN_MS : 0;
  return Math.max(base, reading, withActions);
}

const browserClock = (): NotificationClock => ({
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  hidden: () => typeof document !== "undefined" && document.visibilityState === "hidden",
  onHiddenChange: (fn) => {
    if (typeof document === "undefined") return () => {};
    document.addEventListener("visibilitychange", fn);
    return () => document.removeEventListener("visibilitychange", fn);
  },
});

const EMPTY: NotificationSnapshot = Object.freeze({ version: 0, items: Object.freeze([]) as readonly NotificationItem[], quiet: false, covered: false });

export interface NotificationStore {
  /** Shows a message (or queues it); returns its id, or null when it was dropped (shown once already, cooling down) */
  notify(input: NotificationInput): string | null;
  /** Changes one in place: its words, progress, actions or tone. A new `duration` restarts its timer */
  update(id: string, patch: Partial<NotificationInput>): void;
  dismiss(id: string, reason?: DismissReason): void;
  /** Every message, or every one in a slot */
  dismissAll(slot?: NotificationSlotName, reason?: DismissReason): void;
  /** Holds a slot's timers (the pointer on the stack, the cursor in it); call the function returned to let go */
  hold(slot: NotificationSlotName): () => void;
  /** Driving: compact, top slot only, no actions, no low-priority messages */
  setQuiet(quiet: boolean): void;
  /** Something covers the messages (a loading screen): every timer holds, so nothing is spent unseen */
  setCovered(covered: boolean): void;
  configureSlot(slot: NotificationSlotName, config: Partial<SlotConfig>): void;
  get(id: string): NotificationItem | null;
  subscribe(listener: () => void): () => void;
  getSnapshot(): NotificationSnapshot;
  getServerSnapshot(): NotificationSnapshot;
  /** Drops everything without callbacks and stops its timer (a screen that owned it unmounts) */
  reset(): void;
}

export function createNotificationStore(options: { clock?: NotificationClock; slots?: Record<string, Partial<SlotConfig>> } = {}): NotificationStore {
  const clock = options.clock ?? browserClock();
  const slots = new Map<string, SlotConfig>(Object.entries(DEFAULT_SLOTS).map(([k, v]) => [k, { ...v }]));
  for (const [k, v] of Object.entries(options.slots ?? {})) slots.set(k, { ...(slots.get(k) ?? OTHER_SLOT), ...v });

  const recs: Rec[] = [];
  const ended = new Map<string, number>();
  const holds = new Map<string, number>();
  const listeners = new Set<() => void>();
  let seq = 0;
  let order = 0;
  let quiet = false;
  let covered = false;
  let hiddenNow = false;
  let timer: unknown = null;
  let unwatchHidden: (() => void) | null = null;
  let snapshot: NotificationSnapshot = EMPTY;
  let version = 0;
  let emitting = false;

  const configOf = (slot: string): SlotConfig => slots.get(slot) ?? OTHER_SLOT;
  const placeOf = (r: Rec): NotificationSlotName => (quiet && r.slot === "bottom" && r.driving ? "top" : r.slot);
  const allowed = (r: Rec): boolean => !quiet || r.driving;
  const visibleNow = () => !hiddenNow && !covered;
  /** A shown message counts down when nothing holds it: not the page hidden, not covered, not its slot held */
  const shouldRun = (r: Rec): boolean =>
    r.status === "shown" && r.total !== null && visibleNow() && (holds.get(placeOf(r)) ?? 0) === 0;

  /** Brings every clock up to `now`: what is left, and time seen */
  function settle(now: number): void {
    for (const r of recs) {
      if (r.running && r.left !== null) r.left = Math.max(0, r.left - (now - r.at));
      r.at = now;
      if (r.seenSince !== null) {
        r.seen += now - r.seenSince;
        r.seenSince = now;
      }
    }
  }

  /** Starts or stops each clock as the conditions now say; a timer resuming keeps RESUME_MIN_MS at least */
  function retime(now: number): void {
    for (const r of recs) {
      const run = shouldRun(r);
      if (run && !r.running && r.left !== null && r.left < RESUME_MIN_MS && r.left < (r.total ?? 0)) {
        r.left = Math.min(r.total ?? RESUME_MIN_MS, RESUME_MIN_MS);
      }
      if (run !== r.running) {
        r.running = run;
        r.at = now;
        r.view = null;
      }
      const seeing = r.status === "shown" && visibleNow();
      if (seeing && r.seenSince === null) r.seenSince = now;
      else if (!seeing && r.seenSince !== null) {
        r.seen += now - r.seenSince;
        r.seenSince = null;
      }
    }
  }

  const visibleFor = (r: Rec, now: number) => r.seen + (r.seenSince !== null ? now - r.seenSince : 0);

  function show(r: Rec, now: number): void {
    r.status = "shown";
    r.deferred = false;
    r.order = ++order;
    r.at = now;
    r.view = null;
    const once = typeof r.input.once === "string" ? { key: r.input.once } : r.input.once;
    if (once?.when === "shown") markOnceSeen(once.key);
  }

  function park(r: Rec, now: number): void {
    r.status = "waiting";
    r.deferred = true;
    r.running = false;
    r.queuedAt = now;
    r.view = null;
  }

  /** The order a slot's waiting messages get in: urgent first, a displaced one before its equals, then oldest */
  const byPriority = (a: Rec, b: Rec) =>
    RANK[b.priority] - RANK[a.priority] || Number(b.deferred) - Number(a.deferred) || a.seq - b.seq;

  /** Lets waiting messages in where there is room, or where they may displace one; returns when to look again */
  function admit(now: number): number | null {
    let recheck: number | null = null;
    // Messages that may not show now (quiet) go back to waiting, their timers held
    for (const r of recs) if (r.status === "shown" && !allowed(r)) park(r, now);
    const places = new Set(recs.map(placeOf));
    for (const place of places) {
      const cfg = configOf(place);
      const max = quiet ? cfg.quietMax : cfg.max;
      const shown = recs.filter((r) => r.status === "shown" && placeOf(r) === place).sort((a, b) => a.order - b.order);
      const waiting = recs.filter((r) => r.status === "waiting" && placeOf(r) === place && allowed(r)).sort(byPriority);
      for (const w of waiting) {
        if (shown.length < max) {
          show(w, now);
          shown.push(w);
          continue;
        }
        if (w.priority === "low") continue;
        // Nothing is swapped out from under the pointer or the cursor: only an urgent message takes a held place
        if (w.priority !== "urgent" && (holds.get(place) ?? 0) > 0) continue;
        // Who could make room: the oldest shown message of lower or equal rank that has a timer (a persistent one
        // stays until answered); an urgent newcomer takes the place of any non-urgent one at once
        const candidates = shown.filter((s) =>
          w.priority === "urgent" ? s.priority !== "urgent" : cfg.kind === "stack" && s.total !== null && RANK[s.priority] <= RANK[w.priority],
        );
        let victim: Rec | undefined;
        for (const c of candidates) {
          if (w.priority === "urgent" || visibleFor(c, now) >= MIN_SEEN_MS) {
            victim = c;
            break;
          }
          // Not seen long enough yet: look again when it has been
          if (visibleNow()) {
            const at = now + (MIN_SEEN_MS - visibleFor(c, now));
            recheck = recheck === null ? at : Math.min(recheck, at);
          }
        }
        if (!victim) continue;
        shown.splice(shown.indexOf(victim), 1);
        if (cfg.kind === "queue" || victim.total === null) park(victim, now);
        else end(victim, "replaced", now);
        show(w, now);
        shown.push(w);
      }
    }
    return recheck;
  }

  /** Takes a message out, remembering its key for cooldowns, and tells its owner */
  function end(r: Rec, reason: DismissReason, now: number): void {
    const i = recs.indexOf(r);
    if (i >= 0) recs.splice(i, 1);
    const key = r.input.key;
    if (key) ended.set(key, now);
    const once = typeof r.input.once === "string" ? { key: r.input.once } : r.input.once;
    if (once && (once.when ?? "dismissed") === "dismissed" && (reason === "user" || reason === "action" || reason === "swipe")) {
      markOnceSeen(once.key);
    }
    const cb = r.input.onDismiss;
    if (cb) queueMicrotask(() => cb(reason));
  }

  /** Expires what is due, lets the queue in, starts and stops clocks, sets the one timer, and tells the readers */
  function tick(): void {
    const now = clock.now();
    settle(now);
    for (const r of [...recs]) {
      if (r.status === "shown" && r.running && r.left !== null && r.left <= 0) end(r, "timeout", now);
      else if (r.status === "waiting" && r.ttl !== null && now - r.queuedAt >= r.ttl) end(r, "stale", now);
    }
    const recheck = admit(now);
    retime(now);
    schedule(now, recheck);
    watch();
    emit();
  }

  function schedule(now: number, recheck: number | null): void {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    let due = recheck ?? Infinity;
    for (const r of recs) {
      if (r.running && r.left !== null) due = Math.min(due, now + r.left);
      if (r.status === "waiting" && r.ttl !== null) due = Math.min(due, r.queuedAt + r.ttl);
    }
    if (due === Infinity) return;
    timer = clock.setTimeout(() => {
      timer = null;
      tick();
    }, Math.max(0, due - now));
  }

  /** Watches the page's visibility only while there is something to hold */
  function watch(): void {
    if (recs.length && !unwatchHidden) {
      hiddenNow = clock.hidden();
      unwatchHidden = clock.onHiddenChange(() => {
        const now = clock.now();
        settle(now);
        hiddenNow = clock.hidden();
        tick();
      });
    } else if (!recs.length && unwatchHidden) {
      unwatchHidden();
      unwatchHidden = null;
      hiddenNow = false;
    }
    // Ended keys past any cooldown are forgotten
    if (ended.size > 32) {
      const now = clock.now();
      for (const [k, t] of ended) if (now - t > COOLDOWN_KEEP_MS) ended.delete(k);
    }
  }

  function viewOf(r: Rec): NotificationItem {
    if (r.view) return r.view;
    const i = r.input;
    const actions = (i.actions ?? []).slice(0, MAX_ACTIONS);
    r.view = Object.freeze({
      id: r.id,
      key: i.key ?? null,
      slot: r.slot,
      place: placeOf(r),
      tone: r.tone,
      priority: r.priority,
      title: i.title,
      detail: i.detail ?? null,
      icon: i.icon ?? null,
      progress: i.progress ?? null,
      actions,
      hint: i.hint ?? null,
      // A prompt always has its "Not now"; a toast its close button when nothing else would end it
      dismissible: i.dismissible ?? (r.slot === "bottom" || (r.total === null && actions.length === 0)),
      driving: r.driving,
      announce: i.announce ?? null,
      status: r.status,
      count: r.count,
      said: r.said,
      order: r.order,
      total: r.total,
      left: r.left,
      running: r.running,
    });
    return r.view;
  }

  function emit(): void {
    // A place change (quiet on or off) redraws every view
    snapshot = Object.freeze({ version: ++version, items: Object.freeze(recs.map(viewOf)), quiet, covered });
    if (emitting) return;
    emitting = true;
    try {
      for (const l of [...listeners]) l();
    } finally {
      emitting = false;
    }
  }

  const resolve = (input: NotificationInput) => {
    const slot = input.slot ?? "top";
    const priority = input.priority ?? "normal";
    const total = input.duration === undefined ? defaultDuration(input) : input.duration;
    const driving = input.driving ?? (slot === "top" && priority !== "low" && !input.actions?.length);
    const ttl = input.ttl === undefined ? (priority === "low" ? LOW_TTL_MS : null) : input.ttl;
    return { slot, priority, total, driving, ttl, tone: input.tone ?? "neutral" };
  };

  const live = (pred: (r: Rec) => boolean) => recs.find(pred) ?? null;

  const store: NotificationStore = {
    notify(input) {
      const now = clock.now();
      const once = typeof input.once === "string" ? input.once : input.once?.key;
      if (once && onceSeen(once)) return null;
      if (input.id) {
        const same = live((r) => r.id === input.id);
        if (same) {
          store.update(same.id, input);
          return same.id;
        }
      }
      if (input.key) {
        const same = live((r) => r.input.key === input.key);
        if (same) {
          settle(now);
          const before = textOf(same.input.title);
          same.input = { ...same.input, ...input, id: same.id };
          const r = resolve(same.input);
          same.tone = r.tone;
          same.count += 1;
          // Fresh: its full run again, and it comes to the front of its stack
          same.total = r.total;
          same.left = r.total;
          if (same.status === "shown") same.order = ++order;
          if (before !== textOf(input.title)) same.said += 1;
          same.view = null;
          tick();
          return same.id;
        }
        const last = ended.get(input.key);
        if (input.cooldownMs && last !== undefined && now - last < input.cooldownMs) return null;
      }
      const r = resolve(input);
      const id = input.id ?? `lc-n-${++seq}`;
      recs.push({
        id,
        seq: ++seq,
        input,
        slot: r.slot,
        tone: r.tone,
        priority: r.priority,
        driving: r.driving,
        status: "waiting",
        deferred: false,
        count: 1,
        said: 1,
        order: 0,
        total: r.total,
        left: r.total,
        at: now,
        running: false,
        seen: 0,
        seenSince: null,
        queuedAt: now,
        ttl: r.ttl,
        view: null,
      });
      tick();
      return id;
    },

    update(id, patch) {
      const r = live((x) => x.id === id);
      if (!r) return;
      const now = clock.now();
      settle(now);
      // Said again only when its title changes: a detail that counts up ("48 MB of 212 MB") is not news
      const words = (x: NotificationInput) => textOf(x.title);
      const before = words(r.input);
      r.input = { ...r.input, ...patch, id: r.id };
      const resolved = resolve(r.input);
      r.tone = resolved.tone;
      r.priority = resolved.priority;
      r.driving = resolved.driving;
      if ("duration" in patch) {
        r.total = resolved.total;
        r.left = resolved.total;
      }
      if (words(r.input) !== before) r.said += 1;
      r.view = null;
      tick();
    },

    dismiss(id, reason = "program") {
      const r = live((x) => x.id === id);
      if (!r) return;
      end(r, reason, clock.now());
      tick();
    },

    dismissAll(slot, reason = "program") {
      const now = clock.now();
      for (const r of [...recs]) if (slot === undefined || r.slot === slot || placeOf(r) === slot) end(r, reason, now);
      tick();
    },

    hold(slot) {
      const now = clock.now();
      settle(now);
      holds.set(slot, (holds.get(slot) ?? 0) + 1);
      tick();
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        settle(clock.now());
        const n = (holds.get(slot) ?? 1) - 1;
        if (n <= 0) holds.delete(slot);
        else holds.set(slot, n);
        tick();
      };
    },

    setQuiet(next) {
      if (next === quiet) return;
      settle(clock.now());
      quiet = next;
      for (const r of recs) r.view = null;
      // Low-priority messages are not kept for after the drive
      if (quiet) for (const r of [...recs]) if (r.priority === "low" && !r.driving) end(r, "stale", clock.now());
      tick();
    },

    setCovered(next) {
      if (next === covered) return;
      settle(clock.now());
      covered = next;
      tick();
    },

    configureSlot(slot, config) {
      slots.set(slot, { ...configOf(slot), ...config });
      if (recs.length) tick();
    },

    get(id) {
      const r = live((x) => x.id === id);
      return r ? viewOf(r) : null;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    getServerSnapshot: () => EMPTY,

    reset() {
      recs.length = 0;
      holds.clear();
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      watch();
      emit();
    },
  };
  return store;
}

/** The game's one store: `notify()` from anywhere, drawn by the `NotificationCentre` the page mounts */
export const notifications: NotificationStore = createNotificationStore();

/** Shows a message in the default store (see `NotificationInput`); returns its id, or null when it was dropped */
export const notify = (input: NotificationInput): string | null => notifications.notify(input);
