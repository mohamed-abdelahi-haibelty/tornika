import { useEffect, useState } from "react";
import { useTable } from "@/features/table/store";
import { reportBrowserError, reportBrowserProblem } from "@/lib/monitoring";
import { topEntry, useNavigator } from "@/screens/navigator";
import { CHECK_RESTART, REQUEST_RESTART } from "./update-messages";

function busy(state: ReturnType<typeof useTable.getState>, atTable: boolean): boolean {
  if (state.gone) return false;
  return state.view !== null ? state.view.winner === null : atTable && state.lobby === null;
}

function canRestart(): boolean {
  const screen = topEntry(useNavigator.getState().stack)?.screen;
  return screen !== undefined && !busy(useTable.getState(), screen.name === "table");
}

function queryRestart(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (allowed: boolean) => {
      clearTimeout(timeout);
      port1.close();
      resolve(allowed);
    };
    const timeout = setTimeout(() => {
      reportBrowserProblem(
        "Service worker did not answer restart request",
        ["pwa.restart.timeout"],
        {
          "pwa.event": "restart.timeout",
        },
      );
      finish(false);
    }, 3_000);
    port1.onmessage = (event) => {
      finish(event.data === true);
    };
    try {
      worker.postMessage(REQUEST_RESTART, [port2]);
    } catch (error) {
      reportBrowserError(error, { "pwa.event": "restart.message" });
      finish(false);
    }
  });
}

/** Reports waiting updates and reloads only the tab whose player approved a restart. */
export function useAppUpdate(atTable: boolean) {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const active = useTable((state) => busy(state, atTable));

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const service = navigator.serviceWorker;
    const abort = new AbortController();
    function checkRestart(event: MessageEvent<unknown>) {
      if (event.data === CHECK_RESTART) event.ports[0]?.postMessage(canRestart());
    }

    const register = () => {
      void service
        .register("/sw.js", { updateViaCache: "none" })
        .then((registration) => {
          if (abort.signal.aborted) return;
          const update = () => {
            setWaiting(registration.active === null ? null : registration.waiting);
          };
          function watchInstall() {
            const installing = registration.installing;
            const replacing = registration.active !== null;
            installing?.addEventListener(
              "statechange",
              () => {
                if (installing.state === "redundant") {
                  const phase = replacing ? "update" : "install";
                  reportBrowserProblem(`Service worker ${phase} failed`, [`pwa.sw.${phase}`], {
                    "pwa.event": `sw.${phase}`,
                  });
                }
                update();
              },
              { signal: abort.signal },
            );
          }
          watchInstall();
          update();
          registration.addEventListener("updatefound", watchInstall, { signal: abort.signal });
          service.addEventListener("controllerchange", update, { signal: abort.signal });
        })
        .catch((error: unknown) => {
          reportBrowserError(error, { "pwa.event": "sw.register" });
        });
    };

    service.addEventListener("message", checkRestart, { signal: abort.signal });
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true, signal: abort.signal });
    return () => {
      abort.abort();
    };
  }, []);

  return {
    available: waiting !== null && !active,
    restart: async (): Promise<boolean> => {
      if (waiting === null || !canRestart()) return false;
      const reload = () => {
        if (waiting.state === "activated") {
          waiting.removeEventListener("statechange", reload);
          // If a new match started while the update activated, keep this document open.
          if (canRestart()) location.reload();
        }
      };
      waiting.addEventListener("statechange", reload);
      if (await queryRestart(waiting)) return true;
      waiting.removeEventListener("statechange", reload);
      return false;
    },
  };
}
