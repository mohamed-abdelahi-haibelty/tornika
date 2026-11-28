import { expect, it } from "vitest";
import { matchPlayers, type Opponents } from "./pairing";

function enemies(friends: string[][]): Opponents {
  return (a, b) => friends.some((pair) => pair.includes(a) && pair.includes(b));
}

it("uses the oldest compatible 1v1 players and preserves FIFO for strangers", () => {
  expect(matchPlayers(["a", "b", "c", "d"], "1v1", enemies([]))).toEqual(["a", "b"]);
  expect(matchPlayers(["a", "b", "c", "d"], "1v1", enemies([["a", "b"]]))).toEqual(["a", "c"]);
  expect(matchPlayers(["a", "b"], "1v1", enemies([["a", "b"]]))).toBeNull();
});

it("puts friends opposite as partners in 2v2 and keeps the oldest compatible group", () => {
  const parties = enemies([
    ["a", "b"],
    ["c", "d"],
  ]);
  expect(matchPlayers(["a", "b", "c", "d", "e"], "2v2", parties)).toEqual(["a", "c", "b", "d"]);
  expect(
    matchPlayers(
      ["a", "b", "c", "d"],
      "2v2",
      enemies([
        ["a", "d"],
        ["b", "c"],
      ]),
    ),
  ).toEqual(["a", "b", "d", "c"]);
  expect(matchPlayers(["a", "b", "c", "d"], "2v2", enemies([["a", "c"]]))).toEqual([
    "a",
    "b",
    "c",
    "d",
  ]);
});

it("skips an incompatible group without skipping older usable players", () => {
  const friendships = enemies([
    ["a", "b"],
    ["a", "c"],
  ]);
  expect(matchPlayers(["a", "b", "c", "d"], "2v2", friendships)).toBeNull();
  expect(matchPlayers(["a", "b", "c", "d", "e"], "2v2", friendships)).toEqual(["a", "d", "b", "e"]);
  expect(matchPlayers(["a", "b", "c"], "2v2", enemies([]))).toBeNull();
});
