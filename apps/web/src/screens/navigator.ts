import type { ErrorCode, ModerationTarget, PublicUser } from "@tornika/protocol";
import type { ShopItemId } from "@tornika/protocol/config";
import { create } from "zustand";

/** The Home tabs, in tab-bar order. */
export const TABS = ["play", "friends", "leaderboard", "shop", "profile"] as const;
export type Tab = (typeof TABS)[number];

/**
 * A full screen. `table` is one screen for the whole visit to a table: it shows the guest
 * name, sit, lobby, game or closed view from the table's state, so the URL never changes.
 */
export type Screen =
  | { name: "language" }
  | { name: "welcome" }
  | { name: "character" }
  | { name: "home"; tab: Tab }
  | { name: "table"; code: string; watch: boolean }
  | { name: "rules"; page: 0 | 1 | 2 }
  | { name: "walkthrough" }
  | { name: "about" }
  | { name: "settings" }
  | { name: "editProfile" }
  | { name: "missions" }
  | { name: "addFriend" }
  | { name: "friendProfile"; username: string; userId: string }
  /** `create`: username and a passkey; `choose`: the username after a Google sign-up. */
  | { name: "createAccount"; mode: "create" | "choose" }
  | { name: "privacy" }
  | { name: "quickPlay" };

/** A bottom sheet over the current screen. */
export type Sheet =
  | { name: "error"; code: ErrorCode }
  | { name: "newTable" }
  | { name: "practiceOffer" }
  | { name: "installAndroid" | "installIos" }
  | { name: "pushNotifications" }
  | { name: "join" }
  | { name: "invite" }
  | { name: "inviteFriends"; code: string }
  | { name: "tableSettings" }
  | { name: "voice" }
  | { name: "playerCard" | "report" | "reported"; target: ModerationTarget }
  | { name: "chat"; focusComposer?: boolean }
  | { name: "signIn" }
  | { name: "wallet" }
  | { name: "buyItem"; itemId: ShopItemId }
  | { name: "transfer"; to: PublicUser };

/** A screen on the stack; `key` is unique, so a screen's state resets when it is re-pushed. */
export interface StackEntry {
  key: number;
  screen: Screen;
}

interface NavigatorState {
  /** Bottom to top; empty only before the app starts. */
  stack: StackEntry[];
  /** Open sheets, bottom to top. */
  sheets: Sheet[];
  /** Replaces the whole stack with one screen and closes every sheet. */
  reset: (screen: Screen) => void;
  push: (screen: Screen) => void;
  /** Removes the top screen; the bottom screen always stays. */
  pop: () => void;
  replace: (screen: Screen) => void;
  openSheet: (sheet: Sheet) => void;
  /** Closes the top sheet. */
  closeSheet: () => void;
  /**
   * Swaps the top sheet for another in one step, so the sheet count (and on Android its
   * history entry) stays as it is. Closing and opening in a row would race the history.
   */
  replaceSheet: (sheet: Sheet) => void;
}

let nextKey = 1;
const entry = (screen: Screen): StackEntry => ({ key: nextKey++, screen });

/**
 * The in-memory screen stack: one document, no page loads, and never a URL change (the
 * URL is only an entry point, Invariant 17).
 */
export const useNavigator = create<NavigatorState>()((set) => ({
  stack: [],
  sheets: [],
  reset: (screen) => {
    set({ stack: [entry(screen)], sheets: [] });
  },
  push: (screen) => {
    set((state) => ({ stack: [...state.stack, entry(screen)] }));
  },
  pop: () => {
    set((state) => (state.stack.length > 1 ? { stack: state.stack.slice(0, -1) } : state));
  },
  replace: (screen) => {
    set((state) => ({ stack: [...state.stack.slice(0, -1), entry(screen)] }));
  },
  openSheet: (sheet) => {
    set((state) => ({ sheets: [...state.sheets, sheet] }));
  },
  closeSheet: () => {
    set((state) => ({ sheets: state.sheets.slice(0, -1) }));
  },
  replaceSheet: (sheet) => {
    set((state) => ({ sheets: [...state.sheets.slice(0, -1), sheet] }));
  },
}));

/** The screen on top of the stack, if the app has started. */
export function topEntry(stack: readonly StackEntry[]): StackEntry | undefined {
  return stack.at(-1);
}
