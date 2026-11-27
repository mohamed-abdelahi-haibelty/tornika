import { afterEach, describe, expect, it, vi } from "vitest";
import { haptic, type HapticDevice, PATTERN } from "./haptics";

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
    expect(android.vibrate).toHaveBeenNthCalledWith(2, PATTERN.attacked);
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
});
