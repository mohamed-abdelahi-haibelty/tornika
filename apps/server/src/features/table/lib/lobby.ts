/**
 * The table's lobby rules (P8–P10, H1, S1, data model: State Machines), as pure
 * functions. Each check returns the refusal's error code, or `null` when allowed. The
 * TableDO handlers call them after parsing and before any write.
 */
import { seatCount, seatsOf, type Mode, type Rng, type Seat } from "@tornika/engine";
import type { ErrorCode } from "@tornika/protocol";
import { LIMITS, TABLE_CODE_ALPHABET, TABLE_CODE_LENGTH } from "@tornika/protocol/config";

/** `lobby` until the host starts; `running` during a match; `results` after the win. */
export type TableStatus = "lobby" | "running" | "results";

/** A socket's role: a visitor sees the lobby, a player holds a seat, a spectator watches. */
export type Role = "visitor" | "player" | "spectator";

/** What the lobby rules need to know about a taken seat. */
export interface LobbySeat {
  seat: Seat;
  userId: string;
  ready: boolean;
}

/** A 6-character table code from the table-code alphabet, drawn without modulo bias. */
export function generateTableCode(rng: Rng): string {
  let code = "";
  for (let i = 0; i < TABLE_CODE_LENGTH; i++) {
    code += TABLE_CODE_ALPHABET[rng.nextInt(TABLE_CODE_ALPHABET.length)] ?? "";
  }
  return code;
}

/**
 * P9, P10, S1: a visitor takes a free seat of the mode, in the lobby, one seat per user.
 * A spectator cannot sit while watching.
 */
export function checkSit(input: {
  mode: Mode;
  status: TableStatus;
  role: Role;
  seats: readonly LobbySeat[];
  seat: Seat;
  userId: string;
}): ErrorCode | null {
  if (input.role === "spectator") return "FORBIDDEN";
  if (input.status !== "lobby") return "MATCH_RUNNING";
  if (!seatsOf(input.mode).includes(input.seat)) return "VALIDATION";
  if (input.seats.some((s) => s.userId === input.userId)) return "CONFLICT";
  if (input.seats.some((s) => s.seat === input.seat)) {
    return input.seats.length >= seatCount(input.mode) ? "TABLE_FULL" : "CONFLICT";
  }
  return null;
}

/** Standing up frees the seat; only in the lobby. */
export function checkStand(input: { status: TableStatus; seated: boolean }): ErrorCode | null {
  if (input.status !== "lobby") return "MATCH_RUNNING";
  return input.seated ? null : "CONFLICT";
}

/** P10: a seated player marks ready (or not); only in the lobby. */
export function checkReady(input: { status: TableStatus; seated: boolean }): ErrorCode | null {
  return checkStand(input);
}

/** H1: host-only controls (close the table, spectator chat). */
export function checkHostOnly(input: { userId: string; hostUserId: string }): ErrorCode | null {
  return input.userId === input.hostUserId ? null : "FORBIDDEN";
}

/** P10, H1: only the host starts, and only with every seat filled and ready. */
export function checkStart(input: {
  mode: Mode;
  status: TableStatus;
  seats: readonly LobbySeat[];
  userId: string;
  hostUserId: string;
}): ErrorCode | null {
  const host = checkHostOnly(input);
  if (host !== null) return host;
  if (input.status !== "lobby") return "MATCH_RUNNING";
  const everyoneReady = seatsOf(input.mode).every(
    (seat) => input.seats.find((s) => s.seat === seat)?.ready === true,
  );
  return everyoneReady ? null : "CONFLICT";
}

/** S1: a visitor starts watching while fewer than `LIMITS.spectators` watch. */
export function checkWatch(input: { role: Role; spectators: number }): ErrorCode | null {
  if (input.role !== "visitor") return "CONFLICT";
  return input.spectators >= LIMITS.spectators ? "SPECTATORS_FULL" : null;
}
