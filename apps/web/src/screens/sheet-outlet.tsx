"use client";

import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { presentationOf } from "@/lib/errors";
import { useNavigator } from "./navigator";
import { goHome } from "./start";

/** Renders the top bottom sheet; closing it (tap outside, Escape, Android back) pops it. */
export function SheetOutlet() {
  const t = useTranslations();
  const sheet = useNavigator((state) => state.sheets.at(-1));
  const closeSheet = useNavigator((state) => state.closeSheet);
  if (sheet === undefined) return null;

  const { key } = presentationOf(sheet.code);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) closeSheet();
      }}
    >
      <SheetContent aria-describedby={undefined}>
        <SheetTitle>{key === null ? null : t(key)}</SheetTitle>
        <Button onClick={goHome}>{t("common.home")}</Button>
      </SheetContent>
    </Sheet>
  );
}
