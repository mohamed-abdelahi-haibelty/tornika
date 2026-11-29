import { unlockAudio } from "@/lib/audio";
import { predecodeCards } from "./deck";
import { requestWakeLock } from "@/lib/wake-lock";

/**
 * Everything the "Sit at the table" tap must do inside the gesture itself: audio unlock
 * with the iPhone audio session, and the screen wake lock. Nothing here may await before
 * these calls, or the browser no longer treats them as part of the tap. The Sit handler
 * starts microphone capture in that same gesture.
 */
export function unlockTableMedia(win: Window & typeof globalThis = window): void {
  unlockAudio(win);
  requestWakeLock(win);
  predecodeCards(win);
}
