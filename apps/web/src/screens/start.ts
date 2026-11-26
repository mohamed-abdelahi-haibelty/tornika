import { useI18n } from "@/lib/i18n-store";
import { DEFAULT_LOCALE, readStoredLocale } from "@/lib/locale";
import { type Screen, useNavigator } from "./navigator";

/** Home, or the language picker while no language has been chosen yet. */
export function homeScreen(): Screen {
  return useI18n.getState().confirmed ? { name: "home", tab: "play" } : { name: "language" };
}

/** Back to the start of the app: closes every sheet and empties the stack. */
export function goHome(): void {
  useNavigator.getState().reset(homeScreen());
}

/**
 * Launch: the stored language (or Arabic) is loaded first, then the first screen opens:
 * the language picker on a first launch, Home afterwards.
 */
export async function startApp(): Promise<void> {
  const stored = readStoredLocale();
  await useI18n.getState().setLocale(stored ?? DEFAULT_LOCALE);
  if (stored !== null) useI18n.setState({ confirmed: true });
  goHome();
}
