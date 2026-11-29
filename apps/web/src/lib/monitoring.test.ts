import { afterEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  initialiseSentry: vi.fn(),
  initialiseReplay: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("./monitoring-sentry", () => sdk);

describe("browser monitoring activation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("does not install browser hooks in development or tests", async () => {
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_ENVIRONMENT", "staging");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_RELEASE", "revision");
    const { initBrowserMonitoring } = await import("./monitoring");
    const fetchBefore = Object.getOwnPropertyDescriptor(window, "fetch");
    expect(initBrowserMonitoring("https://public@example.com/123")).toBe(false);
    expect(sdk.initialiseSentry).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(window, "fetch")).toEqual(fetchBefore);
  });

  it("does not initialise without a DSN even for a deployed release", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_ENVIRONMENT", "production");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_RELEASE", "revision");
    const { initBrowserMonitoring } = await import("./monitoring");
    expect(initBrowserMonitoring("")).toBe(false);
    expect(sdk.initialiseSentry).not.toHaveBeenCalled();
  });

  it("captures a pre-render error with its original context after loading the SDK", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_ENVIRONMENT", "staging");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_RELEASE", "revision");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetch = Object.getOwnPropertyDescriptor(window, "fetch");
    const { initBrowserMonitoring, monitoringTags, monitoringUser } = await import("./monitoring");
    try {
      expect(initBrowserMonitoring("https://public@example.com/123")).toBe(true);
      expect(sdk.initialiseSentry).not.toHaveBeenCalled();
      const error = new Error("Early failure");
      monitoringUser("player", "Player");
      window.dispatchEvent(new ErrorEvent("error", { error }));
      monitoringTags({ screen: "home" });
      await vi.waitFor(() => {
        expect(sdk.capture).toHaveBeenCalledTimes(1);
        const observation: unknown = sdk.capture.mock.calls[0]?.[0];
        expect(observation).toMatchObject({
          error,
          user: { id: "player", username: "Player" },
          tags: { screen: "launch", mechanism: "onerror" },
        });
      });
    } finally {
      if (fetch) Object.defineProperty(window, "fetch", fetch);
      vi.unstubAllGlobals();
    }
  });
});
