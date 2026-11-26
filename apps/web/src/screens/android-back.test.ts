import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bindAndroidBack } from "./android-back";
import { useNavigator } from "./navigator";

const nav = () => useNavigator.getState();
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131 Mobile";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";

function popState(): void {
  window.dispatchEvent(new PopStateEvent("popstate"));
}

describe("Android back", () => {
  let unbind: () => void = () => undefined;

  beforeEach(() => {
    nav().reset({ name: "home", tab: "play" });
  });

  afterEach(() => {
    unbind();
    vi.restoreAllMocks();
  });

  function bindAs(userAgent: string) {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
    const push = vi.spyOn(window.history, "pushState");
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    unbind = bindAndroidBack(window);
    return { push, go };
  }

  it("closes the top sheet on back, keeping the same URL", () => {
    const { push } = bindAs(ANDROID);
    const href = window.location.href;
    nav().openSheet({ name: "error", code: "TABLE_FULL" });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]?.[2]).toBeUndefined();
    popState();
    expect(nav().sheets).toEqual([]);
    expect(window.location.href).toBe(href);
  });

  it("removes its history entry when the sheet is closed by a tap", () => {
    const { go } = bindAs(ANDROID);
    nav().openSheet({ name: "error", code: "TABLE_FULL" });
    nav().closeSheet();
    expect(go).toHaveBeenCalledWith(-1);
    popState(); // the pop caused by that `go` is ignored
    expect(nav().stack).toHaveLength(1);
  });

  it("leaves the screen stack alone on back when no sheet is open", () => {
    bindAs(ANDROID);
    nav().push({ name: "language" });
    popState();
    expect(nav().stack).toHaveLength(2);
  });

  it("adds no history entries on other platforms", () => {
    const { push } = bindAs(IPHONE);
    nav().openSheet({ name: "error", code: "TABLE_FULL" });
    expect(push).not.toHaveBeenCalled();
    popState();
    expect(nav().sheets).toHaveLength(1);
  });

  it("replacing the top sheet keeps its one history entry (no extra back, no extra entry)", () => {
    const { push, go } = bindAs(ANDROID);
    nav().openSheet({ name: "newTable" });
    nav().replaceSheet({ name: "invite" });
    expect(push).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
    expect(nav().sheets).toEqual([{ name: "invite" }]);
  });
});
