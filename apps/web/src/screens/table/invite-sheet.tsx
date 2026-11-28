"use client";

import { Copy, Share, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { QrCode } from "@/components/qr-code";
import { CodeBoxes } from "@/components/code-boxes";
import { Button } from "@/components/ui/button";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { useAccount } from "@/features/account/store";
import { useNavigator } from "../navigator";
import { useTable } from "@/features/table/store";
import { PRODUCT_NAME } from "@/lib/config";

/** H1, P8: the table's code, QR and link, with the system share sheet (or copy). */
export function InviteSheet() {
  const t = useTranslations("invite");
  const tCommon = useTranslations("common");
  const friendText = useTranslations("friends");
  const signedIn = useAccount((state) => state.me?.guest === false);
  const open = useNavigator((state) => state.openSheet);
  const code = useTable((state) => state.code) ?? "";
  const link = `${location.origin}/r/${code}`;

  const copy = () => {
    void navigator.clipboard
      .writeText(link)
      .then(() => toast(t("copied")))
      .catch(() => undefined);
  };

  const share = () => {
    if (typeof navigator.share !== "function") {
      copy();
      return;
    }
    navigator
      .share({ text: t("shareText", { product: PRODUCT_NAME, code }), url: link })
      .catch(() => undefined);
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <SheetTitle>{t("title")}</SheetTitle>
        <SheetClose asChild>
          <Button variant="ghost" size="icon" aria-label={tCommon("close")}>
            <X />
          </Button>
        </SheetClose>
      </div>
      <p className="sr-only">{t("code", { code: code.split("").join(" ") })}</p>
      <CodeBoxes code={code} />
      <QrCode text={link} label={t("qr")} className="w-42" />
      <div className="grid grid-cols-[3fr_2fr] gap-2.5">
        <Button onClick={share}>
          <Share aria-hidden />
          {t("share")}
        </Button>
        <Button variant="secondary" onClick={copy}>
          <Copy aria-hidden />
          {t("copy")}
        </Button>
      </div>
      {signedIn && code !== "" && (
        <Button
          variant="secondary"
          onClick={() => {
            open({ name: "inviteFriends", code });
          }}
        >
          <Users aria-hidden />
          {friendText("inviteFriends")}
        </Button>
      )}
    </>
  );
}
