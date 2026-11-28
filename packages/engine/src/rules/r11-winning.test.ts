import { describe, expect, it } from "vitest";
import { apply } from "../apply";
import { NO_RANDOMNESS, applyOk, card, scenario } from "../scenario";
import type { GameState } from "../state";
import type { Action } from "../actions";

function run(state: GameState, actions: Action[]): GameState {
  return actions.reduce((current, action) => applyOk(current, action).state, state);
}

/** 1v1, S0 holds one announced card on the 6 of Cœur. */
function lastCard(play: string, extra: Partial<Parameters<typeof scenario>[0]> = {}) {
  return scenario({
    mode: "1v1",
    turnSeat: 0,
    hands: [play, "3S 4S"],
    top: "6H",
    lastCardCalled: [0],
    drawPile: "QS QD KH",
    ...extra,
  });
}

/** 2v2, S0 holds one announced 7 of Cœur; S2 is S0's partner. */
function partnerTurn() {
  const start = scenario({
    mode: "2v2",
    turnSeat: 0,
    hands: ["7H", "3S 4S", "QH 2C", "5H 8S"],
    top: "6H",
    lastCardCalled: [0],
    drawPile: "QS KH 2D",
  });
  return applyOk(start, { type: "PlayCard", seat: 0, card: card("7H") }).state;
}

