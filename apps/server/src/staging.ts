/**
 * The staging Worker's entry (`env.staging.main`): the production Worker plus the voice
 * lab (`/api/lab/*`, `LabRoomDO`). Production is built from `index.ts` only, so the lab
 * never ships there.
 */
import worker from "./index";
import { handleHashProbe } from "./lab/hash-probe";
import { handleLabRequest } from "./lab/routes";

export { LabRoomDO } from "./lab/lab-room-do";

export default {
  async fetch(request, env): Promise<Response> {
    return (
      (await handleHashProbe(request)) ??
      (await handleLabRequest(request, env)) ??
      worker.fetch(request, env)
    );
  },
} satisfies ExportedHandler<Cloudflare.StagingEnv>;
