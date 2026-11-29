import { tableCodeSchema } from "@tornika/protocol";
import { loadAccount, resumeGoogleSignIn } from "@/features/account/store";
import { readHeldSeat } from "@/features/table/held-seat";
import { currentGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n-store";
import { DEFAULT_LOCALE, readStoredLocale } from "@/lib/locale";
import { isOfflineShell } from "@/lib/use-online";
import { type Screen, useNavigator } from "./navigator";

/** The table an invite link points at: `/r/<CODE>`, with `?watch` to watch. */
export function parseEntry(
  pathname: string,
  search: string,
): { code: string; watch: boolean } | null {
  const match = /^\/r\/([^/]+)\/?$/.exec(pathname);
  if (match?.[1] === undefined) return null;
  const code = tableCodeSchema.safeParse(match[1].toUpperCase());
  if (!code.success) return null;
  return { code: code.data, watch: new URLSearchParams(search).has("watch") };
}

/** The link this page was opened with; read once, so Home later stays Home. */
let entry: ReturnType<typeof parseEntry> | undefined;

function takeEntry(): ReturnType<typeof parseEntry> {
  if (entry !== undefined) return null;
  entry = parseEntry(location.pathname, location.search);
  return entry;
}

/** Home, or the first-launch screen still missing: language, then sign in or play as a guest. */
export function homeScreen(): Screen {
  if (!useI18n.getState().confirmed) return { name: "language" };
  if (currentGuest() === null) return { name: "welcome" };
  return { name: "home", tab: "play" };
}

/** Back to the start of the app: closes every sheet and empties the stack. */
export function goHome(): void {
  useNavigator.getState().reset(homeScreen());
}

/**
 * After the language is known: an invite link opens its table (whose guest-name view
 * also asks the character); otherwise Home or Welcome.
 */
export function continueLaunch(): void {
  if (!useI18n.getState().confirmed) {
    goHome();
    return;
  }
  const link = takeEntry();
  if (link === null) {
    const params = new URLSearchParams(location.search);
    if (location.pathname === "/" && params.get("tab") === "friends" && currentGuest() !== null) {
      useNavigator.getState().reset({ name: "home", tab: "friends" });
      return;
    }

    // This device holds a seat at a live table: go straight back to it (P15).
    const held = currentGuest() === null ? null : readHeldSeat();
    if (held !== null) {
      useNavigator.getState().reset({ name: "home", tab: "play" });
      useNavigator.getState().push({ name: "table", code: held.code, watch: false });
      return;
    }
    goHome();
    if (
      location.pathname === "/" &&
      params.has("new-table") &&
      useNavigator.getState().stack[0]?.screen.name === "home"
    ) {
      useNavigator.getState().openSheet({ name: "newTable" });
    }
    return;
  }
  useNavigator.getState().reset({ name: "table", code: link.code, watch: link.watch });
}

/**
 * Launch: the stored language (or Arabic) is loaded first, then the first screen opens:
 * the language picker on a first launch, an invite link's table, or Home.
 */
export async function startApp(): Promise<void> {
  const stored = readStoredLocale();
  await useI18n.getState().setLocale(stored ?? DEFAULT_LOCALE);
  if (stored !== null) useI18n.setState({ confirmed: true });
  if (isOfflineShell()) {
    useNavigator.getState().reset({ name: "home", tab: "play" });
    window.addEventListener(
      "online",
      () => {
        location.reload();
      },
      { once: true },
    );
    return;
  }
  // Back from a Google link that belongs to another account: sign in to that one.
  if (await resumeGoogleSignIn().catch(() => false)) return;
  // Show the first screen while the account loads. Welcome advances if the session
  // restores a signed-in account with a device identity.
  continueLaunch();
  const me = await loadAccount();
  // A new Google account picks its public username next (Interpretation 18).
  if (me !== null && !me.guest && me.username === null) {
    useNavigator.getState().push({ name: "createAccount", mode: "choose" });
  }
}
