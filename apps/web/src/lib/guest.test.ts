import { beforeEach, describe, expect, it } from "vitest";
import {
  chooseCharacter,
  confirmGuestName,
  GUEST_STORAGE_KEY,
  guestIdentity,
  readGuest,
} from "./guest";

beforeEach(() => {
  localStorage.clear();
});

describe("guest identity on this device", () => {
  it("has no profile before a character is chosen", () => {
    expect(readGuest()).toBeNull();
  });

  it("choosing a character creates a random token and uses the character's name", () => {
    const guest = chooseCharacter("seira");
    expect(guest.token).toMatch(/^[0-9a-f]{32}$/);
    expect(guest).toMatchObject({ character: "seira", name: "Seira", named: false });
    expect(readGuest()).toEqual(guest);
  });

  it("changing character keeps the token, and the default name follows the character", () => {
    const first = chooseCharacter("seira");
    const second = chooseCharacter("mika");
    expect(second.token).toBe(first.token);
    expect(second.name).toBe("Mika");
  });

  it("a confirmed name is kept: it is asked only once per device", () => {
    chooseCharacter("seira");
    const named = confirmGuestName("  Mariem ", "riku");
    expect(named).toMatchObject({ name: "Mariem", character: "riku", named: true });
    expect(chooseCharacter("kai").name).toBe("Mariem");
  });

  it("builds the hello identity the table expects", () => {
    const guest = chooseCharacter("yuki");
    expect(guestIdentity(guest)).toEqual({ token: guest.token, name: "Yuki", avatar: "yuki" });
  });

  it("ignores a damaged stored value instead of failing", () => {
    localStorage.setItem(GUEST_STORAGE_KEY, '{"token":"nope"}');
    expect(readGuest()).toBeNull();
  });
});
