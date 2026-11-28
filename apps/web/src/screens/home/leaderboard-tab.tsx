"use client";

import type { Leaderboard } from "@tornika/protocol";
import { DEFAULT_AVATAR } from "@tornika/protocol/config";
import { useEffect } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { Panel } from "@/components/panel";
import { useAccount } from "@/features/account/store";
import { showBoard, useLeaderboard } from "@/features/leaderboard/store";
import { avatarSrc } from "@/lib/characters";
import { cn } from "@/lib/utils";
import { TabIcon } from "./tab-icons";

type Row = {
  rank: number | null;
  avatar: Leaderboard["entries"][number]["avatar"];
  name: string;
  value: number;
  me: boolean;
};

function BoardRow({ row }: { row: Row }) {
  const format = useFormatter();
  return (
    <li
      className={cn(
        "flex min-h-14 items-center gap-3 px-4 py-2",
        row.me && "rounded-xl border border-copper/70 bg-surface shadow-card",
      )}
    >
      <span
        className={cn(
          "num w-8 font-display text-title font-bold",
          row.rank !== null && row.rank <= 3 ? "text-copper-text" : "text-muted",
        )}
      >
        {row.rank === null ? "—" : format.number(row.rank)}
      </span>
      <img
        src={avatarSrc(row.avatar)}
        alt=""
        width={256}
        height={256}
        className="size-10 rounded-full bg-surface"
      />
      <span dir="auto" className={cn("min-w-0 flex-1 truncate text-title", !row.me && "font-bold")}>
        {row.name}
      </span>
      <bdi dir="ltr" className="num text-title font-semibold">
        {format.number(row.value)}
      </bdi>
    </li>
  );
}

/**
 * The Leaderboard tab (P34): this week's coins won or all-time wins, global or among
 * friends, the top 50 with the player's own row pinned below.
 */
export function LeaderboardTab() {
  const t = useTranslations("leaderboard");
  const ts = useTranslations("screens.leaderboard");
  const me = useAccount((state) => state.me);
  const { query, board } = useLeaderboard();
  const isAccount = me !== null && !me.guest;

  useEffect(() => {
    void showBoard(useLeaderboard.getState().query);
  }, []);

  const pick = (next: Partial<typeof query>) => {
    void showBoard({ ...query, ...next });
  };
  const shown = board !== null && board.board === query.board && board.scope === query.scope;
  const entries = shown ? board.entries : [];
  const mine = shown && isAccount ? board.me : null;
  const inTop = mine !== null && entries.some((e) => e.userId === me?.userId);

  return (
    <>
      <h1 className="font-display text-h1 leading-[1.1] font-bold">{ts("title")}</h1>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl border border-line p-1">
        {(["weekly", "alltime"] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={query.board === name}
            className={cn(
              "min-h-11 rounded-xl text-title",
              query.board === name ? "border border-line-2 bg-surface-2" : "text-ink-2",
            )}
            onClick={() => {
              pick({ board: name });
            }}
          >
            {t(name)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["global", "friends"] as const).map((scope) => (
          <button
            key={scope}
            type="button"
            aria-pressed={query.scope === scope}
            disabled={scope === "friends" && !isAccount}
            className={cn(
              "min-h-11 rounded-full border px-4 text-body disabled:opacity-40",
              query.scope === scope
                ? "border-copper bg-copper/10 text-copper-text"
                : "border-line-2 text-ink-2",
            )}
            onClick={() => {
              pick({ scope });
            }}
          >
            {t(scope)}
          </button>
        ))}
        <span className="ms-auto text-small text-muted">
          {t(query.board === "weekly" ? "weeklyHint" : "alltimeHint")}
        </span>
      </div>
      {shown && entries.length === 0 ? (
        <Panel className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <TabIcon tab="leaderboard" className="size-8 text-copper-text" />
          <p className="text-title font-semibold">{ts("emptyTitle")}</p>
          <p className="text-body text-muted">{ts("emptyBody")}</p>
        </Panel>
      ) : (
        <Panel className="p-0">
          <ol aria-label={t(query.board)} className="divide-y divide-line">
            {entries.map((e) => (
              <BoardRow
                key={e.userId}
                row={{
                  rank: e.rank,
                  avatar: e.avatar,
                  name: e.userId === me?.userId ? t("you") : e.username,
                  value: e.value,
                  me: e.userId === me?.userId,
                }}
              />
            ))}
          </ol>
        </Panel>
      )}
      {shown && isAccount && board.hidden && (
        <p className="text-center text-small text-muted">{t("hiddenNote")}</p>
      )}
      {mine !== null && !inTop && (
        <ol aria-label={t("yourRank")}>
          <BoardRow
            row={{
              rank: mine.rank,
              avatar: me?.avatar ?? DEFAULT_AVATAR,
              name: t("you"),
              value: mine.value,
              me: true,
            }}
          />
        </ol>
      )}
    </>
  );
}
