import type { Locale } from "@/lib/locale";
import type en from "@/i18n/en.json";

/** The message catalogue's shape; English is the source language. */
export type Messages = typeof en;

declare module "use-intl" {
  interface AppConfig {
    Messages: Messages;
  }
}

/** One chunk per catalogue: a phone downloads only its own language. */
const LOADERS: Record<Locale, () => Promise<Messages>> = {
  ar: () => import("@/i18n/ar.json").then((module) => module.default),
  fr: () => import("@/i18n/fr.json").then((module) => module.default),
  en: () => import("@/i18n/en.json").then((module) => module.default),
};

export function loadMessages(locale: Locale): Promise<Messages> {
  return LOADERS[locale]();
}

/**
 * The locale tag for formatting: Western digits (0–9) in every language, Arabic included
 * (open question 3's default), through the Unicode `nu-latn` extension.
 */
export function intlLocale(locale: Locale): string {
  return `${locale}-u-nu-latn`;
}
