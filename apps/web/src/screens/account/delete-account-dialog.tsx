"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteAccount } from "@/features/account/store";
import { goHome } from "../start";
import { useAccountAction } from "./use-account-action";

/** Delete account (P37): typing the confirmation word turns the button on. */
export function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("account.delete");
  const [typed, setTyped] = useState("");
  const { busy, run } = useAccountAction();
  const confirmed = typed.trim() === t("word");

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped("");
        onOpenChange(next);
      }}
    >
      <AlertDialogContent className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-red/20 text-red-text">
          <Trash2 aria-hidden className="size-6" />
        </span>
        <AlertDialogTitle>{t("title")}</AlertDialogTitle>
        <AlertDialogDescription>{t("body")}</AlertDialogDescription>
        <label className="flex w-full flex-col gap-1.5 text-start">
          <span className="text-body text-muted">{t("confirmLabel")}</span>
          <Input
            dir="ltr"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </label>
        <Button
          variant={confirmed ? "danger" : "secondary"}
          disabled={!confirmed || busy}
          onClick={() => {
            void run(deleteAccount).then((ok) => {
              if (!ok) return;
              onOpenChange(false);
              toast(t("done"));
              goHome();
            });
          }}
        >
          {t("submit")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setTyped("");
            onOpenChange(false);
          }}
        >
          {t("cancel")}
        </Button>
      </AlertDialogContent>
    </AlertDialog>
  );
}
