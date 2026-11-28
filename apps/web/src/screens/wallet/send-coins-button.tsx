"use client";

import type { PublicUser } from "@tornika/protocol";
import { useTranslations } from "use-intl";
import { CoinIcon } from "@/components/coin-amount";
import { Button } from "@/components/ui/button";
import { useNavigator } from "../navigator";

export function SendCoinsButton({ to, iconOnly = false }: { to: PublicUser; iconOnly?: boolean }) {
  const t = useTranslations("transfer");
  const open = useNavigator((state) => state.openSheet);
  return (
    <Button
      size={iconOnly ? "icon" : "sm"}
      variant={iconOnly ? "ghost" : "secondary"}
      className="h-11"
      aria-label={t("sendNamed", { name: to.username })}
      onClick={() => {
        open({ name: "transfer", to });
      }}
    >
      <CoinIcon className="text-gold-text" />
      {!iconOnly && t("title")}
    </Button>
  );
}
