import { describe, expect, it } from "vitest";
import { createSeededRng, type Rng } from "../rng";
import { NO_RANDOMNESS, applyOk, card, cards, scenario } from "../scenario";
import type { GameState } from "../state";

/** Fisher–Yates with this rng swaps nothing, so a recycled pile keeps its order. */
const keepOrder: Rng = { nextInt: (max) => max - 1 };

function sorted(cs: number[]): number[] {
  return [...cs].sort((a, b) => a - b);
}

/** 1v1, S0 to draw with an empty draw pile; three cards under the 6 of Cœur. */
function emptyPile(): GameState {
  return scenario({
    mode: "1v1",
    turnSeat: 0,
    hands: ["2C", ""],
    top: "6H",
    under: "AS 4D 5D",
    drawPile: "",
    playedAces: [2],
    restTo: 1,
  });
}

describe("R9 recycling", () => {
  it("R9.1 the top discard stays and the rest is shuffled into a new draw pile", () => {
    const { state, events } = applyOk(emptyPile(), { type: "Draw", seat: 0 }, createSeededRng(7));
    expect(state.discard).toEqual([card("6H")]);
    expect(sorted([...state.drawPile, ...(state.hands[0] ?? [])])).toEqual(
      sorted(cards("AS 4D 5D 2C")),
    );
    expect(events.map((e) => e.type)).toEqual(["PileRecycled", "CardsDrawn"]);
    expect(events[0]).toEqual({ type: "PileRecycled", count: 3 });
  });

  it("R9.1 drawing the last card recycles the pile at once", () => {
    const last = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C", "3S"],
      top: "6H",
      under: "4D 5D",
      drawPile: "8C",
      restTo: 1,
    });
    const { state, events } = applyOk(last, { type: "Draw", seat: 0 }, keepOrder);
    expect(state.hands[0]).toEqual(cards("2C 8C"));
    expect(state.drawPile).toEqual(cards("4D 5D"));
    expect(state.discard).toEqual([card("6H")]);
    expect(events.map((e) => e.type)).toEqual(["CardsDrawn", "PileRecycled"]);
  });

  it("R9.1 a card played while the draw pile is empty recycles the pile at once", () => {
    const empty = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2H 3D", "3S"],
      top: "6H",
      drawPile: "",
      restTo: 1,
    });
    const { state, events } = applyOk(empty, { type: "PlayCard", seat: 0, card: card("2H") });
    expect(state.drawPile).toEqual(cards("6H"));
    expect(state.discard).toEqual([card("2H")]);
    expect(events.at(-1)).toEqual({ type: "PileRecycled", count: 1 });
  });

  it("R9.1 the new draw pile is shuffled with the injected rng", () => {
    const { state } = applyOk(emptyPile(), { type: "Draw", seat: 0 }, keepOrder);
    expect(state.hands[0]).toEqual(cards("2C 5D"));
    expect(state.drawPile).toEqual(cards("AS 4D"));
  });

  it("R9.2 recycled played Aces become spent and only sleep", () => {
    const recycled = applyOk(emptyPile(), { type: "Draw", seat: 0 }, keepOrder).state;
    expect(recycled.playedAces).toContain(2);
    const later = scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: ["AS 2C", "3C", "4C", "5C"],
      top: "KS",
      playedAces: recycled.playedAces,
    });
    const { state, events } = applyOk(later, { type: "PlayCard", seat: 0, card: card("AS") });
    expect(state.pendingAttack).toBeNull();
    expect(events).toContainEqual({ type: "PlayerSlept", seat: 1 });
  });

  it("R9.3 recycling happens mid-penalty: draw 2, recycle, draw the third", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "3C"],
      top: "AS",
      under: "4D 5D",
      drawPile: "6D 7D",
      pendingAttack: 1,
      playedAces: [2],
      restTo: 0,
    });
    const { state, events } = applyOk(attacked, { type: "Draw", seat: 1 }, keepOrder);
    expect(state.hands[1]).toEqual(cards("3C 7D 6D 5D"));
    expect(events.slice(0, 3)).toEqual([
      { type: "CardsDrawn", seat: 1, cards: cards("7D 6D") },
      { type: "PileRecycled", count: 2 },
      { type: "CardsDrawn", seat: 1, cards: [card("5D")] },
    ]);
  });

  it("R9.4 an empty deck waives the rest of the penalty", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "3C"],
      top: "AS",
      drawPile: "6D",
      pendingAttack: 1,
      playedAces: [2],
      restTo: 0,
    });
    const { state, events } = applyOk(attacked, { type: "Draw", seat: 1 }, NO_RANDOMNESS);
    expect(state.hands[1]).toEqual(cards("3C 6D"));
    expect(state.pendingAttack).toBeNull();
    expect(state.turnSeat).toBe(0);
    expect(events.map((e) => e.type)).toEqual(["CardsDrawn", "AttackResolved", "TurnChanged"]);
  });

  it("R9.4 with nothing at all to draw, the turn's draw takes nothing and the player may pass", () => {
    const bare = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C", ""],
      top: "6H",
      drawPile: "",
      restTo: 1,
    });
    const drawn = applyOk(bare, { type: "Draw", seat: 0 }, NO_RANDOMNESS);
    expect(drawn.events).toEqual([]);
    expect(applyOk(drawn.state, { type: "Pass", seat: 0 }).state.turnSeat).toBe(1);
  });
});

describe("worked examples: recycling", () => {
  it("EX5 A♠ and A♥ were played, then recycled: both are spent; a played A♠ puts the next player to sleep", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C", ""],
      top: "6H",
      under: "AS AH",
      drawPile: "",
      playedAces: [2, 3],
      restTo: 1,
    });
    const recycled = applyOk(start, { type: "Draw", seat: 0 }, keepOrder).state;
    expect(sorted(recycled.playedAces)).toEqual([2, 3]);
    const later = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AS 2C", "3C"],
      top: "KS",
      playedAces: recycled.playedAces,
    });
    const sleeper = applyOk(later, { type: "PlayCard", seat: 0, card: card("AS") });
    expect(sleeper.state.pendingAttack).toBeNull();
    expect(sleeper.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(sleeper.events.map((e) => e.type)).not.toContain("CardsDrawn");
  });

  it("EX20 A must draw 3 with one card in the draw pile and four under the top: draw 1, recycle 4, draw 2", () => {
    const attacked = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "3C"],
      top: "AS",
      under: "4D 5D 8D 10D",
      drawPile: "6D",
      pendingAttack: 1,
      playedAces: [2],
      restTo: 0,
    });
    const { state, events } = applyOk(attacked, { type: "Draw", seat: 1 }, keepOrder);
    expect(events.slice(0, 3)).toEqual([
      { type: "CardsDrawn", seat: 1, cards: [card("6D")] },
      { type: "PileRecycled", count: 4 },
      { type: "CardsDrawn", seat: 1, cards: cards("10D 8D") },
    ]);
    expect(state.drawPile).toEqual(cards("4D 5D"));
    expect(state.discard).toEqual([card("AS")]);
  });

  it("R9.4 nothing to draw: the player may pass without drawing", () => {
    const start = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["2C", "4S"],
      top: "5H",
      drawPile: "",
      restTo: 1,
    });
    const passed = applyOk(start, { type: "Pass", seat: 0 });
    expect(passed.state.turnSeat).toBe(1);
  });
});
