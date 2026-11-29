"use client";

import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { useAccount } from "@/features/account/store";
import { useNavigator } from "./navigator";
import { openSignIn } from "./account/open-sign-in";
import { homeScreen } from "./start";

/**
 * First launch, after the language: sign in to an account, or continue as a guest (the
 * character comes next). A device that signs in here goes straight Home.
 */
export function WelcomeScreen() {
  const t = useTranslations("welcome");
  const push = useNavigator((state) => state.push);
  const signedIn = useAccount((state) => state.me !== null && !state.me.guest);
  useEffect(() => {
    if (!signedIn) return;
    const destination = homeScreen();
    if (destination.name === "home") useNavigator.getState().reset(destination);
  }, [signedIn]);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(21.5))] pb-[max(env(safe-area-inset-bottom),--spacing(11.5))]">
      <Wordmark className="self-center text-3xl" />
      <h1 className="text-center font-display text-h1 leading-[1.1] font-bold">{t("title")}</h1>
      <p className="text-center text-body text-ink-2">{t("body")}</p>
      <div className="mt-auto flex flex-col gap-2.5">
        <Button onClick={openSignIn}>{t("signIn")}</Button>
        <Button
          variant="secondary"
          onClick={() => {
            push({ name: "character" });
          }}
        >
          {t("guest")}
        </Button>
        <p className="text-center text-small text-muted">{t("guestNote")}</p>
      </div>
    </main>
  );
}
