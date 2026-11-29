import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { IntlProvider } from "use-intl";
import { useAccount } from "@/features/account/store";
import en from "@/i18n/en.json";
import { chooseCharacter } from "@/lib/guest";
import { useI18n } from "@/lib/i18n-store";
import { topEntry, useNavigator } from "./navigator";
import { WelcomeScreen } from "./welcome-screen";

function signIn() {
  useAccount.setState({
    me: {
      userId: "signed-in-player",
      guest: false,
      username: "Player",
      avatar: "yuki",
      language: "en",
      level: 1,
      showOnLeaderboards: true,
    },
    loaded: true,
  });
}

beforeEach(() => {
  localStorage.clear();
  useAccount.setState(useAccount.getInitialState());
  useI18n.setState({ confirmed: true });
  useNavigator.getState().reset({ name: "welcome" });
});

function renderWelcome() {
  render(
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <WelcomeScreen />
    </IntlProvider>,
  );
}

it("keeps the same Welcome entry when Home would resolve back to Welcome", () => {
  const entry = topEntry(useNavigator.getState().stack);
  signIn();
  renderWelcome();

  expect(topEntry(useNavigator.getState().stack)).toBe(entry);
  expect(screen.getByRole("heading", { name: en.welcome.title })).toBeTruthy();
});

it("leaves Welcome for Home when the account and its device identity are ready", () => {
  renderWelcome();
  act(() => {
    chooseCharacter("yuki");
    signIn();
  });

  expect(topEntry(useNavigator.getState().stack)?.screen).toEqual({ name: "home", tab: "play" });
});
