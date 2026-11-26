import { beforeEach, describe, expect, it } from "vitest";
import { topEntry, useNavigator } from "./navigator";

const nav = () => useNavigator.getState();
const names = () => nav().stack.map((entry) => entry.screen);

describe("navigator", () => {
  beforeEach(() => {
    nav().reset({ name: "home", tab: "play" });
  });

  it("pushes, replaces and pops screens in memory", () => {
    nav().push({ name: "language" });
    expect(names()).toEqual([{ name: "home", tab: "play" }, { name: "language" }]);
    nav().replace({ name: "home", tab: "shop" });
    expect(names()).toEqual([
      { name: "home", tab: "play" },
      { name: "home", tab: "shop" },
    ]);
    nav().pop();
    expect(names()).toEqual([{ name: "home", tab: "play" }]);
  });

  it("never pops the last screen", () => {
    nav().pop();
    expect(names()).toEqual([{ name: "home", tab: "play" }]);
  });

  it("gives every pushed screen a new key, so its state starts fresh", () => {
    const first = topEntry(nav().stack)?.key;
    nav().replace({ name: "home", tab: "play" });
    expect(topEntry(nav().stack)?.key).not.toBe(first);
  });

  it("opens and closes sheets on top of the current screen", () => {
    nav().openSheet({ name: "error", code: "TABLE_FULL" });
    nav().openSheet({ name: "error", code: "TABLE_NOT_FOUND" });
    nav().closeSheet();
    expect(nav().sheets).toEqual([{ name: "error", code: "TABLE_FULL" }]);
    nav().reset({ name: "language" });
    expect(nav().sheets).toEqual([]);
  });

  it("never changes the URL or the history", () => {
    const href = window.location.href;
    const length = window.history.length;
    nav().push({ name: "language" });
    nav().replace({ name: "home", tab: "friends" });
    nav().openSheet({ name: "error", code: "TABLE_FULL" });
    nav().closeSheet();
    nav().pop();
    expect(window.location.href).toBe(href);
    expect(window.history.length).toBe(length);
  });
});
