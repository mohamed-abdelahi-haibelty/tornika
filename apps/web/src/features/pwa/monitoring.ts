import { monitoringTags, reportBrowserProblem } from "@/lib/monitoring";
import { isAppEntry } from "./cache-rules";
import { REQUEST_SW_VERSION } from "./update-messages";

const SLOW_LAUNCH_MS = 10_000;
let launchTimer: ReturnType<typeof setTimeout> | undefined;
let launchComplete = false;

function slowLaunch(): void {
  reportBrowserProblem("App launch did not reach a usable screen in time", ["pwa.launch.slow"], {
    "pwa.event": "launch.slow",
    "launch.ms": Math.round(performance.now()),
  });
}

export function startPwaMonitoring(): void {
  if (!isAppEntry(location.pathname)) return;
  launchTimer = setTimeout(slowLaunch, Math.max(0, SLOW_LAUNCH_MS - performance.now()));
  if (!("serviceWorker" in navigator)) {
    monitoringTags({ "sw.version": "unsupported" });
    return;
  }
  const service = navigator.serviceWorker;
  const updateVersion = () => {
    const controller = service.controller;
    monitoringTags({ "sw.version": controller === null ? "uncontrolled" : "unknown" });
    if (controller === null) return;
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
    }, 2_000);
    port1.onmessage = (event: MessageEvent<unknown>) => {
      clearTimeout(timeout);
      port1.close();
      if (typeof event.data === "string" && /^[a-f0-9]{40}$/.test(event.data)) {
        monitoringTags({ "sw.version": event.data });
      }
    };
    try {
      controller.postMessage(REQUEST_SW_VERSION, [port2]);
    } catch {
      clearTimeout(timeout);
      port1.close();
      port2.close();
    }
  };
  service.addEventListener("controllerchange", updateVersion);
  updateVersion();
}

/** Welcome is usable for signed-out users. A restored account must advance beyond it. */
export function completeLaunchMonitoring(
  screen: string,
  accountLoaded: boolean,
  signedIn: boolean,
): void {
  if (launchTimer === undefined || launchComplete) return;
  if (screen === "launch" || (screen === "welcome" && (!accountLoaded || signedIn))) return;
  launchComplete = true;
  clearTimeout(launchTimer);
  if (performance.now() > SLOW_LAUNCH_MS) slowLaunch();
}
