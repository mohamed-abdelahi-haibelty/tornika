import { useSyncExternalStore } from "react";

const standaloneMode = "(display-mode: standalone)";

export function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

export function isStandalone(): boolean {
  return (
    matchMedia(standaloneMode).matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}

function subscribe(notify: () => void): () => void {
  const mode = matchMedia(standaloneMode);
  mode.addEventListener("change", notify);
  return () => {
    mode.removeEventListener("change", notify);
  };
}

export function useIosInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isIos() && !isStandalone(),
    () => false,
  );
}
