"use client";

import { LANGUAGES, SHOP_ITEMS } from "@tornika/protocol/config";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { CharacterPicker } from "@/components/character-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { saveProfile, saveUsername, useAccount } from "@/features/account/store";
import { equipItem, loadShop, useShop } from "@/features/shop/store";
import { useI18n } from "@/lib/i18n-store";
import { cn } from "@/lib/utils";
import type { Locale } from "@/lib/locale";
import { useNavigator } from "../navigator";
import { ScreenHeader } from "../screen-header";
import { AvatarRing } from "./avatar-ring";
import { useAccountAction } from "./use-account-action";

const LANGUAGE_NAMES = { ar: "العربية", fr: "Français", en: "English" } as const;

function isLocale(value: string): value is Locale {
  return (LANGUAGES as readonly string[]).includes(value);
}

/**
 * Edit profile (P1, P6): username, character (all 15 free), frame (the default one until
 * the shop sells others) and the account's language. Save keeps everything at once.
 */
export function EditProfileScreen() {
  const t = useTranslations();
  const me = useAccount((state) => state.me);
  const pop = useNavigator((state) => state.pop);
  const [username, setUsername] = useState(me?.username ?? "");
  const [avatar, setAvatar] = useState(me?.avatar ?? "yuki");
  const [language, setLanguage] = useState<Locale>(me?.language ?? useI18n.getState().locale);
  const { busy, run } = useAccountAction();
  if (me === null) return null;

  async function save() {
    const trimmed = username.trim();
    const changedName = trimmed !== (me?.username ?? "");
    const ok = await run(async () => {
      if (changedName) {
        const named = await saveUsername(trimmed);
        if (!named.ok) return named;
      }
      return saveProfile({ avatar, language });
    });
    if (!ok) return;
    if (changedName)
      useAccount.setState((state) => ({ me: state.me && { ...state.me, username: trimmed } }));
    await useI18n.getState().setLocale(language);
    toast(t("account.edit.saved"));
    pop();
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <ScreenHeader title={t("account.edit.title")} />
        </div>
        <Button size="sm" disabled={busy} onClick={() => void save()}>
          {t("account.edit.save")}
        </Button>
      </div>
      <div className="flex items-end gap-3">
        <AvatarRing character={avatar} className="size-16" />
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-small tracking-widest text-muted uppercase rtl:tracking-normal">
            {t("account.create.username")}
          </span>
          <Input
            dir="auto"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
            }}
          />
        </label>
      </div>
      <section className="flex flex-col gap-2.5">
        <h2 className="text-small tracking-widest text-muted uppercase rtl:tracking-normal">
          {t("account.edit.character")}
        </h2>
        <CharacterPicker value={avatar} onChange={setAvatar} label={t("account.edit.character")} />
      </section>
      <section className="flex flex-col gap-2.5">
        <h2 className="text-small tracking-widest text-muted uppercase rtl:tracking-normal">
          {t("account.edit.frame")}
        </h2>
        <FramePicker character={avatar} />
      </section>
      <section className="flex flex-col gap-2.5">
        <h2
          id="language-label"
          className="text-small tracking-widest text-muted uppercase rtl:tracking-normal"
        >
          {t("account.edit.language")}
        </h2>
        <ToggleGroup
          type="single"
          aria-labelledby="language-label"
          value={language}
          onValueChange={(value) => {
            if (isLocale(value)) setLanguage(value);
          }}
        >
          {LANGUAGES.map((code) => (
            <ToggleGroupItem key={code} value={code} lang={code} className="flex-1">
              {LANGUAGE_NAMES[code]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>
    </main>
  );
}

/**
 * The frames (P35): owned ones are worn at a tap; the others show their price and open the
 * shop's buy sheet.
 */
function FramePicker({ character }: { character: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const shop = useShop((s) => s.state);
  const openSheet = useNavigator((s) => s.openSheet);
  useEffect(() => {
    void loadShop();
  }, []);
  const frames = SHOP_ITEMS.filter((item) => item.kind === "frame");
  return (
    <div role="radiogroup" aria-label={t("account.edit.frame")} className="flex flex-wrap gap-3">
      {frames.map((item) => {
        const owned = item.free === true || shop?.owned.includes(item.id) === true;
        const worn = (shop?.equipped.frame ?? "frame-copper") === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={worn}
            aria-label={t(`shop.items.${item.id}`)}
            className="flex flex-col items-center gap-1 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-copper/60"
            onClick={() => {
              if (owned) void equipItem("frame", item.id);
              else openSheet({ name: "buyItem", itemId: item.id });
            }}
          >
            <AvatarRing
              character={character}
              frame={item.id}
              className={cn("size-15.5", worn && "shadow-glow-copper", !owned && "opacity-50")}
            />
            {!owned && (
              <bdi dir="ltr" className="num text-small text-muted">
                {format.number(item.price)}
              </bdi>
            )}
          </button>
        );
      })}
    </div>
  );
}
