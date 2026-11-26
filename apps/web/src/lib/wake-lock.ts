/** The screen wake lock held while a table is on screen (voice-and-platform: keep screen on). */
let sentinel: WakeLockSentinel | null = null;
let wanted = false;
let listening = false;

function request(win: Window): void {
  if (!("wakeLock" in win.navigator)) return;
  win.navigator.wakeLock
    .request("screen")
    .then((lock) => {
      sentinel = lock;
    })
    .catch(() => {
      // Refused (battery saver, not visible): the game works without it.
    });
}

/**
 * Asks for the screen to stay on; call it inside a tap. The browser drops the lock when
 * the page is hidden, so it is asked again each time the page becomes visible.
 */
export function requestWakeLock(win: Window = window): void {
  wanted = true;
  request(win);
  if (listening) return;
  listening = true;
  win.document.addEventListener("visibilitychange", () => {
    if (wanted && win.document.visibilityState === "visible") request(win);
  });
}

/** Lets the screen sleep again (the player left the table). */
export function releaseWakeLock(): void {
  wanted = false;
  sentinel?.release().catch(() => undefined);
  sentinel = null;
}
