import { describe, expect, it } from "vitest";
import { allHumansGoneAt, nextSeatState, type SeatEvent, type SeatState } from "./seat-state";

const STATES: SeatState[] = ["taken", "away", "bot", "left"];
const EVENTS: SeatEvent[] = ["socketClosed", "graceElapsed", "reconnected", "leave"];

/** The data model's seat state machine; any pair not listed leaves the state unchanged. */
const EXPECTED: Partial<Record<`${SeatState}:${SeatEvent}`, SeatState>> = {
  "taken:socketClosed": "away",
  "away:graceElapsed": "bot",
  "away:reconnected": "taken",
  "bot:reconnected": "taken",
  "taken:leave": "left",
  "away:leave": "left",
};

describe("seat states (data model: State Machines)", () => {
  for (const state of STATES) {
    for (const event of EVENTS) {
      const expected = EXPECTED[`${state}:${event}`] ?? state;
      it(`${state} + ${event} → ${expected}`, () => {
        expect(nextSeatState(state, event)).toBe(expected);
      });
    }
  }

  it("left is final: the bot plays the seat for the rest of the match", () => {
    for (const event of EVENTS) expect(nextSeatState("left", event)).toBe("left");
  });
});

describe("every human gone (Interpretation 15)", () => {
  const AWAY_MS = 30 * 60_000;

  it("is never while a seat is taken", () => {
    expect(
      allHumansGoneAt(
        [
          { state: "taken", lastSeen: 0 },
          { state: "left", lastSeen: 0 },
        ],
        AWAY_MS,
      ),
    ).toBeNull();
  });

  it("is at once when every seat has left", () => {
    expect(
      allHumansGoneAt(
        [
          { state: "left", lastSeen: 5 },
          { state: "left", lastSeen: 9 },
        ],
        AWAY_MS,
      ),
    ).toBe(0);
  });

  it("is 30 minutes after the last one still away or bot-played was seen", () => {
    expect(
      allHumansGoneAt(
        [
          { state: "away", lastSeen: 1_000 },
          { state: "bot", lastSeen: 4_000 },
          { state: "left", lastSeen: 9_000 },
        ],
        AWAY_MS,
      ),
    ).toBe(4_000 + AWAY_MS);
  });
});
