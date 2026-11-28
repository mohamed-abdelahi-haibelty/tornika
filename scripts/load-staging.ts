import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { LOAD_TABLES, STAGING_ORIGIN } from "../apps/server/src/lab/load-config.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const secret = process.env["STAGING_LOAD_SECRET"] ?? "";
if (secret.length < 32) throw new Error("Set the staging-only load secret before running.");

const result = z.object({
  endsAt: z.number(),
  actions: z.number(),
  matches: z.number(),
  done: z.boolean().optional(),
});

async function request<S extends z.ZodType>(method: "POST" | "GET", suffix: string, schema: S) {
  const response = await fetch(`${STAGING_ORIGIN}/api/lab/load${suffix}`, {
    method,
    redirect: "error",
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Staging load replied HTTP ${String(response.status)}`);
  return schema.parse(await response.json());
}

const window = await request("POST", "", z.object({ startedAt: z.number(), endsAt: z.number() }));
const parts = ["?part=0", "?part=1"];
const startReply = z.object({ started: z.number() });
const started = (await Promise.all(parts.map((part) => request("POST", part, startReply)))).reduce(
  (total, part) => total + part.started,
  0,
);
if (started !== LOAD_TABLES)
  throw new Error(`Only ${String(started)} tables admitted. They stop automatically.`);
console.log(
  `Started ${String(started)} isolated bot tables. Ends at ${new Date(window.endsAt).toISOString()}.`,
);

while (Date.now() < window.endsAt) {
  await setTimeout(Math.min(60_000, window.endsAt - Date.now()));
}

const summaryReply = z.object({ summaries: z.array(result.nullable()) });
let final: z.infer<typeof result>[] = [];
for (let attempt = 0; attempt < 10; attempt++) {
  const all = (await Promise.all(parts.map((part) => request("GET", part, summaryReply)))).flatMap(
    ({ summaries }) => summaries,
  );
  final = all.filter((row): row is z.infer<typeof result> => row?.done === true);
  if (final.length === LOAD_TABLES) break;
  await setTimeout(5_000);
}
if (final.length !== LOAD_TABLES) throw new Error("At least one table did not report completion.");
const output = {
  ...window,
  tables: started,
  actions: final.reduce((sum, row) => sum + row.actions, 0),
  matches: final.reduce((sum, row) => sum + row.matches, 0),
};
mkdirSync(".verify", { recursive: true });
writeFileSync(".verify/staging-load.json", `${JSON.stringify(output, null, 2)}\n`);
console.log(output);
