"use client";

import type { ErrorCode } from "@tornika/protocol";
import { useCallback } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { PRODUCT_NAME } from "@/lib/config";
import { type MessageKey, presentationOf } from "@/lib/errors";
import { useNotices } from "@/lib/notices-store";
import { useNavigator } from "./navigator";

/**
 * Shows an expected error the way the catalogue says: a toast, a banner, a sheet, or
 * nothing. Field errors belong to the form, so their message key is returned to it.
 */
export function usePresentError(): (code: ErrorCode, ref?: string) => MessageKey | null {
  const t = useTranslations();
  return useCallback(
    (code, ref) => {
      const shown = presentationOf(code);
      switch (shown.presentation) {
        case "silent":
          return null;
        case "field":
          return shown.key;
        case "toast":
          toast(t(shown.key, { product: PRODUCT_NAME, ref: ref ?? "" }));
          return null;
        case "banner":
          useNotices.setState({ banner: shown.key });
          return null;
        case "sheet":
          useNavigator.getState().openSheet({ name: "error", code });
          return null;
      }
    },
    [t],
  );
}