describe("R11 winning", () => {
  it("R11.1 an announced last card that is not a sleep card wins", () => {
    const { state, events } = applyOk(lastCard("5H"), {
      type: "PlayCard",
      seat: 0,
      card: card("5H"),
    });
    expect(state.winner).toBe(0);
    expect(events).toEqual([
      { type: "CardPlayed", seat: 0, card: card("5H") },
      { type: "MatchWon", team: 0, seat: 0 },
    ]);
  });

  it("R11.1 in 2v2 the player's team wins", () => {
    const start = scenario({
      mode: "2v2",
      turnSeat: 3,
      hands: ["2C", "3C", "4C", "5H"],
      top: "6H",
      lastCardCalled: [3],
    });
    const { state, events } = applyOk(start, { type: "PlayCard", seat: 3, card: card("5H") });
    expect(state.winner).toBe(1);
    expect(events.at(-1)).toEqual({ type: "MatchWon", team: 1, seat: 3 });
  });

  it("R11.1 a last suit-change play wins at once", () => {
    const { state } = applyOk(lastCard("6C"), {
      type: "PlayCard",
      seat: 0,
      card: card("6C"),
      declareSuit: 0,
    });
    expect(state.winner).toBe(0);
  });

  it("R11.1 a winning live Ace's attack is not resolved, a counter included", () => {
    const { state, events } = applyOk(lastCard("AH"), {
      type: "PlayCard",
      seat: 0,
      card: card("AH"),
    });
    expect(state.winner).toBe(0);
    expect(state.pendingAttack).toBeNull();
    expect(events.map((e) => e.type)).not.toContain("AttackStarted");
    const counter = scenario({
      mode: "1v1",
      turnSeat: 1,
      hands: ["2C", "AH"],
      top: "AS",
      pendingAttack: 1,
      playedAces: [2],
      lastCardCalled: [1],
    });
    const won = applyOk(counter, { type: "PlayCard", seat: 1, card: card("AH") }).state;
    expect([won.winner, won.pendingAttack]).toEqual([1, null]);
  });

  it("R11.2 in 1v1 a sleep last card means an empty-hand turn: draw one and continue", () => {
    const { state } = applyOk(lastCard("9H"), { type: "PlayCard", seat: 0, card: card("9H") });
    expect([state.winner, state.turnSeat, state.pendingEmptyHandTurn]).toEqual([null, 0, 0]);
    expect(state.hands[0]).toEqual([]);
    const drawn = applyOk(state, { type: "Draw", seat: 0 }).state;
    expect(drawn.hands[0]).toEqual([card("KH")]);
    expect(drawn.pendingEmptyHandTurn).toBeNull();
  });

  it("R10.6 R11.2 the drawn card wins only once announced", () => {
    const empty = applyOk(lastCard("9H"), { type: "PlayCard", seat: 0, card: card("9H") }).state;
    const drawn = applyOk(empty, { type: "Draw", seat: 0 }).state;
    const unannounced = applyOk(drawn, { type: "PlayCard", seat: 0, card: card("KH") });
    expect(unannounced.events[0]?.type).toBe("MisplayPenalized");
    expect(unannounced.state.winner).toBeNull();
    const won = run(drawn, [
      { type: "CallLastCard", seat: 0 },
      { type: "PlayCard", seat: 0, card: card("KH") },
    ]);
    expect(won.winner).toBe(0);
  });

  it("R11.3 in 2v2 a sleep last card hands the next play to the partner", () => {
    const state = partnerTurn();
    expect([state.turnSeat, state.pendingEmptyHandTurn, state.partnerMayWin]).toEqual([2, 0, true]);
  });

  it("R11.3 a partner who draws then plays legally wins for the team", () => {
    const won = run(partnerTurn(), [
      { type: "Draw", seat: 2 },
      { type: "PlayCard", seat: 2, card: card("2D"), declareSuit: 0 },
    ]);
    expect(won.winner).toBeNull();
    const legal = run(partnerTurn(), [
      { type: "Draw", seat: 2 },
      { type: "PlayCard", seat: 2, card: card("QH") },
    ]);
    expect(legal.winner).toBe(0);
  });

  it("R11.3 the partner may win only on the turn right after the sleep last card", () => {
    const later = run(partnerTurn(), [
      { type: "Draw", seat: 2 },
      { type: "Pass", seat: 2 },
      { type: "PlayCard", seat: 3, card: card("8S") },
    ]);
    expect(later.partnerMayWin).toBe(false);
  });

  it("R11.4 if the partner cannot play, the opponent plays; the empty-handed player then draws and wins", () => {
    const afterPartner = run(partnerTurn(), [
      { type: "Draw", seat: 2 },
      { type: "Pass", seat: 2 },
    ]);
    expect([afterPartner.turnSeat, afterPartner.partnerMayWin]).toEqual([3, false]);
    const won = run(afterPartner, [
      { type: "PlayCard", seat: 3, card: card("5H") },
      { type: "Draw", seat: 0 },
      { type: "CallLastCard", seat: 0 },
      { type: "PlayCard", seat: 0, card: card("KH") },
    ]);
    expect(won.winner).toBe(0);
  });

  it("R11.4 a misplay by the partner also passes the turn to the opponent without a win", () => {
    const { state } = applyOk(partnerTurn(), { type: "PlayCard", seat: 2, card: card("2C") });
    expect([state.winner, state.turnSeat, state.partnerMayWin]).toEqual([null, 3, false]);
  });

  it("R8.2 a spent Ace cannot be a winning last card", () => {
    const { state, events } = applyOk(lastCard("AH", { playedAces: [3] }), {
      type: "PlayCard",
      seat: 0,
      card: card("AH"),
    });
    expect(state.winner).toBeNull();
    expect(events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(state.pendingEmptyHandTurn).toBe(0);
  });

  it("no action is accepted after MatchWon", () => {
    const won = applyOk(lastCard("5H"), { type: "PlayCard", seat: 0, card: card("5H") }).state;
    const after: Action[] = [
      { type: "Draw", seat: 0 },
      { type: "Draw", seat: 1 },
      { type: "PlayCard", seat: 1, card: card("3S") },
      { type: "CallLastCard", seat: 1 },
    ];
    for (const action of after) {
      expect(apply(won, action, NO_RANDOMNESS)).toEqual({ error: "NOT_YOUR_TURN" });
    }
  });
});

describe("worked examples: winning", () => {
  it("EX7 an announced last Valet wins immediately", () => {
    const { state } = applyOk(lastCard("JC"), {
      type: "PlayCard",
      seat: 0,
      card: card("JC"),
      declareSuit: 2,
    });
    expect(state.winner).toBe(0);
  });

  it("EX8 an announced last live Ace wins immediately; the attack is not resolved", () => {
    const { state } = applyOk(lastCard("AH"), { type: "PlayCard", seat: 0, card: card("AH") });
    expect([state.winner, state.pendingAttack]).toEqual([0, null]);
  });

  it("EX9 1v1 last card a 9: B sleeps, A draws 1 and wins by playing it if legal and not a sleep card", () => {
    const empty = applyOk(lastCard("9H"), { type: "PlayCard", seat: 0, card: card("9H") });
    expect(empty.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    const won = run(empty.state, [
      { type: "Draw", seat: 0 },
      { type: "CallLastCard", seat: 0 },
      { type: "PlayCard", seat: 0, card: card("KH") },
    ]);
    expect(won.winner).toBe(0);
  });

  it("EX10 2v2: S0's last card is a 7: S1 sleeps, S2 plays a legal card, the team wins", () => {
    const state = partnerTurn();
    const won = applyOk(state, { type: "PlayCard", seat: 2, card: card("QH") });
    expect(won.state.winner).toBe(0);
    expect(won.events.at(-1)).toEqual({ type: "MatchWon", team: 0, seat: 2 });
  });

  it("EX11 2v2: S0's last 7, S2 cannot follow: S3 plays; S0 draws 1, plays it and wins", () => {
    const start = scenario({
      mode: "2v2",
      turnSeat: 0,
      hands: ["7H", "3S 4S", "2C 3C", "5H 8S"],
      top: "6H",
      lastCardCalled: [0],
      drawPile: "QS KH 2D",
    });
    const won = run(start, [
      { type: "PlayCard", seat: 0, card: card("7H") },
      { type: "Draw", seat: 2 },
      { type: "Pass", seat: 2 },
      { type: "PlayCard", seat: 3, card: card("5H") },
      { type: "Draw", seat: 0 },
      { type: "CallLastCard", seat: 0 },
      { type: "PlayCard", seat: 0, card: card("KH") },
    ]);
    expect(won.winner).toBe(0);
  });

  it("EX17 1v1 last card a spent Ace: acts like a 9; B sleeps, A draws 1 and continues", () => {
    const empty = applyOk(lastCard("AH", { playedAces: [3] }), {
      type: "PlayCard",
      seat: 0,
      card: card("AH"),
    });
    expect(empty.events).toContainEqual({ type: "PlayerSlept", seat: 1 });
    expect(empty.state.turnSeat).toBe(0);
    const drawn = applyOk(empty.state, { type: "Draw", seat: 0 }).state;
    expect([drawn.hands[0]?.length, drawn.winner]).toEqual([1, null]);
  });
});
