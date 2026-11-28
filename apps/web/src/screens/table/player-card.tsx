"use client";

import { LIMITS } from "@tornika/protocol/config";
import { REPORT_REASONS, type ModerationTarget, type ReportReason } from "@tornika/protocol";
import { Flag, MicOff, ShieldBan } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { ListGroup, ListRow } from "@/components/list-row";
import { Button } from "@/components/ui/button";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { reportPlayer, setPlayerBlock, setPlayerMute } from "@/features/chat/moderation";
import { refreshFriends, useFriends } from "@/features/friends/store";
import { useTableChat } from "@/features/chat/store";
import { useTable, type Seat } from "@/features/table/store";
import { avatarSrc, isCharacterKey } from "@/lib/characters";
import { AvatarRing } from "../account/avatar-ring";
import { Badges } from "@/features/progression/components/badges";
import { LevelChips, StatTiles } from "@/features/progression/components/stats";
import { AddFriendButton, usePublicProfile } from "../friends/player-profile";
import { SendCoinsButton } from "../wallet/send-coins-button";
import { useNavigator } from "../navigator";

export function PlayerCardTrigger({
  children,
  seat,
  name,
}: {
  children: ReactNode;
  seat: Seat;
  name: string;
}) {
  const t = useTranslations("chat");
  const table = useTable((s) => s.code);
  const viewer = useTable((s) => s.seat);
  const occupant = useTable((s) => s.lobby?.seats.at(seat));
  const open = useNavigator((s) => s.openSheet);
  if (table === null || seat === viewer || occupant == null || occupant.bot || name === "")
    return children;
  return (
    <button
      className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-copper"
      type="button"
      aria-label={t("openPlayer", { name })}
      onClick={() => {
        open({ name: "playerCard", target: { table, seat, name, userId: occupant.userId } });
      }}
    >
      {children}
    </button>
  );
}

function usePlayerActions(target: ModerationTarget) {
  const t = useTranslations("chat");
  const muted = useTableChat((s) => s.muted[target.seat] === true);
  const blocked = useTableChat((s) => s.blocked[target.seat] === true);
  const [busy, setBusy] = useState(false);
  const block = async (value: boolean) => {
    setBusy(true);
    const ok = await setPlayerBlock(target, value);
    setBusy(false);
    if (!ok) toast(t("failed"));
    else if (value) void refreshFriends();
  };
  return { muted, blocked, busy, block };
}

export function PlayerCard({ target }: { target: ModerationTarget }) {
  const t = useTranslations();
  const replaceSheet = useNavigator((s) => s.replaceSheet);
  const { muted, blocked, busy, block } = usePlayerActions(target);
  const avatar = useTable((s) => s.lobby?.seats.at(target.seat)?.avatar) ?? "";
  const profile = usePublicProfile(target.name, target.userId);
  const friend = useFriends((state) =>
    state.list?.friends.find(({ userId }) => userId === target.userId),
  );
  return (
    <div className="grid max-h-[70dvh] gap-3 overflow-y-auto pb-1">
      <header className="flex flex-wrap items-center gap-3">
        <AvatarRing
          character={profile?.avatar ?? avatar}
          frame={profile?.frame}
          className="size-18"
        />
        <div className="min-w-0 grow">
          <SheetTitle dir="auto" className="truncate">
            {target.name}
          </SheetTitle>
          {profile !== null && (
            <LevelChips level={profile.level} wins={profile.wins} className="mt-1" />
          )}
        </div>
        {target.userId !== null && !blocked && (
          <AddFriendButton player={{ userId: target.userId, username: target.name, avatar }} />
        )}
      </header>
      {profile !== null && !blocked && (
        <>
          <StatTiles
            wins={profile.wins}
            winRate={profile.winRate}
            biggestPot={profile.biggestPot}
          />
          <section className="flex flex-col gap-2">
            <h3 className="text-small tracking-wider text-muted uppercase">
              {t("progress.badgesTitle")}
            </h3>
            <Badges unlocked={profile.badges} compact />
          </section>
        </>
      )}
      {!blocked && friend !== undefined && <SendCoinsButton to={friend} />}
      <ListGroup>
        {profile !== null && !blocked && (
          <ListRow
            title={t("friends.profile")}
            chevron
            onClick={() => {
              const navigator = useNavigator.getState();
              navigator.closeSheet();
              navigator.push({
                name: "friendProfile",
                username: profile.username,
                userId: profile.userId,
              });
            }}
          />
        )}
        <ListRow
          icon={<MicOff aria-hidden />}
          title={t(muted ? "chat.unmuteForMe" : "chat.muteForMe")}
          chevron
          onClick={() => {
            setPlayerMute(target.seat, !muted);
          }}
          aria-pressed={muted}
        />
        <ListRow
          icon={<ShieldBan aria-hidden />}
          title={t(blocked ? "chat.unblock" : "chat.block")}
          chevron
          disabled={busy}
          onClick={() => {
            void block(!blocked);
          }}
          aria-pressed={blocked}
        />
        <ListRow
          icon={<Flag aria-hidden />}
          title={t("chat.report")}
          destructive
          chevron
          onClick={() => {
            replaceSheet({ name: "report", target });
          }}
        />
      </ListGroup>
    </div>
  );
}

