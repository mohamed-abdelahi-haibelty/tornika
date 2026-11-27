"use client";

import { Moon, VolumeX } from "lucide-react";
import { useRef } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { updateSettings, useSettings } from "@/lib/settings";
import { applySilentMode } from "@/lib/voice/table-voice";
import { cn } from "@/lib/utils";
import { useNavigator } from "../navigator";

const LONG_PRESS_MS = 500;

export function SilentButton() {
  const t = useTranslations("silent");
  const mode = useSettings((state) => state.silentMode);
  const openChat = useNavigator((state) => state.openSheet);
  const downAt = useRef<number | null>(null);

  const toggle = (full: boolean) => {
    const next = full ? (mode === "all" ? "quiet" : "all") : mode === "off" ? "quiet" : "off";
    updateSettings({ silentMode: next });
    applySilentMode(next);
    if (next !== "off") {
      toast(t(next === "all" ? "fullyEnabled" : "enabled"));
      // Mount and focus the composer inside the gesture for Safari's software keyboard.
      flushSync(() => {
        openChat({ name: "chat", focusComposer: true });
      });
    }
  };

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t("title")}
      aria-pressed={mode !== "off"}
      title={t("hint")}
      className={cn("shrink-0 touch-manipulation", mode !== "off" && "text-gold-text")}
      onPointerDown={(event) => {
        if (event.button === 0) downAt.current = performance.now();
      }}
      onPointerCancel={() => {
        downAt.current = null;
      }}
      onPointerLeave={() => {
        downAt.current = null;
      }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !event.shiftKey || event.repeat) return;
        event.preventDefault();
        toggle(true);
      }}
      onClick={() => {
        const full = downAt.current !== null && performance.now() - downAt.current >= LONG_PRESS_MS;
        downAt.current = null;
        toggle(full);
      }}
    >
      {mode === "all" ? <VolumeX aria-hidden /> : <Moon aria-hidden />}
    </Button>
  );
}
