import { initBrowserMonitoring } from "./lib/monitoring";

initBrowserMonitoring(process.env["NEXT_PUBLIC_SENTRY_DSN"] ?? "");
