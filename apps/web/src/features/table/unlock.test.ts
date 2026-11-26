import { describe, expect, it, vi } from "vitest";
import { unlockTableMedia } from "./unlock";

function fakeWindow() {
  const calls: string[] = [];
  const session = { type: "auto" };
  class FakeAudioContext {
    resume() {
      calls.push("resume");
      return Promise.resolve();
    }
  }
  const win = {
    AudioContext: FakeAudioContext,
    navigator: {
      audioSession: session,
      wakeLock: {
        request: vi.fn(() => {
          calls.push("wakeLock");
          return Promise.resolve({ release: () => Promise.resolve() });
        }),
      },
    },
    document: { addEventListener: vi.fn(), visibilityState: "visible" },
  };
  return { win: win as unknown as Window & typeof globalThis, calls, session };
}

describe("unlockTableMedia", () => {
  it("resumes audio, sets the audio session and asks for the wake lock synchronously", () => {
    const { win, calls, session } = fakeWindow();
    unlockTableMedia(win);
    // No await above: both calls happened inside the same synchronous tap handler.
    expect(calls).toEqual(["resume", "wakeLock"]);
    expect(session.type).toBe("play-and-record");
  });

  it("still asks for the wake lock where Web Audio is missing", () => {
    const { win, calls } = fakeWindow();
    Reflect.deleteProperty(win, "AudioContext");
    unlockTableMedia(win);
    expect(calls).toEqual(["wakeLock"]);
  });
});
