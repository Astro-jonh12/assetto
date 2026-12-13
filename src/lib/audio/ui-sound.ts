/**
 * Interface sound: short cues the menus make as the player moves, confirms, goes back, switches a tab or opens a panel
 * (docs/DESIGN.md §12). Synthesised on the spot with Web Audio, from the recipes below: no audio files, no
 * dependencies. Three sets share one vocabulary of events (Glass, Carbon, Hybrid), each a table of data.
 *
 *   voice: oscillators (sine / triangle, light FM, a partial or two) and short filtered noise, each on its own
 *          click-free envelope → the voice's level → a slight pan ┬→ high shelf → low-pass → limiter → interface level
 *                                                                 └→ a small room (three short feedback delays) ┘
 *
 * Every pitched part sits on one scale (D major pentatonic), so cues that follow each other stay consonant.
 *
 * Costs nothing until asked: no context and no node exist before the first sound is wanted, and with the sound off
 * nothing is ever made. The context is created only after the page has had a user gesture (the autoplay rules), is
 * suspended once the last voice has rung out for IDLE_SUSPEND_MS, and is closed when the sound is switched off. Every
 * voice stops and disconnects itself when it ends. A cue the browser does not let sound yet is dropped, never queued
 * (bar one held for a context that is starting: it sounds if the start takes under DEFER_MAX_MS). Nothing here throws.
 *
 * The same synthesis renders into an OfflineAudioContext (renderUiSound), which is how the sets are measured.
 */
import { SETTINGS_STORAGE_KEY } from "../settings/interface-settings";

// ---- The vocabulary ----------------------------------------------------------------------------------------------

export const UI_SOUND_EVENTS = [
  "move",
  "confirm",
  "back",
  "refuse",
  "toggleOn",
  "toggleOff",
  "tab",
  "tick",
  "open",
  "close",
  "notify",
  "start",
  "holdProgress",
  "holdDone",
] as const;
export type UiSoundEvent = (typeof UI_SOUND_EVENTS)[number];

export const isUiSoundEvent = (v: unknown): v is UiSoundEvent => typeof v === "string" && (UI_SOUND_EVENTS as readonly string[]).includes(v);

/** When each one plays (the kit's sound board, docs/DESIGN.md §12) */
export const UI_SOUND_WHEN: Record<UiSoundEvent, string> = {
  move: "The cursor moves to another control (arrows, D-pad, Tab; quieter when it follows the mouse)",
  confirm: "A button, link, option or chosen value is pressed",
  back: "Esc, Backspace or B steps back a level",
  refuse: "A press on something that cannot be used now",
  toggleOn: "A switch or check box turns on",
  toggleOff: "A switch or check box turns off",
  tab: "Another tab or category is chosen (LB / RB, Q / E, a click)",
  tick: "A slider or stepper moves a notch; its pitch follows the value",
  open: "A dialog or panel opens",
  close: "A dialog or panel closes",
  notify: "A toast appears",
  start: "The screen's main action: Drive, Start race",
  holdProgress: "A hold-to-confirm press fills a step; its pitch rises",
  holdDone: "A hold-to-confirm press completes",
};

// ---- The scale -----------------------------------------------------------------------------------------------------

/** Every note is given in semitones from D4 */
const ROOT_HZ = 293.6648;
/** D major pentatonic: D E F# A B */
const SCALE = [0, 2, 4, 7, 9] as const;

export const noteHz = (semitones: number): number => ROOT_HZ * 2 ** (semitones / 12);

/** The scale's notes from `from` to `to` (semitones from D4), in order */
export function scaleNotes(from: number, to: number): number[] {
  const out: number[] = [];
  for (let octave = Math.floor(from / 12) - 1; octave <= Math.ceil(to / 12) + 1; octave++) {
    for (const s of SCALE) {
      const n = octave * 12 + s;
      if (n >= from && n <= to) out.push(n);
    }
  }
  return out;
}

/** The note a value 0..1 lands on, walking the scale from `from` to `to`: a slider dragged plays a scale */
export function followNote(value: number, from: number, to: number): number {
  const notes = scaleNotes(from, to);
  if (!notes.length) return from;
  const v = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return notes[Math.round(v * (notes.length - 1))];
}

// ---- Recipes (data) ------------------------------------------------------------------------------------------------

export interface ToneLayer {
  kind: "tone";
  /** Semitones from the sound's base: D4, or for a sound that follows a value, the value's note */
  note: number;
  /** Start, s after the sound's own start */
  at?: number;
  wave?: "sine" | "triangle";
  /** Peak level, linear */
  gain: number;
  /** Rise, s (at least 1 ms: click-free) */
  attack: number;
  /** Time to fall 60 dB after the rise, s */
  t60: number;
  /** A pitch glide: semitones over `time` s */
  glide?: { semis: number; time: number };
  /** Light FM: a sine at `ratio` × the pitch, its depth `index` × the pitch falling to a twentieth over `decay` s */
  fm?: { ratio: number; index: number; decay: number };
  /** Sine partials over the pitch: `ratio`, `gain` relative to the layer, their own fall (default the layer's) */
  partials?: readonly { ratio: number; gain: number; t60?: number; cents?: number }[];
}

export interface NoiseLayer {
  kind: "noise";
  at?: number;
  gain: number;
  attack: number;
  t60: number;
  filter: "bandpass" | "lowpass" | "highpass";
  hz: number;
  q: number;
  /** The filter moves to this over the layer's rise and fall */
  sweepTo?: number;
}

export type SoundLayer = ToneLayer | NoiseLayer;

export interface SoundRecipe {
  layers: readonly SoundLayer[];
  /** The sound's level, dB over the layers as written */
  db: number;
  /** What goes to the small room, 0 to 1 */
  room: number;
  /** Per play: pitch (cents either way), level (dB either way), FM depth and noise filter (a fraction either way) */
  vary?: { cents?: number; db?: number; timbre?: number };
  /** The pitch follows a value 0..1 along the scale from `from` to `to` (semitones from D4) */
  follow?: { from: number; to: number };
}

export type UiSoundSetId = "glass" | "carbon" | "hybrid";

export interface UiSoundSet {
  label: string;
  /** One line for the picker */
  description: string;
  sounds: Record<UiSoundEvent, SoundRecipe>;
}

