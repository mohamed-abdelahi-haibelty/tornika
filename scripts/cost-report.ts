import { existsSync } from "node:fs";
import { z } from "zod";
import { BUDGET, VOICE_BYTES_PER_MINUTE } from "../apps/server/src/features/capacity/budgets.ts";

const DAY_MS = 86_400_000;
const now = Date.now();
const dayAgo = (days: number) => new Date(now - days * DAY_MS).toISOString().slice(0, 10);
const sevenDays = Array.from({ length: 7 }, (_, index) => dayAgo(index));
const start = dayAgo(6);
const end = dayAgo(0);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const token = process.env["CLOUDFLARE_API_TOKEN"];
const account = process.env["CLOUDFLARE_ACCOUNT_ID"];
if (token === undefined || account === undefined) {
  throw new Error("Set CLOUDFLARE_API_TOKEN (Account Analytics Read) and CLOUDFLARE_ACCOUNT_ID.");
}

const group = z.object({
  dimensions: z.object({ date: z.string() }),
  sum: z.record(z.string(), z.number()).optional(),
  max: z.record(z.string(), z.number()).optional(),
});
const reply = z.object({
  data: z
    .object({ viewer: z.object({ accounts: z.array(z.record(z.string(), z.array(group))) }) })
    .nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

async function readDataset(name: string, selection: string, dimensions = "date") {
  const query = `query($account: string!) {
    viewer {
      accounts(filter: { accountTag: $account }) {
        ${name}(limit: 1000, filter: { date_geq: "${start}", date_leq: "${end}" }) {
          dimensions { ${dimensions} }
          ${selection}
        }
      }
    }
  }`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { account } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GraphQL HTTP ${String(response.status)}`);
  const result = reply.parse(await response.json());
  if (result.errors?.length) {
    const reason = result.errors[0]?.message.replaceAll(/[a-f0-9]{32,}/gi, "[redacted]") ?? "";
    throw new Error(reason);
  }
  const values = result.data?.viewer.accounts[0]?.[name];
  if (values === undefined || values.length >= 1000) {
    throw new Error("Missing or potentially truncated daily groups");
  }
  return values;
}

type Rows = Awaited<ReturnType<typeof readDataset>>;
function byDay(rows: Rows, aggregate: "sum" | "max", field: string): number[] {
  return sevenDays.map((day) =>
    rows.reduce(
      (total, row) => total + (row.dimensions.date === day ? (row[aggregate]?.[field] ?? 0) : 0),
      0,
    ),
  );
}
function peak(rows: Rows, aggregate: "sum" | "max", field: string): number {
  return Math.max(...byDay(rows, aggregate, field));
}
function usage(label: string, value: number, limit: number, unit: string): void {
  const display = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
  console.log(
    `${label.padEnd(31)} ${display.format(value)} / ${display.format(limit)} ${unit} (${((100 * value) / limit).toFixed(2)}%)`,
  );
}

console.log(`Cloudflare account quota usage, ${start} through ${end} UTC (current day partial)`);

const jobs = [
  async () => {
    const workers = await readDataset(
      "workersInvocationsAdaptive",
      "sum { requests } max { cpuTime }",
    );
    usage(
      "Workers requests, peak day",
      peak(workers, "sum", "requests"),
      BUDGET.workerRequests,
      "requests",
    );
    usage("Workers CPU, peak request", peak(workers, "max", "cpuTime") / 1000, 10, "ms");
  },
  async () => {
    const invocations = await readDataset(
      "durableObjectsInvocationsAdaptiveGroups",
      "sum { requests }",
    );
    usage(
      "DO requests, peak day",
      peak(invocations, "sum", "requests"),
      BUDGET.doRequests,
      "requests",
    );
  },
  async () => {
    const daily = await readDataset(
      "durableObjectsPeriodicGroups",
      "sum { duration rowsRead rowsWritten }",
    );
    usage(
      "DO duration, peak day",
      peak(daily, "sum", "duration"),
      BUDGET.doSeconds * 0.125,
      "GB-s",
    );
    usage("DO reads, peak day", peak(daily, "sum", "rowsRead"), BUDGET.doReads, "rows");
    usage("DO writes, peak day", peak(daily, "sum", "rowsWritten"), BUDGET.doWrites, "rows");
  },
  async () => {
    const storage = await readDataset(
      "durableObjectsSqlStorageGroups",
      "max { storedBytes }",
      "date namespaceId",
    );
    usage("DO storage, peak day", peak(storage, "max", "storedBytes") / 1e9, 5, "GB");
  },
  async () => {
    const rows = await readDataset("d1AnalyticsAdaptiveGroups", "sum { rowsRead rowsWritten }");
    usage("D1 reads, peak day", peak(rows, "sum", "rowsRead"), BUDGET.d1Reads, "rows");
    usage("D1 writes, peak day", peak(rows, "sum", "rowsWritten"), BUDGET.d1Writes, "rows");
    const storage = await readDataset(
      "d1StorageAdaptiveGroups",
      "max { databaseSizeBytes }",
      "date databaseId",
    );
    usage("D1 storage, peak day", peak(storage, "max", "databaseSizeBytes") / 1e9, 5, "GB");
    usage(
      "D1 storage, largest database",
      Math.max(0, ...storage.map((row) => row.max?.["databaseSizeBytes"] ?? 0)) / 1e6,
      500,
      "MB",
    );
  },
  async () => {
    const [sfu, turn] = await Promise.all([
      readDataset("callsUsageAdaptiveGroups", "sum { egressBytes }"),
      readDataset("callsTurnUsageAdaptiveGroups", "sum { egressBytes }"),
    ]);
    const turnDays = byDay(turn, "sum", "egressBytes");
    const daily = byDay(sfu, "sum", "egressBytes").map(
      (value, index) => value + (turnDays[index] ?? 0),
    );
    const peakBytes = Math.max(...daily);
    usage("Realtime egress*, peak day", peakBytes / 1e9, BUDGET.voiceBytes / 1e9, "GB");
    usage(
      "Realtime stream estimate",
      peakBytes / VOICE_BYTES_PER_MINUTE,
      BUDGET.voiceMinutes,
      "minutes",
    );
    usage(
      "Realtime egress*, 7-day total",
      daily.reduce((total, value) => total + value, 0) / 1e9,
      1000,
      "GB",
    );
  },
  async () => {
    const builds = await readDataset(
      "workersBuildsBuildMinutesAdaptiveGroups",
      "sum { buildMinutes }",
    );
    usage(
      "Workers Builds, 7-day total",
      byDay(builds, "sum", "buildMinutes").reduce((total, value) => total + value, 0),
      3000,
      "minutes",
    );
  },
];
for (const job of jobs) {
  try {
    await job();
  } catch (error) {
    console.error(
      `Unavailable: ${error instanceof Error ? error.message : "analytics query failed"}`,
    );
    process.exitCode = 1;
  }
}
console.log(
  "Check Workers Logs and Cron usage in the account dashboard. Concurrent tables are tracked by Tornika.",
);
