# Development

## Setup

Requirements: Node 24 (pinned in `.nvmrc` and `engines`) and pnpm 10 (pinned in
`packageManager`, provided by Corepack). A Cloudflare account with `wrangler login` is
needed only for staging and deployment work. Durable Objects and D1 run locally through
Miniflare; no database container is needed.

```sh
nvm use && corepack enable
pnpm install
cp apps/server/.dev.vars.example apps/server/.dev.vars
pnpm dev
```

The workspace has four packages: `apps/web` (`@tornika/web`), `apps/server`
(`@tornika/server`), `packages/engine` (`@tornika/engine`) and `packages/protocol`
(`@tornika/protocol`). Dependencies point one way: apps → protocol → engine.

### Local servers

- `pnpm dev` runs `next dev` on port 3000 (UI work, hot reload) and `wrangler dev` on
  port 8787 (the Worker: `/api/*`, and the last static build if one exists).
- `pnpm build` writes the static export to `apps/web/out` and bundles the Worker to
  `apps/server/dist` without deploying.
- `pnpm dev:worker` serves that build through the Worker, as production does. Any path
  that is not a file, such as `/r/ABC123`, gets the app shell (single-page-app fallback).
  Under `next dev`, invite paths other than `/r/_` return an error, because a static
  export only knows parameters listed at build time; test invite links with
  `pnpm dev:worker`.

### Environment variables

Every variable is listed with a placeholder value in two files; real values are never
committed.

| File                            | Copy to                 | Holds                                                                                                                                                                                                                                                                     |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/.dev.vars.example` | `apps/server/.dev.vars` | Worker variables and secrets for local development: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SFU_APP_ID`, `SFU_APP_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `HASH_SALT`, `ADMIN_USER_IDS`, `ALLOWED_ORIGINS`, `E2E` |
| `.env.example`                  | `.env.local`            | Shell values for checks against deployed environments: `PROD_URL`, `STAGING_URL`, `CLOUDFLARE_API_TOKEN`                                                                                                                                                                  |

No feature reads these variables yet. `E2E` is for local test runs only and is never set
in staging or production.

### Static checks

- `pnpm typecheck`: `tsc -b` over the root `tsconfig.json`, which references every
  package. Shared settings live in `tsconfig.base.json`: `strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and related flags.
- `pnpm lint`: ESLint flat config (`eslint.config.js`) with typescript-eslint's strict
  type-checked rules everywhere and the Next.js Core Web Vitals rules in `apps/web`.
  Warnings fail the run.
- `pnpm format:check` / `pnpm format`: Prettier (`.prettierrc.json`, width 100).
- Worker binding types are generated into `apps/server/worker-configuration.d.ts` by
  `pnpm --filter @tornika/server exec wrangler types`; rerun it after changing
  `wrangler.jsonc` and commit the result.

## Quality gate

Planned; until it exists, run `pnpm typecheck`, `pnpm lint` and `pnpm format:check`.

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