/*
 * Notes, in semitones from D4: F#2 -20, A2 -17, D3 -12, D4 0, A4 7, D5 12, E5 14, A5 19, D6 24, E6 26, F#6 28, A6 31,
 * D7 36. `db` places each cue on a ladder, measured as peak and as energy over 400 ms through the chain at full level
 * (the scratch harness renders every cue offline): move < tick < toggle < confirm and back < start, with a set's cues
 * matched in energy to the same cue of the other set so switching sets keeps the balance.
 */

const GLASS: Record<UiSoundEvent, SoundRecipe> = {
  move: {
    layers: [
      { kind: "tone", note: 24, gain: 1, attack: 0.0015, t60: 0.06, fm: { ratio: 3, index: 0.55, decay: 0.012 }, partials: [{ ratio: 2, gain: 0.16, t60: 0.03, cents: 3 }] },
    ],
    db: -23.2,
    room: 0.1,
    vary: { cents: 9, db: 0.8, timbre: 0.25 },
  },
  tick: {
    layers: [{ kind: "tone", note: 0, gain: 1, attack: 0.0015, t60: 0.05, fm: { ratio: 2, index: 0.4, decay: 0.008 }, partials: [{ ratio: 3, gain: 0.07, t60: 0.02 }] }],
    db: -20.3,
    room: 0.1,
    vary: { cents: 3, db: 0.4, timbre: 0.1 },
    follow: { from: 12, to: 36 },
  },
  confirm: {
    layers: [
      { kind: "tone", note: 12, gain: 0.8, attack: 0.002, t60: 0.1, fm: { ratio: 2, index: 0.9, decay: 0.03 }, partials: [{ ratio: 2, gain: 0.25, t60: 0.06, cents: 4 }] },
      { kind: "tone", note: 19, at: 0.042, gain: 1, attack: 0.002, t60: 0.15, fm: { ratio: 2, index: 1, decay: 0.04 }, partials: [{ ratio: 2, gain: 0.28, t60: 0.1, cents: -4 }, { ratio: 3, gain: 0.07, t60: 0.05 }] },
    ],
    db: -14.7,
    room: 0.16,
    vary: { cents: 3, db: 0.3 },
  },
  back: {
    layers: [
      { kind: "tone", note: 14, gain: 0.8, attack: 0.002, t60: 0.08, fm: { ratio: 1, index: 0.6, decay: 0.03 } },
      { kind: "tone", note: 7, at: 0.04, gain: 1, attack: 0.002, t60: 0.12, fm: { ratio: 1, index: 0.5, decay: 0.04 }, partials: [{ ratio: 2, gain: 0.2, t60: 0.07 }] },
    ],
    db: -14.6,
    room: 0.14,
    vary: { cents: 3, db: 0.3 },
  },
  refuse: {
    layers: [
      { kind: "tone", note: -12, gain: 1, attack: 0.002, t60: 0.07, glide: { semis: -5, time: 0.015 }, partials: [{ ratio: 2, gain: 0.45, t60: 0.045 }, { ratio: 3, gain: 0.15, t60: 0.03 }] },
      { kind: "noise", gain: 0.5, attack: 0.001, t60: 0.03, filter: "lowpass", hz: 700, q: 0.7 },
      { kind: "tone", note: -12, at: 0.075, gain: 0.7, attack: 0.002, t60: 0.07, glide: { semis: -5, time: 0.015 }, partials: [{ ratio: 2, gain: 0.45, t60: 0.045 }] },
      { kind: "noise", at: 0.075, gain: 0.35, attack: 0.001, t60: 0.03, filter: "lowpass", hz: 650, q: 0.7 },
    ],
    db: -16,
    room: 0.05,
    vary: { cents: 4, db: 0.3 },
  },
  toggleOn: {
    layers: [
      { kind: "tone", note: 19, gain: 0.7, attack: 0.0015, t60: 0.06, fm: { ratio: 2, index: 0.7, decay: 0.01 } },
      { kind: "tone", note: 24, at: 0.035, gain: 1, attack: 0.0015, t60: 0.08, fm: { ratio: 2, index: 0.8, decay: 0.015 }, partials: [{ ratio: 2, gain: 0.15, t60: 0.04 }] },
    ],
    db: -16.8,
    room: 0.1,
    vary: { cents: 3, db: 0.3 },
  },
  toggleOff: {
    layers: [
      { kind: "tone", note: 24, gain: 0.7, attack: 0.0015, t60: 0.05, fm: { ratio: 2, index: 0.7, decay: 0.01 } },
      { kind: "tone", note: 19, at: 0.035, gain: 0.9, attack: 0.0015, t60: 0.08, fm: { ratio: 2, index: 0.6, decay: 0.012 } },
    ],
    db: -16.7,
    room: 0.1,
    vary: { cents: 3, db: 0.3 },
  },
  tab: {
    layers: [
      { kind: "noise", gain: 0.35, attack: 0.012, t60: 0.07, filter: "bandpass", hz: 2200, q: 1.2, sweepTo: 5000 },
      { kind: "tone", note: 26, at: 0.01, gain: 1, attack: 0.0015, t60: 0.1, fm: { ratio: 3, index: 0.5, decay: 0.015 }, partials: [{ ratio: 2, gain: 0.12, t60: 0.05 }] },
    ],
    db: -18.2,
    room: 0.12,
    vary: { cents: 4, db: 0.4, timbre: 0.1 },
  },
  open: {
    layers: [
      { kind: "noise", gain: 0.5, attack: 0.07, t60: 0.15, filter: "bandpass", hz: 600, q: 0.9, sweepTo: 3600 },
      { kind: "tone", note: 12, gain: 0.6, attack: 0.02, t60: 0.2, fm: { ratio: 2, index: 0.4, decay: 0.08 } },
      { kind: "tone", note: 19, at: 0.03, gain: 0.55, attack: 0.02, t60: 0.21, partials: [{ ratio: 2, gain: 0.2, t60: 0.1 }] },
      { kind: "tone", note: 28, at: 0.07, gain: 0.35, attack: 0.004, t60: 0.17, fm: { ratio: 3, index: 0.5, decay: 0.02 } },
    ],
    db: -14.6,
    room: 0.2,
    vary: { cents: 2, db: 0.3, timbre: 0.05 },
  },
  close: {
    layers: [
      { kind: "noise", gain: 0.45, attack: 0.015, t60: 0.11, filter: "bandpass", hz: 3400, q: 0.9, sweepTo: 650 },
      { kind: "tone", note: 19, gain: 0.6, attack: 0.004, t60: 0.08, fm: { ratio: 2, index: 0.5, decay: 0.02 } },
      { kind: "tone", note: 12, at: 0.04, gain: 0.7, attack: 0.004, t60: 0.12, partials: [{ ratio: 2, gain: 0.18, t60: 0.08 }] },
    ],
    db: -13.8,
    room: 0.16,
    vary: { cents: 2, db: 0.3, timbre: 0.05 },
  },
  notify: {
    layers: [
      { kind: "tone", note: 19, gain: 0.8, attack: 0.002, t60: 0.2, fm: { ratio: 2, index: 1.2, decay: 0.06 }, partials: [{ ratio: 2, gain: 0.2, t60: 0.1 }] },
      { kind: "tone", note: 26, at: 0.09, gain: 1, attack: 0.002, t60: 0.23, fm: { ratio: 2, index: 1.1, decay: 0.06 }, partials: [{ ratio: 2, gain: 0.18, t60: 0.1 }] },
    ],
    db: -14.5,
    room: 0.2,
  },
  start: {
    layers: [
      { kind: "tone", note: 12, gain: 0.7, attack: 0.002, t60: 0.11, fm: { ratio: 2, index: 0.9, decay: 0.03 } },
      { kind: "tone", note: 19, at: 0.05, gain: 0.75, attack: 0.002, t60: 0.13, fm: { ratio: 2, index: 0.9, decay: 0.03 } },
      { kind: "tone", note: 24, at: 0.1, gain: 0.8, attack: 0.002, t60: 0.15, fm: { ratio: 2, index: 1, decay: 0.035 }, partials: [{ ratio: 2, gain: 0.2, t60: 0.08 }] },
      { kind: "tone", note: 31, at: 0.15, gain: 0.9, attack: 0.002, t60: 0.19, fm: { ratio: 2, index: 1, decay: 0.04 }, partials: [{ ratio: 2, gain: 0.16, t60: 0.1 }] },
      { kind: "noise", gain: 0.15, attack: 0.1, t60: 0.16, filter: "highpass", hz: 3000, q: 0.7 },
    ],
    db: -9.6,
    room: 0.2,
  },
  holdProgress: {
    layers: [{ kind: "tone", note: 0, gain: 1, attack: 0.0015, t60: 0.06, fm: { ratio: 2, index: 0.5, decay: 0.01 } }],
    db: -18.6,
    room: 0.1,
    follow: { from: 12, to: 24 },
  },
  holdDone: {
    layers: [
      { kind: "tone", note: 24, gain: 0.7, attack: 0.002, t60: 0.24, fm: { ratio: 2, index: 1, decay: 0.05 }, partials: [{ ratio: 2, gain: 0.2, t60: 0.11 }] },
      { kind: "tone", note: 31, gain: 0.55, attack: 0.002, t60: 0.25, fm: { ratio: 2, index: 0.8, decay: 0.05 } },
      { kind: "tone", note: 36, at: 0.04, gain: 0.3, attack: 0.002, t60: 0.19 },
      { kind: "noise", gain: 0.1, attack: 0.03, t60: 0.13, filter: "highpass", hz: 4000, q: 0.7 },
    ],
    db: -13,
    room: 0.18,
  },
};

