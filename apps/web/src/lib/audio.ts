/** The app's one Web Audio context: game sounds (and later voice levels) share it. */
let context: AudioContext | null = null;

interface AudioSessionNavigator {
  /** Safari 16.4+: how the page's audio mixes with the phone's (voice-and-platform). */
  audioSession?: { type: string };
}

/**
 * Must run synchronously inside a tap: browsers allow audio only after a user gesture,
 * and iPhone sets its audio session for the page here. Creates the context on first use
 * and resumes it (a suspended or interrupted context comes back too).
 */
export function unlockAudio(win: Window & typeof globalThis = window): void {
  const session = (win.navigator as Navigator & AudioSessionNavigator).audioSession;
  if (session !== undefined) session.type = "play-and-record";
  if (typeof win.AudioContext !== "function") return;
  const unlocked = context ?? new win.AudioContext();
  context = unlocked;
  // The promise settles later; the call itself is what counts as inside the gesture.
  unlocked.resume().catch(() => undefined);
}

/** The shared context, once a tap has unlocked it. */
export function audioContext(): AudioContext | null {
  return context;
}
