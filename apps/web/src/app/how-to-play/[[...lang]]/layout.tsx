import type { ReactNode } from "react";
import { directionOf } from "@/lib/locale";
import { type WebLocale, webLocale } from "./locales";
import "../../globals.css";

/**
 * The public rules page has its own document (a root layout): its language and
 * direction come from the address, never from the app's stored choice, so search engines
 * and readers get the right `<html lang dir>` in the static HTML.
 */
export default async function RulesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang?: string[] }>;
}) {
  const locale: WebLocale = webLocale((await params).lang);
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body>{children}</body>
    </html>
  );
}
