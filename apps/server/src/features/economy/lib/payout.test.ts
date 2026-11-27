import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { payouts, type StakedSeat } from "./payout";

const seat = (s: number, team: 0 | 1, left = false): StakedSeat => ({
  seat: s,
  team,
  userId: `u${String(s)}`,
  left,
});

describe("payouts (P25, open question 1 default)", () => {
  for (const stake of [100, 100_000]) {
    it(`1v1 at ${String(stake)}: the winner gets both stakes`, () => {
      const result = payouts({ stake, winnerTeam: 0, seats: [seat(0, 0), seat(1, 1)] });
      expect(result).toEqual({
        pot: 2 * stake,
        shares: [{ seat: 0, userId: "u0", amount: 2 * stake }],
        burned: 0,
        net: [
          { seat: 0, net: stake },
          { seat: 1, net: -stake },
        ],
      });
    });

    it(`1v1 at ${String(stake)}: a winner who pressed Leave gets nothing, the pot is burned`, () => {
      const result = payouts({ stake, winnerTeam: 1, seats: [seat(0, 0), seat(1, 1, true)] });
      expect(result.shares).toEqual([]);
      expect(result.burned).toBe(2 * stake);
      expect(result.net).toEqual([
        { seat: 0, net: -stake },
        { seat: 1, net: -stake },
      ]);
    });

    it(`1v1 at ${String(stake)}: a loser who left loses their stake like any loser`, () => {
      const result = payouts({ stake, winnerTeam: 0, seats: [seat(0, 0), seat(1, 1, true)] });
      expect(result.shares).toEqual([{ seat: 0, userId: "u0", amount: 2 * stake }]);
      expect(result.burned).toBe(0);
    });

    it(`2v2 at ${String(stake)}: each winner gets their stake back plus one opponent's`, () => {
      const seats = [seat(0, 0), seat(1, 1), seat(2, 0), seat(3, 1)];
      const result = payouts({ stake, winnerTeam: 0, seats });
      expect(result.shares).toEqual([
        { seat: 0, userId: "u0", amount: 2 * stake },
        { seat: 2, userId: "u2", amount: 2 * stake },
      ]);
      expect(result.burned).toBe(0);
      expect(result.net).toEqual([
        { seat: 0, net: stake },
        { seat: 1, net: -stake },
        { seat: 2, net: stake },
        { seat: 3, net: -stake },
      ]);
    });

    it(`2v2 at ${String(stake)}: a winning leaver's share is burned; the partner is paid normally`, () => {
      const seats = [seat(0, 0), seat(1, 1, true), seat(2, 0, true), seat(3, 1)];
      const result = payouts({ stake, winnerTeam: 0, seats });
      expect(result.shares).toEqual([{ seat: 0, userId: "u0", amount: 2 * stake }]);
      expect(result.burned).toBe(2 * stake);
      expect(result.net.find((n) => n.seat === 2)?.net).toBe(-stake);
      expect(result.net.find((n) => n.seat === 1)?.net).toBe(-stake);
    });
  }

  it("total paid + burned always equals total locked", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(2, 4),
        fc.integer({ min: 1, max: 10_000 }).map((n) => n * 100),
        fc.constantFrom<0 | 1>(0, 1),
        fc.array(fc.boolean(), { minLength: 4, maxLength: 4 }),
        (players, stake, winnerTeam, left) => {
          const seats = Array.from({ length: players }, (_, s) =>
            seat(s, (s % 2) as 0 | 1, left[s] ?? false),
          );
          const result = payouts({ stake, winnerTeam, seats });
          const paid = result.shares.reduce((t, s) => t + s.amount, 0);
          expect(paid + result.burned).toBe(stake * players);
          expect(result.pot).toBe(stake * players);
          expect(result.net.reduce((t, n) => t + n.net, 0) + result.burned).toBe(0);
        },
      ),
    );
  });
});
