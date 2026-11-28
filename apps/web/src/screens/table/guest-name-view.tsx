"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { CharacterPicker } from "@/components/character-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/features/account/store";
import { type CharacterKey, characterName } from "@/lib/characters";
import { confirmGuestName, currentGuest, isValidGuestName } from "@/lib/guest";
import { openSignIn } from "../account/open-sign-in";

/**
 * A guest who opened a link (P2, P9): the name and the character, asked once per device,
 * or sign in instead (the account then sits with its own name and character).
 * The table's host is not known yet (the table speaks only after `hello`, which carries
 * this name), so the title is the table's code.
 */
export function GuestNameView({ code, onDone }: { code: string; onDone: () => void }) {
  const t = useTranslations("guest");
  const existing = currentGuest();
  const [character, setCharacter] = useState<CharacterKey>(existing?.character ?? "yuki");
  const [name, setName] = useState(existing?.name ?? characterName(character));
  const [touched, setTouched] = useState(false);
  const valid = isValidGuestName(name);
  const signedIn = useAccount((state) => state.me !== null && !state.me.guest);
  useEffect(() => {
    if (signedIn) onDone();
  }, [signedIn, onDone]);

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(16))] pb-[max(env(safe-area-inset-bottom),--spacing(11.5))]"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (!valid) return;
        confirmGuestName(name, character);
        onDone();
      }}
    >
      <p className="text-center text-small text-muted">{t("invited")}</p>
      <h1 className="mb-2 text-center font-display text-h1 leading-tight font-bold">
        {t("table", { code })}
      </h1>
      <label className="flex flex-col gap-2">
        <span className="text-small tracking-wider text-muted uppercase">{t("name")}</span>
        <Input
          dir="auto"
          value={name}
          maxLength={20}
          autoComplete="nickname"
          onChange={(event) => {
            setName(event.target.value);
          }}
          {...(touched && !valid && { status: "error" as const })}
        />
      </label>
      <p className={touched && !valid ? "text-small text-red-text" : "text-small text-muted"}>
        {touched && !valid ? t("nameInvalid") : t("nameHint")}
      </p>
      <h2 className="mt-2 text-small tracking-wider text-muted uppercase">{t("character")}</h2>
      <CharacterPicker
        value={character}
        onChange={(key) => {
          // The suggested name follows the character until the guest types their own.
          if (name === characterName(character)) setName(characterName(key));
          setCharacter(key);
        }}
        label={t("character")}
      />
      <Button type="submit" className="mt-auto">
        {t("continue")}
      </Button>
      <Button type="button" variant="secondary" onClick={openSignIn}>
        {t("signIn")}
      </Button>
    </form>
  );
}
