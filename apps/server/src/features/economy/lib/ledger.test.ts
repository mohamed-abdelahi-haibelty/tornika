import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BURN,
  MINT,
  accountClosure,
  adminCorrection,
  dailyBonus,
  draftError,
  escrowAccountId,
  payout,
  purchase,
  rescue,
  stakeLock,
  startGrant,
  transfer,
  type TxnDraft,
} from "./ledger";

const sum = (draft: TxnDraft) => draft.entries.reduce((total, e) => total + e.amount, 0);

const amount = fc.integer({ min: 1, max: 1_000_000 });
const id = fc.uuid();

/** Every builder, with arbitrary valid inputs. */
const anyDraft = fc.oneof(
  fc.record({ userId: id, accountId: id, amount }).map(startGrant),
  fc
    .record({ userId: id, accountId: id, amount, utcDay: fc.constant("2026-11-27") })
    .map(dailyBonus),
  fc.record({ userId: id, accountId: id, amount, utcDay: fc.constant("2026-11-27") }).map(rescue),
  fc
    .record({
      matchId: id,
      seat: fc.integer({ min: 0, max: 3 }),
      userId: id,
      accountId: id,
      stake: amount,
    })
    .map(stakeLock),
  fc
    .record({
      matchId: id,
      shares: fc.uniqueArray(fc.record({ accountId: id, amount }), {
        minLength: 1,
        maxLength: 4,
        selector: (s) => s.accountId,
      }),
      burned: fc.integer({ min: 0, max: 1_000_000 }),
    })
    .map(payout),
  fc
    .record({ clientTransferId: id, fromUserId: id, fromAccountId: id, toAccountId: id, amount })
    .filter((t) => t.fromAccountId !== t.toAccountId)
    .map(transfer),
  fc
    .record({ userId: id, accountId: id, itemId: fc.constant("avatar-yuki"), price: amount })
    .map(purchase),
  fc
    .record({
      id,
      adminUserId: id,
      accountId: id,
      amount: fc.integer({ min: -1_000_000, max: 1_000_000 }).filter((n) => n !== 0),
      memo: fc.constant("refund after a server fault"),
    })
    .map(adminCorrection),
  fc.record({ accountId: id, balance: amount }).map(accountClosure),
);

