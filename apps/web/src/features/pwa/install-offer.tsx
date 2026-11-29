import { Download, House, Share, SquarePlus } from "lucide-react";
import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useTable } from "@/features/table/store";
import { PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "@/screens/navigator";
import { reportBrowserError } from "@/lib/monitoring";
import { isStandalone } from "./platform";

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

declare global {
  interface Window {
    tornikaInstallPrompt?: InstallPrompt;
  }
}

const FINISHED = "app.install.finished-match";
const OFFERED = "app.install.offered";

const installHistory = new Set<string>();
function remembered(key: string): boolean {
  try {
    return installHistory.has(key) || localStorage.getItem(key) === "1";
  } catch {
    return installHistory.has(key);
  }
}

function remember(key: string): void {
  installHistory.add(key);
  try {
    localStorage.setItem(key, "1");
  } catch {
    // The offer still works for this visit.
  }
}

/** Chromium provides the prompt; show it only once the player has reached results. */
export function InstallOffer() {
  const finished = useTable(
    (state) =>
      !state.gone && state.role === "player" && state.view !== null && state.view.winner !== null,
  );
  const hasSheet = useNavigator((state) => state.sheets.length > 0);
  useEffect(() => {
    if (finished) remember(FINISHED);
    const offer = () => {
      if (
        window.tornikaInstallPrompt === undefined ||
        !remembered(FINISHED) ||
        remembered(OFFERED) ||
        isStandalone() ||
        useNavigator.getState().sheets.length > 0 ||
        useTable.getState().view?.winner === null
      )
        return;
      remember(OFFERED);
      useNavigator.getState().openSheet({ name: "installAndroid" });
    };
    window.addEventListener("beforeinstallprompt", offer);
    offer();
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
    };
  }, [finished, hasSheet]);
  return null;
}

function InstallIcon({ className }: { className: string }) {
  return <img src="/icons/icon-192.png" alt="" width={192} height={192} className={className} />;
}

export function AndroidInstallSheet() {
  const t = useTranslations("pwa");
  const closeSheet = useNavigator((state) => state.closeSheet);
  return (
    <>
      <div className="flex items-center gap-3">
        <InstallIcon className="size-14 rounded-xl border border-line-2" />
        <div className="grid gap-0.5">
          <SheetTitle>{t("androidTitle", { product: PRODUCT_NAME })}</SheetTitle>
          <SheetDescription>{t("androidBody")}</SheetDescription>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        <Button variant="ghost" onClick={closeSheet}>
          {t("later")}
        </Button>
        <Button
          onClick={() => {
            const prompt = window.tornikaInstallPrompt;
            delete window.tornikaInstallPrompt;
            if (prompt !== undefined) {
              void prompt.prompt().catch((error: unknown) => {
                reportBrowserError(error, { "pwa.event": "install.prompt" });
              });
            }
            closeSheet();
          }}
        >
          <Download aria-hidden />
          {t("install")}
        </Button>
      </div>
    </>
  );
}

export function IosInstallSheet() {
  const t = useTranslations("pwa");
  const closeSheet = useNavigator((state) => state.closeSheet);
  const steps = [
    { key: "iosShare", Icon: Share },
    { key: "iosAdd", Icon: SquarePlus },
    { key: "iosOpen", Icon: House },
  ] as const;
  return (
    <>
      <InstallIcon className="mx-auto size-21 rounded-xl border border-line-2" />
      <SheetTitle className="text-center">{t("iosTitle", { product: PRODUCT_NAME })}</SheetTitle>
      <SheetDescription className="text-center">{t("iosBody")}</SheetDescription>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {steps.map(({ key, Icon }, index) => (
          <li key={key} className="flex min-h-14 items-center gap-3 px-3 text-body">
            <span
              aria-hidden
              className="num grid size-7 shrink-0 place-items-center rounded-full bg-copper/15 text-copper-text"
            >
              {index + 1}
            </span>
            <Icon aria-hidden className="size-5 shrink-0 text-copper-text" />
            {t(key, { product: PRODUCT_NAME })}
          </li>
        ))}
      </ol>
      <Button variant="secondary" onClick={closeSheet}>
        {t("gotIt")}
      </Button>
    </>
  );
}
