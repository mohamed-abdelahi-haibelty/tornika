import { createSeededRng } from "@tornika/engine";
import { LIMITS, TABLE_CODE_ALPHABET, TABLE_CODE_LENGTH } from "@tornika/protocol/config";
import { describe, expect, it } from "vitest";
import {
  checkHostOnly,
  checkReady,
  checkSit,
  checkStand,
  checkStart,
  checkWatch,
  generateTableCode,
  type LobbySeat,
} from "./lobby";

const HOST = "guest_host";

function seated(seat: 0 | 1 | 2 | 3, userId: string, ready = false): LobbySeat {
  return { seat, userId, ready };
}

describe("table codes", () => {
  it("are 6 characters from the table-code alphabet", () => {
    const rng = createSeededRng(7);
    for (let i = 0; i < 500; i++) {
      const code = generateTableCode(rng);
      expect(code).toHaveLength(TABLE_CODE_LENGTH);
      for (const char of code) expect(TABLE_CODE_ALPHABET).toContain(char);
    }
  });

  it("use every symbol of the alphabet", () => {
    const rng = createSeededRng(11);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) for (const char of generateTableCode(rng)) seen.add(char);
    expect(seen.size).toBe(TABLE_CODE_ALPHABET.length);
  });
});

describe("sit (P9, P10)", () => {
  const base = { mode: "1v1" as const, status: "lobby" as const, role: "visitor" as const };

  it("lets a visitor take a free seat", () => {
    expect(checkSit({ ...base, seats: [], seat: 0, userId: "a" })).toBeNull();
  });

  it("refuses a spectator, even on a free seat (S1: no sitting while watching)", () => {
    expect(checkSit({ ...base, role: "spectator", seats: [], seat: 0, userId: "a" })).toBe(
      "FORBIDDEN",
    );
  });

  it("refuses a spectator on a full table before anything else", () => {
    const seats = [seated(0, "x"), seated(1, "y")];
    expect(checkSit({ ...base, role: "spectator", seats, seat: 0, userId: "a" })).toBe("FORBIDDEN");
  });

  it("refuses seat changes once the match runs", () => {
    expect(checkSit({ ...base, status: "running", seats: [], seat: 0, userId: "a" })).toBe(
      "MATCH_RUNNING",
    );
    expect(checkSit({ ...base, status: "results", seats: [], seat: 0, userId: "a" })).toBe(
      "MATCH_RUNNING",
    );
  });

  it("refuses a seat outside the mode", () => {
    expect(checkSit({ ...base, seats: [], seat: 2, userId: "a" })).toBe("VALIDATION");
    expect(checkSit({ ...base, mode: "2v2", seats: [], seat: 3, userId: "a" })).toBeNull();
  });

  it("refuses a second seat for the same user", () => {
    expect(checkSit({ ...base, seats: [seated(0, "a")], seat: 1, userId: "a" })).toBe("CONFLICT");
  });

  it("refuses a taken seat: CONFLICT while another is free, TABLE_FULL when none is", () => {
    expect(checkSit({ ...base, mode: "2v2", seats: [seated(0, "x")], seat: 0, userId: "a" })).toBe(
      "CONFLICT",
    );
    expect(
      checkSit({ ...base, seats: [seated(0, "x"), seated(1, "y")], seat: 1, userId: "a" }),
    ).toBe("TABLE_FULL");
  });
});

describe("stand and ready", () => {
  it("need a seat and a table in the lobby", () => {
    expect(checkStand({ status: "lobby", seated: true })).toBeNull();
    expect(checkStand({ status: "lobby", seated: false })).toBe("CONFLICT");
    expect(checkStand({ status: "running", seated: true })).toBe("MATCH_RUNNING");
    expect(checkReady({ status: "lobby", seated: true })).toBeNull();
    expect(checkReady({ status: "lobby", seated: false })).toBe("CONFLICT");
    expect(checkReady({ status: "results", seated: true })).toBe("MATCH_RUNNING");
  });
});

describe("start (P10, H1)", () => {
  const full1v1 = [seated(0, HOST, true), seated(1, "b", true)];

  it("lets the host start when every seat is filled and ready", () => {
    expect(
      checkStart({ mode: "1v1", status: "lobby", seats: full1v1, userId: HOST, hostUserId: HOST }),
    ).toBeNull();
  });

  it("refuses anyone but the host", () => {
    expect(
      checkStart({ mode: "1v1", status: "lobby", seats: full1v1, userId: "b", hostUserId: HOST }),
    ).toBe("FORBIDDEN");
  });

  it("refuses while a seat is empty", () => {
    expect(
      checkStart({
        mode: "2v2",
        status: "lobby",
        seats: [...full1v1, seated(2, "c", true)],
        userId: HOST,
        hostUserId: HOST,
      }),
    ).toBe("CONFLICT");
  });

  it("refuses while a seated player is not ready", () => {
    expect(
      checkStart({
        mode: "1v1",
        status: "lobby",
        seats: [seated(0, HOST, true), seated(1, "b", false)],
        userId: HOST,
        hostUserId: HOST,
      }),
    ).toBe("CONFLICT");
  });

  it("refuses a second start", () => {
    expect(
      checkStart({
        mode: "1v1",
        status: "running",
        seats: full1v1,
        userId: HOST,
        hostUserId: HOST,
      }),
    ).toBe("MATCH_RUNNING");
  });
});

describe("watch (S1)", () => {
  it("turns a visitor into a spectator while there is room", () => {
    expect(checkWatch({ role: "visitor", spectators: 0 })).toBeNull();
    expect(checkWatch({ role: "visitor", spectators: LIMITS.spectators - 1 })).toBeNull();
  });

  it("refuses the ninth spectator", () => {
    expect(checkWatch({ role: "visitor", spectators: LIMITS.spectators })).toBe("SPECTATORS_FULL");
  });

  it("refuses a seated player and a socket already watching", () => {
    expect(checkWatch({ role: "player", spectators: 0 })).toBe("CONFLICT");
    expect(checkWatch({ role: "spectator", spectators: 1 })).toBe("CONFLICT");
  });
});

describe("host-only settings (H1)", () => {
  it("allow only the host", () => {
    expect(checkHostOnly({ userId: HOST, hostUserId: HOST })).toBeNull();
    expect(checkHostOnly({ userId: "b", hostUserId: HOST })).toBe("FORBIDDEN");
  });
});