/** A click: a short band of noise, the spine of the Carbon set */
const click = (hz: number, at = 0, gain = 1, q = 4, t60 = 0.016): NoiseLayer => ({ kind: "noise", at, gain, attack: 0.0008, t60, filter: "bandpass", hz, q });
/** A ping: a short sine on the scale under a click, so the clicks stay in key */
const ping = (note: number, at = 0, gain = 0.35, t60 = 0.035, wave: "sine" | "triangle" = "sine"): ToneLayer => ({ kind: "tone", note, at, gain, attack: 0.001, t60, wave });

const CARBON: Record<UiSoundEvent, SoundRecipe> = {
  move: { layers: [click(3200, 0, 1, 4, 0.018), ping(36, 0, 0.35, 0.03)], db: -14, room: 0.04, vary: { cents: 10, db: 0.8, timbre: 0.1 } },
  tick: { layers: [click(2600, 0, 0.9, 5, 0.012), ping(0, 0, 0.5, 0.03)], db: -13, room: 0.04, vary: { cents: 3, db: 0.4, timbre: 0.08 }, follow: { from: 12, to: 36 } },
  confirm: {
    layers: [click(1800, 0, 0.9, 3, 0.02), click(3400, 0.026, 0.8, 4, 0.018), ping(19, 0.026, 0.45, 0.07, "triangle"), ping(31, 0.026, 0.2, 0.045)],
    db: -8,
    room: 0.05,
    vary: { cents: 3, db: 0.3, timbre: 0.05 },
  },
  back: { layers: [click(2400, 0, 0.8, 3, 0.018), click(1300, 0.024, 0.85, 3, 0.02), ping(7, 0.024, 0.5, 0.07, "triangle")], db: -8, room: 0.05, vary: { cents: 3, db: 0.3, timbre: 0.05 } },
  refuse: {
    layers: [
      { kind: "noise", gain: 1, attack: 0.001, t60: 0.035, filter: "lowpass", hz: 600, q: 0.8 },
      { kind: "tone", note: -17, gain: 0.7, attack: 0.002, t60: 0.05, glide: { semis: -3, time: 0.012 }, partials: [{ ratio: 2, gain: 0.45, t60: 0.035 }] },
      { kind: "noise", at: 0.07, gain: 0.7, attack: 0.001, t60: 0.035, filter: "lowpass", hz: 520, q: 0.8 },
      { kind: "tone", note: -17, at: 0.07, gain: 0.5, attack: 0.002, t60: 0.05, glide: { semis: -3, time: 0.012 }, partials: [{ ratio: 2, gain: 0.45, t60: 0.035 }] },
    ],
    db: -13,
    room: 0.02,
    vary: { cents: 4, db: 0.3 },
  },
  toggleOn: { layers: [click(2200, 0, 0.8, 4, 0.015), click(3600, 0.022, 0.9, 5, 0.014), ping(31, 0.022, 0.3, 0.04)], db: -8, room: 0.04, vary: { cents: 3, db: 0.3, timbre: 0.05 } },
  toggleOff: { layers: [click(3600, 0, 0.8, 5, 0.014), click(2000, 0.022, 0.9, 4, 0.016), ping(24, 0.022, 0.3, 0.04)], db: -9, room: 0.04, vary: { cents: 3, db: 0.3, timbre: 0.05 } },
  tab: { layers: [click(2800, 0, 0.7, 5, 0.01), click(3300, 0.016, 0.75, 5, 0.01), click(3900, 0.032, 0.8, 5, 0.012), ping(26, 0.032, 0.3, 0.045)], db: -9, room: 0.05, vary: { cents: 3, db: 0.3, timbre: 0.06 } },
  open: {
    layers: [
      { kind: "noise", gain: 0.5, attack: 0.02, t60: 0.07, filter: "bandpass", hz: 900, q: 2, sweepTo: 2800 },
      click(3000, 0.075, 0.8, 4, 0.016),
      ping(24, 0.075, 0.35, 0.07, "triangle"),
    ],
    db: -8,
    room: 0.06,
    vary: { cents: 2, db: 0.3, timbre: 0.05 },
  },
  close: {
    layers: [
      { kind: "noise", gain: 0.5, attack: 0.01, t60: 0.07, filter: "bandpass", hz: 2800, q: 2, sweepTo: 900 },
      click(1500, 0.07, 0.8, 3, 0.02),
      ping(12, 0.07, 0.4, 0.07, "triangle"),
    ],
    db: -9,
    room: 0.05,
    vary: { cents: 2, db: 0.3, timbre: 0.05 },
  },
  notify: { layers: [click(3000, 0, 0.6, 4, 0.015), ping(31, 0, 0.6, 0.09), click(3400, 0.085, 0.6, 4, 0.015), ping(36, 0.085, 0.7, 0.12)], db: -12, room: 0.06 },
  start: {
    layers: [
      click(800, 0, 1, 2, 0.035),
      ping(-12, 0, 0.5, 0.08, "triangle"),
      click(3200, 0.04, 0.8, 4, 0.02),
      ping(12, 0.04, 0.45, 0.16, "triangle"),
      ping(19, 0.04, 0.35, 0.16, "triangle"),
      ping(36, 0.04, 0.2, 0.06),
    ],
    db: -6.5,
    room: 0.06,
  },
  holdProgress: { layers: [click(3000, 0, 0.7, 5, 0.01), ping(0, 0, 0.5, 0.035)], db: -13, room: 0.03, follow: { from: 12, to: 24 } },
  holdDone: { layers: [click(1600, 0, 0.9, 3, 0.02), click(3600, 0.025, 0.8, 4, 0.016), ping(24, 0.025, 0.45, 0.14, "triangle"), ping(31, 0.025, 0.3, 0.12)], db: -8, room: 0.05 },
};

