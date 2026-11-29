"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { IntlProvider } from "use-intl";
import en from "@/i18n/en.json";
import { monitoringTags, monitoringUser } from "@/lib/monitoring";
import { reportProblem } from "@/lib/voice/table-voice";
import { ScreenErrorBoundary } from "@/screens/screen-error-boundary";

function BrokenScreen(): never {
  throw new Error("Tornika staging React probe password=fixture-redact-me");
}

export default function MonitoringProbe() {
  const enabled = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(location.search).has("probe"),
    () => false,
  );
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    monitoringTags({ screen: "monitoring", "table.id": "SNTRYD", seat: 0 });
    monitoringUser("monitoring-fixture", "Monitoring fixture");
  }, [enabled]);
  if (!enabled) return null;
  return (
    <IntlProvider locale="en" messages={en} timeZone="UTC">
      <main>
        <label htmlFor="password">Replay masking probe</label>
        <input id="password" type="password" />
        <ScreenErrorBoundary
          screen="monitoring"
          onHome={() => {
            setBroken(false);
          }}
        >
          {broken ? (
            <BrokenScreen />
          ) : (
            <button
              onClick={() => {
                setBroken(true);
              }}
            >
              Throw screen error
            </button>
          )}
        </ScreenErrorBoundary>
        <button
          onClick={() => {
            for (let i = 0; i < 1_000; i++)
              void Promise.reject(new Error("Tornika staging rejection probe"));
            void Promise.reject(new Error("Tornika staging distinct probe"));
          }}
        >
          Throw rejections
        </button>
        <button
          onClick={() => {
            reportProblem("unavailable");
          }}
        >
          Simulate voice failure
        </button>
      </main>
    </IntlProvider>
  );
}
