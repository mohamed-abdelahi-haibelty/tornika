"use client";

import { X } from "lucide-react";
import { useTranslations } from "use-intl";
import { CoinIcon, formatCoins } from "@/components/coin-amount";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { dismissReceipt, useFriends } from "@/features/friends/store";
import { useI18n } from "@/lib/i18n-store";

export function TransferReceived() {
  const t = useTranslations();
  const receipt = useFriends((state) => state.receipts[0]);
  const locale = useI18n((state) => state.locale);
  if (receipt === undefined) return null;
  return (
    <Panel className="flex items-center gap-3 px-3 py-0">
      <CoinIcon className="size-5 shrink-0 text-gold" />
      <p dir="auto" role="status" className="min-w-0 flex-1 text-body">
        {t("transfer.received", {
          name: receipt.from.username,
          amount: formatCoins(receipt.amount, locale),
        })}
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("common.close")}
        onClick={() => {
          dismissReceipt(receipt.transferId);
        }}
      >
        <X aria-hidden />
      </Button>
    </Panel>
  );
}
