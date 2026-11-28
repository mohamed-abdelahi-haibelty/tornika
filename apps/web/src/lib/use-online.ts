import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function isOfflineShell(): boolean {
  return document.documentElement.dataset["offlineShell"] === "true";
}

/** Whether the phone reports a network connection; updates live. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine && !isOfflineShell(),
    () => true,
  );
}
