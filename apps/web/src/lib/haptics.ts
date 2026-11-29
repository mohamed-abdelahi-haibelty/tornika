import { flags } from "./config";
import { useSettings } from "./settings";

/**
 * game-ux "Haptics": a tick on lift, a firm tap on play, a double buzz, a long pulse, and
 * a light double tap when the turn comes to you.
 */
export const PATTERN = {
  lift: 8,
  play: 22,
  turn: [14, 50, 14],
  misplay: [30, 60, 30],
  attacked: 260,
} as const;
export type HapticKind = keyof typeof PATTERN;

/**
 * Who caused it: the player's own tap (inside the gesture), a server event about the
 * player's own seat (attacked, penalised), or another seat's move, which never vibrates.
 */
export type HapticOrigin = "tap" | "self" | "remote";

export interface HapticDevice {
  vibrate: ((pattern: VibratePattern) => boolean) | undefined;
  /** iPhone's hidden switch-input tick; works only inside the user's own tap. */
  tick: () => void;
  iPhone: boolean;
  /** The player's haptics setting. */
  enabled: boolean;
  iosFlag: boolean;
}

/**
 * One haptic. Every call site pairs it with a visual and a sound cue. Android vibrates
 * for own taps and own-seat events; iPhone, which has no vibration API, gets the switch
 * tick on own taps only and only behind `flags.iosHaptics`.
 */
export function haptic(kind: HapticKind, origin: HapticOrigin, device = currentDevice()): void {
  if (origin === "remote" || !device.enabled) return;
  if (device.iPhone) {
    if (device.iosFlag && origin === "tap") device.tick();
    return;
  }
  const pattern = PATTERN[kind];
  device.vibrate?.(typeof pattern === "number" ? pattern : [...pattern]);
}

let switchLabel: HTMLLabelElement | null = null;

/**
 * Safari 17.4+ plays a system tick when a `<input type="checkbox" switch>` toggles, also
 * through its label; a hidden one is clicked inside the tap.
 */
function iosTick(): void {
  if (switchLabel === null) {
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
    switchLabel = label;
  }
  switchLabel.click();
}

function currentDevice(): HapticDevice {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const iPhone =
    nav !== undefined &&
    (/iPhone|iPad|iPod/.test(nav.userAgent) ||
      (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1));
  return {
    vibrate: typeof nav?.vibrate === "function" ? nav.vibrate.bind(nav) : undefined,
    tick: iosTick,
    iPhone,
    enabled: useSettings.getState().haptics,
    iosFlag: flags.iosHaptics,
  };
}
