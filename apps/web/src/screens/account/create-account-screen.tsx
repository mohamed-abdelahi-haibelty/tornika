"use client";

import { NAMES } from "@tornika/protocol/config";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  checkUsername,
  createAccountWithPasskey,
  loadAccount,
  saveUsername,
} from "@/features/account/store";
import { textDirection } from "@/lib/text-direction";
import { useNavigator } from "../navigator";
import { ScreenHeader } from "../screen-header";
import { useAccountAction } from "./use-account-action";

/** The field's state after the live check. */
type Check = "idle" | "checking" | "available" | "taken" | "invalid";

/** How long typing must pause before the name is checked with the server. */
const CHECK_DELAY_MS = 350;

/**
 * Create your account (P3): a username, then a passkey on this phone (`create`); or, after
 * a Google sign-up, just the username (`choose`). The name is checked as it is typed.
 */
export function CreateAccountScreen({ mode }: { mode: "create" | "choose" }) {
  const t = useTranslations("account");
  const pop = useNavigator((state) => state.pop);
  const [username, setUsername] = useState("");
  /** The server's answer for the name it was asked about. */
  const [answer, setAnswer] = useState<{ name: string; check: Check } | null>(null);
  const { busy, run } = useAccountAction();
  const trimmed = username.trim();

  useEffect(() => {
    if (trimmed.length < NAMES.username.min) return;
    let current = true;
    const timer = setTimeout(() => {
      void checkUsername(trimmed).then((result) => {
        if (!current) return;
        const check: Check =
          result === true
            ? "available"
            : result === false
              ? "taken"
              : result === "USERNAME_INVALID"
                ? "invalid"
                : "idle";
        setAnswer({ name: trimmed, check });
      });
    }, CHECK_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [trimmed]);
  const check: Check =
    trimmed.length < NAMES.username.min
      ? "idle"
      : answer?.name === trimmed
        ? answer.check
        : "checking";

  const fieldStatus =
    check === "available"
      ? "valid"
      : check === "taken" || check === "invalid"
        ? "error"
        : undefined;
  const hint =
    check === "available"
      ? t("create.available")
      : check === "taken"
        ? t("usernameTaken")
        : check === "invalid"
          ? t("usernameInvalid")
          : t("create.rules");

  async function submit() {
    const ok =
      mode === "create"
        ? await run(() => createAccountWithPasskey(trimmed), "account.signIn.passkeyFailed")
        : await run(() => saveUsername(trimmed));
    if (!ok) return;
    await loadAccount();
    if (mode === "choose") toast(t("edit.saved"));
    pop();
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={mode === "create" ? t("create.title") : t("create.chooseTitle")} />
      <form
        className="flex min-h-0 flex-1 flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label
          htmlFor="username"
          className="mt-2 text-small tracking-widest text-muted uppercase rtl:tracking-normal"
        >
          {t("create.username")}
        </label>
        <div dir={textDirection(username)}>
          <Input
            id="username"
            autoComplete="username webauthn"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={NAMES.username.max}
            value={username}
            {...(fieldStatus === undefined ? {} : { status: fieldStatus })}
            aria-describedby="username-hint"
            onChange={(event) => {
              setUsername(event.target.value);
            }}
          />
        </div>
        <p id="username-hint" aria-live="polite" className="text-body text-ink-2">
          {hint}
        </p>
        {mode === "create" && (
          <p className="mt-4 text-body text-muted">{t("create.passkeyNote")}</p>
        )}
        <Button type="submit" className="mt-auto" disabled={busy || check !== "available"}>
          {mode === "create" ? t("create.submit") : t("create.save")}
        </Button>
      </form>
    </main>
  );
}
