import { useFormatter, useTranslations } from "use-intl";
import type { FriendsList } from "@tornika/protocol";

export function FriendPresence({ friend }: { friend: FriendsList["friends"][number] }) {
  const t = useTranslations("friends");
  const formatter = useFormatter();
  const { presence, lastSeenAt } = friend;
  const details =
    presence === "online"
      ? t("online")
      : presence === "in-match"
        ? t("inMatch")
        : lastSeenAt === null
          ? t("offline")
          : t("lastSeen", { when: formatter.relativeTime(new Date(lastSeenAt), new Date()) });
  const color =
    presence === "online" ? "bg-sage" : presence === "in-match" ? "bg-copper" : "bg-muted";
  return (
    <span className="flex items-center gap-1.5 text-small text-muted">
      <span className={`size-2 shrink-0 rounded-full ${color}`} aria-hidden />
      {details}
    </span>
  );
}
