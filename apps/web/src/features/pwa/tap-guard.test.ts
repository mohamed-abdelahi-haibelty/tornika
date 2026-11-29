import { afterEach, describe, expect, it, vi } from "vitest";
import { blockedTarget, clearBlockers, guardTaps } from "./tap-guard";

afterEach(() => {
  document.body.innerHTML = "";
  document.body.removeAttribute("style");
  delete document.documentElement.dataset["splash"];
});

describe("tap guard", () => {
  it("names the splash or the bare page as what caught a tap, and nothing for the app", () => {
    document.body.innerHTML = '<div id="splash"><img id="card"></div><button id="go"></button>';
    expect(blockedTarget(document.getElementById("card"), document)).toBe("splash");
    expect(blockedTarget(document.body, document)).toBe("page");
    expect(blockedTarget(document.getElementById("go"), document)).toBeNull();
  });

  it("takes the splash out of layout and unlocks a body a sheet left locked", () => {
    document.body.style.pointerEvents = "none";
    expect(clearBlockers(document)).toBe(true);
    expect(document.body.style.pointerEvents).toBe("");
    expect(document.documentElement.dataset["splash"]).toBe("gone");
  });

  it("clears and reports once a tap reaches the page, but not while a sheet is open", () => {
    const report = vi.fn();
    let sheet = true;
    const stop = guardTaps({
      doc: document,
      sheetOpen: () => sheet,
      screen: () => "language",
      standalone: () => true,
      report,
    });
    document.body.style.pointerEvents = "none";
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(report).not.toHaveBeenCalled();
    sheet = false;
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "blockedTap",
        screen: "language",
        target: "page",
        locked: true,
      }),
    );
    expect(document.body.style.pointerEvents).toBe("");
    stop();
  });
});