/** The cursor, values and switches from Carbon; confirming, going back, tabs and panels from Glass */
const HYBRID_FROM_CARBON: ReadonlySet<UiSoundEvent> = new Set(["move", "tick", "holdProgress", "toggleOn", "toggleOff", "refuse"]);

export const UI_SOUND_SETS: Record<UiSoundSetId, UiSoundSet> = {
  glass: {
    label: "Glass",
    description: "Soft glassy tones on one scale: a light tick to move, a rising pair to confirm, an airy sweep to open.",
    sounds: GLASS,
  },
  carbon: {
    label: "Carbon",
    description: "Dry, short clicks like a car's switchgear, each with a faint pitched ping so it stays in key.",
    sounds: CARBON,
  },
  hybrid: {
    label: "Hybrid",
    description: "Carbon clicks for the cursor, sliders and switches; Glass tones to confirm, go back, change tab and open panels.",
    sounds: Object.fromEntries(UI_SOUND_EVENTS.map((e) => [e, HYBRID_FROM_CARBON.has(e) ? CARBON[e] : GLASS[e]])) as Record<UiSoundEvent, SoundRecipe>,
  },
};
export const UI_SOUND_SET_IDS = ["glass", "carbon", "hybrid"] as const satisfies readonly UiSoundSetId[];

/**
 * How often each event may sound and how many of it may ring at once (the oldest is faded when one more comes). A held
 * arrow key repeats at the system's rate (some 30 a second), a held D-pad every 110 ms: `move` keeps up with the pad and
 * thins out the keys; one that comes too soon is dropped.
 */
const POLICY: Record<UiSoundEvent, { gapMs: number; maxSame: number }> = {
  move: { gapMs: 45, maxSame: 2 },
  tick: { gapMs: 30, maxSame: 2 },
  holdProgress: { gapMs: 40, maxSame: 2 },
  confirm: { gapMs: 60, maxSame: 2 },
  back: { gapMs: 60, maxSame: 2 },
  refuse: { gapMs: 120, maxSame: 1 },
  toggleOn: { gapMs: 50, maxSame: 2 },
  toggleOff: { gapMs: 50, maxSame: 2 },
  tab: { gapMs: 50, maxSame: 2 },
  open: { gapMs: 100, maxSame: 1 },
  close: { gapMs: 100, maxSame: 1 },
  notify: { gapMs: 200, maxSame: 2 },
  start: { gapMs: 200, maxSame: 1 },
  holdDone: { gapMs: 200, maxSame: 1 },
};
/** Ringing at once, all events together; past it the oldest goes */
const MAX_VOICES = 10;
/** A run of quick repeats (a held arrow, a dragged slider) sinks by this much per repeat, to at most REPEAT_DIP_MAX_DB */
const REPEAT_DIP_DB = 0.75;
const REPEAT_DIP_MAX_DB = 4;
/** Repeats closer than this count as a run */
const REPEAT_RUN_MS = 160;
/** A cue starts this far ahead of the context's clock, so its rise is never cut by the render quantum */
const LEAD_S = 0.008;
/** The context is suspended once nothing has sounded for this long */
const IDLE_SUSPEND_MS = 8000;
/** A cue asked for while the context starts or wakes sounds if that takes less than this, else it is dropped */
const DEFER_MAX_MS = 250;
/** The widest pan a control's place on screen gives */
export const MAX_PAN = 0.3;
/** Followed by the mouse, the cursor's move is this much quieter and at most this often */
export const HOVER_DB = -6;
export const HOVER_GAP_MS = 60;

// ---- Settings ------------------------------------------------------------------------------------------------------

export interface UiSoundSettings {
  /** Interface sound is on. Off: nothing is created, and a context made earlier is closed */
  enabled: boolean;
  /** The interface's own level, 0 to 1, under the master volume */
  volume: number;
  set: UiSoundSetId;
  /** The cursor following the mouse makes its (quieter) move sound too */
  hover: boolean;
}

/** Its own key for now (the settings row in Settings > Audio can move it into the player's settings later) */
export const UI_SOUND_STORAGE_KEY = "bugesera.uiSound.v1";
export const DEFAULT_UI_SOUND_SETTINGS: UiSoundSettings = Object.freeze({ enabled: false, volume: 0.6, set: "glass", hover: true });

