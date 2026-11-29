import { afterEach, expect, it, vi } from "vitest";
import { reportBrowserProblem } from "@/lib/monitoring";

vi.mock("@/lib/monitoring", () => ({
  monitoringTags: vi.fn(),
  reportBrowserProblem: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  vi.clearAllMocks();
});

it("reports a restored account stalled at Welcome after the launch deadline", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const { startPwaMonitoring, completeLaunchMonitoring } = await import("./monitoring");
  startPwaMonitoring();
  completeLaunchMonitoring("welcome", false, false);
  completeLaunchMonitoring("welcome", true, true);
  vi.advanceTimersByTime(10_000);
  expect(reportBrowserProblem).toHaveBeenCalledWith(expect.any(String), ["pwa.launch.slow"], {
    "pwa.event": "launch.slow",
    "launch.ms": 10_000,
  });
});

it("clears the deadline when Welcome is ready for someone without a restored account", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const { startPwaMonitoring, completeLaunchMonitoring } = await import("./monitoring");
  startPwaMonitoring();
  completeLaunchMonitoring("welcome", true, false);
  vi.advanceTimersByTime(10_000);
  expect(reportBrowserProblem).not.toHaveBeenCalled();
});