describe("ledger transaction builders", () => {
  it("every builder's entries sum to 0 and pass validation", () => {
    fc.assert(
      fc.property(anyDraft, (draft) => {
        expect(sum(draft)).toBe(0);
        expect(draftError(draft)).toBeNull();
      }),
    );
  });

  it("keys are deterministic for the same inputs", () => {
    fc.assert(
      fc.property(anyDraft, (draft) => {
        expect(draft.key.length).toBeGreaterThan(0);
      }),
    );
    const grant = { userId: "u1", accountId: "a1", amount: 10_000 };
    expect(startGrant(grant)).toEqual(startGrant({ ...grant }));
    expect(startGrant(grant).key).toBe("start:u1");
    expect(dailyBonus({ ...grant, utcDay: "2026-11-27" }).key).toBe("bonus:u1:2026-11-27");
    expect(rescue({ ...grant, utcDay: "2026-11-27" }).key).toBe("rescue:u1:2026-11-27");
    expect(
      stakeLock({ matchId: "m1", seat: 2, userId: "u1", accountId: "a1", stake: 500 }).key,
    ).toBe("stake:m1:2");
    expect(
      payout({ matchId: "m1", shares: [{ accountId: "a1", amount: 1_000 }], burned: 0 }).key,
    ).toBe("payout:m1");
    expect(
      transfer({
        clientTransferId: "t1",
        fromUserId: "u1",
        fromAccountId: "a1",
        toAccountId: "a2",
        amount: 5,
      }).key,
    ).toBe("transfer:t1");
    expect(
      purchase({ userId: "u1", accountId: "a1", itemId: "frame-gold", price: 10_000 }).key,
    ).toBe("purchase:u1:frame-gold");
    expect(
      adminCorrection({ id: "x1", adminUserId: "ad", accountId: "a1", amount: -5, memo: "m" }).key,
    ).toBe("admin:x1");
    expect(accountClosure({ accountId: "a1", balance: 7 }).key).toBe("close:a1");
  });

  it("moves coins between the right accounts", () => {
    expect(startGrant({ userId: "u1", accountId: "a1", amount: 10_000 }).entries).toEqual([
      { accountId: MINT, amount: -10_000 },
      { accountId: "a1", amount: 10_000 },
    ]);
    expect(
      stakeLock({ matchId: "m1", seat: 0, userId: "u1", accountId: "a1", stake: 500 }),
    ).toMatchObject({
      kind: "stake_lock",
      matchId: "m1",
      actorUserId: "u1",
      entries: [
        { accountId: "a1", amount: -500 },
        { accountId: escrowAccountId("m1"), amount: 500 },
      ],
    });
    expect(
      payout({
        matchId: "m1",
        shares: [
          { accountId: "a1", amount: 1_000 },
          { accountId: "a2", amount: 0 },
        ],
        burned: 1_000,
      }).entries,
    ).toEqual([
      { accountId: escrowAccountId("m1"), amount: -2_000 },
      { accountId: "a1", amount: 1_000 },
      { accountId: BURN, amount: 1_000 },
    ]);
    // Everyone who would have won left: the whole escrow is burned.
    expect(payout({ matchId: "m1", shares: [], burned: 1_000 }).entries).toEqual([
      { accountId: escrowAccountId("m1"), amount: -1_000 },
      { accountId: BURN, amount: 1_000 },
    ]);
    expect(purchase({ userId: "u1", accountId: "a1", itemId: "i", price: 5 }).entries).toEqual([
      { accountId: "a1", amount: -5 },
      { accountId: BURN, amount: 5 },
    ]);
    expect(
      adminCorrection({ id: "x", adminUserId: "ad", accountId: "a1", amount: -5, memo: "m" }),
    ).toMatchObject({
      actorUserId: "ad",
      memo: "m",
      entries: [
        { accountId: BURN, amount: 5 },
        { accountId: "a1", amount: -5 },
      ],
    });
    expect(accountClosure({ accountId: "a1", balance: 7 })).toMatchObject({
      kind: "account_closure",
      actorUserId: null,
      entries: [
        { accountId: "a1", amount: -7 },
        { accountId: BURN, amount: 7 },
      ],
    });
  });

  it("refuses amounts that are not positive whole coins", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => startGrant({ userId: "u", accountId: "a", amount: bad })).toThrow(RangeError);
    }
    expect(() => payout({ matchId: "m", shares: [], burned: 0 })).toThrow(RangeError);
    expect(() =>
      adminCorrection({ id: "x", adminUserId: "a", accountId: "b", amount: 0, memo: "m" }),
    ).toThrow(RangeError);
    expect(() =>
      adminCorrection({ id: "x", adminUserId: "a", accountId: "b", amount: 5, memo: " " }),
    ).toThrow(RangeError);
    expect(() =>
      transfer({
        clientTransferId: "t",
        fromUserId: "u",
        fromAccountId: "a",
        toAccountId: "a",
        amount: 5,
      }),
    ).toThrow(RangeError);
  });

  it("draftError rejects unbalanced or malformed transactions", () => {
    const base = startGrant({ userId: "u", accountId: "a", amount: 10 });
    expect(draftError({ ...base, entries: [{ accountId: "a", amount: 0 }] })).toBe(
      "TOO_FEW_ENTRIES",
    );
    expect(
      draftError({
        ...base,
        entries: [
          { accountId: MINT, amount: -10 },
          { accountId: "a", amount: 9 },
        ],
      }),
    ).toBe("UNBALANCED");
    expect(
      draftError({
        ...base,
        entries: [
          { accountId: "a", amount: -10 },
          { accountId: "a", amount: 10 },
        ],
      }),
    ).toBe("DUPLICATE_ACCOUNT");
    expect(
      draftError({
        ...base,
        entries: [
          { accountId: MINT, amount: 0 },
          { accountId: "a", amount: 0 },
        ],
      }),
    ).toBe("BAD_AMOUNT");
    expect(
      draftError({
        ...base,
        entries: [
          { accountId: MINT, amount: -0.5 },
          { accountId: "a", amount: 0.5 },
        ],
      }),
    ).toBe("BAD_AMOUNT");
    expect(draftError({ ...base, key: "" })).toBe("NO_KEY");
  });
});
