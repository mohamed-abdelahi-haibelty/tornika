"use client";

import { Fingerprint, UserRound } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { continueWithGoogle, signInWithPasskey } from "@/features/account/store";
import { PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "../navigator";
import { GoogleMark } from "./google-mark";
import { useAccountAction } from "./use-account-action";

/**
 * Sign in (P3, P4): Google, a passkey on this phone, or a new account (username and a
 * passkey). There are no passwords. A guest keeps their user, seat and progress.
 */
export function SignInSheet() {
  const t = useTranslations("account.signIn");
  const { closeSheet, push } = useNavigator.getState();
  const { busy, run } = useAccountAction();

  return (
    <>
      <SheetTitle>{t("title", { product: PRODUCT_NAME })}</SheetTitle>
      <SheetDescription>{t("body")}</SheetDescription>
      <Button
        disabled={busy}
        className="bg-ink bg-none text-background"
        onClick={() => {
          void run(continueWithGoogle, "account.signIn.googleFailed");
        }}
      >
        <GoogleMark />
        {t("google")}
      </Button>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => {
          void run(signInWithPasskey, "account.signIn.passkeyFailed").then((ok) => {
            if (ok) closeSheet();
          });
        }}
      >
        <Fingerprint />
        {t("passkey")}
      </Button>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => {
          closeSheet();
          push({ name: "createAccount", mode: "create" });
        }}
      >
        <UserRound />
        {t("create")}
      </Button>
      <p className="text-center text-small text-muted">
        {t("note")}{" "}
        <button
          type="button"
          className="text-ink-2 underline underline-offset-2"
          onClick={() => {
            closeSheet();
            push({ name: "privacy" });
          }}
        >
          {t("privacy")}
        </button>
      </p>
    </>
  );
}
