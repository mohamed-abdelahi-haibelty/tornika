import { unlockAudio } from "@/lib/audio";
import { requestWakeLock } from "@/lib/wake-lock";

/**
 * Everything the "Sit at the table" tap must do inside the gesture itself: audio unlock
 * with the iPhone audio session, and the screen wake lock. Nothing here may await before
 * these calls, or the browser no longer treats them as part of the tap. The microphone
 * joins this list with voice.
 */
export function unlockTableMedia(win: Window & typeof globalThis = window): void {
  unlockAudio(win);
  requestWakeLock(win);
}
