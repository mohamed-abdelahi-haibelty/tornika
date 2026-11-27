import type { Metadata } from "next";
import { Play } from "lucide-react";
import Link from "next/link";
import { CreditLink } from "@/components/credit-link";
import { Backdrop } from "@/components/backdrop";
import { Wordmark } from "@/components/wordmark";
import { RulesSection } from "@/features/howto/components/rules-section";
import { SECTIONS } from "@/features/howto/content";
import ar from "@/i18n/ar.json";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";
import { PRODUCT_NAME, SITE_URL } from "@/lib/config";
import { LOCALES } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { WEB_PATHS, type WebLocale, webLocale } from "./locales";

const MESSAGES = { ar, fr, en } as const;
const LANGUAGE_NAMES = { en: "English", fr: "Français", ar: "العربية" } as const;

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ lang: [] }, { lang: ["fr"] }, { lang: ["en"] }];
}

const product = (text: string) => text.replaceAll("{product}", PRODUCT_NAME);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang?: string[] }>;
}): Promise<Metadata> {
  const locale = webLocale((await params).lang);
  const { web } = MESSAGES[locale].howto;
  return {
    metadataBase: new URL(SITE_URL),
    title: product(web.title),
    description: web.intro,
    alternates: {
      canonical: WEB_PATHS[locale],
      languages: { ...WEB_PATHS, "x-default": WEB_PATHS.ar },
    },
    icons: { icon: { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" } },
  };
}

/**
 * The public How to play page (P39, P40): the same rules as the app, readable without
 * installing anything, in each language at its own address, with the designer credit.
 */
export default async function HowToPlayPage({ params }: { params: Promise<{ lang?: string[] }> }) {
  const locale: WebLocale = webLocale((await params).lang);
  const messages = MESSAGES[locale];
  const { web } = messages.howto;

  return (
    <div className="relative isolate min-h-dvh">
      <Backdrop />
      <main className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10 sm:px-8 sm:py-14">
        <header className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-xl flex-col gap-4">
            <Wordmark className="text-title" />
            <h1 className="font-display text-h1 leading-tight font-bold sm:text-hero">
              {product(web.title)}
            </h1>
            <p className="text-body-lg text-ink-2">{web.intro}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="flex h-12 items-center gap-2 rounded-lg bg-linear-to-b from-copper to-copper-deep px-5 text-title font-bold text-ink shadow-glow-copper outline-none focus-visible:ring-3 focus-visible:ring-copper/50"
              >
                <Play aria-hidden className="size-5 rtl:-scale-x-100" />
                {product(web.open)}
              </Link>
              <nav aria-label={web.languages} className="flex gap-2">
                {[...LOCALES].reverse().map((other) => (
                  <a
                    key={other}
                    href={WEB_PATHS[other]}
                    hrefLang={other}
                    lang={other}
                    aria-current={other === locale ? "page" : undefined}
                    className={cn(
                      "flex h-11 items-center rounded-full border px-4 text-body outline-none focus-visible:ring-3 focus-visible:ring-copper/50",
                      other === locale
                        ? "border-copper/70 text-copper-text"
                        : "border-line-2 text-ink-2",
                    )}
                  >
                    {LANGUAGE_NAMES[other]}
                  </a>
                ))}
              </nav>
            </div>
          </div>
          <div aria-hidden dir="ltr" className="relative hidden h-56 w-72 shrink-0 md:block">
            <img
              src="/cards/card_back.webp"
              alt=""
              width={240}
              height={350}
              className="absolute top-8 left-2 h-44 w-30 -rotate-12 rounded-md shadow-card"
            />
            <img
              src="/cards/A_spades.webp"
              alt=""
              width={240}
              height={350}
              className="absolute top-0 left-22 h-44 w-30 -rotate-2 rounded-md shadow-card"
            />
            <img
              src="/cards/J_hearts.webp"
              alt=""
              width={240}
              height={350}
              className="absolute top-8 left-40 h-44 w-30 rotate-12 rounded-md shadow-card"
            />
          </div>
        </header>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map((section) => (
            <RulesSection key={section.id} section={section} locale={locale} />
          ))}
        </div>
        <footer className="flex flex-col items-center justify-between gap-3 border-t border-line pt-5 text-small text-muted sm:flex-row">
          <span>© {PRODUCT_NAME}</span>
          <CreditLink label={messages.about.by} className="text-start" />
        </footer>
      </main>
    </div>
  );
}
