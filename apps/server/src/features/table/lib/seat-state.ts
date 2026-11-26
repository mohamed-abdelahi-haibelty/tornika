/**
 * A seat during a match (data model: State Machines): `taken` while its socket is open,
 * `away` after the socket closes, `bot` once the grace has elapsed, `left` after an
 * explicit Leave. A disconnect never removes the player (Invariant 8): the same user
 * takes the seat back with its token. `left` is final for the match.
 */
export type SeatState = "taken" | "away" | "bot" | "left";

export type SeatEvent = "socketClosed" | "graceElapsed" | "reconnected" | "leave";

/** The state after `event`; a trigger that does not apply leaves the state unchanged. */
export function nextSeatState(state: SeatState, event: SeatEvent): SeatState {
  switch (event) {
    case "socketClosed":
      return state === "taken" ? "away" : state;
    case "graceElapsed":
      return state === "away" ? "bot" : state;
    case "reconnected":
      return state === "away" || state === "bot" ? "taken" : state;
    case "leave":
      return state === "taken" || state === "away" ? "left" : state;
  }
}

/**
 * Interpretation 15: when the bots play the match out because no human is left. `null`
 * while a seat is taken; at once (0) when everyone has left; otherwise `awayMs` after
 * the last time a seat that is still away or bot-played was seen.
 */
export function allHumansGoneAt(
  seats: readonly { state: SeatState; lastSeen: number }[],
  awayMs: number,
): number | null {
  if (seats.some((s) => s.state === "taken")) return null;
  const absent = seats.filter((s) => s.state !== "left");
  if (absent.length === 0) return 0;
  return Math.max(...absent.map((s) => s.lastSeen)) + awayMs;
}
