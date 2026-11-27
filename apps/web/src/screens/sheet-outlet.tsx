"use client";

import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { presentationOf } from "@/lib/errors";
import { SignInSheet } from "./account/sign-in-sheet";
import { JoinSheet } from "./home/join-sheet";
import { NewTableSheet } from "./home/new-table-sheet";
import { type Sheet as SheetEntry, useNavigator } from "./navigator";
import { goHome } from "./start";
import { InviteSheet } from "./table/invite-sheet";
import { VoiceSheet } from "./table/voice-controls";
import { TableSettingsSheet } from "./table/table-settings-sheet";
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

function renderSheet(sheet: SheetEntry) {
  switch (sheet.name) {
    case "error":
      return <ErrorSheet code={sheet.code} />;
    case "newTable":
      return <NewTableSheet />;
    case "join":
      return <JoinSheet />;
    case "invite":
      return <InviteSheet />;
    case "tableSettings":
      return <TableSettingsSheet />;
    case "voice":
      return <VoiceSheet />;
    case "signIn":
      return <SignInSheet />;
    case "wallet":
      return <WalletSheet />;
  }
}

/** Renders the top bottom sheet; closing it (tap outside, Escape, Android back) pops it. */
export function SheetOutlet() {
  const sheet = useNavigator((state) => state.sheets.at(-1));
  const closeSheet = useNavigator((state) => state.closeSheet);
  if (sheet === undefined) return null;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) closeSheet();
      }}
    >
      <SheetContent aria-describedby={undefined}>{renderSheet(sheet)}</SheetContent>
    </Sheet>
  );
}
