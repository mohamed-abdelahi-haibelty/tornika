"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { CharacterPicker } from "@/components/character-picker";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import {
  avatarSrc,
  CHARACTERS,
  type CharacterKey,
  characterName,
  EXPRESSIONS,
} from "@/lib/characters";
import { chooseCharacter, currentGuest } from "@/lib/guest";
import { howtoOffered } from "@/features/howto/flag";
import { HowtoPrompt } from "./howto/howto-prompt";
import { useNavigator } from "./navigator";
import { ScreenHeader } from "./screen-header";
import { goHome } from "./start";

/** First launch, after the language: pick the character that shows at every table. */
export function CharacterScreen() {
  const t = useTranslations("character");
  const [character, setCharacter] = useState<CharacterKey>(currentGuest()?.character ?? "yuki");
  const name = characterName(character);
  const [prompt, setPrompt] = useState(false);
  // Opened from the welcome screen, it can go back to the sign-in choice.
  const canGoBack = useNavigator((state) => state.stack.length > 1);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(14))] pb-[max(env(safe-area-inset-bottom),--spacing(11.5))]">
      {canGoBack ? (
        <ScreenHeader title={t("title")} />
      ) : (
        <h1 className="font-display text-h2 leading-tight font-bold">{t("title")}</h1>
      )}
      <Panel highlighted className="flex items-center gap-4 p-4">
        <span className="shrink-0 rounded-full bg-linear-160 from-copper to-copper-deep p-0.75">
          <img
            src={avatarSrc(character)}
            alt=""
            width={256}
            height={256}
            className="size-22 rounded-full border-2 border-background bg-surface object-cover"
          />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-display text-h2 leading-tight font-bold">{name}</span>
          <span className="text-small text-ink-2">{t("body")}</span>
        </span>
      </Panel>
      <section className="flex flex-col gap-2">
        <h2 className="text-small tracking-wider text-muted uppercase">{t("expressions")}</h2>
        <div className="flex justify-between gap-2">
          {EXPRESSIONS.map((expression) => (
            <img
              key={expression}
              src={avatarSrc(character, expression)}
              alt=""
              width={256}
              height={256}
              className="size-12 rounded-full border border-line-2 bg-surface object-cover"
            />
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="flex justify-between text-small tracking-wider text-muted uppercase">
          <span>{t("all")}</span>
          <span className="num">{CHARACTERS.length}</span>
        </h2>
        <CharacterPicker value={character} onChange={setCharacter} label={t("pick")} />
      </section>
      <Button
        className="mt-auto"
        onClick={() => {
          chooseCharacter(character);
          // First launch on this device: offer the walkthrough before Home (P39).
          if (howtoOffered()) goHome();
          else setPrompt(true);
        }}
      >
        {t("playAs", { name })}
      </Button>
      <HowtoPrompt open={prompt} />
    </main>
  );
}
