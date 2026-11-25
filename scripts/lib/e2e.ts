/** Shared e2e settings for the Playwright config and the gate. */

/** The port the e2e and Lighthouse servers use, apart from `pnpm dev` (8787). */
export const E2E_PORT = 8790;

/** The most e2e workers this 8 GB machine allows. */
export const MAX_E2E_WORKERS = 1;

/** `E2E_WORKERS` may lower the worker count, never raise it above the cap. */
export function e2eWorkers(requested: string | undefined): number {
  const n = Number.parseInt(requested ?? "", 10);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_E2E_WORKERS) : MAX_E2E_WORKERS;
}
