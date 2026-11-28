/**
 * The staging Worker's entry (`env.staging.main`): the production Worker plus the voice
 * lab (`/api/lab/*`, `LabRoomDO`). Production is built from `index.ts` only, so the lab
 * never ships there.
 */
import worker, { runDailyJobs } from "./index";
import { handleLoad } from "./lab/load-routes";
import { handleLabRequest } from "./lab/routes";

export { LabRoomDO } from "./lab/lab-room-do";
export { CapacityDO, LobbyDO, RateLimitDO, TableDO, UserHubDO } from "./index";

export default {
  async scheduled(_controller, env): Promise<void> {
    await runDailyJobs(env);
  },

  async fetch(request, env, ctx): Promise<Response> {
    return (
      (await handleLoad(request, env)) ??
      (await handleLabRequest(request, env)) ??
      worker.fetch(request, env, ctx)
    );
  },
} satisfies ExportedHandler<Cloudflare.StagingEnv>;
