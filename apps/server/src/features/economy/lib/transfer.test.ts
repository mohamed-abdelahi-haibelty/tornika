import { describe, expect, it } from "vitest";
import { checkTransfer, transferWindow } from "./transfer";

const now = Date.parse("2026-11-28T00:00:00Z");
const eligible = {
  accountCreatedAt: Date.parse("2026-11-25T00:00:00Z"),
  finishedHumanMatches: 10,
  friends: true,
  blocked: false,
  sentToday: 9_000,
  amount: 1_000,
};

describe("transfer eligibility", () => {
  it("allows the exact age, match and daily cap boundaries", () => {
    expect(checkTransfer(eligible, now)).toBeNull();
    expect(checkTransfer({ ...eligible, sentToday: 0, amount: 100 }, now)).toBeNull();
    expect(checkTransfer({ ...eligible, sentToday: 0, amount: 10_000 }, now)).toBeNull();
  });

  it("names each eligibility rule that failed", () => {
    expect(
      checkTransfer({ ...eligible, accountCreatedAt: eligible.accountCreatedAt + 3_600_000 }, now),
    ).toEqual({ code: "NOT_ELIGIBLE", reason: "ACCOUNT_TOO_NEW" });
    expect(checkTransfer({ ...eligible, finishedHumanMatches: 9 }, now)).toEqual({
      code: "NOT_ELIGIBLE",
      reason: "NEED_MATCHES",
    });
    expect(checkTransfer({ ...eligible, friends: false }, now)).toEqual({ code: "NOT_FRIENDS" });
    expect(checkTransfer({ ...eligible, friends: false, blocked: true }, now)).toEqual({
      code: "BLOCKED",
    });
    expect(checkTransfer({ ...eligible, sentToday: 9_001 }, now)).toEqual({
      code: "TRANSFER_LIMIT",
    });
  });

  it("refuses amounts below, above or between allowed steps", () => {
    for (const amount of [50, 101, 10_100, 100.5, Number.NaN]) {
      expect(checkTransfer({ ...eligible, amount }, now)).toEqual({ code: "VALIDATION" });
    }
  });
});

it("rolls spending into a new window at UTC midnight", () => {
  expect(transferWindow(now - 1)).toEqual([now - 86_400_000, now]);
  expect(transferWindow(now)).toEqual([now, now + 86_400_000]);
});
