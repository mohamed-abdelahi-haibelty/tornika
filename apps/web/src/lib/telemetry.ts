import type { Telemetry } from "@tornika/protocol";

/**
 * Posts one summary to the Worker's log. Fire and forget: telemetry must never break or
 * slow the app, and a failed report has nowhere else to be reported, so it is dropped.
 */
export function reportTelemetry(summary: Telemetry): void {
  void fetch("/api/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(summary),
    keepalive: true,
  }).catch(() => undefined);
}
