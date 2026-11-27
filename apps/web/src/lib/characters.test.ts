import { AVATARS } from "@tornika/protocol/config";
import { describe, expect, it } from "vitest";
import { CHARACTERS } from "./characters";

describe("characters", () => {
  it("are exactly the avatars the server accepts, in the same order", () => {
    expect(CHARACTERS.map((character) => character.key)).toEqual([...AVATARS]);
  });
});
