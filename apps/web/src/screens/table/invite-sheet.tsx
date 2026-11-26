"use client";

import { Copy, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { CodeBoxes } from "@/components/code-boxes";
import { Button } from "@/components/ui/button";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { useTable } from "@/features/table/store";
import { PRODUCT_NAME } from "@/lib/config";

/** The QR modules as one SVG path (one unit per module), drawn after the library loads. */
function useQrPath(text: string): { path: string; size: number } | null {
  const [qr, setQr] = useState<{ path: string; size: number } | null>(null);
  useEffect(() => {
    let live = true;
    // Loaded on demand, so the QR code never weighs on Home's first paint.
    void import("lean-qr/nano").then(({ generate }) => {
      const bitmap = generate(text);
      let path = "";
      for (let y = 0; y < bitmap.size; y++) {
        for (let x = 0; x < bitmap.size; x++) {
          if (bitmap.get(x, y)) path += `M${String(x)} ${String(y)}h1v1h-1z`;
        }
      }
      if (live) setQr({ path, size: bitmap.size });
    });
    return () => {
      live = false;
    };
  }, [text]);
  return qr;
}

/** H1, P8: the table's code, QR and link, with the system share sheet (or copy). */
export function InviteSheet() {
  const t = useTranslations("invite");
  const tCommon = useTranslations("common");
  const code = useTable((state) => state.code) ?? "";
  const link = `${location.origin}/r/${code}`;
  const qr = useQrPath(link);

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
      <div className="mx-auto grid size-42 place-items-center rounded-xl bg-ink p-3">
        {qr !== null && (
          <svg
            role="img"
            aria-label={t("qr")}
            viewBox={`-1 -1 ${String(qr.size + 2)} ${String(qr.size + 2)}`}
            shapeRendering="crispEdges"
            className="size-full fill-background"
          >
            <path d={qr.path} />
          </svg>
        )}
      </div>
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
    </>
  );
}
