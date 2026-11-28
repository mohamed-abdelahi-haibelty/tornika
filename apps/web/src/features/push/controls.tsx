import { Bell, Check, Coins, Mail, SquarePlus, UserRoundPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { ListRow } from "@/components/list-row";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogIcon, DialogTitle } from "@/components/ui/dialog";
import { useAccount } from "@/features/account/store";
import { flags, PRODUCT_NAME } from "@/lib/config";
import { useNavigator } from "@/screens/navigator";
import {
  devicePushEnabled,
  disableDevicePush,
  enablePush,
  pushOptions,
  pushPlatform,
} from "./subscription";

export function PushControl({ settings = false }: { settings?: boolean }) {
  const me = useAccount((state) => state.me);
  const sheets = useNavigator((state) => state.sheets);
  const t = useTranslations("push");
  if (!flags.push || me?.guest !== false || pushPlatform() === "unavailable") return null;
  const enabled = devicePushEnabled(me.userId);
  const open = () => {
    useNavigator.getState().openSheet({ name: "pushNotifications" });
  };
  // Recompute the browser's subscription when the consent sheet closes.
  if (sheets.at(-1)?.name === "pushNotifications" && !settings) {
    return (
      <Button variant="secondary" onClick={open} disabled>
        <Bell aria-hidden />
        {t("enable")}
      </Button>
    );
  }
  if (settings) {
    return (
      <ListRow
        icon={<Bell aria-hidden />}
        title={t("notifications")}
        trailing={<span className="text-muted">{enabled ? t("on") : t("off")}</span>}
        chevron
        onClick={open}
      />
    );
  }
  return enabled ? null : (
    <Button variant="secondary" onClick={open}>
      <Bell aria-hidden />
      {t("enable")}
    </Button>
  );
}

export function PushPrompt() {
  const t = useTranslations("push");
  const close = useNavigator((state) => state.closeSheet);
  const userId = useAccount((state) => state.me?.userId);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof pushOptions>>>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"denied" | "error" | null>(null);
  const install = pushPlatform() === "install";
  const enabled = userId !== undefined && devicePushEnabled(userId);
  useEffect(() => {
    if (install || enabled) return;
    let disposed = false;
    void pushOptions()
      .catch(() => null)
      .then((result) => {
        if (!disposed) setOptions(result);
      });
    return () => {
      disposed = true;
    };
  }, [install, enabled]);

  if (install) {
    return (
      <>
        <DialogIcon>
          <Bell />
        </DialogIcon>
        <DialogTitle>{t("installTitle")}</DialogTitle>
        <DialogDescription>{t("installBody", { product: PRODUCT_NAME })}</DialogDescription>
        <Button
          className="w-full"
          onClick={() => {
            useNavigator.getState().replaceSheet({ name: "installIos" });
          }}
        >
          <SquarePlus aria-hidden />
          {t("install")}
        </Button>
        <Button variant="ghost" onClick={close}>
          {t("close")}
        </Button>
      </>
    );
  }
  return (
    <>
      <DialogIcon>
        <Bell />
      </DialogIcon>
      <DialogTitle>
        {enabled ? t("notifications") : t("title", { product: PRODUCT_NAME })}
      </DialogTitle>
      {!enabled && (
        <>
          <DialogDescription>{t("types")}</DialogDescription>
          <ul className="w-full divide-y divide-line rounded-xl border border-line text-start">
            <li className="flex min-h-11 items-center gap-3 px-3">
              <Mail aria-hidden className="size-5 text-copper-text" />
              {t("invites")}
              <Check aria-hidden className="size-4 text-muted" />
            </li>
            <li className="flex min-h-11 items-center gap-3 px-3">
              <UserRoundPlus aria-hidden className="size-5 text-copper-text" />
              {t("requests")}
              <Check aria-hidden className="size-4 text-muted" />
            </li>
            <li className="flex min-h-11 items-center gap-3 px-3">
              <Coins aria-hidden className="size-5 text-copper-text" />
              {t("coins")}
              <Check aria-hidden className="size-4 text-muted" />
            </li>
          </ul>
        </>
      )}
      {(status !== null || options === null) && (
        <p role="status" className="text-small text-ink-2">
          {t(status ?? "unavailable")}
        </p>
      )}
      <Button
        className="w-full"
        disabled={busy || userId === undefined || (!enabled && options == null)}
        onClick={() => {
          if (userId === undefined) return;
          if (!enabled && options == null) return;
          setStatus(null);
          setBusy(true);
          const action = enabled
            ? disableDevicePush(userId).then(() => "enabled" as const)
            : options == null
              ? Promise.resolve("error" as const)
              : enablePush(options, userId);
          void action
            .catch(() => "error" as const)
            .then((result) => {
              setBusy(false);
              if (result === "enabled") {
                if (useNavigator.getState().sheets.at(-1)?.name === "pushNotifications") close();
              } else if (result !== "dismissed") setStatus(result);
            });
        }}
      >
        {enabled ? t("disable") : t("enable")}
      </Button>
      <Button variant="ghost" onClick={close}>
        {enabled ? t("close") : t("later")}
      </Button>
    </>
  );
}
