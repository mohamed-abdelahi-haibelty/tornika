"use client";

import { LANGUAGES } from "@tornika/protocol/config";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { CharacterPicker } from "@/components/character-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { saveProfile, saveUsername, useAccount } from "@/features/account/store";
import { useI18n } from "@/lib/i18n-store";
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
        <div role="radiogroup" aria-label={t("account.edit.frame")} className="flex gap-3">
          <button
            type="button"
            role="radio"
            aria-checked
            aria-label={t("account.edit.defaultFrame")}
            className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-copper/60"
          >
            <AvatarRing character={avatar} className="size-15.5 shadow-glow-copper" />
          </button>
        </div>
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
