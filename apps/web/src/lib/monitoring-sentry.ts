import {
  addIntegration,
  captureException,
  captureMessage,
  eventFiltersIntegration,
  init,
  linkedErrorsIntegration,
  withScope,
} from "@sentry/react";
import { scrubMonitoringStrings } from "@tornika/protocol/monitoring";
import type { BrowserObservation } from "./monitoring";

export function initialiseSentry(
  dsn: string,
  release: string,
  environment: string,
  replay: boolean,
): void {
  init({
    dsn,
    release,
    environment,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: replay ? 1 : 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    defaultIntegrations: false,
    integrations: [eventFiltersIntegration(), linkedErrorsIntegration()],
    beforeSend: (event) => scrubMonitoringStrings(event),
    beforeBreadcrumb: (breadcrumb) => scrubMonitoringStrings(breadcrumb),
  });
}

export async function initialiseReplay(): Promise<void> {
  const { createReplay } = await import("./monitoring-replay");
  addIntegration(createReplay());
}

export function capture(observation: BrowserObservation): void {
  withScope((scope) => {
    scope.setTags(observation.tags);
    scope.setUser(observation.user);
    scope.setContext("client", { userAgent: navigator.userAgent });
    for (const crumb of observation.breadcrumbs) scope.addBreadcrumb(crumb);
    if ("error" in observation) {
      captureException(observation.error);
    } else {
      captureMessage(observation.message, {
        fingerprint: observation.fingerprint,
        level: observation.level,
      });
    }
  });
}
