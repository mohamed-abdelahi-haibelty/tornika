/**
 * The staging Worker's entry (`env.staging.main`): the production Worker plus the voice
 * lab (`/api/lab/*`, `LabRoomDO`). Production is built from `index.ts` only, so the lab
 * never ships there.
 */
import worker from "./index";
import { handleLabRequest } from "./lab/routes";

export { LabRoomDO } from "./lab/lab-room-do";
export { CapacityDO, RateLimitDO, TableDO } from "./index";

export default {
  async fetch(request, env): Promise<Response> {
    return (await handleLabRequest(request, env)) ?? worker.fetch(request, env);
  },
} satisfies ExportedHandler<Cloudflare.StagingEnv>;
