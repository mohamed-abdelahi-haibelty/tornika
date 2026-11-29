"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { ConnectionBanner } from "@/components/connection-banner";
import {
  closeTable,
  forgetSeat,
  openTable,
  readHeldSeat,
  sendAndSettle,
  sendTable,
} from "@/features/table/session";
import { useTable } from "@/features/table/store";
import { loadPlayerBlocks } from "@/features/chat/moderation";
import { loadAccount, useAccount } from "@/features/account/store";
import { useTableVoice } from "@/lib/voice/table-voice";
import { TableSocialNotice } from "../friends/invites";
import { goHome } from "../start";
import { useNavigator } from "../navigator";
import { currentGuest } from "@/lib/guest";
import { ClosedView, HostClosedSheet } from "./closed-view";
import { GameView } from "./game-view";
import { GuestNameView } from "./guest-name-view";
import { LobbyView } from "./lobby-view";
import { usePresentError } from "../use-present-error";
import { VoiceResumePill } from "./voice-controls";
import { SitView } from "./sit-view";

/** At the table, notices show at the top so they never cover the hand or the controls. */
const TABLE_TOASTS = "top-center" as const;

/** The name is asked once per device, unless this device already sits at the table. */
function needsName(code: string): boolean {
  if (useAccount.getState().me?.guest === false) return false;
  const guest = currentGuest();
  if (guest === null) return true;
  if (guest.named) return false;
  return readHeldSeat()?.code !== code && useTable.getState().code !== code;
}

/** Opens the socket unless it is already open for this table (the host's create tap opens it). */
function join(code: string, watch: boolean): void {
  if (useTable.getState().code === code) return;
  openTable(code);
  if (watch) sendTable({ type: "watch" });
}

/**
 * One screen for the whole visit to a table, so the address never changes (Invariant 17):
 * the guest name, then the table's own state decides the view: sit, lobby, game, closed.
 */
export function TableScreen({ code, watch }: { code: string; watch: boolean }) {
  const t = useTranslations();
  // Who this device is signed in as is known only once `me` answers; until then an
  // account opening an invite link would look like a guest and be asked a guest name.
  const accountLoaded = useAccount((state) => state.loaded);
  const nameNeeded = useMemo(() => (accountLoaded ? needsName(code) : null), [accountLoaded, code]);
  const [named, setNamed] = useState(false);
  const askName = nameNeeded === null ? null : nameNeeded && !named;
  const gone = useTable((state) => state.gone);
  const lobby = useTable((state) => state.lobby);
  const role = useTable((state) => state.role);
  const view = useTable((state) => state.view);
  const namedLobby = useMemo(() => {
    if (lobby?.settings.kind !== "practice") return lobby;
    return {
      ...lobby,
      seats: lobby.seats.map((player, index) =>
        player?.bot === true && player.userId === null
          ? { ...player, name: t("quick.botName", { number: index }) }
          : player,
      ),
    };
  }, [lobby, t]);
  const connection = useTable((state) => state.connection);
  const error = useTable((state) => state.error);
  const presentError = usePresentError();
  const permissionDenied = useTableVoice((state) => state.permissionDenied);
  useEffect(() => {
    if (!permissionDenied || role !== "player") return;
    toast(t("voice.blocked"), {
      position: TABLE_TOASTS,
      action: {
        label: t("voice.retest"),
        onClick: () => {
          useNavigator.getState().openSheet({ name: "voice" });
        },
      },
    });
  }, [permissionDenied, role, t]);

  useEffect(() => {
    if (askName === false) join(code, watch);
  }, [askName, code, watch]);

  // Signing in here (a guest asked to sign in for a staked seat) changes who the socket
  // is: a visitor's socket reconnects, so the table sees the account.
  const identity = useAccount((state) =>
    state.me === null ? null : `${state.me.userId}:${String(state.me.guest)}`,
  );
  const seenIdentity = useRef(identity);
  const roster = useTable((state) =>
    JSON.stringify(
      state.lobby?.seats.map((seat) => (seat === null ? null : [seat.userId, seat.name])),
    ),
  );
  useEffect(() => {
    const table = useTable.getState();
    if (
      connection !== "open" ||
      (role !== "player" && role !== "spectator") ||
      table.lobby === null
    )
      return;
    const abort = new AbortController();
    void loadPlayerBlocks(code, table.lobby, identity?.endsWith(":false") === true, abort.signal);
    return () => {
      abort.abort();
    };
  }, [code, connection, identity, role, roster]);
  useEffect(() => {
    if (identity === seenIdentity.current) return;
    seenIdentity.current = identity;
    const table = useTable.getState();
    if (table.code === code && table.role !== "player") openTable(code);
  }, [identity, code]);

  // Refusals are shown once. A full table needs no message: the sit view offers Watch.
  useEffect(() => {
    if (error === null) return;
    useTable.setState({ error: null });
    if (error.code === "CHAT_MUTED" && error.until !== undefined) {
      toast(t("chat.muted", { until: new Date(error.until) }), { position: TABLE_TOASTS });
    } else if (error.code === "VOICE_UNAVAILABLE") {
      // Voice retries by itself; one notice per outage, not one per retry.
      toast(t("voice.unavailable"), { id: "voice-unavailable", position: TABLE_TOASTS });
    } else if (error.code === "BLOCKED") {
      void loadAccount();
    } else if (error.code !== "TABLE_FULL") presentError(error.code);
  }, [error, presentError, t]);

  if (askName === null) return <div className="flex min-h-0 flex-1 flex-col" />;
  if (askName) {
    return (
      <GuestNameView
        code={code}
        onDone={() => {
          setNamed(true);
        }}
      />
    );
  }
  // Closed by the host after a match was on: the last table stays, with a sheet over it.
  if (gone && view !== null && namedLobby !== null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <GameView view={view} lobby={namedLobby} paused={false} />
        <HostClosedSheet />
      </div>
    );
  }
  if (gone) return <ClosedView />;

  const seated = role === "player" || role === "spectator";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TableSocialNotice />
      {role === "player" && connection === "open" && <VoiceResumePill />}
      {connection === "reconnecting" && view === null && (
        <div className="absolute inset-x-4 top-[max(env(safe-area-inset-top),--spacing(3))] z-10">
          <ConnectionBanner title={t("connection.lost")} />
        </div>
      )}
      {namedLobby === null ? (
        <p role="status" className="m-auto text-body text-muted">
          {t("table.connecting")}
        </p>
      ) : seated && view !== null ? (
        <GameView view={view} lobby={namedLobby} paused={connection !== "open"} />
      ) : seated && namedLobby.settings.kind !== undefined ? (
        <div className="m-auto grid max-w-65 gap-4 px-4 text-center">
          <p role="status" className="font-display text-h2">
            {t("quick.waitingForTable")}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              void sendAndSettle({ type: "leave" }).then(() => {
                forgetSeat(code);
                closeTable();
                goHome();
              });
            }}
          >
            {t("lobby.cancel")}
          </Button>
        </div>
      ) : seated ? (
        <LobbyView code={code} lobby={namedLobby} />
      ) : (
        <SitView lobby={namedLobby} code={code} />
      )}
    </div>
  );
}
