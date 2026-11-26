import { readFileSync } from "node:fs";
import type en from "../../apps/web/src/i18n/en.json";

/** The app's message catalogues, so specs assert the same text the app shows. */
function load(locale: "ar" | "fr" | "en") {
  const url = new URL(`../../apps/web/src/i18n/${locale}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as typeof en;
}

export const messages = { ar: load("ar"), fr: load("fr"), en: load("en") };

/** Waits until the app has hydrated and shown its first screen (the splash is gone). */
export const APP_READY = "html[data-ready=true]";
