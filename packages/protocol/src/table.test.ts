import { describe, expect, expectTypeOf, it } from "vitest";
import { checkSamples, type Sample } from "./testing/check-samples";
import { createSeededRng, newMatch, project, type Projection } from "@tornika/engine";
import {
  projectionSchema,
  tableClientMessageSchema,
  tableServerMessageSchema,
  type TableServerMessage,
} from "./table";

const ACTION_ID = "a1b2c3d4e5";
const EXCHANGE = "00000000-0000-4000-8000-000000000000";
const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n";
const view = project(newMatch({ mode: "2v2", dealerSeat: 0, rng: createSeededRng(3) }), 1);

const clientSamples: Record<string, Sample> = {
  hello: {
    message: {
      type: "hello",
      protocol: "3.0.0",
      guest: { name: "Mona", avatar: "yuki-1" },
      seatToken: "0".repeat(32),
      lastVersion: 3,
      voiceResume: EXCHANGE,
    },
    optional: ["guest", "seatToken", "lastVersion", "voiceResume"],
  },
  sit: { message: { type: "sit", actionId: ACTION_ID, seat: 2 } },
  stand: { message: { type: "stand", actionId: ACTION_ID } },
  ready: { message: { type: "ready", actionId: ACTION_ID, value: true } },
  start: { message: { type: "start", actionId: ACTION_ID } },
  watch: { message: { type: "watch", actionId: ACTION_ID } },
  close: { message: { type: "close", actionId: ACTION_ID } },
  spectatorChat: { message: { type: "spectatorChat", actionId: ACTION_ID, value: true } },
  action: {
    message: {
      type: "action",
      actionId: ACTION_ID,
      baseVersion: 4,
      action: { type: "PlayCard", card: 10, declareSuit: 1 },
    },
  },
  rematch: { message: { type: "rematch", actionId: ACTION_ID } },
  leave: { message: { type: "leave", actionId: ACTION_ID } },
  "chat.send": {
    message: { type: "chat.send", actionId: ACTION_ID, channel: "table", text: "مرحبا" },
  },
  "chat.react": { message: { type: "chat.react", actionId: ACTION_ID, reaction: 5 } },
  "chat.sticker": {
    message: { type: "chat.sticker", actionId: ACTION_ID, pack: "starter", sticker: 3 },
  },
  "chat.typing": { message: { type: "chat.typing" } },
  "voice.join": { message: { type: "voice.join" } },
  "voice.leave": { message: { type: "voice.leave" } },
  "voice.restart": { message: { type: "voice.restart" } },
  "voice.published": {
    message: { type: "voice.published", exchange: "00000000-0000-4000-8000-000000000000" },
  },
  "voice.offer": { message: { type: "voice.offer", session: "publish", sdp: SDP } },
  "voice.answer": { message: { type: "voice.answer", session: "receive", sdp: SDP } },
  "voice.subscriptions": { message: { type: "voice.subscriptions", seats: [0, 2] } },
  "voice.muted": { message: { type: "voice.muted", muted: true } },
  "voice.away": { message: { type: "voice.away", away: true } },
  "voice.telemetry": {
    message: {
      type: "voice.telemetry",
      rttMs: 30,
      jitterMs: 150,
      packetsLost: 0,
      concealedSamples: null,
      recoveryMs: 800,
    },
  },
  telemetry: {
    message: { type: "telemetry", report: { kind: "launch", readyMs: 900, returning: true } },
  },
};

const serverSamples: Record<string, Sample> = {
  welcome: {
    message: {
      type: "welcome",
      protocol: "1.0.0",
      role: "player",
      seat: 1,
      seatToken: "f".repeat(32),
    },
    optional: ["seatToken"],
  },
  snapshot: { message: { type: "snapshot", version: 4, view, pot: 0 } },
  events: {
    message: {
      type: "events",
      version: 5,
      events: [
        { type: "CardPlayed", seat: 0, card: 12 },
        { type: "CardsDrawn", seat: 1, count: 3, cards: null },
        { type: "MatchWon", team: 1, seat: 3 },
      ],
    },
  },
  ack: { message: { type: "ack", actionId: ACTION_ID } },
  error: { message: { type: "error", code: "STALE", actionId: ACTION_ID }, optional: ["actionId"] },
  lobby: {
    message: {
      type: "lobby",
      seats: [
        {
          userId: "u1",
          name: "Mariem",
          avatar: "yuki",
          guest: false,
          bot: false,
          ready: true,
          connected: true,
        },
        null,
      ],
      spectators: 2,
      host: 0,
      settings: { mode: "1v1", stake: 500, spectatorChat: false },
    },
  },
  "chat.message": {
    message: {
      type: "chat.message",
      id: "m1",
      channel: "spectators",
      from: { seat: null, name: "Guest 7" },
      text: "hello",
      at: 1_764_000_000_000,
    },
  },
  "chat.reaction": { message: { type: "chat.reaction", seat: 1, reaction: 0 } },
  "chat.sticker": { message: { type: "chat.sticker", seat: 1, pack: "starter", sticker: 0 } },
  "chat.typing": { message: { type: "chat.typing", seat: 3 } },
  "voice.joined": {
    message: { type: "voice.joined", publish: true, receive: true, resume: EXCHANGE },
  },
  "voice.subscriptions": {
    message: { type: "voice.subscriptions", tracks: [{ seat: 1, mid: "0" }] },
  },
  "voice.offer": { message: { type: "voice.offer", session: "receive", sdp: SDP } },
  "voice.answer": { message: { type: "voice.answer", session: "publish", sdp: SDP } },
  "voice.muted": { message: { type: "voice.muted", seat: 2, muted: false } },
  "voice.away": { message: { type: "voice.away", seat: 2, away: false } },
};

