import { afterEach, describe, expect, it, vi } from "vitest";
import { buzz, haptic, type HapticDevice, PATTERN } from "./haptics";

function device(overrides: Partial<HapticDevice> = {}): HapticDevice & {
  vibrate: ReturnType<typeof vi.fn>;
  tick: ReturnType<typeof vi.fn>;
} {
  return {
    vibrate: vi.fn(() => true),
    tick: vi.fn(),
    iPhone: false,
    enabled: true,
    iosFlag: false,
    ...overrides,
  } as never;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("haptic", () => {
  it("vibrates on Android for the player's own tap and own-seat events", () => {
    const android = device();
    haptic("play", "tap", android);
    haptic("attacked", "self", android);
    expect(android.vibrate).toHaveBeenNthCalledWith(1, PATTERN.play);
    expect(android.vibrate).toHaveBeenNthCalledWith(2, [...PATTERN.ace]);
  });

  it("never vibrates for remote events", () => {
    const android = device();
    const iphone = device({ iPhone: true, iosFlag: true, vibrate: undefined });
    for (const kind of ["lift", "play", "misplay", "attacked"] as const) {
      haptic(kind, "remote", android);
      haptic(kind, "remote", iphone);
    }
    expect(android.vibrate).not.toHaveBeenCalled();
    expect(iphone.tick).not.toHaveBeenCalled();
  });

  it("does nothing on iPhone while the flag is off", () => {
    const iphone = device({ iPhone: true, iosFlag: false, vibrate: undefined });
    haptic("lift", "tap", iphone);
    haptic("play", "tap", iphone);
    expect(iphone.tick).not.toHaveBeenCalled();
  });

  it("ticks on iPhone with the flag on, for own taps only", () => {
    const iphone = device({ iPhone: true, iosFlag: true, vibrate: undefined });
    haptic("play", "tap", iphone);
    haptic("attacked", "self", iphone);
    expect(iphone.tick).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the player switched haptics off", () => {
    const android = device({ enabled: false });
    haptic("play", "tap", android);
    expect(android.vibrate).not.toHaveBeenCalled();
  });

  it("uses the task 047 patterns, and the combo pattern for a chained sleep", () => {
    const android = device();
    buzz("lift", "tap", {}, android);
    buzz("play", "tap", {}, android);
    buzz("yourTurn", "self", {}, android);
    buzz("misplay", "self", {}, android);
    buzz("ace", "self", {}, android);
    buzz("ko", "self", {}, android);
    buzz("sleep", "tap", {}, android);
    buzz("sleep", "tap", { combo: 2 }, android);
    buzz("lastCard", "tap", {}, android);
    buzz("win", "self", {}, android);
    expect(android.vibrate.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      8,
      15,
      25,
      [40, 60, 40],
      [60, 40, 60],
      [120, 60, 200],
      35,
      [30, 20, 50],
      [20, 40, 20],
      [30, 50, 30, 50, 80],
    ]);
  });
});
