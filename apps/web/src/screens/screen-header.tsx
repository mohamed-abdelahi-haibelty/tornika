"use client";

import { ChevronLeft } from "lucide-react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { useNavigator } from "./navigator";

/** An app screen's header: back to the previous screen, then the title. */
export function ScreenHeader({ title }: { title: string }) {
  const t = useTranslations("common");
  const pop = useNavigator((state) => state.pop);
  return (
    <header className="flex h-13 shrink-0 items-center gap-2">
      <Button variant="ghost" size="icon" aria-label={t("back")} onClick={pop}>
        <ChevronLeft className="rtl:-scale-x-100" />
      </Button>
      <h1 className="font-display text-h2 leading-tight font-bold">{title}</h1>
    </header>
  );
}
