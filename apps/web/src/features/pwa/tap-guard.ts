import type { Telemetry } from "@tornika/protocol";

/** What caught a tap that should have reached the app; `null` when the app got it. */
export function blockedTarget(target: EventTarget | null, doc: Document): "splash" | "page" | null {
  if (!(target instanceof Element)) return null;
  if (target.closest("#splash") !== null) return "splash";
  return target === doc.documentElement || target === doc.body ? "page" : null;
}

/** Takes the faded splash out of layout, so no browser can hit-test it. */
export function removeSplash(doc: Document): void {
  doc.documentElement.dataset["splash"] = "gone";
}

/**
 * Removes a `pointer-events: none` that a modal sheet left on the body; call only while
 * no sheet is open. Returns whether the body was locked.
 */
export function unlockBody(doc: Document): boolean {
  const locked = doc.body.style.pointerEvents === "none";
  if (locked) doc.body.style.removeProperty("pointer-events");
  return locked;
}

/** Clears what can stand between a finger and the app while no sheet is open. */
export function clearBlockers(doc: Document): boolean {
  removeSplash(doc);
  return unlockBody(doc);
}

/**
 * Watches every tap of this page load. A tap that lands on the splash or the bare page,
 * while no sheet is open, means something was in the way: it is cleared at once, and
 * reported once so the cause shows in the logs.
 */
export function guardTaps(options: {
  doc: Document;
  sheetOpen: () => boolean;
  screen: () => string;
  /** Whether the page runs as the installed app. */
  standalone: () => boolean;
  report: (summary: Telemetry) => void;
}): () => void {
  const { doc } = options;
  let reported = false;
  const onPointerDown = (event: Event) => {
    const target = blockedTarget(event.target, doc);
    if (target === null || options.sheetOpen()) return;
    const locked = clearBlockers(doc);
    if (reported) return;
    reported = true;
    options.report({
      kind: "blockedTap",
      screen: options.screen(),
      target,
      standalone: options.standalone(),
      locked,
    });
  };
  doc.addEventListener("pointerdown", onPointerDown, { capture: true });
  return () => {
    doc.removeEventListener("pointerdown", onPointerDown, { capture: true });
  };
}
