import { Download, House, Share, SquarePlus } from "lucide-react";
import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useTable } from "@/features/table/store";
import { PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "@/screens/navigator";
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

export function AndroidInstallSheet() {
  const t = useTranslations("pwa");
  const closeSheet = useNavigator((state) => state.closeSheet);
  return (
    <>
      <Download aria-hidden className="size-8 text-copper-text" />
      <SheetTitle>{t("androidTitle", { product: PRODUCT_NAME })}</SheetTitle>
      <SheetDescription>{t("androidBody")}</SheetDescription>
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        <Button variant="secondary" onClick={closeSheet}>
          {t("later")}
        </Button>
        <Button
          onClick={() => {
            const prompt = window.tornikaInstallPrompt;
            delete window.tornikaInstallPrompt;
            if (prompt !== undefined) void prompt.prompt().catch(() => undefined);
            closeSheet();
          }}
        >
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
      <SheetTitle>{t("iosTitle", { product: PRODUCT_NAME })}</SheetTitle>
      <SheetDescription>{t("iosBody")}</SheetDescription>
      <ol className="flex flex-col gap-2">
        {steps.map(({ key, Icon }) => (
          <li
            key={key}
            className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-surface px-3 text-body"
          >
            <Icon aria-hidden className="size-5 shrink-0 text-copper-text" />
            {t(key, { product: PRODUCT_NAME })}
          </li>
        ))}
      </ol>
      <Button onClick={closeSheet}>{t("gotIt")}</Button>
    </>
  );
}
