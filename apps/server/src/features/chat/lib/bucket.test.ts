import { expect, it } from "vitest";
import { spendChatToken } from "./bucket";

it("admits five immediate messages and then one per elapsed second", () => {
  let state = spendChatToken(null, 100);
  expect(state).not.toBeNull();
  for (let i = 0; i < 4; i++) {
    state = spendChatToken(state, 100);
    expect(state).not.toBeNull();
  }
  expect(spendChatToken(state, 100)).toBeNull();
  expect(spendChatToken(state, 1_099)).toBeNull();
  expect(spendChatToken(state, 1_100)).toEqual({ at: 1_100, creditMs: 0 });
  expect(spendChatToken(state, 100_000)).toEqual({ at: 100_000, creditMs: 4_000 });
});

it("does not grant credit from a clock going backwards", () => {
  expect(spendChatToken({ at: 10_000, creditMs: 0 }, 9_000)).toBeNull();
  expect(spendChatToken({ at: 10_000, creditMs: 2_000 }, 9_000)).toEqual({
    at: 10_000,
    creditMs: 1_000,
  });
});
