"use client";

import { BookOpen, ExternalLink } from "lucide-react";
import { useTranslations } from "use-intl";
import { ListGroup, ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { Wordmark } from "@/components/wordmark";
import { APP_VERSION, CREDIT_NAME, CREDIT_URL, PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "../navigator";
import { ScreenHeader } from "../screen-header";
import { SOUND_CREDITS } from "./sound-credits";

/** About (P40): the app, its version, and who designed and built it, with his website. */
export function AboutScreen() {
  const t = useTranslations("about");
  const push = useNavigator((state) => state.push);

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),--spacing(11))] pb-[max(env(safe-area-inset-bottom),--spacing(6))]">
      <ScreenHeader title={t("title", { product: PRODUCT_NAME })} />
      <div className="flex flex-col items-center gap-3">
        <img
          src="/icons/icon-192.png"
          alt=""
          width={192}
          height={192}
          className="size-23 rounded-2xl border border-line-2 shadow-card"
        />
        <Wordmark className="text-h1" />
        <p className="text-small text-muted">
          <span className="num">{t("version", { version: APP_VERSION })}</span>
        </p>
      </div>
      <Panel highlighted className="flex flex-col items-center gap-3 px-4 py-5 text-center">
        <p className="text-small tracking-wider text-muted uppercase">{t("by")}</p>
        <p dir="ltr" className="font-display text-h2 leading-tight font-bold">
          {CREDIT_NAME}
        </p>
        <a
          href={CREDIT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-linear-to-b from-copper to-copper-deep text-body-lg font-bold text-ink shadow-glow-copper outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
        >
          <ExternalLink aria-hidden className="size-5" />
          {t("visit")}
        </a>
      </Panel>
      <ListGroup>
        <ListRow
          icon={<BookOpen aria-hidden />}
          title={t("howToPlay")}
          chevron
          onClick={() => {
            push({ name: "rules", page: 0 });
          }}
        />
      </ListGroup>
      <p className="text-center text-small text-muted">{t("coins")}</p>
      <section aria-labelledby="sound-credits" className="flex flex-col gap-2">
        <h2 id="sound-credits" className="text-small tracking-wider text-muted uppercase">
          {t("soundCredits")}
        </h2>
        <ul dir="ltr" className="flex flex-col gap-1 text-small text-ink-2">
          {SOUND_CREDITS.map((credit) => (
            <li key={credit.source} className="text-start">
              {credit.source} · <span className="text-muted">{credit.licence}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
