import { afterEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock("@sentry/react", () => sdk);

describe("browser monitoring activation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    sdk.init.mockClear();
  });

  it("does not install browser hooks in development or tests", async () => {
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_ENVIRONMENT", "staging");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_RELEASE", "revision");
    const { initBrowserMonitoring } = await import("./monitoring");
    const fetchBefore = Object.getOwnPropertyDescriptor(window, "fetch");
    initBrowserMonitoring("https://public@example.com/123");
    expect(sdk.init).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(window, "fetch")).toEqual(fetchBefore);
  });

  it("does not initialise without a DSN even for a deployed release", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_ENVIRONMENT", "production");
    vi.stubEnv("NEXT_PUBLIC_TORNIKA_RELEASE", "revision");
    const { initBrowserMonitoring } = await import("./monitoring");
    initBrowserMonitoring("");
    expect(sdk.init).not.toHaveBeenCalled();
  });
});