let settings: UiSoundSettings | null = null;
const settingsListeners = new Set<() => void>();

function parseSettings(raw: string | null): UiSoundSettings {
  const d = DEFAULT_UI_SOUND_SETTINGS;
  if (!raw) return d;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object") return d;
    const o = v as Record<string, unknown>;
    return {
      enabled: typeof o.enabled === "boolean" ? o.enabled : d.enabled,
      volume: typeof o.volume === "number" && Number.isFinite(o.volume) ? Math.min(1, Math.max(0, o.volume)) : d.volume,
      set: o.set === "glass" || o.set === "carbon" || o.set === "hybrid" ? o.set : d.set,
      hover: typeof o.hover === "boolean" ? o.hover : d.hover,
    };
  } catch {
    return d;
  }
}

/** The interface sound's settings (the same object until they change, for useSyncExternalStore) */
export function getUiSoundSettings(): UiSoundSettings {
  if (settings) return settings;
  if (typeof window === "undefined") return DEFAULT_UI_SOUND_SETTINGS;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(UI_SOUND_STORAGE_KEY);
  } catch {
    // Storage unavailable: the defaults
  }
  settings = parseSettings(raw);
  return settings;
}

/** Changes and saves them; switching the sound off closes the context and every voice with it */
export function setUiSoundSettings(patch: Partial<UiSoundSettings>): UiSoundSettings {
  const prev = getUiSoundSettings();
  const next = parseSettings(JSON.stringify({ ...prev, ...patch }));
  if (next.enabled === prev.enabled && next.volume === prev.volume && next.set === prev.set && next.hover === prev.hover) return prev;
  settings = next;
  try {
    window.localStorage.setItem(UI_SOUND_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: for this page only
  }
  if (!next.enabled) shutdown();
  else applyLevel();
  for (const fn of settingsListeners) {
    try {
      fn();
    } catch {
      // A listener's own failure is not the sound's
    }
  }
  return next;
}

export function subscribeUiSoundSettings(fn: () => void): () => void {
  settingsListeners.add(fn);
  return () => {
    settingsListeners.delete(fn);
  };
}

// ---- The master volume ---------------------------------------------------------------------------------------------

let masterOverride: { volume: number; muted: boolean } | null = null;
const masterRead = { at: -Infinity, raw: null as string | null, level: 1 };

/**
 * The game's master volume and mute (Settings > Audio), which every sound answers to. The game shell can hand them over
 * as they change; until it does they are read from the saved settings, at most once a second while sounds play.
 */
export function setUiSoundMaster(volume: number, muted: boolean): void {
  masterOverride = { volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1, muted };
  applyLevel();
}

function masterLevel(): number {
  if (masterOverride) return masterOverride.muted ? 0 : masterOverride.volume;
  const now = Date.now();
  if (now - masterRead.at < 1000) return masterRead.level;
  masterRead.at = now;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw !== masterRead.raw) {
      masterRead.raw = raw;
      const audio = raw ? (JSON.parse(raw) as { audio?: { volume?: unknown; muted?: unknown } }).audio : undefined;
      const volume = typeof audio?.volume === "number" && Number.isFinite(audio.volume) ? Math.min(1, Math.max(0, audio.volume)) : 1;
      masterRead.level = audio?.muted === true ? 0 : volume;
    }
  } catch {
    // Unreadable: as it was
  }
  return masterRead.level;
}

// ---- Synthesis (shared by the live engine and the offline renders) ---------------------------------------------------

interface Chain {
  /** Voices in (dry) */
  input: GainNode;
  /** Voices in (to the room) */
  room: GainNode;
  /** The interface level */
  level: GainNode;
  nodes: AudioNode[];
  noise: AudioBuffer | null;
}

function buildChain(c: BaseAudioContext, level: number): Chain {
  const input = c.createGain();
  // No offset: a high-pass far under the lowest note (F#2, 92 Hz) takes out the DC a ratio-1 FM voice makes as it starts
  const dc = c.createBiquadFilter();
  dc.type = "highpass";
  dc.frequency.value = 25;
  dc.Q.value = 0.5;
  // Soft: a gentle shelf off the top, a low-pass past the air
  const shelf = c.createBiquadFilter();
  shelf.type = "highshelf";
  shelf.frequency.value = 4500;
  shelf.gain.value = -4;
  const lowpass = c.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 11000;
  lowpass.Q.value = 0.5;
  // A safety limiter for overlaps only: a soft knee above -6 dBFS that every cue alone stays under, so the level ladder
  // stays as tuned. A waveshaper rather than a DynamicsCompressor: Chrome's compressor starts cold and swallows the
  // first short cues after it is built (a 20 ms blip came out 6.6 dB low and 6 ms late), and adds its own make-up gain
  const limiter = c.createWaveShaper();
  limiter.curve = softLimitCurve();
  limiter.oversample = "none";
  const out = c.createGain();
  out.gain.value = level;
  input.connect(dc);
  dc.connect(shelf);
  shelf.connect(lowpass);
  lowpass.connect(limiter);
  limiter.connect(out);
  out.connect(c.destination);

  // The room: three short feedback delays spread across the two sides, darkened, very low
  const room = c.createGain();
  const tone = c.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 3200;
  tone.Q.value = 0.5;
  const merger = c.createChannelMerger(2);
  const roomOut = c.createGain();
  roomOut.gain.value = 0.5;
  room.connect(tone);
  const nodes: AudioNode[] = [input, dc, shelf, lowpass, limiter, out, room, tone, merger, roomOut];
  const taps: [number, number, number[]][] = [
    [0.029, 0.22, [0]],
    [0.041, 0.2, [1]],
    [0.057, 0.16, [0, 1]],
  ];
  for (const [seconds, feedback, sides] of taps) {
    const delay = c.createDelay(0.1);
    delay.delayTime.value = seconds;
    const fb = c.createGain();
    fb.gain.value = feedback;
    tone.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    for (const side of sides) delay.connect(merger, 0, side);
    nodes.push(delay, fb);
  }
  merger.connect(roomOut);
  roomOut.connect(dc);
  return { input, room, level: out, nodes, noise: null };
}

/** Straight through up to half scale (-6 dBFS), then a tanh knee that never passes 0.95; odd, so it adds no DC */
let limitCurve: Float32Array<ArrayBuffer> | null = null;
function softLimitCurve(): Float32Array<ArrayBuffer> {
  if (limitCurve) return limitCurve;
  const n = 4097;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const knee = 0.5;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (0.95 - knee) * Math.tanh((a - knee) / (0.95 - knee));
    curve[i] = Math.sign(x) * y;
  }
  limitCurve = curve;
  return curve;
}

