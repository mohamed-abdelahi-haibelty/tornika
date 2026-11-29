import { z } from "zod";
import { create } from "zustand";

/** Where this device keeps its table settings. */
export const SETTINGS_STORAGE_KEY = "app.settings";

const settingsSchema = z.object({
  /** Game sound effects, 0–1 of their own range (always below voice, see `lib/audio`). */
  effectsVolume: z.number().min(0).max(1),
  effectsMuted: z.boolean(),
  silentMode: z.enum(["off", "quiet", "all"]),
  haptics: z.boolean(),
  fourColourDeck: z.boolean(),
  /** `system` follows `prefers-reduced-motion`; the others override it. */
  motion: z.enum(["system", "reduced", "full"]),
  /** "Vitesse des animations": Rapide runs every motion and dwell at × 0.6. */
  animationSpeed: z.enum(["normal", "fast"]),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  effectsVolume: 0.5,
  effectsMuted: false,
  silentMode: "off",
  haptics: true,
  fourColourDeck: false,
  motion: "system",
  animationSpeed: "normal",
};

function read(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS;
    const stored: unknown = JSON.parse(raw);
    // Fields added later fall back to their defaults; anything malformed resets all.
    const parsed = settingsSchema.safeParse(
      typeof stored === "object" && stored !== null ? { ...DEFAULT_SETTINGS, ...stored } : null,
    );
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** The device's settings, remembered in local storage. */
export const useSettings = create<Settings>()(() =>
  typeof localStorage === "undefined" ? DEFAULT_SETTINGS : read(),
);

export function updateSettings(change: Partial<Settings>): void {
  useSettings.setState(change);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(useSettings.getState()));
  } catch {
    // Storage blocked: the change lasts for this visit only.
  }
}
