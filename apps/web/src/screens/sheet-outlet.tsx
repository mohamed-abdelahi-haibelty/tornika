"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AndroidInstallSheet, IosInstallSheet } from "@/features/pwa/install-offer";
import { PushPrompt } from "@/features/push/controls";
import { useQuickPlay } from "@/features/quick-play/store";
import { presentationOf } from "@/lib/errors";
import { SignInSheet } from "./account/sign-in-sheet";
import { InviteFriendsSheet } from "./friends/invites";
import { BuyItemSheet } from "./home/item-preview";
import { JoinSheet } from "./home/join-sheet";
import { NewTableSheet } from "./home/new-table-sheet";
import { type Sheet as SheetEntry, useNavigator } from "./navigator";
import { PracticeOffer } from "./quick-play-screen";
import { goHome } from "./start";
import { InviteSheet } from "./table/invite-sheet";
import { PlayerCard, ReportedSheet, ReportSheet } from "./table/player-card";
import { ChatSheet } from "./table/chat-sheet";
import { VoiceSheet } from "./table/voice-controls";
import { TableSettingsSheet } from "./table/table-settings-sheet";
import { TransferFlow } from "./wallet/transfer-flow";
import { WalletSheet } from "./wallet/wallet-sheet";

function ErrorSheet({ code }: { code: Extract<SheetEntry, { name: "error" }>["code"] }) {
  const t = useTranslations();
  const { key } = presentationOf(code);
  return (
    <>
      <SheetTitle>{key === null ? null : t(key)}</SheetTitle>
      <Button onClick={goHome}>{t("common.home")}</Button>
    </>
  );
}

function renderSheet(sheet: Exclude<SheetEntry, { name: "transfer" | "pushNotifications" }>) {
  switch (sheet.name) {
    case "error":
      return <ErrorSheet code={sheet.code} />;
    case "installAndroid":
      return <AndroidInstallSheet />;
    case "installIos":
      return <IosInstallSheet />;
    case "practiceOffer":
      return <PracticeOffer />;
    case "newTable":
      return <NewTableSheet />;
    case "join":
      return <JoinSheet />;
    case "invite":
      return <InviteSheet />;
    case "inviteFriends":
      return <InviteFriendsSheet code={sheet.code} />;
    case "tableSettings":
      return <TableSettingsSheet />;
    case "playerCard":
      return <PlayerCard target={sheet.target} />;
    case "report":
      return <ReportSheet target={sheet.target} />;
    case "reported":
      return <ReportedSheet target={sheet.target} />;
    case "chat":
      return <ChatSheet focusComposer={sheet.focusComposer ?? false} />;
    case "voice":
      return <VoiceSheet />;
    case "signIn":
      return <SignInSheet />;
    case "wallet":
      return <WalletSheet />;
    case "buyItem":
      return <BuyItemSheet itemId={sheet.itemId} />;
  }
}

function useChatViewport(active: boolean): { bottom: number; maxHeight: number } | null {
  const [position, setPosition] = useState<{ bottom: number; maxHeight: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || viewport === null) return;
    const update = () => {
      setPosition({
        bottom: Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop),
        maxHeight: viewport.height * 0.64,
      });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);
  return active ? position : null;
}

/** Renders the top bottom sheet; closing it (tap outside, Escape, Android back) pops it. */
export function SheetOutlet() {
  const sheet = useNavigator((state) => state.sheets.at(-1));
  const closeSheet = useNavigator((state) => state.closeSheet);
  const chat = sheet?.name === "chat";
  const position = useChatViewport(chat);
  if (sheet === undefined) return null;
  if (sheet.name === "transfer")
    return <TransferFlow key={sheet.to.userId} to={sheet.to} onClose={closeSheet} />;
  if (sheet.name === "pushNotifications")
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-var(--spacing)*8)] overflow-y-auto">
          <PushPrompt />
        </DialogContent>
      </Dialog>
    );

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) {
          if (sheet.name === "practiceOffer") useQuickPlay.setState({ offered: false });
          closeSheet();
        }
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          if (sheet.name === "chat" && sheet.focusComposer === true) event.preventDefault();
        }}
        {...(chat
          ? { className: "h-[48dvh]", ...(position === null ? {} : { style: position }) }
          : {})}
      >
        {renderSheet(sheet)}
      </SheetContent>
    </Sheet>
  );
}
