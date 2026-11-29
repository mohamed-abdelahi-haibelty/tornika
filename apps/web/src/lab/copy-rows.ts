import ar from "@/i18n/ar.json";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";

/** Where each catalogue section appears, so the reviewer can find the string in the app. */
export const SCREENS: Readonly<Record<string, string>> = {
  app: "Whole app",
  language: "Language picker",
  tabs: "Bottom tabs",
  screens: "Screen titles",
  push: "Notifications",
  quick: "Quick play",
  pwa: "Install and offline",
  connection: "Connection banner",
  common: "Shared buttons",
  capacity: "Full today notice",
  suspension: "Suspension screen",
  errors: "Error messages",
  wallet: "Wallet",
  transfer: "Send coins",
  friends: "Friends",
  account: "Sign in, profile and privacy",
  shop: "Shop",
  chat: "Table chat",
  silent: "Silent mode",
  voice: "Voice",
  welcome: "First launch",
  character: "Character picker",
  home: "Home",
  newTable: "New table sheet",
  invite: "Invite",
  join: "Join a table",
  guest: "Guest name",
  lobby: "Lobby",
  closed: "Closed table",
  table: "Table",
  cards: "Card names (screen reader)",
  settings: "Settings",
  howto: "How to play",
  about: "About",
  progress: "Levels and missions",
  leaderboard: "Leaderboards",
};

export interface CopyRow {
  key: string;
  screen: string;
  en: string;
  fr: string;
  ar: string;
}

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** Every string, keyed and side by side in the three languages, in catalogue order. */
export function copyRows(): CopyRow[] {
  const [e, f, a] = [en, fr, ar].map((tree) => flatten(tree as Tree));
  return [...(e ?? new Map<string, string>())].map(([key, text]) => {
    const section = key.split(".")[0] ?? "";
    return {
      key,
      screen: SCREENS[section] ?? section,
      en: text,
      fr: f?.get(key) ?? "",
      ar: a?.get(key) ?? "",
    };
  });
}
