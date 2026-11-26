import { env } from "cloudflare:workers";
import { prepareDatabase } from "./database";

await prepareDatabase(env.DB, env.TEST_MIGRATIONS);