/** A second of white noise, zero mean, made once per context from a fixed seed */
function noiseBuffer(c: BaseAudioContext, chain: Chain): AudioBuffer {
  if (chain.noise) return chain.noise;
  const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = buf.getChannelData(0);
  const rng = mulberry32(0x5eed);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] = rng() * 2 - 1;
    sum += data[i];
  }
  const mean = sum / data.length;
  for (let i = 0; i < data.length; i++) data[i] -= mean;
  chain.noise = buf;
  return buf;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dbToGain = (db: number) => 10 ** (db / 20);

/** A click-free envelope: a linear rise, an exponential fall of 60 dB, then a few ms down to true zero */
function envelope(p: AudioParam, t: number, attack: number, t60: number, peak: number): number {
  const rise = Math.max(0.001, attack);
  const fall = Math.max(0.005, t60);
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + rise);
  p.exponentialRampToValueAtTime(Math.max(1e-6, peak * 0.001), t + rise + fall);
  p.linearRampToValueAtTime(0, t + rise + fall + 0.004);
  return t + rise + fall + 0.004;
}

export interface VoiceOptions {
  /** 0..1, for a sound that follows a value */
  value?: number;
  /** -1..1 */
  pan?: number;
  /** dB over the recipe's level */
  db?: number;
  rng?: () => number;
  /** Nothing to the room (the measurement reads pitch from the dry voice) */
  dry?: boolean;
}

interface Built {
  out: GainNode;
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  end: number;
}

/** Builds and schedules one sound at `t` on the context's clock. The caller owns the result's lifetime */
function buildVoice(c: BaseAudioContext, chain: Chain, recipe: SoundRecipe, t: number, o: VoiceOptions): Built {
  const rng = o.rng ?? Math.random;
  const vary = recipe.vary ?? {};
  const spread = (amount = 0) => (rng() * 2 - 1) * amount;
  const cents = spread(vary.cents);
  const timbre = 1 + spread(vary.timbre);
  const base = recipe.follow ? followNote(o.value ?? 0, recipe.follow.from, recipe.follow.to) : 0;
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  let end = t;

  const out = c.createGain();
  out.gain.value = dbToGain(recipe.db + (o.db ?? 0) + spread(vary.db));
  nodes.push(out);
  let tail: AudioNode = out;
  const pan = Math.max(-1, Math.min(1, o.pan ?? 0));
  if (pan !== 0 && typeof c.createStereoPanner === "function") {
    const panner = c.createStereoPanner();
    panner.pan.value = pan;
    out.connect(panner);
    nodes.push(panner);
    tail = panner;
  }
  tail.connect(chain.input);
  if (recipe.room > 0 && !o.dry) {
    const send = c.createGain();
    send.gain.value = recipe.room;
    tail.connect(send);
    send.connect(chain.room);
    nodes.push(send);
  }

  for (const layer of recipe.layers) {
    const at = t + (layer.at ?? 0);
    if (layer.kind === "tone") {
      const hz = noteHz(base + layer.note) * 2 ** (cents / 1200);
      const amp = c.createGain();
      amp.connect(out);
      nodes.push(amp);
      const stopAt = envelope(amp.gain, at, layer.attack, layer.t60, layer.gain) + 0.006;
      const osc = c.createOscillator();
      osc.type = layer.wave ?? "sine";
      osc.frequency.setValueAtTime(hz, at);
      if (layer.glide) osc.frequency.exponentialRampToValueAtTime(hz * 2 ** (layer.glide.semis / 12), at + layer.glide.time);
      osc.connect(amp);
      nodes.push(osc);
      sources.push(osc);
      osc.start(at);
      osc.stop(stopAt);
      if (layer.fm) {
        const mod = c.createOscillator();
        mod.type = "sine";
        mod.frequency.setValueAtTime(hz * layer.fm.ratio, at);
        if (layer.glide) mod.frequency.exponentialRampToValueAtTime(hz * layer.fm.ratio * 2 ** (layer.glide.semis / 12), at + layer.glide.time);
        const depth = c.createGain();
        const d0 = Math.max(1e-3, hz * layer.fm.index * timbre);
        depth.gain.setValueAtTime(d0, at);
        depth.gain.exponentialRampToValueAtTime(d0 * 0.05, at + Math.max(0.002, layer.fm.decay));
        mod.connect(depth);
        depth.connect(osc.frequency);
        nodes.push(mod, depth);
        sources.push(mod);
        mod.start(at);
        mod.stop(stopAt);
      }
      for (const p of layer.partials ?? []) {
        const pOsc = c.createOscillator();
        pOsc.type = "sine";
        pOsc.frequency.setValueAtTime(hz * p.ratio * 2 ** ((p.cents ?? 0) / 1200), at);
        if (layer.glide) pOsc.frequency.exponentialRampToValueAtTime(hz * p.ratio * 2 ** ((layer.glide.semis * 100 + (p.cents ?? 0)) / 1200), at + layer.glide.time);
        const pAmp = c.createGain();
        const pEnd = envelope(pAmp.gain, at, layer.attack, p.t60 ?? layer.t60, layer.gain * p.gain) + 0.006;
        pOsc.connect(pAmp);
        pAmp.connect(out);
        nodes.push(pOsc, pAmp);
        sources.push(pOsc);
        pOsc.start(at);
        pOsc.stop(pEnd);
        end = Math.max(end, pEnd);
      }
      end = Math.max(end, stopAt);
    } else {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c, chain);
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = layer.filter;
      const hz = layer.hz * (1 + spread(vary.timbre) * 0.5);
      filter.frequency.setValueAtTime(hz, at);
      filter.Q.value = layer.q;
      const amp = c.createGain();
      const stopAt = envelope(amp.gain, at, layer.attack, layer.t60, layer.gain) + 0.006;
      if (layer.sweepTo) filter.frequency.exponentialRampToValueAtTime(layer.sweepTo * (hz / layer.hz), at + layer.attack + layer.t60 * 0.6);
      src.connect(filter);
      filter.connect(amp);
      amp.connect(out);
      nodes.push(src, filter, amp);
      sources.push(src);
      src.start(at, rng() * 0.9);
      src.stop(stopAt);
      end = Math.max(end, stopAt);
    }
  }
  return { out, nodes, sources, end };
}

