import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AccountMe } from "@tornika/protocol";
import { loadAccount, useAccount } from "@/features/account/store";
import { chooseCharacter, currentGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n-store";
import { topEntry, useNavigator } from "./navigator";
import { continueLaunch, homeScreen } from "./start";

const account = {
  userId: "signed-in-player",
  guest: false,
  username: "Player",
  avatar: "yuki",
  language: "ar",
  level: 1,
  showOnLeaderboards: true,
} satisfies AccountMe;

beforeEach(() => {
  localStorage.clear();
  useAccount.setState(useAccount.getInitialState());
  useI18n.setState(useI18n.getInitialState());
  useNavigator.setState(useNavigator.getInitialState());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function serveAccount() {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(account)));
}

it("continues to Home when the device only inherited a signed-in session", async () => {
  serveAccount();
  expect(currentGuest()).toBeNull();

  await loadAccount();
  expect(homeScreen()).toEqual({ name: "language" });
  useI18n.getState().confirmLocale();
  continueLaunch();

  expect(topEntry(useNavigator.getState().stack)?.screen).toEqual({ name: "home", tab: "play" });
  expect(homeScreen()).toEqual({ name: "home", tab: "play" });
  expect(currentGuest()?.character).toBe("yuki");
});

it("keeps the device identity when a signed-in account already has one", async () => {
  serveAccount();
  const guest = chooseCharacter("mika");

  await loadAccount();

  expect(currentGuest()).toEqual(guest);
});
