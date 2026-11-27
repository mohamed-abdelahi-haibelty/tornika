import { NAMES } from "@tornika/protocol/config";
import { z } from "zod";
import { type CharacterKey, characterName, isCharacterKey } from "./characters";

/** Where this device keeps how its guest appears at tables, and its random device ID. */
export const GUEST_STORAGE_KEY = "guest.identity";

const guestSchema = z.object({
  /** Random 128-bit device ID, sent as a cookie for the sign-up limits (hashed server-side). */
  token: z.string().regex(/^[0-9a-f]{32}$/),
  name: z.string().min(NAMES.guest.min).max(NAMES.guest.max),
  character: z.custom<CharacterKey>(isCharacterKey),
  /** The player typed their name (asked once per device); otherwise it is the character's. */
  named: z.boolean(),
});
export type Guest = z.infer<typeof guestSchema>;

export function readGuest(): Guest | null {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = guestSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    // Blocked storage or a damaged value: behave as a new device.
    return null;
  }
}

function store(guest: Guest): Guest {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(guest));
    current = null;
  } catch {
    // Storage blocked: the identity lasts this visit.
    current = guest;
  }
  return guest;
}

/** The identity of this visit, when storage is blocked. */
let current: Guest | null = null;

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The guest of this device, or of this visit when storage is blocked. */
export function currentGuest(): Guest | null {
  return readGuest() ?? current;
}

/** Stores the chosen character; a new device gets its random token here. */
export function chooseCharacter(character: CharacterKey): Guest {
  const existing = currentGuest();
  return store({
    token: existing?.token ?? randomToken(),
    character,
    named: existing?.named ?? false,
    name: existing?.named === true ? existing.name : characterName(character),
  });
}

/** Keeps the name typed by a guest who joined by link, with the character picked beside it. */
export function confirmGuestName(name: string, character: CharacterKey): Guest {
  const existing = currentGuest();
  return store({
    token: existing?.token ?? randomToken(),
    character,
    named: true,
    name: name.trim(),
  });
}

/** Whether `name` is acceptable as a guest name (Interpretation 2). */
export function isValidGuestName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= NAMES.guest.min && trimmed.length <= NAMES.guest.max;
}

/** The `guest` part of the table's `hello`: how the guest appears (who they are is the session). */
export function guestIdentity(guest: Guest): { name: string; avatar: string } {
  return { name: guest.name, avatar: guest.character };
}
