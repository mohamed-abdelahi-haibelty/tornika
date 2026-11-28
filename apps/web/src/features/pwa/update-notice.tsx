import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Backdrop } from "@/components/backdrop";
import { Button } from "@/components/ui/button";
import { goHome } from "@/screens/start";
import { useAppUpdate } from "./use-app-update";

export function UpdateNotice({ atTable }: { atTable: boolean }) {
  const t = useTranslations();
  const { available, restart } = useAppUpdate(atTable);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [blocked, setBlocked] = useState(false);

  if (!available) return null;
  if (expanded) {
    return (
      <section className="absolute inset-0 z-40 isolate flex flex-col justify-center gap-3 bg-background px-4 text-center">
        <Backdrop />
        <span className="mx-auto mb-1 grid size-19 place-items-center rounded-full border border-line-2 text-copper-text">
          <RefreshCw aria-hidden className="size-5" />
        </span>
        <h1 className="font-display text-h1">{t("pwa.updateTitle")}</h1>
        <p className="text-body text-ink-2">{t("pwa.updateBody")}</p>
        {blocked && (
          <p role="status" className="text-body text-ink-2">
            {t("pwa.updateBlocked")}
          </p>
        )}
        <Button
          className="mt-3"
          disabled={pending}
          onClick={() => {
            setPending(true);
            void restart().then((applied) => {
              if (!applied) {
                setPending(false);
                setBlocked(true);
              }
            });
          }}
        >
          {t("pwa.restart")}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setExpanded(false);
            setBlocked(false);
            goHome();
          }}
        >
          {t("common.home")}
        </Button>
      </section>
    );
  }
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+--spacing(17))] z-30 flex justify-center">
      <Button
        variant="secondary"
        className="pointer-events-auto rounded-full shadow-card"
        onClick={() => {
          setExpanded(true);
        }}
      >
        <RefreshCw aria-hidden />
        {t("pwa.updateToast")}
      </Button>
    </div>
  );
}
