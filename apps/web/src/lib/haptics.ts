import { flags } from "./config";
import { useSettings } from "./settings";

/** The haptic patterns in milliseconds (task 047, section 6). */
export const PATTERN = {
  lift: 8,
  play: 15,
  yourTurn: 25,
  misplay: [40, 60, 40],
  ace: [60, 40, 60],
  ko: [120, 60, 200],
  sleep: 35,
  sleepCombo: [30, 20, 50],
  lastCard: [20, 40, 20],
  win: [30, 50, 30, 50, 80],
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
 * tick on own taps only and only behind `flags.iosHaptics`. A sleep in a combo (`combo`
 * of 2 or more) uses the combo pattern.
 */
export function buzz(
  kind: HapticKind,
  origin: HapticOrigin,
  options: { combo?: number } = {},
  device = currentDevice(),
): void {
  if (origin === "remote" || !device.enabled) return;
  if (device.iPhone) {
    if (device.iosFlag && origin === "tap") device.tick();
    return;
  }
  const name = kind === "sleep" && (options.combo ?? 1) >= 2 ? "sleepCombo" : kind;
  const pattern: number | readonly number[] = PATTERN[name];
  device.vibrate?.(typeof pattern === "number" ? pattern : [...pattern]);
}

/** The earlier haptic names, still used by the table; each maps to its task 047 pattern. */
export type LegacyHapticKind = "lift" | "play" | "turn" | "misplay" | "attacked";

const LEGACY: Record<LegacyHapticKind, HapticKind> = {
  lift: "lift",
  play: "play",
  turn: "yourTurn",
  misplay: "misplay",
  attacked: "ace",
};

/** `buzz` under an earlier name (see `LegacyHapticKind`). */
export function haptic(
  kind: LegacyHapticKind,
  origin: HapticOrigin,
  device = currentDevice(),
): void {
  buzz(LEGACY[kind], origin, {}, device);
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
