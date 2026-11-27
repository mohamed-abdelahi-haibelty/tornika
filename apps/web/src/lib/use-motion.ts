import { useSyncExternalStore } from "react";
import { useSettings } from "./settings";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(QUERY);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

const systemReduces = () => window.matchMedia(QUERY).matches;

/**
 * The table's motion mode, for its `data-motion` attribute: `reduced` (fades and
 * captions) when the player asked for it, or follows a system that does; `full` when the
 * player overrode the system; `auto` otherwise.
 */
export function useMotion(): "reduced" | "full" | "auto" {
  const setting = useSettings((state) => state.motion);
  const system = useSyncExternalStore(subscribe, systemReduces, () => false);
  if (setting === "reduced" || (setting === "system" && system)) return "reduced";
  return setting === "full" ? "full" : "auto";
}
