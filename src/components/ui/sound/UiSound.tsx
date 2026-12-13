"use client";

import { useUiSound } from "./useUiSound";

export interface UiSoundProps {
  /**
   * The menus may sound (default true). Pass false while driving: nothing then listens, so no cue can play under the
   * car. With the sound switched off in its settings nothing listens either way.
   */
  enabled?: boolean;
}

/**
 * Installs the interface sound for the page it is mounted in (docs/DESIGN.md §12). Renders nothing. The kit mounts it;
 * the game shell mounts it once beside the menus, as `<UiSound enabled={!driving} />`.
 */
export function UiSound({ enabled = true }: UiSoundProps) {
  useUiSound(enabled);
  return null;
}
