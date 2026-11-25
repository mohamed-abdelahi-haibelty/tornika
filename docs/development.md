# Development

## Setup

<!-- BUILD: the scaffold completes this (runtime, install, env variables, test database), then deletes this comment. -->

Requirements: Node 24, pnpm 10, a Cloudflare account with `wrangler login`. Local secrets
go in `.dev.vars` (never committed). Durable Objects and D1 run locally through
Miniflare; no database container is needed.

## Quality gate

| Level | Command             | When                                |
| ----- | ------------------- | ----------------------------------- |
| L0    | `pnpm test:related` | While coding                        |
| L1    | `pnpm check`        | Before pushing, at checkpoints      |
| L2    | `pnpm verify`       | Before opening a PR                 |
| L3    | `pnpm verify:full`  | Risky changes, milestones, releases |

Rerun only failures: `pnpm exec playwright test --last-failed`, or a single test file.
Logs are in `.verify/`, and the summary is in `.verify/summary.txt`.

The gate runs locally; there is no hosted CI. It is sized for a laptop with 8 GB of
memory: one browser-test worker, run under `nice`, and a machine-wide lock so only one
gate runs at a time. WebKit is the primary browser engine; L3 adds Chromium, and voice
tests (`@voice`) run on Chromium with a fake microphone against staging.

## Workflow

Branch per change, Conventional Commits, squash-merge PRs. `main` deploys to production
through Cloudflare Workers Builds; `pnpm smoke:production` checks the deployed version
and rolls back on failure. `pnpm deploy:staging` deploys staging from the laptop.
