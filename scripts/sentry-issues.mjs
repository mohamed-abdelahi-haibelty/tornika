import { orgPath, project, sentry } from "./sentry-api.mjs";

const categories = [
  { key: "error", label: "Errors", cap: 5_000 },
  { key: "replay", label: "Replays", cap: 50 },
  { key: "span", label: "Spans", cap: 5_000_000 },
  { key: "attachment", label: "Attachment bytes", cap: 1_000_000_000 },
];
const number = new Intl.NumberFormat("en");
const today = new Date();
const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
const usageQuery = new URLSearchParams({
  field: "sum(quantity)",
  start: month.toISOString(),
  end: today.toISOString(),
});
usageQuery.append("groupBy", "category");
usageQuery.append("groupBy", "outcome");

function usage(keys) {
  const query = new URLSearchParams(usageQuery);
  for (const key of keys) query.append("category", key);
  return sentry(`${orgPath}stats_v2/?${query}`);
}

const query = new URLSearchParams({
  project,
  query: process.argv[2] ?? "is:unresolved",
  sort: "date",
  limit: "15",
});
const [issues, events, attachments] = await Promise.all([
  sentry(`${orgPath}issues/?${query}`),
  usage(["error", "replay", "span"]),
  usage(["attachment"]),
]);
console.log(`Tornika issues · ${query.get("query") || "all statuses"}`);
if (issues.length === 0) console.log("No matching issues.");
for (const issue of issues) {
  console.log(
    `${issue.shortId}  id=${issue.id}  ${number.format(issue.count)} events  last ${issue.lastSeen}  ${issue.title}`,
  );
  console.log(`  ${issue.permalink}`);
}

const groups = [...events.groups, ...attachments.groups];
console.log(`\nOrganization usage since ${month.toISOString().slice(0, 10)} UTC`);
for (const { key, label, cap } of categories) {
  const matching = groups.filter(({ by }) => by.category === key);
  const accepted =
    matching.find(({ by }) => by.outcome === "accepted")?.totals["sum(quantity)"] ?? 0;
  const rateLimited =
    matching.find(({ by }) => by.outcome === "rate_limited")?.totals["sum(quantity)"] ?? 0;
  console.log(
    `  ${label}: ${number.format(accepted)} / ${number.format(cap)}` +
      (rateLimited > 0 ? ` (${number.format(rateLimited)} rate limited)` : ""),
  );
}
