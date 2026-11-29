import { PROTOCOL_VERSION, type TableServerMessage } from "@tornika/protocol";
import { describe, expect, it } from "vitest";
import { INITIAL_TABLE, reduceTable, type TableData } from "./store";

type Projection = Extract<TableServerMessage, { type: "snapshot" }>["view"];

const view = (version: number, hand: number[]): Projection => ({
  mode: "1v1",
  viewer: 0,
  dealerSeat: 1,
  turnSeat: 0,
  hand,
  handCounts: [hand.length, 5],
  drawPileCount: 41,
  topCard: 12,
  requiredSuit: 0,
  requiredRank: 12,
  declaredBy: null,
  openPlay: false,
  pendingAttack: null,
  lastCardCalled: [false, false],
  pendingEmptyHandTurn: null,
  drewThisTurn: false,
  winner: null,
  version,
});

const lobby: Extract<TableServerMessage, { type: "lobby" }> = {
  type: "lobby",
  seats: [
    {
      userId: null,
      name: "Seira",
      avatar: "seira",
      guest: true,
      bot: false,
      ready: false,
      connected: true,
      frame: "frame-copper",
      cardBack: "back-classic",
    },
    null,
  ],
  spectators: 2,
  host: 0,
  settings: { mode: "1v1", stake: "friendly", spectatorChat: true },
};

const start: TableData = { ...INITIAL_TABLE, code: "K7TQ2M" };

describe("reduceTable", () => {
  it("welcome sets the role and seat; a seat token is kept until a new one arrives", () => {
    const seated = reduceTable(start, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: "player",
      seat: 1,
      seatToken: "f".repeat(32),
    });
    expect(seated).toMatchObject({ role: "player", seat: 1, seatToken: "f".repeat(32) });

    const again = reduceTable(seated, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: "player",
      seat: 1,
    });
    expect(again.seatToken).toBe("f".repeat(32));
  });

  it("leaving the seat drops the seat token", () => {
    const seated: TableData = { ...start, role: "player", seat: 1, seatToken: "f".repeat(32) };
    const visitor = reduceTable(seated, {
      type: "welcome",
      protocol: PROTOCOL_VERSION,
      role: "visitor",
      seat: null,
    });
    expect(visitor).toMatchObject({ role: "visitor", seat: null, seatToken: null });
  });

  it("a snapshot replaces the view and version wholesale", () => {
    const first = reduceTable(start, {
      type: "snapshot",
      version: 4,
      view: view(4, [1, 2, 3]),
      pot: 0,
    });
    const second = reduceTable(first, { type: "snapshot", version: 5, view: view(5, [9]), pot: 0 });
    expect(second.view?.hand).toEqual([9]);
    expect(second.version).toBe(5);
  });

  it("keeps the latest events for animation and their version", () => {
    const next = reduceTable(start, {
      type: "events",
      version: 6,
      events: [{ type: "TurnChanged", seat: 1 }],
    });
    expect(next.events).toEqual([{ type: "TurnChanged", seat: 1 }]);
    expect(next.version).toBe(6);
  });

  it("stores the lobby as sent", () => {
    expect(reduceTable(start, lobby).lobby).toEqual(lobby);
  });

  it("TABLE_NOT_FOUND marks the table gone; other errors are kept for the screen", () => {
    expect(reduceTable(start, { type: "error", code: "TABLE_NOT_FOUND" }).gone).toBe(true);
    const full = reduceTable(start, { type: "error", code: "TABLE_FULL", actionId: "abcdefgh" });
    expect(full.gone).toBe(false);
    expect(full.error).toEqual({ code: "TABLE_FULL", actionId: "abcdefgh" });
  });

  it("an older snapshot never overwrites a newer one", () => {
    const newer = reduceTable(start, { type: "snapshot", version: 9, view: view(9, [1]), pot: 0 });
    const older = reduceTable(newer, {
      type: "snapshot",
      version: 8,
      view: view(8, [1, 2]),
      pot: 0,
    });
    expect(older.version).toBe(9);
    expect(older.view?.hand).toEqual([1]);
  });

  it("a snapshot settles an optimistic play; a refusal of that action springs it back", () => {
    const moved: TableData = { ...start, optimistic: { card: 7, actionId: "abcdefgh" } };
    expect(
      reduceTable(moved, { type: "snapshot", version: 4, view: view(4, [1]), pot: 0 }).optimistic,
    ).toBeNull();
    expect(
      reduceTable(moved, { type: "error", code: "STALE", actionId: "abcdefgh" }).optimistic,
    ).toBeNull();
    expect(
      reduceTable(moved, { type: "error", code: "STALE", actionId: "zzzzzzzz" }).optimistic,
    ).toEqual({ card: 7, actionId: "abcdefgh" });
  });

  it("keeps the last three discards from played and misplayed cards", () => {
    const seeded = reduceTable(start, { type: "snapshot", version: 1, view: view(1, [1]), pot: 0 });
    expect(seeded.discard).toEqual([12]);
    const next = reduceTable(seeded, {
      type: "events",
      version: 3,
      events: [
        { type: "CardPlayed", seat: 0, card: 20 },
        { type: "MisplayPenalized", seat: 1, card: 30, penalty: 1 },
        { type: "CardPlayed", seat: 0, card: 40 },
      ],
    });
    expect(next.discard).toEqual([20, 30, 40]);
  });
});
