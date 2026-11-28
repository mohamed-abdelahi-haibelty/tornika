"use client";

import { type ShopItemId, SHOP_ITEMS } from "@tornika/protocol/config";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { useAccount } from "@/features/account/store";
import { buyItem, equipItem } from "@/features/shop/store";
import { Card } from "@/features/table/components/card";
import { CARD_BACKS, type CardBack } from "@/features/table/deck";
import { useWallet } from "@/features/wallet/store";
import { presentationOf } from "@/lib/errors";
import { AvatarRing } from "../account/avatar-ring";
import { useNavigator } from "../navigator";

/** `back-midnight` → the `midnight` card back art. */
export function backOf(id: string): CardBack {
  return CARD_BACKS.find((back) => `back-${back}` === id) ?? "classic";
}

/**
 * Buying one item (P35): a preview (on a card, or on the player's avatar), the price, the
 * balance after, and Buy, or how many coins are missing and a way to the wallet.
 */
export function BuyItemSheet({ itemId }: { itemId: ShopItemId }) {
  const t = useTranslations("shop");
  const tr = useTranslations();
  const format = useFormatter();
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  const balance = useWallet((s) => s.summary?.balance ?? 0);
  const avatar = useAccount((s) => s.me?.avatar ?? "yuki");
  const { closeSheet, replaceSheet } = useNavigator.getState();
  const [busy, setBusy] = useState(false);
  const [bought, setBought] = useState(false);
  if (item === undefined) return null;
  const after = balance - item.price;
  const name = t(`items.${item.id}`);

  return (
    <div className="flex flex-col gap-4">
      <SheetTitle className="text-center">
        {t(item.kind === "cardBack" ? "titleBack" : "titleFrame", { item: name })}
      </SheetTitle>
      <div aria-hidden className="flex justify-center gap-3 py-2">
        {item.kind === "cardBack" ? (
          <>
            <Card back={backOf(item.id)} size="example" className="-rotate-6" />
            <Card suit="hearts" rank="A" label="" size="example" className="rotate-6" />
          </>
        ) : (
          <AvatarRing character={avatar} frame={item.id} className="size-28" />
        )}
      </div>
      <Panel className="divide-y divide-line p-0">
        <p className="flex items-baseline gap-3 px-4 py-3">
          <span className="text-body text-muted">{t("price")}</span>
          <bdi dir="ltr" className="num text-title font-bold">
            {format.number(item.price)}
          </bdi>
        </p>
        <p className="flex items-baseline gap-3 px-4 py-3">
          <span className="text-body text-muted">{t("balanceAfter")}</span>
          <bdi dir="ltr" className="num text-title font-bold">
            {after < 0 ? "−" : ""}
            {format.number(Math.abs(after))}
          </bdi>
        </p>
      </Panel>
      {after < 0 && !bought && (
        <p role="alert" className="flex items-center gap-2 text-body text-red-text">
          <AlertTriangle aria-hidden className="size-5 shrink-0" />
          {t("needMore", { amount: format.number(-after) })}
        </p>
      )}
      {bought ? (
        <Button
          onClick={() => {
            void equipItem(item.kind, item.id).then(() => {
              closeSheet();
            });
          }}
        >
          {t("equipNow")}
        </Button>
      ) : (
        <Button
          variant={after < 0 ? "secondary" : "primary"}
          disabled={after < 0}
          loading={busy}
          onClick={() => {
            setBusy(true);
            void buyItem(item.id).then((result) => {
              setBusy(false);
              if (result.ok) {
                setBought(true);
                toast(t("bought", { item: name }));
              } else {
                toast(tr(presentationOf(result.code).key ?? "errors.generic"));
              }
            });
          }}
        >
          {t("buyFor", { price: format.number(item.price) })}
        </Button>
      )}
      <Button
        variant="ghost"
        onClick={() => {
          if (after < 0 && !bought) replaceSheet({ name: "wallet" });
          else closeSheet();
        }}
      >
        {after < 0 && !bought ? t("toWallet") : t("close")}
      </Button>
    </div>
  );
}