function disconnectAll(nodes: readonly AudioNode[]): void {
  for (const n of nodes) {
    try {
      n.disconnect();
    } catch {
      // Already gone
    }
  }
}

// ---- The live engine -------------------------------------------------------------------------------------------------

interface Voice {
  event: UiSoundEvent;
  /** On the context's clock */
  start: number;
  end: number;
  built: Built;
  left: number;
  done: boolean;
}

let ctx: AudioContext | null = null;
let chain: Chain | null = null;
/** Suspended by the idle rule (a later cue wakes it), as against never started */
let sleeping = false;
/** A gesture reached primeUiSound / unlockUiSound (for browsers without navigator.userActivation) */
let sawGesture = false;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let warned = false;
const voices: Voice[] = [];
const lastAt = new Map<UiSoundEvent, number>();
const runs = new Map<UiSoundEvent, number>();
let deferred: { event: UiSoundEvent; opts: PlayOptions; at: number } | null = null;
const stats = { played: 0, limited: 0, dropped: 0, stolen: 0, peakVoices: 0, contexts: 0 };
/** The last cues scheduled, newest last (the kit shows them; the checks read them) */
const recent: UiSoundEvent[] = [];

/**
 * Whether the page may start audio. Where the browser reports it, the browser decides: Escape and a bare mouse move are
 * no gesture, and a context made after them would only stay suspended and log a warning. Elsewhere, a key or press that
 * reached primeUiSound.
 */
const hasActivation = (): boolean => {
  const ua = typeof navigator !== "undefined" ? (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation : undefined;
  return ua ? ua.hasBeenActive : sawGesture;
};

function warnOnce(message: string, err: unknown): void {
  if (warned) return;
  warned = true;
  console.warn(`[ui-sound] ${message}`, err);
}

function contextNow(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof window === "undefined" || !getUiSoundSettings().enabled || !hasActivation()) return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    ctx = new AudioCtx({ latencyHint: "interactive" });
    stats.contexts++;
    sleeping = false;
  } catch (err) {
    warnOnce("no audio context; the menus stay silent", err);
    return null;
  }
  return ctx;
}

function resume(c: AudioContext): Promise<void> {
  try {
    return Promise.resolve(c.resume()).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

function applyLevel(): void {
  if (!ctx || !chain) return;
  const level = getUiSoundSettings().volume * masterLevel();
  try {
    chain.level.gain.setTargetAtTime(level, ctx.currentTime, 0.02);
  } catch {
    chain.level.gain.value = level;
  }
}

/**
 * Call inside a user gesture (a key, click or tap; the installer does it on every one): makes the context the first
 * time, once the sound is on, and wakes it if the idle rule put it to sleep. Creates no node.
 */
export function primeUiSound(): void {
  try {
    if (!getUiSoundSettings().enabled) return;
    sawGesture = true;
    const c = contextNow();
    if (c && c.state === "suspended") void resume(c).then(() => (sleeping = false));
  } catch {
    // Never into the input path
  }
}

/** The same from a control that turns the sound on (Settings, the kit): the press that does it is the gesture */
export function unlockUiSound(): void {
  sawGesture = true;
  primeUiSound();
}

function release(v: Voice): void {
  if (v.done) return;
  v.done = true;
  disconnectAll(v.built.nodes);
  const i = voices.indexOf(v);
  if (i >= 0) voices.splice(i, 1);
  if (!voices.length) armIdle();
}

/** Fades a voice out over a few ms and stops it (a newer one takes its place) */
function steal(v: Voice, c: BaseAudioContext): void {
  if (v.done) return;
  const now = c.currentTime;
  const g = v.built.out.gain;
  try {
    if (typeof g.cancelAndHoldAtTime === "function") g.cancelAndHoldAtTime(now);
    else g.cancelScheduledValues(now);
    g.setTargetAtTime(0, now, 0.004);
    for (const s of v.built.sources) s.stop(now + 0.03);
  } catch {
    release(v);
  }
  v.end = Math.min(v.end, now + 0.03);
  stats.stolen++;
}

function armIdle(): void {
  if (idleTimer !== null) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    const c = ctx;
    if (!c || voices.length || c.state !== "running") return;
    sleeping = true;
    try {
      void Promise.resolve(c.suspend()).catch(() => {});
    } catch {
      // Ignore
    }
  }, IDLE_SUSPEND_MS);
}

/** Everything off: the voices, the chain and the context */
function shutdown(): void {
  if (idleTimer !== null) clearTimeout(idleTimer);
  idleTimer = null;
  deferred = null;
  for (const v of [...voices]) release(v);
  if (chain) disconnectAll(chain.nodes);
  chain = null;
  const c = ctx;
  ctx = null;
  sleeping = false;
  if (c) {
    try {
      void Promise.resolve(c.close()).catch(() => {});
    } catch {
      // Ignore
    }
  }
}

export interface PlayOptions {
  /** 0..1: where a value sits in its range (tick, holdProgress) */
  value?: number;
  /**
   * -1..1: the control's place across the screen. A function is asked only once the cue is sure to play, so a cue the
   * rate limit drops costs no layout read
   */
  pan?: number | (() => number);
  /** dB over the set's level (a hover move is quieter) */
  db?: number;
  /** In place of the event's own gap (a hover move comes less often) */
  gapMs?: number;
  /** Seconds from now (a sequence) */
  delay?: number;
  /** Skip the rate limit (an audition, a sequence) */
  force?: boolean;
}

/**
 * Plays one cue of the chosen set. Cheap and safe from any handler: does nothing with the sound off, before the page
 * has had a gesture, or too soon after the same cue; never throws. True when it was scheduled.
 */
export function playUiSound(event: UiSoundEvent, opts: PlayOptions = {}): boolean {
  try {
    const s = getUiSoundSettings();
    if (!s.enabled || !isUiSoundEvent(event)) return false;
    const c = contextNow();
    if (!c) {
      stats.dropped++;
      return false;
    }
    if (c.state !== "running") {
      // Starting or asleep: one cue waits for it, and sounds if it is quick about it. Blocked (no gesture yet): dropped
      deferred = { event, opts, at: performance.now() };
      void resume(c).then(() => {
        const d = deferred;
        deferred = null;
        if (!d || ctx !== c || c.state !== "running") return;
        sleeping = false;
        if (performance.now() - d.at <= DEFER_MAX_MS) schedule(c, d.event, d.opts);
        else stats.dropped++;
      });
      return false;
    }
    return schedule(c, event, opts);
  } catch (err) {
    warnOnce("a cue failed", err);
    return false;
  }
}

