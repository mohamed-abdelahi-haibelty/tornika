/**
 * The staging Worker's entry (`env.staging.main`): the production Worker plus the voice
 * lab (`/api/lab/*`, `LabRoomDO`). Production is built from `index.ts` only, so the lab
 * never ships there.
 */
import { worker } from "./index";
import { handleLoad } from "./lab/load-routes";
import { handleMonitoringProbe } from "./lab/monitoring-probe";
import { handleLabRequest } from "./lab/routes";

import { LabRoomDO as LabRoomObject } from "./lab/lab-room-do";
import { monitorObject, monitorWorker } from "./lib/monitoring";

export const LabRoomDO: typeof LabRoomObject = monitorObject<Cloudflare.StagingEnv, LabRoomObject>(
  "LabRoomDO",
  LabRoomObject,
);
export { CapacityDO, LobbyDO, RateLimitDO, TableDO, UserHubDO } from "./index";

export default monitorWorker<Cloudflare.StagingEnv>({
  scheduled: (controller, env) => worker.scheduled(controller, env),

  async fetch(request, env, ctx): Promise<Response> {
    return (
      (await handleMonitoringProbe(request, env)) ??
      (await handleLoad(request, env)) ??
      (await handleLabRequest(request, env)) ??
      worker.fetch(request, env, ctx)
    );
  },
});
