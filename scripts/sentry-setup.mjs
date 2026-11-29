import { org, orgPath, project, projectPath, sentry } from "./sentry-api.mjs";

const team = org;
let settings = await sentry(projectPath, { allow: [404] });
if (!settings) {
  settings = await sentry(`teams/${org}/${team}/projects/`, {
    method: "POST",
    data: { name: project, slug: project, platform: "javascript-react", default_rules: false },
  });
}
if (!settings.teams?.some(({ slug }) => slug === team)) {
  await sentry(`${projectPath}teams/${team}/`, { method: "POST" });
}

const filters = {
  "browser-extensions": { active: true },
  "web-crawlers": { active: true },
  "legacy-browsers": {
    subfilters: ["ie", "edge", "safari", "firefox", "chrome", "opera", "android", "opera_mini"],
  },
};
for (const [id, data] of Object.entries(filters)) {
  await sentry(`${projectPath}filters/${id}/`, { method: "PUT", data });
}

await sentry(`${orgPath}spike-protections/`, {
  method: "DELETE",
  data: { projects: [project] },
  allow: [403],
});

const keys = await sentry(`${projectPath}keys/`);
const key = keys.find(({ isActive }) => isActive);
if (!key) throw new Error("No active public DSN");
if (key.rateLimit) {
  await sentry(`${projectPath}keys/${key.id}/`, { method: "PUT", data: { rateLimit: null } });
}

const owner = (await sentry(`${orgPath}members/`)).find(({ orgRole }) => orgRole === "owner");
if (!owner?.user?.id) throw new Error("Sentry organization owner not found");
const detectors = await sentry(`${orgPath}detectors/?project=${settings.id}`);
const detector = detectors.find(({ type }) => type === "issue_stream");
if (!detector) throw new Error("Sentry issue stream not found");
const action = {
  type: "email",
  integrationId: null,
  data: {},
  config: { targetType: "user", targetIdentifier: owner.user.id },
  status: "active",
};
const condition = (type, comparison = true) => ({ type, comparison, conditionResult: true });
const rules = [
  { name: "New Tornika issue", trigger: "first_seen_event" },
  { name: "Tornika issue regression", trigger: "regression_event" },
  {
    name: "Tornika voice spike",
    trigger: "every_event",
    filters: [
      condition("tagged_event", { key: "voice.event", match: "is" }),
      condition("event_frequency_count", { value: 10, interval: "1h" }),
    ],
  },
];
const workflows = `${orgPath}workflows/`;
const existing = await sentry(`${workflows}?project=${settings.id}`);
for (const { name, trigger, filters = [] } of rules) {
  const found = existing.find(
    (rule) => rule.name === name && rule.detectorIds.includes(detector.id),
  );
  if (found) continue;
  await sentry(workflows, {
    method: "POST",
    data: {
      name,
      enabled: true,
      environment: null,
      detectorIds: [detector.id],
      config: { frequency: 5 },
      triggers: { logicType: "any-short", conditions: [condition(trigger)], actions: [] },
      actionFilters: [{ logicType: "all", conditions: filters, actions: [action] }],
    },
  });
}

const [verified, verifiedFilters, verifiedKeys, verifiedRules] = await Promise.all([
  sentry(projectPath),
  sentry(`${projectPath}filters/`),
  sentry(`${projectPath}keys/`),
  sentry(`${workflows}?project=${settings.id}`),
]);
console.log(
  "Filters:",
  verifiedFilters.filter(({ id }) => id in filters),
);
console.log("Client key rate limit:", verifiedKeys.find(({ id }) => id === key.id)?.rateLimit);
console.log("Spike protection disabled:", verified.options?.["quotas:spike-protection-disabled"]);
console.log(
  "Alerts:",
  verifiedRules
    .filter(({ detectorIds }) => detectorIds.includes(detector.id))
    .map(({ name }) => name)
    .join(", "),
);
console.log("Public DSN:", key.dsn.public);
