import { describe, expect, expectTypeOf, it } from "vitest";
import { chooseBotAction, createBotMemory, rememberEvents, type BotView } from "./bot";
import { createSeededRng } from "./rng";
import { project, projectEvent, type Projection } from "./project";
import { applyOk, card, scenario, type ScenarioSpec } from "./scenario";
import type { Seat } from "./seats";

const rng = createSeededRng(1);

/** The view a bot at `seat` gets for a described position, remembering every played Ace. */
function viewOf(spec: ScenarioSpec, seat: Seat = spec.turnSeat): BotView {
  const state = scenario(spec);
  return { projection: project(state, seat), memory: { seenAces: [...state.playedAces] } };
}

describe("bot", () => {
  it("calls Last card before playing its final card", () => {
    const spec: ScenarioSpec = { mode: "1v1", turnSeat: 0, hands: ["5H", "3S 4S"], top: "6H" };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({ type: "CallLastCard", seat: 0 });
    const called = viewOf({ ...spec, lastCardCalled: [0] });
    expect(chooseBotAction(called, rng)).toEqual({ type: "PlayCard", seat: 0, card: card("5H") });
  });

  it("counters an attack when it holds a live Ace", () => {
    const spec: ScenarioSpec = {
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AH 5S KH"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2],
    };
    expect(chooseBotAction(viewOf(spec), rng)).toMatchObject({
      type: "PlayCard",
      card: card("AH"),
    });
  });

  it("takes the penalty when its only Ace was seen played, so it is spent", () => {
    const spec: ScenarioSpec = {
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AH 5S"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2, 3],
    };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({ type: "Draw", seat: 1 });
  });

  it("R7.2 in 1v1 chains a sleep card, which brings the turn back", () => {
    const spec: ScenarioSpec = { mode: "1v1", turnSeat: 0, hands: ["7H 5H 2D", "3S"], top: "6H" };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({
      type: "PlayCard",
      seat: 0,
      card: card("7H"),
    });
  });

  it("R15.1 chains its own pair before anything else", () => {
    const spec: ScenarioSpec = {
      mode: "2v2",
      turnSeat: 0,
      hands: ["9C 5H 9H", "3S", "4S", "5S"],
      top: "9D",
    };
    const choice = chooseBotAction(viewOf(spec), rng);
    expect(choice).toMatchObject({ type: "PlayCard", seat: 0 });
    expect([card("9C"), card("9H")]).toContain(choice?.type === "PlayCard" ? choice.card : -1);
  });

  it("R15.2 uses a free card to switch to the suit it holds most of", () => {
    const spec: ScenarioSpec = {
      mode: "2v2",
      turnSeat: 0,
      hands: ["KC 2S 3S 4S", "3D", "4D", "5D"],
      top: "7H",
      openPlay: true,
    };
    const choice = chooseBotAction(viewOf(spec), rng);
    expect(choice?.type === "PlayCard" ? choice.card : -1).not.toBe(card("KC"));
    expect([card("2S"), card("3S"), card("4S")]).toContain(
      choice?.type === "PlayCard" ? choice.card : -1,
    );
  });

  it("prefers a plain legal card over a special one", () => {
    const spec: ScenarioSpec = {
      mode: "2v2",
      turnSeat: 0,
      hands: ["7H JC 5H 2D", "3S", "4S", "5S"],
      top: "6H",
    };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({
      type: "PlayCard",
      seat: 0,
      card: card("5H"),
    });
  });

  it("plays a special card when it is the only legal one, declaring the suit it holds most of", () => {
    const spec: ScenarioSpec = {
      mode: "1v1",
      turnSeat: 0,
      hands: ["JC 2D 3D 4S", "3S"],
      top: "6H",
    };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({
      type: "PlayCard",
      seat: 0,
      card: card("JC"),
      declareSuit: 0,
    });
  });

  it("draws when it has no legal card, then passes", () => {
    const spec: ScenarioSpec = { mode: "1v1", turnSeat: 0, hands: ["2D 3D", "3S"], top: "6H" };
    expect(chooseBotAction(viewOf(spec), rng)).toEqual({ type: "Draw", seat: 0 });
    const drawn = viewOf({ ...spec, drewThisTurn: true });
    expect(chooseBotAction(drawn, rng)).toEqual({ type: "Pass", seat: 0 });
  });

  it("does nothing off turn, as a spectator or once the match is won", () => {
    const spec: ScenarioSpec = { mode: "1v1", turnSeat: 0, hands: ["2D 3D", "3S 4S"], top: "6H" };
    expect(chooseBotAction(viewOf(spec, 1), rng)).toBeNull();
    const state = scenario(spec);
    const spectator = { projection: project(state, "spectator"), memory: { seenAces: [] } };
    expect(chooseBotAction(spectator, rng)).toBeNull();
    const won = {
      projection: { ...project(state, 0), winner: 0 as const },
      memory: { seenAces: [] },
    };
    expect(chooseBotAction(won, rng)).toBeNull();
  });

  it("remembers every Ace it sees hit the table, the opening card included", () => {
    const opening = scenario({
      mode: "1v1",
      turnSeat: 0,
      hands: ["AH 2C", "3S"],
      top: "AD",
      pendingAttack: 0,
      playedAces: [0],
    });
    const memory = createBotMemory(project(opening, 1));
    expect(memory.seenAces).toEqual([0]);
    const { events } = applyOk(opening, { type: "PlayCard", seat: 0, card: card("AH") });
    const after = rememberEvents(
      memory,
      events.map((e) => projectEvent(e, 1)),
    );
    expect(after.seenAces).toEqual([0, 3]);
    const misplay = rememberEvents(after, [
      { type: "MisplayPenalized", seat: 0, card: card("AC"), penalty: 1 },
    ]);
    expect(misplay.seenAces).toEqual([0, 3, 1]);
    expect(
      createBotMemory(
        project(scenario({ mode: "1v1", turnSeat: 0, hands: ["2C", "3S"], top: "6H" }), 0),
      ).seenAces,
    ).toEqual([]);
  });

  it("Invariant 18 the bot decides from its seat's projection only", () => {
    expectTypeOf<BotView["projection"]>().toEqualTypeOf<Projection>();
    const spec: ScenarioSpec = {
      mode: "2v2",
      turnSeat: 2,
      hands: ["2C", "3C", "5H 9D", "4C"],
      top: "6H",
    };
    const view = viewOf(spec);
    const plain = JSON.parse(JSON.stringify(view)) as BotView;
    expect(plain.projection).not.toHaveProperty("hands");
    expect(plain.projection).not.toHaveProperty("drawPile");
    expect(plain.projection).not.toHaveProperty("playedAces");
    expect(chooseBotAction(plain, rng)).toEqual({ type: "PlayCard", seat: 2, card: card("5H") });
  });
});
