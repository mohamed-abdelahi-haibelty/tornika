import { describe, expect, it } from "vitest";
import { hubClientMessageSchema, hubServerMessageSchema, tableCodeSchema } from "./hub";
import { checkSamples } from "./testing/check-samples";

const user = { userId: "u_123", username: "mariem_7", avatar: "yuki" };
const id = "0b9b7c2e-4f7e-4f43-9d0c-1f2a3b4c5d6e";

checkSamples("hub client messages", hubClientMessageSchema, {
  hello: {
    message: { type: "hello", protocol: "1.0.0", sessionToken: "abc.def" },
    optional: ["sessionToken"],
  },
});

checkSamples("hub server messages", hubServerMessageSchema, {
  welcome: { message: { type: "welcome", protocol: "1.0.0" } },
  "friend.request": { message: { type: "friend.request", requestId: id, from: user } },
  "friend.accepted": { message: { type: "friend.accepted", friend: user } },
  "friend.changed": { message: { type: "friend.changed" } },
  presence: {
    message: { type: "presence", userId: "u_123", online: true, inMatch: false, lastSeenAt: 1 },
    optional: ["inMatch", "lastSeenAt"],
  },
  invite: {
    message: { type: "invite", inviteId: id, from: user, code: "K7PQ2M", mode: "2v2", stake: 100 },
    optional: ["stake"],
  },
  "transfer.received": {
    message: { type: "transfer.received", transferId: id, from: user, amount: 2_500 },
  },
  error: { message: { type: "error", code: "NOT_FRIENDS" } },
});

describe("hub details", () => {
  it("a table code is 6 symbols of the alphabet, never I, L, O, 0 or 1", () => {
    expect(tableCodeSchema.safeParse("K7PQ2M").success).toBe(true);
    for (const bad of ["K7PQ2", "K7PQ2MM", "K7PQ2I", "K7PQ2O", "K7PQ20", "K7PQ21", "k7pq2m"]) {
      expect(tableCodeSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("a transfer notice is above 0 and within the daily cap", () => {
    const notice = (amount: number) => ({
      type: "transfer.received",
      transferId: id,
      from: user,
      amount,
    });
    expect(hubServerMessageSchema.safeParse(notice(10_000)).success).toBe(true);
    expect(hubServerMessageSchema.safeParse(notice(0)).success).toBe(false);
    expect(hubServerMessageSchema.safeParse(notice(10_001)).success).toBe(false);
  });
});
