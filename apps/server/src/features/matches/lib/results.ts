/** How a match ended for each seat (data model: `match_player.result`). */
export type SeatResult = "won" | "lost" | "forfeited";

/**
 * The winning team's seats won, the others lost; a seat whose player pressed Leave
 * forfeited whatever the bot then did (Interpretation 15).
 */
export function seatResults(
  seats: readonly { seat: number; team: 0 | 1; left: boolean }[],
  winnerTeam: 0 | 1,
): { seat: number; result: SeatResult }[] {
  return seats.map((s) => ({
    seat: s.seat,
    result: s.left ? "forfeited" : s.team === winnerTeam ? "won" : "lost",
  }));
}
