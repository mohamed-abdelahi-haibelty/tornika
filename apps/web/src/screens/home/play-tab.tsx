"use client";

import { CircleHelp, Clock, KeyRound, Plus } from "lucide-react";
import { useTranslations } from "use-intl";
import { ConnectionBanner } from "@/components/connection-banner";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { readHeldSeat } from "@/features/table/held-seat";
import { flags } from "@/lib/config";
import { useNotices } from "@/lib/notices-store";
import { avatarSrc } from "@/lib/characters";
import { useAccount } from "@/features/account/store";
import { currentGuest } from "@/lib/guest";
import { cn } from "@/lib/utils";
import { IncomingInvite } from "../friends/invites";
import { FriendRequests } from "../friends/request-card";
import { useNavigator } from "../navigator";
import { TransferReceived } from "../wallet/transfer-received";
import { DailyGreeting, HomeWalletChip } from "../wallet/home-wallet";

function greetingOf(hour: number): "morning" | "afternoon" | "evening" {
  if (hour < 12) return "morning";
  return hour < 18 ? "afternoon" : "evening";
}

/** One of Home's two big actions. */
function ActionCard({
  icon,
  title,
  hint,
  highlighted = false,
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
  highlighted?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex min-h-29.5 flex-col items-start gap-1 rounded-xl border bg-linear-to-b from-surface-2/75 to-surface/75 p-4 text-start outline-none disabled:opacity-50 focus-visible:ring-3 focus-visible:ring-copper/50 active:translate-y-px",
        highlighted ? "border-copper/55" : "border-line",
      )}
    >
      <span aria-hidden className="text-copper-text [&_svg]:size-5.5">
        {icon}
      </span>
      <span className="font-display text-h2 leading-tight font-bold">{title}</span>
      <span className="text-small text-muted">{hint}</span>
    </button>
  );
}

function CapacityNotice() {
  const t = useTranslations("capacity");
  return (
    <Panel className="flex items-start gap-3 border-gold/55" role="status">
      <Clock aria-hidden className="size-5 shrink-0 text-gold-text" />
      <span className="flex flex-col gap-0.5">
        <strong className="leading-tight">{t("title")}</strong>
        <span className="text-small text-ink-2">{t("retry")}</span>
      </span>
    </Panel>
  );
}

/** Home's Play tab: back to a held seat, New table, Join with code, and Quick play (soon). */
export function PlayTab({ offline = false }: { offline?: boolean }) {
  const t = useTranslations();
  const openSheet = useNavigator((state) => state.openSheet);
  const push = useNavigator((state) => state.push);
  const capacityFull = useNotices((state) => state.banner === "errors.full");
  const guest = currentGuest();
  const held = offline ? null : readHeldSeat();
  const me = useAccount((state) => state.me);
  if (guest === null && !offline) return capacityFull ? <CapacityNotice /> : null;
  const isAccount = !offline && me !== null && !me.guest;

  return (
    <>
      <h1 className="sr-only">{t("screens.play.title")}</h1>
      {guest !== null && (
        <header className="flex items-center gap-3">
          <span className="shrink-0 rounded-full bg-linear-160 from-copper to-copper-deep p-0.5">
            <img
              src={avatarSrc(isAccount ? me.avatar : guest.character)}
              alt=""
              width={256}
              height={256}
              className="size-11 rounded-full border-2 border-background bg-surface object-cover"
            />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-small text-muted">
              {t(`home.greeting.${greetingOf(new Date().getHours())}`)}
            </span>
            <span dir="auto" className="truncate text-title leading-tight font-bold">
              {isAccount ? (me.username ?? "") : t("home.guestName", { name: guest.name })}
            </span>
          </span>
          {!offline && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("about.howToPlay")}
              className="ms-auto"
              onClick={() => {
                push({ name: "rules", page: 0 });
              }}
            >
              <CircleHelp />
            </Button>
          )}
          {isAccount && <HomeWalletChip />}
          {!isAccount && !offline && (
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => {
                openSheet({ name: "signIn" });
              }}
            >
              {t("account.signIn.button")}
            </Button>
          )}
        </header>
      )}

      {!offline && capacityFull && <CapacityNotice />}
      {offline && (
        <ConnectionBanner title={t("connection.offlineTitle")} body={t("connection.offlineBody")} />
      )}
      {isAccount && <IncomingInvite />}
      {isAccount && <TransferReceived />}
      {isAccount && <FriendRequests firstOnly />}
      {isAccount && (
        <DailyGreeting
          greeting={t(`home.greeting.${greetingOf(new Date().getHours())}`)}
          name={me.username ?? ""}
        />
      )}
      {held !== null && (
        <Panel highlighted className="flex items-center gap-3 p-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-title leading-tight font-semibold">{t("home.backTitle")}</span>
            <span dir="auto" className="truncate text-small text-muted">
              {held.host === null
                ? t("home.backCode", { code: held.code, mode: held.mode })
                : t("home.backTable", { host: held.host, mode: held.mode })}
            </span>
          </span>
          <Button
            size="sm"
            className="shrink-0"
            onClick={() => {
              push({ name: "table", code: held.code, watch: false });
            }}
          >
            {t("home.backReturn")}
          </Button>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <ActionCard
          highlighted
          disabled={offline}
          icon={<Plus />}
          title={t("home.newTable")}
          hint={t("home.newTableHint")}
          onClick={() => {
            openSheet({ name: "newTable" });
          }}
        />
        <ActionCard
          disabled={offline}
          icon={<KeyRound />}
          title={t("home.join")}
          hint={t("home.joinHint")}
          onClick={() => {
            openSheet({ name: "join" });
          }}
        />
      </div>

      <Panel className="flex flex-col gap-3 p-4">
        <span className="flex flex-col">
          <span className="font-display text-h2 leading-tight font-bold">
            {t("home.quickPlay")}
          </span>
          <span className="text-small text-muted">{t("home.quickPlayHint")}</span>
        </span>
        <Button
          disabled={offline || capacityFull || !flags.quickPlay}
          variant="secondary"
          onClick={() => {
            if (isAccount) push({ name: "quickPlay" });
            else openSheet({ name: "signIn" });
          }}
        >
          {offline
            ? t("pwa.offline")
            : capacityFull
              ? t("capacity.short")
              : flags.quickPlay
                ? t("quick.find")
                : t("home.comingSoon")}
        </Button>
      </Panel>
    </>
  );
}
