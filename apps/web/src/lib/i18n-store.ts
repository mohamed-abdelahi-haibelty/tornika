import { create } from "zustand";
import { loadMessages, type Messages } from "@/lib/i18n";
import {
  applyLocale,
  DEFAULT_LOCALE,
  type Locale,
  shareLocaleWithServer,
  storeLocale,
} from "@/lib/locale";

interface I18nState {
  locale: Locale;
  /** The loaded catalogue for `locale`; `null` until the first one arrives. */
  messages: Messages | null;
  /** True once a language was chosen on this device (stored, or confirmed this visit). */
  confirmed: boolean;
  /** Loads the language's catalogue, then switches the text and `<html lang dir>` together. */
  setLocale: (locale: Locale) => Promise<void>;
  /** Keeps the current language as the player's choice. */
  confirmLocale: () => void;
}

/** Guards against an older, slower catalogue load finishing after a newer choice. */
let latestRequest = 0;

export const useI18n = create<I18nState>()((set, get) => ({
  locale: DEFAULT_LOCALE,
  messages: null,
  confirmed: false,
  setLocale: async (locale) => {
    const request = ++latestRequest;
    const messages = await loadMessages(locale);
    if (request !== latestRequest) return;
    applyLocale(locale);
    shareLocaleWithServer(locale);
    set({ locale, messages });
  },
  confirmLocale: () => {
    storeLocale(get().locale);
    set({ confirmed: true });
  },
}));
