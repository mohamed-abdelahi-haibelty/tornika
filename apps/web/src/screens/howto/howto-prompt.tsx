"use client";

import { BookOpen, Play } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { markHowtoOffered } from "@/features/howto/flag";
import { PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "../navigator";
import { goHome } from "../start";

/**
 * First launch, after the character (P39): "New to Tornika?" Answered once per device;
 * each choice lands on Home, with the walkthrough or the rules opened on top of it.
 */
export function HowtoPrompt({ open }: { open: boolean }) {
  const t = useTranslations("howto.prompt");
  const choose = (next: "walkthrough" | "rules" | null) => {
    markHowtoOffered();
    goHome();
    if (next === "walkthrough") useNavigator.getState().push({ name: "walkthrough" });
    if (next === "rules") useNavigator.getState().push({ name: "rules", page: 0 });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(stillOpen) => {
        if (!stillOpen) choose(null);
      }}
    >
      <DialogContent>
        <span aria-hidden dir="ltr" className="relative block h-24 w-36">
          <img
            src="/cards/card_back.webp"
            alt=""
            width={240}
            height={350}
            className="absolute start-2 top-3 h-20 w-14 -rotate-12 rounded-sm shadow-card"
          />
          <img
            src="/cards/A_spades.webp"
            alt=""
            width={240}
            height={350}
            className="absolute start-11 top-0 h-20 w-14 -rotate-2 rounded-sm shadow-card"
          />
          <img
            src="/cards/J_hearts.webp"
            alt=""
            width={240}
            height={350}
            className="absolute start-20 top-3 h-20 w-14 rotate-12 rounded-sm shadow-card"
          />
        </span>
        <DialogTitle>{t("title", { product: PRODUCT_NAME })}</DialogTitle>
        <DialogDescription>{t("body")}</DialogDescription>
        <Button
          className="w-full"
          onClick={() => {
            choose("walkthrough");
          }}
        >
          <Play aria-hidden />
          {t("show")}
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            choose(null);
          }}
        >
          {t("know")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            choose("rules");
          }}
        >
          <BookOpen aria-hidden />
          {t("read")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
