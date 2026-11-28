import { Clock3 } from "lucide-react";
import { useTranslations } from "use-intl";
import { clockLabel, useClock } from "./clock";

export function QuickTurnClock({ deadline }: { deadline: number }) {
  const t = useTranslations("quick");
  const now = useClock();
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1_000));
  return (
    <span
      role="timer"
      aria-label={t("turnTimer")}
      className="flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-full border border-line-2 bg-background px-2.5 text-small text-ink-2"
    >
      <Clock3 aria-hidden className="size-4" />
      <span className="num">{clockLabel(seconds)}</span>
    </span>
  );
}
