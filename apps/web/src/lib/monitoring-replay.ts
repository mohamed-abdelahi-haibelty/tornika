import { replayIntegration } from "@sentry/replay";
import { scrubMonitoringStrings } from "@tornika/protocol/monitoring";

export function createReplay() {
  return replayIntegration({
    workerUrl: "/replay-worker.js",
    maskAllText: true,
    maskAllInputs: true,
    blockAllMedia: true,
    block: ["form", "[data-monitoring-private]", "audio", "video"],
    maskAttributes: ["title", "aria-label", "placeholder"],
    networkCaptureBodies: false,
    networkDetailAllowUrls: [],
    networkRequestHeaders: [],
    networkResponseHeaders: [],
    beforeAddRecordingEvent: (event) => scrubMonitoringStrings(event),
  });
}
