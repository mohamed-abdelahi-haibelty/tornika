import type { Locale } from "@/lib/locale";

export type WebLocale = Locale;

/** `/how-to-play` is Arabic (the app's default language); `/how-to-play/fr` and `/en`. */
export const WEB_PATHS: Record<WebLocale, string> = {
  ar: "/how-to-play",
  fr: "/how-to-play/fr",
  en: "/how-to-play/en",
};

export function webLocale(segments: readonly string[] | undefined): WebLocale {
  const first = segments?.[0];
  return first === "fr" || first === "en" ? first : "ar";
}
