"use client";

import dynamic from "next/dynamic";
import { Direction } from "radix-ui";
import { useEffect } from "react";
import { IntlProvider } from "use-intl";
import { AppFrame } from "@/components/app-frame";
import { useTable } from "@/features/table/store";
import { useAccount } from "@/features/account/store";
import { InstallOffer } from "@/features/pwa/install-offer";
import { completeLaunchMonitoring } from "@/features/pwa/monitoring";
import { isStandalone } from "@/features/pwa/platform";
import { guardTaps, removeSplash, unlockBody } from "@/features/pwa/tap-guard";
import { UpdateNotice } from "@/features/pwa/update-notice";
import { Toaster } from "@/components/ui/sonner";
import { intlLocale } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n-store";
import { directionOf } from "@/lib/locale";
import { currentGuest } from "@/lib/guest";
import { monitoringBreadcrumb, monitoringTags, monitoringUser } from "@/lib/monitoring";
import { reportTelemetry } from "@/lib/telemetry";
import { bindAndroidBack } from "./android-back";
import { CharacterScreen } from "./character-screen";
import { WelcomeScreen } from "./welcome-screen";
import { LanguageScreen } from "./language-screen";
import { type Screen, topEntry, useNavigator } from "./navigator";
import { ScreenErrorBoundary } from "./screen-error-boundary";
import { goHome, startApp } from "./start";

// Load only the screens the player opens. The first launch starts on the language screen.
const TableScreen = dynamic(() =>
  import("./table/table-screen").then((module) => module.TableScreen),
);
const SheetOutlet = dynamic(() => import("./sheet-outlet").then((module) => module.SheetOutlet));
const FriendProfileScreen = dynamic(() =>
  import("./friends/player-profile").then((module) => module.FriendProfileScreen),
);
const AddFriendScreen = dynamic(() =>
  import("./friends/add-friend-screen").then((module) => module.AddFriendScreen),
);
const MissionsScreen = dynamic(() =>
  import("./account/missions-screen").then((module) => module.MissionsScreen),
);
const HomeScreen = dynamic(() => import("./home/home-screen").then((module) => module.HomeScreen));
const AboutScreen = dynamic(() =>
  import("./howto/about-screen").then((module) => module.AboutScreen),
);
const RulesScreen = dynamic(() =>
  import("./howto/rules-screen").then((module) => module.RulesScreen),
);
const WalkthroughScreen = dynamic(() =>
  import("./howto/walkthrough-screen").then((module) => module.WalkthroughScreen),
);
const SettingsScreen = dynamic(() =>
  import("./settings-screen").then((module) => module.SettingsScreen),
);
const CreateAccountScreen = dynamic(() =>
  import("./account/create-account-screen").then((module) => module.CreateAccountScreen),
);
const EditProfileScreen = dynamic(() =>
  import("./account/edit-profile-screen").then((module) => module.EditProfileScreen),
);
const PrivacyScreen = dynamic(() =>
  import("./account/privacy-screen").then((module) => module.PrivacyScreen),
);

const SuspensionScreen = dynamic(() =>
  import("./account/suspension-screen").then((module) => module.SuspensionScreen),
);

const QuickPlayScreen = dynamic(() =>
  import("./quick-play-screen").then((module) => module.QuickPlayScreen),
);

function renderScreen(screen: Screen) {
  switch (screen.name) {
    case "language":
      return <LanguageScreen />;
    case "welcome":
      return <WelcomeScreen />;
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
    case "missions":
      return <MissionsScreen />;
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
    case "quickPlay":
      return <QuickPlayScreen />;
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
  const suspension = useAccount((state) => state.suspension);
  const accountLoaded = useAccount((state) => state.loaded);
  const signedIn = useAccount((state) => state.me?.guest === false);
  const hasSheet = useNavigator((state) => state.sheets.length > 0);
  const ready = messages !== null && entry !== undefined;

  const screen = entry?.screen.name ?? "launch";
  useEffect(() => {
    if (ready) completeLaunchMonitoring(screen, accountLoaded, signedIn);
  }, [ready, screen, accountLoaded, signedIn]);
  const inviteCode = entry?.screen.name === "table" ? entry.screen.code : null;
  useEffect(() => {
    monitoringTags({ screen, "table.id": inviteCode });
    monitoringBreadcrumb("screen", screen);
  }, [screen, inviteCode]);
  useEffect(() => {
    const seat = useTable.getState().seat;
    monitoringTags({ seat });
    return useTable.subscribe((state, previous) => {
      if (state.seat !== previous.seat) monitoringTags({ seat: state.seat });
    });
  }, []);
  useEffect(() => {
    const update = (me: ReturnType<typeof useAccount.getState>["me"]) => {
      monitoringUser(me?.userId ?? null, me?.username ?? currentGuest()?.name ?? null);
    };
    update(useAccount.getState().me);
    return useAccount.subscribe((state, previous) => {
      if (state.me !== previous.me) update(state.me);
    });
  }, []);

  const socialId = useAccount((state) => (state.me?.guest === false ? state.me.userId : null));

  useEffect(() => bindAndroidBack(), []);
  useEffect(
    () =>
      guardTaps({
        doc: document,
        sheetOpen: () => useNavigator.getState().sheets.length > 0,
        screen: () => topEntry(useNavigator.getState().stack)?.screen.name ?? "none",
        standalone: isStandalone,
        report: reportTelemetry,
      }),
    [],
  );
  // A sheet that closed without its exit can leave the page locked: unlock it.
  useEffect(() => {
    if (!hasSheet && ready) unlockBody(document);
  }, [hasSheet, ready]);
  useEffect(() => {
    if (socialId === null) return;
    let disposed = false;
    let disconnect: (() => void) | undefined;
    void import("@/features/friends/store").then(({ connectFriends }) => {
      if (!disposed) disconnect = connectFriends(socialId);
    });
    return () => {
      disposed = true;
      disconnect?.();
    };
  }, [socialId]);

  useEffect(() => {
    if (launched) return;
    launched = true;
    void startApp();
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset["ready"] = "true";
    // Once faded (0.25 s), the splash leaves layout altogether.
    const gone = setTimeout(() => {
      removeSplash(document);
    }, 400);
    if (!reported) {
      reported = true;
      const returning = useI18n.getState().confirmed;
      reportTelemetry({ kind: "launch", readyMs: Math.round(performance.now()), returning });
    }
    return () => {
      clearTimeout(gone);
    };
  }, [ready]);

  if (!ready) return null;
  const canRead = entry.screen.name === "rules" || entry.screen.name === "privacy";
  return (
    <IntlProvider
      locale={intlLocale(locale)}
      messages={messages}
      timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
    >
      <Direction.Provider dir={directionOf(locale)}>
        <AppFrame>
          <ScreenErrorBoundary key={entry.key} screen={entry.screen.name} onHome={goHome}>
            {suspension !== null && !canRead ? (
              <SuspensionScreen suspension={suspension} />
            ) : (
              renderScreen(entry.screen)
            )}
          </ScreenErrorBoundary>
          {suspension === null && <UpdateNotice atTable={entry.screen.name === "table"} />}
        </AppFrame>
        {suspension === null && <InstallOffer />}
        {suspension === null && hasSheet && <SheetOutlet />}
        <Toaster position="bottom-center" />
      </Direction.Provider>
    </IntlProvider>
  );
}
