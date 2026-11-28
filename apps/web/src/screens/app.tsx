"use client";

import { Direction } from "radix-ui";
import { useEffect } from "react";
import { IntlProvider } from "use-intl";
import { AppFrame } from "@/components/app-frame";
import { useAccount } from "@/features/account/store";
import { UpdateNotice } from "@/features/pwa/update-notice";
import { connectFriends } from "@/features/friends/store";
import { Toaster } from "@/components/ui/sonner";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-store";
import { directionOf } from "@/lib/locale";
import { reportTelemetry } from "@/lib/telemetry";
import { bindAndroidBack } from "./android-back";
import { CharacterScreen } from "./character-screen";
import { FriendProfileScreen } from "./friends/player-profile";
import { AddFriendScreen } from "./friends/add-friend-screen";
import { HomeScreen } from "./home/home-screen";
import { LanguageScreen } from "./language-screen";
import { type Screen, topEntry, useNavigator } from "./navigator";
import { ScreenErrorBoundary } from "./screen-error-boundary";
import { SheetOutlet } from "./sheet-outlet";
import { goHome, startApp } from "./start";
import { TableScreen } from "./table/table-screen";
import { AboutScreen } from "./howto/about-screen";
import { RulesScreen } from "./howto/rules-screen";
import { WalkthroughScreen } from "./howto/walkthrough-screen";
import { SettingsScreen } from "./settings-screen";
import { CreateAccountScreen } from "./account/create-account-screen";
import { EditProfileScreen } from "./account/edit-profile-screen";
import { PrivacyScreen } from "./account/privacy-screen";

function renderScreen(screen: Screen) {
  switch (screen.name) {
    case "language":
      return <LanguageScreen />;
    case "character":
      return <CharacterScreen />;
    case "home":
      return <HomeScreen tab={screen.tab} />;
    case "table":
      return <TableScreen code={screen.code} watch={screen.watch} />;
    case "rules":
      return <RulesScreen page={screen.page} />;
    case "walkthrough":
      return <WalkthroughScreen />;
    case "about":
      return <AboutScreen />;
    case "settings":
      return <SettingsScreen />;
    case "friendProfile":
      return <FriendProfileScreen username={screen.username} userId={screen.userId} />;
    case "addFriend":
      return <AddFriendScreen />;
    case "editProfile":
      return <EditProfileScreen />;
    case "createAccount":
      return <CreateAccountScreen mode={screen.mode} />;
    case "privacy":
      return <PrivacyScreen />;
  }
}

/** Once per page load: the launch, and its report when the first screen is shown. */
let launched = false;
let reported = false;

/**
 * The whole client app: one document with an in-memory screen stack. Renders nothing
 * until the first screen is ready (the inline splash covers that time), then marks
 * `<html data-ready>`, which fades the splash out.
 */
export function App() {
  const locale = useI18n((state) => state.locale);
  const messages = useI18n((state) => state.messages);
  const entry = useNavigator((state) => topEntry(state.stack));
  const ready = messages !== null && entry !== undefined;

  const socialId = useAccount((state) => (state.me?.guest === false ? state.me.userId : null));

  useEffect(() => bindAndroidBack(), []);
  useEffect(() => (socialId === null ? undefined : connectFriends(socialId)), [socialId]);

  useEffect(() => {
    if (launched) return;
    launched = true;
    void startApp();
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset["ready"] = "true";
    if (reported) return;
    reported = true;
    const returning = useI18n.getState().confirmed;
    reportTelemetry({ kind: "launch", readyMs: Math.round(performance.now()), returning });
  }, [ready]);

  if (!ready) return null;
  return (
    <IntlProvider
      locale={intlLocale(locale)}
      messages={messages}
      timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
    >
      <Direction.Provider dir={directionOf(locale)}>
        <AppFrame>
          <ScreenErrorBoundary key={entry.key} screen={entry.screen.name} onHome={goHome}>
            {renderScreen(entry.screen)}
          </ScreenErrorBoundary>
          <UpdateNotice atTable={entry.screen.name === "table"} />
        </AppFrame>
        <SheetOutlet />
        <Toaster position="bottom-center" />
      </Direction.Provider>
    </IntlProvider>
  );
}
