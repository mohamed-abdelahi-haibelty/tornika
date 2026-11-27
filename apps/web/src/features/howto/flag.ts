/** Set once the first-launch "New to Tornika?" prompt was answered on this device. */
export const HOWTO_STORAGE_KEY = "tornika.howto.v1";

export function howtoOffered(): boolean {
  try {
    return localStorage.getItem(HOWTO_STORAGE_KEY) !== null;
  } catch {
    return true;
  }
}

export function markHowtoOffered(): void {
  try {
    localStorage.setItem(HOWTO_STORAGE_KEY, "1");
  } catch {
    // Storage blocked: the prompt may show again on the next visit.
  }
}
