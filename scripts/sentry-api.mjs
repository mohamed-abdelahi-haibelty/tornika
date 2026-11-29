import { existsSync } from "node:fs";

export const org = "mohamed-abdellahi";
export const project = "tornika";
export const projectPath = `projects/${org}/${project}/`;
export const orgPath = `organizations/${org}/`;

export async function sentry(path, { method = "GET", data, allow = [] } = {}) {
  if (!process.env.SENTRY_API_TOKEN && existsSync(".env.local")) {
    process.loadEnvFile(".env.local");
  }
  const token = process.env.SENTRY_API_TOKEN;
  if (!token) throw new Error("Set SENTRY_API_TOKEN or add it to .env.local");
  const response = await fetch(`https://de.sentry.io/api/0/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: "error",
  });
  if (allow.includes(response.status) || response.status === 204) return null;
  if (!response.ok) throw new Error(`Sentry ${method} ${path}: HTTP ${response.status}`);
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
