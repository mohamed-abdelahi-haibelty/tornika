import { chooseCharacter, currentGuest } from "@/lib/guest";
import { useNavigator } from "../navigator";

/**
 * Opens the sign-in sheet from a screen shown before any character was picked. Signing
 * in starts from this device's guest (its device ID and session), so a new device gets
 * the default one first; a signed-in account shows its own appearance at tables.
 */
export function openSignIn(): void {
  if (currentGuest() === null) chooseCharacter("yuki");
  useNavigator.getState().openSheet({ name: "signIn" });
}
