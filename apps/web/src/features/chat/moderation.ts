import { blocksResponseSchema, type ModerationTarget, type ReportReason } from "@tornika/protocol";
import { z } from "zod";
import { useAccount } from "@/features/account/store";
import { useTable, type Lobby, type Seat } from "@/features/table/store";
import { setModerationVoiceMute } from "@/lib/voice/table-voice";
import { useTableChat } from "./store";

const LOCAL_BLOCKS = "chat.blocks.v1";
const ids = z.array(z.string());
let blockRevision = 0;

function localBlocks(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOCAL_BLOCKS) ?? "[]");
    const parsed = ids.safeParse(value);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function localKey(target: ModerationTarget): string {
  return target.userId ?? `${target.table}:${String(target.seat)}:${target.name}`;
}

function applyVoiceFilter(seat: Seat): void {
  const { muted, blocked } = useTableChat.getState();
  setModerationVoiceMute(seat, muted[seat] === true || blocked[seat] === true);
}

export function setPlayerMute(seat: Seat, muted: boolean): void {
  useTableChat.setState((chat) => ({ muted: { ...chat.muted, [seat]: muted } }));
  applyVoiceFilter(seat);
}

function applyBlock(target: ModerationTarget, blocked: boolean): void {
  blockRevision++;
  useTableChat.setState((chat) => ({
    blocked: { ...chat.blocked, [target.seat]: blocked },
    blockedAccounts:
      target.userId === null
        ? chat.blockedAccounts
        : blocked
          ? [...new Set([...chat.blockedAccounts, target.userId])]
          : chat.blockedAccounts.filter((id) => id !== target.userId),
  }));
  applyVoiceFilter(target.seat);
}

export async function setPlayerBlock(target: ModerationTarget, blocked: boolean): Promise<boolean> {
  const account = useAccount.getState().me;
  const before = useTableChat.getState().blocked[target.seat] === true;
  applyBlock(target, blocked);
  if (account !== null && !account.guest) {
    const saved = await post("/api/blocks", { ...target, blocked });
    if (!saved && useTable.getState().code === target.table) applyBlock(target, before);
    return saved;
  }
  const key = localKey(target);
  const saved = localBlocks().filter((id) => id !== key);
  if (blocked) saved.push(key);
  try {
    localStorage.setItem(LOCAL_BLOCKS, JSON.stringify(saved));
  } catch {
    // The in-memory choice still takes effect on this table.
  }
  return true;
}

export async function loadPlayerBlocks(
  code: string,
  lobby: Lobby,
  account: boolean,
  signal: AbortSignal,
): Promise<void> {
  const revision = blockRevision;
  const latest = () =>
    !signal.aborted && useTable.getState().code === code && revision === blockRevision;
  const seats = [0, 1, 2, 3] as const;
  if (account) {
    try {
      const response = await fetch(`/api/blocks?table=${encodeURIComponent(code)}`, {
        signal,
        cache: "no-store",
      });
      const data: unknown = await response.json();
      const parsed = blocksResponseSchema.safeParse(data);
      if (!response.ok || !parsed.success || !latest()) return;
      const { seats: blocked, accounts } = parsed.data;
      useTableChat.setState({
        blockedAccounts: accounts,
        blocked: Object.fromEntries(seats.map((seat) => [seat, blocked.includes(seat)])),
      });
    } catch {
      return;
    }
  } else {
    const known = localBlocks();
    if (!latest()) return;
    const blocked = seats.map((seat) => {
      const occupant = lobby.seats[seat];
      return [
        seat,
        occupant != null &&
          known.includes(
            localKey({ table: code, seat, name: occupant.name, userId: occupant.userId }),
          ),
      ] as const;
    });
    useTableChat.setState({ blocked: Object.fromEntries(blocked) });
  }
  for (const seat of seats) applyVoiceFilter(seat);
}

async function post(path: string, body: object): Promise<boolean> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function reportPlayer(
  target: ModerationTarget,
  reason: ReportReason,
  note: string,
): Promise<boolean> {
  return post("/api/reports", { ...target, reason, note });
}
