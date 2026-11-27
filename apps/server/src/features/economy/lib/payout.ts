/**
 * Staked-match payouts (story P25; open question 1 default). Pure. Every seat locked the
 * same stake; teams are the same size, so each winning seat's share is its own stake plus
 * one opponent's. A winner who pressed Leave gets nothing and their share is burned; a
 * loser who left loses their stake like any loser. A disconnect is not a Leave
 * (Invariant 8): only `left` seats forfeit.
 */

export interface StakedSeat {
  seat: number;
  team: 0 | 1;
  userId: string;
  /** Pressed Leave (never set by a disconnect). */
  left: boolean;
}

export interface Payouts {
  /** Everything locked in escrow for the match. */
  pot: number;
  shares: { seat: number; userId: string; amount: number }[];
  /** Forfeited shares, moved to `burn`. */
  burned: number;
  /** Per seat: payout minus stake (`match_player.net_coins`). */
  net: { seat: number; net: number }[];
}

export function payouts(input: {
  stake: number;
  winnerTeam: 0 | 1;
  seats: readonly StakedSeat[];
}): Payouts {
  const pot = input.stake * input.seats.length;
  const winners = input.seats.filter((s) => s.team === input.winnerTeam);
  const share = winners.length === 0 ? 0 : pot / winners.length;
  const shares = winners
    .filter((s) => !s.left)
    .map((s) => ({ seat: s.seat, userId: s.userId, amount: share }));
  const paid = shares.reduce((t, s) => t + s.amount, 0);
  return {
    pot,
    shares,
    burned: pot - paid,
    net: input.seats.map((s) => ({
      seat: s.seat,
      net: (shares.find((p) => p.seat === s.seat)?.amount ?? 0) - input.stake,
    })),
  };
}
