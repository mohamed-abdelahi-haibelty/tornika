import { describe, expect, it } from "vitest";
import { expressionsFor } from "./use-seat-expressions";

describe("expressionsFor", () => {
  it("an attack surprises its target; when it lands, the attacker is smug", () => {
    const started = expressionsFor([{ type: "AttackStarted", by: 0, target: 1 }], null);
    expect(started.faces).toEqual({ 1: "surprised" });
    const landed = expressionsFor([{ type: "AttackResolved", target: 1 }], started.attacker);
    expect(landed.faces).toEqual({ 0: "smug" });
  });

  it("a counter moves the surprise and the credit to the counter's player", () => {
    const passed = expressionsFor([{ type: "AttackPassed", by: 1, target: 2 }], 0);
    expect(passed.faces).toEqual({ 2: "surprised" });
    expect(passed.attacker).toBe(1);
  });

  it("misplay and sleep annoy; a Last card call is smug; the winners laugh", () => {
    expect(
      expressionsFor(
        [
          { type: "MisplayPenalized", seat: 3, card: 5, penalty: 1 },
          { type: "PlayerSlept", seat: 1 },
          { type: "LastCardCalled", seat: 2 },
        ],
        null,
      ).faces,
    ).toEqual({ 3: "annoyed", 1: "annoyed", 2: "smug" });
    expect(expressionsFor([{ type: "MatchWon", team: 1, seat: 3 }], null).faces).toEqual({
      1: "laughing",
      3: "laughing",
    });
  });
});
