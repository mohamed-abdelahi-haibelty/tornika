/** The interface languages; Arabic is the default and the only right-to-left one. */
export const LOCALES = ["ar", "fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ar";

/** Where the chosen language is kept on this device (until accounts store it too). */
export const LOCALE_STORAGE_KEY = "app.locale";

export function isLocale(value: string | null | undefined): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** The writing direction of the app chrome. The table never follows it (Invariant 19). */
export function directionOf(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

/** Sets `<html lang dir>` so the chrome mirrors in Arabic. */
export function applyLocale(locale: Locale, root: HTMLElement = document.documentElement): void {
  root.lang = locale;
  root.dir = directionOf(locale);
}

/**
 * Shares the shown language with the server in a first-party cookie, so an account made
 * on this phone starts in this language (Google's redirect back carries cookies only).
 */
export function shareLocaleWithServer(locale: Locale): void {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `tornika_lang=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** The language chosen on this device, or `null` before the first choice. */
export function readStoredLocale(): Locale | null {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    // Storage can be blocked (private modes, embedded browsers): behave as a first launch.
    return null;
  }
}

/** Remembers the choice; `false` when storage is blocked (the choice lasts this visit). */
export function storeLocale(locale: Locale): boolean {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs inline in `<head>` before the first paint: applies the stored language to
 * `<html lang dir>`, so a returning French player never sees a right-to-left flash. Its
 * hash is allowed by the page CSP (computed after the build).
 */
export const LOCALE_BOOT_SCRIPT = `try{var l=localStorage.getItem(${JSON.stringify(
  LOCALE_STORAGE_KEY,
)});if(${JSON.stringify(LOCALES)}.indexOf(l)>=0){var h=document.documentElement;h.lang=l;h.dir=l==="ar"?"rtl":"ltr"}}catch(e){}`;
