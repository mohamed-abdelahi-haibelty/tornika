/** Shared e2e settings for the Playwright config and the gate. */

/** The port the e2e and Lighthouse servers use, apart from `pnpm dev` (8787). */
export const E2E_PORT = 8790;

/**
 * The local e2e Worker's variables, passed with `--var` so a developer's own `.dev.vars`
 * (real Google keys, another port) never changes a test run. Test-only values.
 */
export const E2E_WORKER_VARS: Readonly<Record<string, string>> = {
  E2E: "1",
  BETTER_AUTH_URL: `http://localhost:${String(E2E_PORT)}`,
  BETTER_AUTH_SECRET: "e2e-tests-only-secret-0123456789abcdef",
  GOOGLE_CLIENT_ID: "e2e-tests.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "e2e-tests-only",
  HASH_SALT: "e2e-tests-only-salt",
  ADMIN_USER_IDS: "e2e-admin",
};

/** The most e2e workers this 8 GB machine allows. */
export const MAX_E2E_WORKERS = 1;

/** `E2E_WORKERS` may lower the worker count, never raise it above the cap. */
export function e2eWorkers(requested: string | undefined): number {
  const n = Number.parseInt(requested ?? "", 10);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_E2E_WORKERS) : MAX_E2E_WORKERS;
}

/**
 * Why the gate must not run in this environment, or null. `E2E_BASE_URL` points Playwright
 * at a deployed URL (the production smoke test); the gate always tests the local build.
 */
export function remoteTargetProblem(
  env: Readonly<Record<string, string | undefined>>,
): string | null {
  return env["E2E_BASE_URL"] === undefined
    ? null
    : "E2E_BASE_URL is set: the gate tests the local build only; unset it and run again";
}