checkSamples("table client messages", tableClientMessageSchema, clientSamples);
checkSamples("table server messages", tableServerMessageSchema, serverSamples);

describe("table message details", () => {
  it("every client action type parses, without a seat: the server binds it", () => {
    for (const action of [
      { type: "PlayCard", card: 51 },
      { type: "Draw" },
      { type: "Pass" },
      { type: "CallLastCard" },
    ]) {
      const message = { type: "action", actionId: ACTION_ID, baseVersion: 0, action };
      expect(tableClientMessageSchema.safeParse(message).success).toBe(true);
      const withSeat = { ...message, action: { ...action, seat: 0 } };
      expect(tableClientMessageSchema.safeParse(withSeat).success).toBe(false);
    }
  });

  it("refuses an impossible card, suit or seat, and over-long chat", () => {
    const play = (card: number, declareSuit?: number) => ({
      type: "action",
      actionId: ACTION_ID,
      baseVersion: 0,
      action: { type: "PlayCard", card, ...(declareSuit === undefined ? {} : { declareSuit }) },
    });
    expect(tableClientMessageSchema.safeParse(play(52)).success).toBe(false);
    expect(tableClientMessageSchema.safeParse(play(1.5)).success).toBe(false);
    expect(tableClientMessageSchema.safeParse(play(3, 4)).success).toBe(false);
    expect(
      tableClientMessageSchema.safeParse({ type: "sit", actionId: ACTION_ID, seat: 4 }).success,
    ).toBe(false);
    expect(
      tableClientMessageSchema.safeParse({
        type: "chat.send",
        actionId: ACTION_ID,
        channel: "table",
        text: "x".repeat(201),
      }).success,
    ).toBe(false);
    expect(
      tableClientMessageSchema.safeParse({ type: "sit", actionId: "short", seat: 1 }).success,
    ).toBe(false);
  });

  it("R10.5 v1 has no Caught action for a missed Last card call", () => {
    const caught = {
      type: "action",
      actionId: ACTION_ID,
      baseVersion: 0,
      action: { type: "Caught" },
    };
    expect(tableClientMessageSchema.safeParse(caught).success).toBe(false);
  });

  it("R13.1 there is no private team channel: chat goes to the table or the spectators", () => {
    const chat = (channel: string) => ({
      type: "chat.send",
      actionId: ACTION_ID,
      channel,
      text: "hi",
    });
    expect(tableClientMessageSchema.safeParse(chat("table")).success).toBe(true);
    expect(tableClientMessageSchema.safeParse(chat("team")).success).toBe(false);
  });

  it("a private stake is Friendly or a multiple of 100 from 100 to 1,000,000", () => {
    const lobby = serverSamples["lobby"]?.message ?? {};
    const withStake = (stake: unknown) => ({
      ...lobby,
      settings: { mode: "2v2", stake, spectatorChat: true },
    });
    for (const ok of ["friendly", 100, 1_000_000]) {
      expect(tableServerMessageSchema.safeParse(withStake(ok)).success).toBe(true);
    }
    for (const bad of [50, 150, 1_000_100, "free"]) {
      expect(tableServerMessageSchema.safeParse(withStake(bad)).success).toBe(false);
    }
  });

  it("the engine's projection is assignable to snapshot.view, and a view with a drawPile is refused", () => {
    const message: TableServerMessage = { type: "snapshot", version: view.version, view, pot: 0 };
    expectTypeOf(view).toExtend<Extract<TableServerMessage, { type: "snapshot" }>["view"]>();
    expectTypeOf<Projection>().toExtend<
      Extract<TableServerMessage, { type: "snapshot" }>["view"]
    >();
    expect(tableServerMessageSchema.safeParse(message).success).toBe(true);
    expect(projectionSchema.safeParse({ ...view, drawPile: [1, 2] }).success).toBe(false);
    expect(projectionSchema.safeParse({ ...view, playedAces: [0] }).success).toBe(false);
    expect(projectionSchema.safeParse({ ...view, viewer: "spectator", hand: null }).success).toBe(
      true,
    );
  });
});
