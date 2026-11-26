"use client";

import { TABLE_CODE_ALPHABET, TABLE_CODE_LENGTH } from "@tornika/protocol/config";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { CodeBoxes } from "@/components/code-boxes";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { useNavigator } from "../navigator";

/** Keeps only characters a table code can contain, upper-cased. */
export function cleanCode(input: string): string {
  return input
    .toUpperCase()
    .replace(new RegExp(`[^${TABLE_CODE_ALPHABET}]`, "g"), "")
    .slice(0, TABLE_CODE_LENGTH);
}

/** Join with code (P9): six letters, then the table opens exactly as from a link. */
export function JoinSheet() {
  const t = useTranslations("join");
  const [code, setCode] = useState("");
  const [focused, setFocused] = useState(false);
  const complete = code.length === TABLE_CODE_LENGTH;

  const join = () => {
    if (!complete) return;
    const nav = useNavigator.getState();
    nav.closeSheet();
    nav.push({ name: "table", code, watch: false });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        join();
      }}
    >
      <SheetTitle>{t("title")}</SheetTitle>
      <label className="relative">
        <span className="sr-only">{t("code")}</span>
        <CodeBoxes code={code} {...(focused && { active: Math.min(code.length, 5) })} />
        <input
          value={code}
          onChange={(event) => {
            setCode(cleanCode(event.target.value));
          }}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={TABLE_CODE_LENGTH}
          className="absolute inset-0 size-full cursor-text bg-transparent text-transparent caret-transparent outline-none"
        />
      </label>
      <Button type="submit" variant={complete ? "primary" : "secondary"} disabled={!complete}>
        {t("submit")}
      </Button>
    </form>
  );
}