function schedule(c: AudioContext, event: UiSoundEvent, opts: PlayOptions): boolean {
  const s = getUiSoundSettings();
  const policy = POLICY[event];
  const nowMs = performance.now();
  const last = lastAt.get(event);
  if (!opts.force && last !== undefined && nowMs - last < (opts.gapMs ?? policy.gapMs)) {
    stats.limited++;
    return false;
  }
  const run = last !== undefined && nowMs - last < REPEAT_RUN_MS ? (runs.get(event) ?? 0) + 1 : 0;
  runs.set(event, run);
  lastAt.set(event, nowMs);
  if (!chain) {
    chain = buildChain(c, s.volume * masterLevel());
  } else applyLevel();
  const t = c.currentTime + LEAD_S + Math.max(0, opts.delay ?? 0);
  // Room for this one: the oldest of the same cue past its limit, then the oldest of all past the total. Only voices
  // sounding now and still sounding when this one starts count: a sequence's later steps wait their turn untouched
  const sounding = (v: Voice) => !v.done && v.start <= c.currentTime + LEAD_S && v.end > t;
  const same = voices.filter((v) => v.event === event && sounding(v));
  for (let i = 0; i <= same.length - policy.maxSame; i++) steal(same[i], c);
  const live = voices.filter(sounding);
  for (let i = 0; i <= live.length - MAX_VOICES; i++) steal(live[i], c);
  const dip = event === "move" || event === "tick" ? -Math.min(REPEAT_DIP_MAX_DB, run * REPEAT_DIP_DB) : 0;
  const built = buildVoice(c, chain, UI_SOUND_SETS[s.set].sounds[event], t, {
    value: opts.value,
    pan: typeof opts.pan === "function" ? opts.pan() : opts.pan,
    db: (opts.db ?? 0) + dip,
  });
  const voice: Voice = { event, start: t, end: built.end, built, left: built.sources.length, done: false };
  for (const src of built.sources) {
    src.onended = () => {
      if (--voice.left <= 0) release(voice);
    };
  }
  voices.push(voice);
  stats.played++;
  recent.push(event);
  if (recent.length > 12) recent.shift();
  stats.peakVoices = Math.max(stats.peakVoices, voices.length);
  if (idleTimer !== null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  return true;
}

/** Fades the voices of `event` that started less than `withinS` ago (a cue that turned out to be another) */
export function stealUiSound(event: UiSoundEvent, withinS: number): void {
  const c = ctx;
  if (!c) return;
  for (const v of voices) if (v.event === event && !v.done && c.currentTime - v.start < withinS) steal(v, c);
}

// ---- A menu journey (the kit's sequence button and the measured sequence.wav) ------------------------------------

export interface SequenceStep {
  event: UiSoundEvent;
  /** s from the start */
  at: number;
  value?: number;
  pan?: number;
}

/** Move, move, move, confirm, open, move, tick ×5 rising, toggle on, back, close */
export const UI_SOUND_SEQUENCE: readonly SequenceStep[] = [
  { event: "move", at: 0, pan: -0.1 },
  { event: "move", at: 0.2, pan: -0.1 },
  { event: "move", at: 0.4, pan: -0.1 },
  { event: "confirm", at: 0.75, pan: -0.1 },
  { event: "open", at: 1.15 },
  { event: "move", at: 1.75, pan: 0.1 },
  { event: "tick", at: 2.1, value: 0.2, pan: 0.15 },
  { event: "tick", at: 2.22, value: 0.3, pan: 0.15 },
  { event: "tick", at: 2.34, value: 0.4, pan: 0.15 },
  { event: "tick", at: 2.46, value: 0.5, pan: 0.15 },
  { event: "tick", at: 2.58, value: 0.6, pan: 0.15 },
  { event: "toggleOn", at: 3.0, pan: 0.15 },
  { event: "back", at: 3.55 },
  { event: "close", at: 4.0 },
];

/** Plays the journey (or another) in the chosen set, every step at its time on the audio clock */
export function playUiSequence(steps: readonly SequenceStep[] = UI_SOUND_SEQUENCE): void {
  const c = contextNow();
  if (!c) return;
  const go = () => {
    for (const step of steps) schedule(c, step.event, { value: step.value, pan: step.pan, delay: step.at, force: true });
  };
  if (c.state === "running") go();
  else void resume(c).then(() => ctx === c && c.state === "running" && go());
}

// ---- Offline renders (measurement) -----------------------------------------------------------------------------------

export interface RenderOptions {
  set: UiSoundSetId;
  sampleRate?: number;
  /** Interface level (default 1, the recipes as written) */
  level?: number;
  seed?: number;
  /** Without the room */
  dry?: boolean;
}

/** Renders one cue through the same chain into a stereo buffer: what the measurement reads */
export async function renderUiSound(event: UiSoundEvent, o: RenderOptions & VoiceOptions): Promise<AudioBuffer> {
  return renderSteps([{ event, at: 0, value: o.value, pan: o.pan }], o, 0.75);
}

/** Renders a sequence (the journey by default) */
export async function renderUiSequence(o: RenderOptions, steps: readonly SequenceStep[] = UI_SOUND_SEQUENCE): Promise<AudioBuffer> {
  const last = steps.reduce((m, s) => Math.max(m, s.at), 0);
  return renderSteps(steps, o, last + 0.75);
}

async function renderSteps(steps: readonly SequenceStep[], o: RenderOptions, seconds: number): Promise<AudioBuffer> {
  const sr = o.sampleRate ?? 48000;
  const c = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
  const ch = buildChain(c, o.level ?? 1);
  const rng = mulberry32(o.seed ?? 1);
  for (const step of steps) {
    buildVoice(c, ch, UI_SOUND_SETS[o.set].sounds[step.event], step.at, { value: step.value, pan: step.pan, rng, dry: o.dry });
  }
  return c.startRendering();
}

// ---- Inspection -----------------------------------------------------------------------------------------------------

/** What the kit and the checks read: the context's state, the voices and nodes alive now, and running counts */
export function uiSoundDebug() {
  const live = voices.filter((v) => !v.done);
  return {
    context: ctx ? ctx.state : "none",
    sleeping,
    voices: live.length,
    nodes: live.reduce((n, v) => n + v.built.nodes.length, 0) + (chain ? chain.nodes.length : 0),
    chainBuilt: chain !== null,
    recent: [...recent],
    ...stats,
  };
}
