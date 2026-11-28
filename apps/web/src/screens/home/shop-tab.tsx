"use client";

import { SHOP_ITEMS, type ShopItem, type ShopItemKind } from "@tornika/protocol/config";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { CoinIcon } from "@/components/coin-amount";
import { Panel } from "@/components/panel";
import { useAccount } from "@/features/account/store";
import { useProgress } from "@/features/progression/store";
import { Card } from "@/features/table/components/card";
import { equipItem, loadShop, useShop } from "@/features/shop/store";
import { presentationOf } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { HomeWalletChip } from "../wallet/home-wallet";
import { AvatarRing } from "../account/avatar-ring";
import { useNavigator } from "../navigator";
import { backOf } from "./item-preview";

type Category = ShopItemKind | "tables" | "stickers";
const CATEGORIES: readonly Category[] = ["cardBack", "frame", "tables", "stickers"];

function ItemState({ item, onBuy }: { item: ShopItem; onBuy: () => void }) {
  const t = useTranslations("shop");
  const tr = useTranslations();
  const format = useFormatter();
  const state = useShop((s) => s.state);
  const level = useProgress((s) => s.progress?.level ?? null);
  const owned = item.free === true || state?.owned.includes(item.id) === true;
  const worn = state?.equipped[item.kind] === item.id;
  if (worn) {
    return (
      <span className="rounded-full bg-copper px-4 py-1 text-body font-bold text-background">
        {t("equipped")}
      </span>
    );
  }
  if (owned) {
    return (
      <button
        type="button"
        className="min-h-9 rounded-full border border-sage/60 bg-sage/10 px-4 text-body text-ink"
        onClick={() => {
          void equipItem(item.kind, item.id).then((result) => {
            if (!result.ok) toast(tr(presentationOf(result.code).key ?? "errors.generic"));
          });
        }}
      >
        {t("equip")}
      </button>
    );
  }
  if (item.requiresLevel !== undefined && (level ?? 1) < item.requiresLevel) {
    return (
      <span className="flex items-center gap-2 rounded-full border border-line px-4 py-1 text-body text-muted">
        <Lock aria-hidden className="size-4" />
        {t("level", { level: item.requiresLevel })}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onBuy}
      aria-label={t("buyNamed", { item: t(`items.${item.id}`), price: format.number(item.price) })}
      className="flex min-h-9 items-center gap-2 rounded-full border border-line-2 px-4 text-body"
    >
      <CoinIcon className="size-5 text-gold" />
      <bdi dir="ltr" className="num">
        {format.number(item.price)}
      </bdi>
    </button>
  );
}

/** The Shop tab (P35): card backs and frames by kind; table themes and stickers come later. */
export function ShopTab() {
  const t = useTranslations("shop");
  const title = useTranslations("screens.shop")("title");
  const me = useAccount((s) => s.me);
  const avatar = me?.avatar ?? "yuki";
  const [category, setCategory] = useState<Category>("cardBack");
  const openSheet = useNavigator((s) => s.openSheet);
  const isAccount = me !== null && !me.guest;
  useEffect(() => {
    if (isAccount) void loadShop();
  }, [isAccount]);

  return (
    <>
      <header className="flex items-center gap-3">
        <h1 className="font-display text-h1 leading-[1.1] font-bold">{title}</h1>
        {isAccount && <HomeWalletChip />}
      </header>
      <div role="tablist" className="flex flex-wrap gap-2">
        {CATEGORIES.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={category === name}
            className={cn(
              "min-h-11 rounded-full border px-4 text-body",
              category === name
                ? "border-copper bg-copper/10 text-copper-text"
                : "border-line-2 text-ink-2",
            )}
            onClick={() => {
              setCategory(name);
            }}
          >
            {t(`categories.${name}`)}
          </button>
        ))}
      </div>
      {!isAccount ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <p className="text-title font-semibold">{t("signInTitle")}</p>
          <p className="text-body text-muted">{t("signInBody")}</p>
        </Panel>
      ) : category === "tables" || category === "stickers" ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <p className="text-title font-semibold">{t("soonTitle")}</p>
          <p className="text-body text-muted">{t("soonBody")}</p>
        </Panel>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {SHOP_ITEMS.filter((item) => item.kind === category).map((item) => (
            <li key={item.id}>
              <Panel className="flex flex-col items-center gap-3 px-3 py-4">
                {item.kind === "cardBack" ? (
                  <Card back={backOf(item.id)} size="example" />
                ) : (
                  <AvatarRing character={avatar} frame={item.id} className="size-21" />
                )}
                <span className="text-center font-display text-title font-bold">
                  {t(`items.${item.id}`)}
                </span>
                <ItemState
                  item={item}
                  onBuy={() => {
                    openSheet({ name: "buyItem", itemId: item.id });
                  }}
                />
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
