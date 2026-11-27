"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import type { Result } from "@/features/account/store";
import { type MessageKey, presentationOf } from "@/lib/errors";
import { PRODUCT_NAME } from "@/lib/config";

/**
 * Runs one account action at a time: `busy` while it runs, a toast with `failedKey` (or
 * the error's own message) when it fails. Resolves with whether it worked.
 */
export function useAccountAction() {
  const t = useTranslations();
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<Result>, failedKey?: MessageKey): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        const key = presentationOf(result.code).key;
        toast(
          t(failedKey ?? (result.code === "INTERNAL" ? null : key) ?? "errors.screen.body", {
            product: PRODUCT_NAME,
            ref: "",
          }),
        );
      }
      return result.ok;
    } catch {
      toast(t(failedKey ?? "errors.screen.body", { product: PRODUCT_NAME, ref: "" }));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}
