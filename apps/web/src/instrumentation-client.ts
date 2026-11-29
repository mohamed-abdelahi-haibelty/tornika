import { startPwaMonitoring } from "./features/pwa/monitoring";
import { initBrowserMonitoring } from "./lib/monitoring";

if (initBrowserMonitoring(process.env["NEXT_PUBLIC_SENTRY_DSN"] ?? "")) startPwaMonitoring();
