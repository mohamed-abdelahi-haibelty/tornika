import type { TableClientMessage } from "@tornika/protocol";
import { isStandalone } from "@/features/pwa/platform";

type Problem = Extract<TableClientMessage, { type: "voice.problem" }>;
type Environment = { userAgent: string; touchPoints: number; installed: boolean };

/** One report per reason per minute: a broken phone cannot flood the logs. */
const PROBLEM_INTERVAL_MS = 60_000;
const lastSent = new Map<Problem["reason"], number>();

export function platformOf(userAgent: string, touchPoints: number): Problem["platform"] {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  // An iPad asks for the desktop site and reports itself as a Mac with touch.
  if (/Macintosh/.test(userAgent)) return touchPoints > 1 ? "ios" : "mac";
  if (/Windows/.test(userAgent)) return "windows";
  return "other";
}

export function browserOf(userAgent: string): Problem["browser"] {
  if (/CriOS|Chrome|Chromium|Edg\//.test(userAgent)) return "chrome";
  if (/FxiOS|Firefox/.test(userAgent)) return "firefox";
  if (/Safari/.test(userAgent)) return "safari";
  return "other";
}

/** The error's name only (for example `NotAllowedError`); its message is never kept. */
export function errorName(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("name" in error)) return undefined;
  const { name } = error;
  return typeof name === "string" && /^[A-Za-z]{1,40}$/.test(name) ? name : undefined;
}

function environment(): Environment {
  return {
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    installed: isStandalone(),
  };
}

/** The report to send now, or `null` when this reason was reported less than a minute ago. */
export function problemReport(
  problem: Pick<Problem, "reason" | "state" | "error">,
  now = Date.now(),
  env: Environment = environment(),
): Problem | null {
  const last = lastSent.get(problem.reason);
  if (last !== undefined && now - last < PROBLEM_INTERVAL_MS) return null;
  lastSent.set(problem.reason, now);
  return {
    type: "voice.problem",
    reason: problem.reason,
    state: problem.state,
    ...(problem.error === undefined ? {} : { error: problem.error }),
    platform: platformOf(env.userAgent, env.touchPoints),
    browser: browserOf(env.userAgent),
    installed: env.installed,
  };
}

export function resetProblems(): void {
  lastSent.clear();
}