export function ReportSheet({ target }: { target: ModerationTarget }) {
  const t = useTranslations("chat");
  const replaceSheet = useNavigator((s) => s.replaceSheet);
  const character = useTable((s) => s.lobby?.seats.at(target.seat)?.avatar);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex max-h-[83dvh] flex-col gap-3 overflow-y-auto"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason === null || busy) return;
        setBusy(true);
        void reportPlayer(target, reason, note).then((saved) => {
          setBusy(false);
          if (useNavigator.getState().sheets.at(-1)?.name !== "report") return;
          if (!saved) {
            toast(t("failed"));
            return;
          }
          replaceSheet({ name: "reported", target });
        });
      }}
    >
      <div className="flex items-center gap-3">
        {character !== undefined && isCharacterKey(character) && (
          <img
            src={avatarSrc(character)}
            alt=""
            width={48}
            height={48}
            className="size-12 rounded-full border-2 border-team-b"
          />
        )}
        <SheetTitle dir="auto">{t("reportTitle", { name: target.name })}</SheetTitle>
      </div>
      <fieldset className="flex flex-col divide-y divide-line rounded-xl border border-line">
        <legend className="sr-only">{t("reason")}</legend>
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-3 px-3">
            <input
              type="radio"
              name="reason"
              checked={reason === value}
              onChange={() => {
                setReason(value);
              }}
              className="size-5 shrink-0 appearance-none rounded-full border-2 border-line-2 outline-none checked:border-copper checked:bg-copper checked:ring-2 checked:ring-inset checked:ring-surface focus-visible:ring-2 focus-visible:ring-copper"
            />
            <span className="text-body">{t(`reasons.${value}`)}</span>
          </label>
        ))}
      </fieldset>
      <textarea
        dir="auto"
        aria-label={t("note")}
        placeholder={t("note")}
        maxLength={LIMITS.chatChars}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
        className="min-h-16 resize-none rounded-xl border border-line-2 bg-background p-3 outline-none focus-visible:ring-2 focus-visible:ring-copper"
      />
      <SheetDescription>{t("evidence", { name: target.name })}</SheetDescription>
      <Button variant="danger" type="submit" disabled={reason === null || busy}>
        <Flag aria-hidden />
        {t("sendReport")}
      </Button>
    </form>
  );
}

export function ReportedSheet({ target }: { target: ModerationTarget }) {
  const t = useTranslations("chat");
  const close = useNavigator((s) => s.closeSheet);
  const { muted, blocked, busy, block } = usePlayerActions(target);
  return (
    <>
      <SheetTitle>{t("reported")}</SheetTitle>
      <SheetDescription>{t("review")}</SheetDescription>
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span dir="auto">{t("alsoMute", { name: target.name })}</span>
        <Switch
          checked={muted}
          onCheckedChange={(value) => {
            setPlayerMute(target.seat, value);
          }}
        />
      </label>
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span dir="auto">{t("blockName", { name: target.name })}</span>
        <Switch
          checked={blocked}
          disabled={busy}
          onCheckedChange={(value) => {
            void block(value);
          }}
        />
      </label>
      <Button onClick={close}>{t("back")}</Button>
    </>
  );
}
