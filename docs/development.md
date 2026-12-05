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

### Component gallery

`http://localhost:3000/dev/components` (with `?lang=ar|fr|en`) shows every shared
component in every state. Through the Worker it exists only when `E2E=1` (the e2e web
server sets it); without it, `/dev/*` answers 404. See [Design system](design-system.md).

### Environment variables

Every variable is listed with a placeholder value in two files; real values are never
committed.

| File                            | Copy to                 | Holds                                                                                                                                                                                                                                                                     |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/.dev.vars.example` | `apps/server/.dev.vars` | Worker variables and secrets for local development: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SFU_APP_ID`, `SFU_APP_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `HASH_SALT`, `ADMIN_USER_IDS`, `ALLOWED_ORIGINS`, `E2E` |
| `.env.example`                  | `.env.local`            | Shell values for the scripts that reach deployed environments: `PROD_URL`, `STAGING_URL`, and optionally `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID` (otherwise the `wrangler login` session is used)                                                             |

Read so far: `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`HASH_SALT` (Worker secrets in staging and production), `BETTER_AUTH_URL` (each
environment's own address, set in `wrangler.jsonc`; locally `http://localhost:8787`),
`ADMIN_USER_IDS`, `ALLOWED_ORIGINS` and `E2E`. Put `SFU_APP_ID` and
`SFU_APP_SECRET` in each environment's Worker secrets for table voice. Staging's lab
uses the same staging SFU app. Set separate `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`
pairs for staging and production. The public key is the base64url form of the
uncompressed 65-byte P-256 point. The private key is the base64url form of the 32-byte
scalar. The subscription API returns the public key to signed-in players. Keep each
environment's signing key stable so its existing browser subscriptions stay valid.
The Google OAuth client (Web application)
lists the production, staging and `localhost:8787` origins and their
`/api/auth/callback/google` redirect URIs. Tests never read `.dev.vars`: integration runs
take test-only values from `vitest.config.ts`, e2e runs from `scripts/lib/e2e.ts`. `ALLOWED_ORIGINS` (comma-separated)
adds origins allowed to call the JSON API besides the Worker's own; production and
staging leave it unset. `E2E` is for local test runs only and is never set in staging or
production. `BUILD_SHA` and `BUILT_AT` are not in these files: they are
set by the deploy (see Deployment). `TORNIKA_LAB=1` is a build flag, not a Worker
variable: only the staging deploy sets it (see Voice lab).

### App shell, languages and headers

- Messages live in `apps/web/src/i18n/{ar,fr,en}.json` (ICU syntax, namespaced keys).
  Add a key to all three files; `pnpm i18n:parity` (part of `pnpm check`) fails on a
  missing key or argument. Use typographic apostrophes (’): in ICU an ASCII `'` quotes.
- Screens are pushed on the in-memory stack in `apps/web/src/screens/navigator.ts`;
  never navigate by changing the URL.
- A first launch shows the language picker. To see Home directly in a browser, run
  `localStorage.setItem("app.locale", "en")` and reload; remove it to see the picker
  again.
- Error codes are shown through `usePresentError` (`apps/web/src/screens`); add a code
  to `packages/protocol/src/errors.ts` and its mapping to `apps/web/src/lib/errors.ts`.
- Security headers are defined once in `apps/server/src/lib/security-headers.ts`. The
  web build ends with `scripts/csp-headers.ts`, which writes `apps/web/out/_headers`
  with the hashes of the export's inline scripts; `pnpm dev:worker` serves it, `next
dev` does not. A new inline script needs no manual step: the next build hashes it.
- `POST /api/telemetry` takes a summary that matches `telemetrySchema`
  (`packages/protocol/src/telemetry.ts`); unknown fields are refused, so nothing
  personal can be logged.

### Engine and protocol

- Rule tests start with the rule ID or example they prove (`R5.3 …`, `EX20 …`) and sit
  next to their module in `packages/engine/src/rules/`. Build positions with
  `scenario({ mode, turnSeat, hands, top, … })` and card codes such as `"9S"` (rank, then
  `D`, `C`, `S`, `H`); it places all 52 cards exactly once. `applyOk` throws on a
  refusal; `NO_RANDOMNESS` fails a test that needed a shuffle.
- `properties.test.ts` plays 10,000 random games on every run (about 12 s) and checks the
  engine invariants; a failure prints the fast-check seed to replay it.
- `simulateMatch(mode, seed)` plays a full bot-vs-bot match, for tests and later bot
  tables.
- Every socket message has a strict schema in `packages/protocol/src` (`table.ts`,
  `hub.ts`); send with `encode` and read with `decode`, which enforce the size caps.
  Add a new message type with a sample in the schema's test, which then checks its
  accepting and rejecting cases. Shared numbers go in `packages/protocol/src/config.ts`,
  never in an app.

### Tables

- Table tests (`tests/integration/table/`) drive real sockets through the Worker with the
  helpers in `helpers.ts`. Use `randomIp()` per test: the per-IP limits (10 tables an
  hour, 30 joins per 10 minutes) are real and shared by every test in a file.
- Inspect or prepare a table's storage with `tableSql(code, sql, ...)`. Move a table's
  clock by rewriting a stored time, then run the alarm (`runDurableObjectAlarm`):
  `meta.empty_since` (cleanup), `seats.last_seen` (the 60 s grace), `snapshot.bot_due_at`
  (the bot's next move).
- A repeatable deck: set `meta.seed` before `start`. Over HTTP, `POST /api/tables` takes
  `seed` only when the Worker runs with `E2E=1` (local e2e); it is refused elsewhere.
- E2E specs open each player in its own browser context with `newPlayer`
  (`tests/e2e/players.ts`). Locally every context sends its own `CF-Connecting-IP`, so the
  per-IP limits never stack up across the suite; against a deployed site the header is
  not sent. `seedDevice` (`tests/e2e/device.ts`) stores a language and a guest identity so
  a page opens on Home.
- Scripted matches (`tests/e2e/script.ts`, `table-driver.ts`): `findPlan` replays the
  table's seeded deal with the engine (`seed + version × 2`, as `TableDO` does), picks
  moves with a policy and searches seeds for the shortest match that shows what the spec
  needs; `seatPlayers` creates the seeded table through the API and seats the players;
  `play` performs each move with real gestures and waits for every phone's
  `data-version`.
- With `E2E=1` a dropped seat waits 3 s, not 60 s, before the bot plays it. The e2e web
  server runs `pnpm db:migrate:local` before `wrangler dev`, so match rows are written.

### Motion and how to play

- Table animations follow the store: test them through `receiveTableMessage` with fake
  timers (`features/table/animations.test.ts`). In e2e, reduced motion is
  `page.emulateMedia({ reducedMotion: "reduce" })`; `tests/e2e/motion.spec.ts` records
  every animation on the table and fails on any that moves.
- New table moments: add the kind and dwell in `animation-queue.ts`, the element in
  `animation-layer.tsx` (steps from `features/table/motion/`, transform/opacity only), a
  caption in `table-captions.tsx` and the cues in `effects.ts` (`planEffects`).
- Rules copy lives in `features/howto/content.ts`; each section names the rule IDs it
  states, and a test checks that each ID is named in the engine, protocol or table code.
- The first-launch prompt shows once per device (`localStorage` `tornika.howto.v1`);
  remove the key to see it again. The designer's site is `CREDIT_URL` in
  `apps/web/src/lib/config.ts`.

### Table voice and chat

`pnpm test:voice` runs the Chromium fake-microphone specs against a deployed staging
Worker. The lab and real-table specs exercise live SFU connections. Local integration
tests mock the SFU HTTP boundary and keep the Worker, Durable Object and WebSockets real.

#### Diagnosing voice

Voice problems are logged as JSON lines in Workers Logs (Cloudflare dashboard → Workers
→ the Worker → Logs, or `wrangler tail`). Filter on `event`:

| Event                 | Written when                                    | Key fields                                                                                                                       |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `table_voice_failed`  | An SFU call failed; the phone was told to retry | `operation` (the phone's message), `step` (`newSession`, `publish`, `subscribe`, `renegotiate`, `closeTracks`), `status`, `code` |
| `table_voice_refused` | Refused without calling the SFU                 | `operation`, `reason` (`noSession`, `noPublishSession`, `alreadyPublished`, `badOffer`, `roleChanged`, `noProvider`)             |
| `table_voice_problem` | A phone reported a problem (once a minute each) | `reason` (see below), `state`, `error` (browser error name), `platform`, `browser`, `installed`, `role`                          |
| `table_voice`         | Every 10 s from a phone with audio              | `rttMs`, `jitterMs`, `packetsLost`, `concealedSamples`, `recoveryMs`                                                             |

Phone `reason` values: `micError` (capture failed: `NotAllowedError` is a refusal,
`NotReadableError` a microphone in use elsewhere, `NotFoundError` no microphone),
`unavailable` (the table could not set voice up), `sdpFailed`, `iceFailed` (the network
path failed: often a UDP-blocking network), `playbackBlocked` (the browser refused to
play incoming audio until a tap), `stuck` (not live 20 s after the microphone was
granted) and `gaveUp` (automatic restarts ran out). The lines carry no names, table
codes, session IDs or SDP.

Chat message history lives in the table's Durable Object SQLite storage. The D1
moderation migration adds `report` and `user_block`. `POST /api/reports` resolves the
target and collects evidence at the table. `GET /api/blocks?table=<code>` and
`POST /api/blocks` load and change account blocks.

### Static checks

- `pnpm typecheck`: `tsc -b` over the root `tsconfig.json`, which references every
  package. Shared settings live in `tsconfig.base.json`: `strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and related flags.
- `pnpm lint`: ESLint flat config (`eslint.config.js`) with typescript-eslint's strict
  type-checked rules everywhere and the Next.js Core Web Vitals rules in `apps/web`.
  Warnings fail the run. Engine source (`packages/engine/src`, tests excepted) may not
  import anything outside itself or use `Math.random`, `Date`, timers, `fetch` or other
  I/O globals: time and randomness are passed in.
- `pnpm format:check` / `pnpm format`: Prettier (`.prettierrc.json`, width 100).
- Worker binding types are generated into `apps/server/worker-configuration.d.ts` by
  `pnpm --filter @tornika/server exec wrangler types`; rerun it after changing
  `wrangler.jsonc` and commit the result.

## Database

The durable data (accounts, coins, friends, progress) lives in Cloudflare D1, a SQLite
database. There is one database per environment:

| Environment | Database                                                 | Migrated by                                                           |
| ----------- | -------------------------------------------------------- | --------------------------------------------------------------------- |
| Local       | Miniflare's local D1 in `apps/server/.wrangler/state`    | `pnpm db:migrate:local`                                               |
| Staging     | D1 `tornika-staging` (`env.staging` in `wrangler.jsonc`) | `pnpm db:migrate:staging` (needs `wrangler login`)                    |
| Production  | D1 `tornika` (the default environment)                   | only the production deploy command, on merge to `main`; never by hand |

The Worker reaches its database through the `DB` binding. Code uses it only through
Drizzle: `getDb(env)` in `apps/server/src/lib/db.ts` returns the typed client, and the
tables are declared in `apps/server/src/lib/db/schema.ts`. Friendship pairs and the
last-seen timestamp are installed by the friends migration. UserHubDO uses its own
SQLite storage and the `USER_HUB` binding in both Worker environments. Device
subscriptions and daily pair counts live in D1. The `LOBBY` binding stores queues and
pending assignments. The daily job prunes counts older than 30 UTC days.

### Checking the installed app

Serve `pnpm build` with `pnpm dev:worker` to exercise install, offline reload and
updates. The export creates `sw.js` and the revisioned public asset list after Next.js
builds. A successful online installation of the worker is required for an offline
reload. The push subscription UI reads its configuration from the Worker. Integration
tests inject signing keys and intercept delivery to the browser provider. Playwright
tests the installation offer, iPhone guide and notification permission tap. Installed
iPhone and Android apps provide the native system UI.

### Changing the schema

1. Edit `apps/server/src/lib/db/schema.ts`.
2. `pnpm db:generate` writes the next numbered SQL file (and drizzle-kit's snapshot in
   `meta/`) into `apps/server/migrations/`. Pass a name with
   `pnpm db:generate --name <topic>`. Read the SQL before committing it.
3. Commit the migration on its own. **A committed migration is never edited**; fix a
   mistake with a new migration.
4. `pnpm db:migrate:local` applies it to the local database; `pnpm db:migrate:staging`
   applies it to staging. Both apply only what is missing, so running one again is a
   no-op. Wrangler records applied migrations in the `d1_migrations` table.

Better Auth's tables (`user`, `session`, `account`, `verification`, `passkey`,
`rate_limit`) live in `apps/server/src/lib/db/auth-schema.ts`, written by its CLI: after
changing the plugins in `src/lib/auth-plugins.ts`, run `pnpm auth:generate` (never edit
the file by hand), then `pnpm db:generate`.

### Writes that must all succeed together

D1 has no interactive transactions: a Worker cannot open a transaction, read, decide and
write. Work that must be all-or-nothing goes through `runGuardedBatch(db, steps)` in
`apps/server/src/lib/db/batch.ts`, which sends the statements as one atomic D1 batch.
Wrap a statement in `guarded(...)` when it must change at least one row (for example
`UPDATE coin_account SET balance = balance - ? WHERE id = ? AND balance >= ?`). The
helper adds a check right after each guarded statement that fails when SQLite's
`changes()` is 0. The whole batch then rolls back and `GuardFailedError` is thrown. Any
other database error also rolls the batch back and is rethrown unchanged.

### Coin ledger

Only `post()` in `apps/server/src/features/economy/service.ts` writes
`coin_account.balance`; build a transaction with a builder in `lib/ledger.ts` and post
it. Locally, run the daily reconciliation with
`curl "http://localhost:8787/cdn-cgi/local/scheduled"` while `pnpm dev:worker` runs.
The property test (`tests/integration/economy/property.test.ts`) runs 3,500 random
sequences, the most that fit in about 60 s (10,000 took 177 s).

### Integration tests and the database

`vitest.config.ts` reads the committed migrations (`readD1Migrations`) and passes them to
the Workers runtime as the test-only binding `TEST_MIGRATIONS`. Before each integration
test file, `tests/integration/setup.ts` applies them (`applyD1Migrations`) and deletes
every row from the app's tables, so **each file starts from a migrated, empty database**
(the migration-seeded `mint` and `burn` accounts stay, reset to 0).
Tests in the same file share that database, so each test creates its own rows with the
factories in `tests/integration/factories.ts` (`testId()` for unique keys,
`createMeta()`); add a factory there when a feature adds a table.

Two Vitest projects run integration tests: `integration` (the production Worker, every
file except `tests/integration/lab/`) and `integration-lab` (the same configuration with
the wrangler `staging` environment, whose entry adds the voice lab and binds
`LAB_ROOM`). The gate runs both. `evictDurableObject(stub, { webSockets })` from
`cloudflare:test` resets a Durable Object's memory to test hibernation and reconnects.

A fifth project, `simulation`, holds the ledger simulation (`tests/simulation/`): 10,000
staked matches, transfers, purchases, grants and owner corrections in random concurrent
batches against the real economy services, reconciled every 1,000 operations. It takes
minutes, so only `pnpm ledger:simulate` and L3 run it. A failure reports the run's seed.

To exercise sending coins locally, the test sign-in accepts `transferReady=1` to
create an eligible sender, and `extraCoins=<n>` to post extra coins through the ledger
(so a spec can afford a shop item). The route is available only in the local test
environment.

## Quality gate

Every pull request to `main` runs the full gate on GitHub Actions (see
[Pull request gate](#pull-request-gate)); while coding, `scripts/gate.ts` runs four
levels on the laptop. Its rule: **a check that passed is not run again until one of its inputs
changes**, and the tests that run are the ones the change can affect.

| Level | Command             | Runs                                                                                                                                                   | When                                                              |
| ----- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| L0    | `pnpm test:related` | Typecheck, and the unit and component tests related to the change. No cache, no coverage, no browser.                                                  | While coding                                                      |
| L1    | `pnpm check`        | Static checks, related unit and component tests, affected integration tests. Cached.                                                                   | At checkpoints                                                    |
| L2    | `pnpm verify`       | L1, plus business-rule coverage, the build, affected and `@smoke` e2e specs, and Lighthouse on touched pages with `--lighthouse`. Cached.              | Once per task, on the final tree, before the PR                   |
| L3    | `pnpm verify:full`  | Everything, ignoring the cache: every test, every coverage area, the ledger simulation, every e2e project, Lighthouse ×3 on every page, the axe sweep. | Tasks marked `Gate: full`, every phase end before the tag, launch |

Measured on this machine with today's small suite: L0 about 3 s; L1 9 s cold and 0.1 s
when nothing changed; L2 23 s cold (with a build), 13 s after a test-only change, 0.1 s
when nothing changed; L3 about 1m40s, of which Lighthouse's three runs per page take
about 70 s. `pnpm gate:stats` shows the trend from `.verify/history.jsonl`.

### What runs in each check

| Step         | Command                                    | Inputs that invalidate a cached pass                                          |
| ------------ | ------------------------------------------ | ----------------------------------------------------------------------------- |
| typecheck    | `tsc -b`                                   | every file except documentation                                               |
| lint         | `eslint --max-warnings 0 .`                | every file except documentation                                               |
| format       | `pnpm format:check`                        | every file                                                                    |
| i18n         | `pnpm i18n:parity`                         | `apps/web/src/i18n/`, the parity script                                       |
| worker-types | `pnpm types:check`                         | `apps/server/` source and configuration                                       |
| audit        | `pnpm deps:audit` (high and critical)      | every `package.json`, the workspace file, and the date (a pass lasts one day) |
| tests        | `vitest related` (or `vitest run`)         | every file except documentation, and the selection                            |
| coverage-…   | one per rule area, complete suite          | the area, `packages/`, `apps/server/src/lib/`, test configuration             |
| integration  | `vitest run --project integration <files>` | `apps/server/`, `packages/`, `tests/integration/`, test configuration         |
| build        | `pnpm build`                               | everything under `apps/` and `packages/` except tests, root manifests         |
| e2e, axe     | `playwright test …`                        | the build inputs, `tests/e2e/`, `playwright.config.ts`                        |
| lighthouse   | `node scripts/lighthouse.ts`               | the build inputs, `tests/lighthouse/`, `lighthouserc.json`                    |

Every step's inputs also include `package.json`, `pnpm-lock.yaml`, `.nvmrc`, the gate's
own code, the Node version and the exact command. Steps run with bounded parallelism:
light steps together, at most two memory-hungry ones (tsc, ESLint, Vitest) at a time,
and heavy ones (build, browsers, Lighthouse) one after another.

### How tests are selected

The change set is every file that differs from the branch's merge base with `main`:
committed, staged, unstaged and untracked, deleted files included. If no `main` (or
`origin/main`) exists, the change set is unknown and **everything** is selected.

- **Unit and component tests**: Vitest's import graph (`vitest related`) picks the tests
  that import a changed file, directly or not. A change to test setup (Vitest or
  TypeScript configuration, manifests, the lockfile, `tests/component-setup.ts`) or a
  deleted code file runs every test.
- **Business-rule coverage**: each rule area (`packages/engine/src` and every
  `apps/server/src/features/<area>/lib`) has its own step that runs the area's
  **complete** suite with coverage, so the 90 % lines-and-branches threshold is never
  computed from a subset. An area reruns when its code or tests change, and every area
  reruns when shared code (`packages/`, `apps/server/src/lib/`) or test setup changes.
  At L2 and L3, the `tests` step leaves the rule suites to these steps. A run that
  measured nothing never counts as verified: an area with no executable rule code yet is
  shown as `skipped · no business-rule code yet` (and not cached), and rule code that no
  test executes fails the step.
- **Integration tests** call the Worker through `fetch`, so the import graph cannot see
  their dependencies. The rule: a change in `apps/server/src/features/<area>/` runs
  `tests/integration/<area>/` plus the folders of every feature that imports that area
  (found by scanning import statements, transitively). Top-level files in
  `tests/integration/` are the core set and run on any Worker change. Shared Worker code
  (`index.ts`, `lib/`, `durable/`, `migrations/`, `packages/`) or an import the scan
  cannot resolve (a computed `import()`) runs every integration test. Put new
  integration tests in the folder of the feature they exercise.
- **End-to-end** (L2): changed specs, specs whose folders in `tests/e2e/map.json` contain
  a changed file, and every `@smoke` spec. Every spec runs when shared or high-impact code
  changes: `packages/`, `apps/web/src/app`, `apps/web/src/lib`, `apps/server/src/index.ts`,
  `apps/server/src/lib`, `apps/server/src/durable`, the auth and voice features, or any
  build or test configuration. The map must list every spec, and its folders must exist;
  a broken map stops the gate instead of selecting less. L2 refuses to run without an
  `@smoke` spec.
- **`@smoke` is small on purpose**: only the critical journeys (a friendly match, a 2v2
  match, reconnect, sign-up with the daily bonus, a staked match). Feature specs are
  selected through the map, never by tagging them `@smoke`.
- **Lighthouse** (L2 with `--lighthouse`): the pages in `tests/lighthouse/pages.json`
  whose folders contain a changed source file, one run each.

### Browser projects

`playwright.config.ts`: `webkit-iphone` (iPhone 15) and `webkit-narrow` (360 × 780) in L2
and L3; `chromium-pixel` (Pixel 7) in L3; `chromium-voice` (fake microphone) for specs
tagged `@voice`; `a11y` for the axe sweep over `tests/e2e/a11y-pages.json`. The server
is the built app served by `wrangler dev` on port 8790 with `E2E=1`, started fresh for
each run; one worker; no retries; traces kept on failure in `.verify/e2e-results`.
Lighthouse uses Chromium, the default mobile profile and slow 4G, and asserts the
thresholds in `lighthouserc.json` (performance score, LCP, CLS, TBT).

### Reading the output

On success the gate prints one line, for example
`✓ L2 verify PASS — 7.2s (6 passed, 6 cached; 86 tests run)`. On failure it prints, for
each failed step, the last 40 lines of its log (the failing test, the error, the source
location), the command to rerun it, and the log's path. Everything is in `.verify/`:

- `summary.txt`: the first line is the verdict (paste it in the PR); one line per step
  with its status (`pass`, `cached`, `skipped`, `FAIL`, `not run`), duration, test
  count and what was selected. The build line says `built` or `reused: sources unchanged
since the last build`. While a gate runs it says `RUNNING (incomplete)`; an interrupted run says
  `INTERRUPTED`. Only `PASS` is a passing gate.
- `<step>.log`: the full output of each step. Read the excerpt first; open the log only
  when the excerpt is not enough.
- `history.jsonl`: one line per run (level, verdict, duration, steps cached and run,
  tests run, per-step outcome); `pnpm gate:stats` summarises it.
- `cache.json`, `last-run.json`: the cache and the record used by `--last-failed`.

### When something fails

1. Read the excerpt, fix the cause.
2. Rerun only what failed: `pnpm verify --last-failed` (or `pnpm check --last-failed`).
   It reruns the failed steps and the steps that never ran; a failed e2e step reruns only
   its failed tests (Playwright's `--last-failed`). Its verdict is `RERUN PASS`: useful
   feedback, **not** a gate result. For a single test: `pnpm vitest run <file>`.
3. Run the level again: `pnpm verify`. Passes whose inputs the fix did not touch are
   reused; everything the fix could affect runs again. This run's `PASS` is the result.

A failure is never cached, and a step's earlier pass is dropped when it fails.

### Cache troubleshooting

- The cache key of a step is a hash of its input files' contents and the facts listed
  above; a cached pass is reused only when the key is identical.
- Force a clean run of a level: `pnpm verify --fresh` (ignores the cache, still records
  new passes). L3 always runs fresh.
- Start from nothing: `rm -rf .verify` (also removes logs and history).
- If a cached pass looks wrong, the step is missing an input: add it to that step's
  inputs in `scripts/gate.ts`, which invalidates the cache for that step.

### Locks and resources

- One gate per checkout at a time (`.verify/gate.lock`); a second one waits.
- Build, e2e, Lighthouse and axe also hold the machine-wide lock
  `~/.cache/dev-gate.lock`, shared with other projects, and run under `nice -n 10`. A
  gate that needs it waits and prints the holder. A lock whose process has died is
  cleared; a lock the gate cannot read is never removed automatically. Locks are
  released on errors and on Ctrl-C.
- E2E uses one worker. `E2E_WORKERS` can lower that number but never raise it, and no
  environment variable skips a check.
- Peak memory measured on this machine: about 1.3 GB above idle for L1, L2 and L3.

### Pull request gate

`.github/workflows/quality-gate.yml` runs L3 on every pull request to `main`, as
parallel jobs on GitHub's free runners (the repository is public):

```
changes ─┬─ check: node scripts/gate.ts full --stage=check
         ├─ build: pnpm build ─┬─ e2e 1..8: every project and the axe sweep, one worker each
         │                     └─ lighthouse 1..3: every page, three runs, a third each
         └─────────────────────── Quality gate: the one result main requires
```

- **check** runs the check stage of `pnpm verify:full`: static checks, every unit and
  component test, each coverage area, every integration test and the ledger simulation.
  `--stage=<name>` runs one stage of a level (`check`, `build`, `e2e`, `lighthouse`,
  `axe`).
- **build** makes the production web export and Worker bundle once; the browser jobs
  download them. Their
  Worker runs from source, with the test-only variables and a fresh local D1 each.
- **e2e** and **lighthouse** run in the `mcr.microsoft.com/playwright` image at the
  `@playwright/test` version in `pnpm-lock.yaml`, so browsers are preinstalled. E2E is
  split with Playwright's `--shard`; Lighthouse with
  `node scripts/lighthouse.ts --all --shard=<index>/<total>`, which measures every
  third page of `tests/lighthouse/pages.json`. CI passes `--cpu-slowdown=2` instead of
  the configured 4 (see Decisions); the thresholds are the same.
- A pull request that changes only Markdown or `docs/` skips the heavy jobs; a workflow
  or action change always runs them.
- **Quality gate** passes only when every job passed. The `main` ruleset requires it,
  so a pull request merges only on a green gate. On failure, the job's logs, the
  Playwright report and traces, or the Lighthouse reports are attached to the run for
  three days.

Locally, run L1 before pushing; L2 and L3 remain available, and are the gate if the
repository is ever private again.

### Scaling and CI

Normal runs grow with the size of the change, not of the project: the import graph,
the integration convention and the e2e map select the tests, and the cache skips
unchanged checks. The costs that grow with the project are L3 (on purpose), a coverage
area's suite when that area changes, and every-test runs after shared or configuration
changes. L3 is a non-interactive command with an exit code and a summary file, so it
runs on GitHub Actions for every pull request (see Pull request gate).

## Deployment

Both environments are the same Worker with its own D1 database, served on the account's
workers.dev subdomain (no routes, no custom domain):

| Environment | Worker            | URL                                           | Deployed by                                   |
| ----------- | ----------------- | --------------------------------------------- | --------------------------------------------- |
| Staging     | `tornika-staging` | `https://tornika-staging.maryass.workers.dev` | `pnpm deploy:staging`, from the laptop        |
| Production  | `tornika`         | `https://tornika.maryass.workers.dev`         | Cloudflare Workers Builds, on merge to `main` |

`GET /api/version` returns `{ "sha": "<commit>", "builtAt": "<ISO time>" }` for the commit
the deployment was built from (`dev` locally). The deploy script bakes both values in as
the `BUILD_SHA` and `BUILT_AT` Worker variables; `wrangler.jsonc` holds placeholders.

`scripts/deploy.ts` does the same two steps for both environments: apply pending D1
migrations to the environment's database (`wrangler d1 migrations apply DB --remote`),
then `wrangler deploy`. Migrations always run first, so new code never serves against an
old schema; this is also why migrations only add (a rollback does not undo them).

- **Staging**: `pnpm deploy:staging` builds, then deploys with the local `HEAD` as the
  SHA. It refuses to run on a dirty working tree, because the reported SHA would not
  describe the deployed code. It builds with `TORNIKA_LAB=1` (the voice lab) and deletes
  `apps/web/out` afterwards, even on failure, so the gate never reuses a lab build.
  Wrangler credentials come from `.env.local` (`CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID`) or the `wrangler login` session.
- **Production**: never deployed from a laptop. Workers Builds watches `main` (builds for
  other branches are off) with build command `pnpm build`, deploy command
  `pnpm deploy:production`, root directory `/` and the build variable `NODE_VERSION=24`.
  `deploy:production` refuses to run unless `WORKERS_CI=1`, and takes the SHA from
  `WORKERS_CI_COMMIT_SHA`. Workers Builds does not run tests: a PR is merged only after
  its gate passed locally.

### Production smoke test

After every merge, run `pnpm smoke:production` (with `main` synced locally). It:

1. polls `PROD_URL/api/version` every 10 s until `sha` equals the local `main` HEAD on
   three polls in a row (a new version reaches the edges gradually, so one match is not
   enough; 10 minutes at most, and a timeout fails **without** rolling back, because the new
   version is not serving). Each poll also reads the "Workers Builds" check run that
   Cloudflare posts on that commit (`gh api …/check-runs`); if the build failed, it stops
   at once and prints the build's dashboard link. Without `gh` access it just waits;
2. runs the `@prod` Playwright specs on WebKit against `PROD_URL` (Playwright's `prod`
   project; `E2E_BASE_URL` turns off the local server);
3. on a failed spec, runs `wrangler rollback --yes` with the message
   `smoke failed for <sha>`, prints the failing spec and the SHA now serving, and exits
   non-zero.

`pnpm smoke:production --env staging` runs the same flow against `STAGING_URL` and the
current `HEAD`, rolling back with `--env staging`. `PROD_URL` and `STAGING_URL` are read
from `.env.local`. The rollback uses the `wrangler login` session, or
`CLOUDFLARE_API_TOKEN` when it is set. A rollback is the first response to a bad
deployment. After a rollback, compare the SHA from `GET /api/version` with `main`
to see which release is live. Use the failed spec's trace to decide whether the
release needs a code change. A fix or an approved retry goes through a normal PR,
followed by the full production smoke test.

`@prod` specs live in `tests/e2e/` and are never run by the gate. The gate refuses to
start while `E2E_BASE_URL` is set, so it always tests the local build. The `@prod` check
that production has no voice lab is skipped when the target is `STAGING_URL`.

### Voice lab (staging)

Open `https://tornika-staging.maryass.workers.dev/lab` on two or more
devices with the same room code (`?room=ABC123&name=Ali`, `&listen=1` for a listener),
press **Join**, then **Sit** (the tap that unlocks audio, sets the iPhone audio session
to play-and-record, captures the microphone and requests Wake Lock). The panel shows the
room and ICE states, RTT, jitter, packet loss, concealed audio, audio level and remote
tracks once a second, and "Time to recover": it starts when the page is hidden and stops
at the first sample with audio flowing after it is visible again. DTX and 32/24 kbps
apply to the next publication (**Apply settings**); FEC is always on. **Copy results**
copies a plain-text report for the device results table; its `Launch:` line says
whether the page ran in a browser tab or as an installed Home Screen app. The lab page
carries `apple-mobile-web-app-capable`, so adding it to the iPhone Home Screen opens it as
a web app (iOS 18 included).

`/lab/guide?room=ABC123` is an Arabic guide for testers: how to open the lab in a tab and
as an installed app, the scenarios of the device protocol, and how to copy and send
results. Its button opens the lab in that room. Note that iOS 26 Safari freezes its user
agent at `iPhone OS 18_7`; the real version is the `Version/26.x` part.

`/lab/copy` lists every string of the app with its key, the screen it belongs to, and the
Arabic, French and English text side by side, with a search box, for copy review.

`pnpm test:voice` runs `tests/staging/*.spec.ts` (tag `@voice`) with
`playwright.staging.config.ts` in Chromium with a fake microphone against `STAGING_URL`:
two players hear each other, the panel measures and copies, and a listener is refused a
publishing track. Deploy the branch to staging first; the gate does not run these specs.

## Workflow

Branch per change, Conventional Commits, squash-merge PRs. `main` deploys to production
through Cloudflare Workers Builds; `pnpm smoke:production` checks the deployed version
and rolls back on failure. `pnpm deploy:staging` deploys staging from the laptop.

## Owner moderation

Set the `ADMIN_USER_IDS` Worker secret to the owner's account ID (or a comma-separated
allowlist). Add a passkey from Settings, sign out, then sign in with that passkey
and open `/admin` directly. The dashboard expires 15 minutes after the passkey
sign-in. Use the environment's own passkey and secret in staging and production.

## Capacity measurements

Run `pnpm cost:report` with a Cloudflare token that has Account Analytics Read.
It prints account-wide peaks from the latest seven UTC days. The current day is
partial. The report shows provider usage alongside the app's daily allowances.
Realtime adds SFU and TURN traffic as a conservative upper bound.

To measure table costs, run `pnpm load:staging` with a temporary
`STAGING_LOAD_SECRET` configured on staging and in the local environment. The
runner opens 50 bot-only tables for ten minutes, checks their completion and
saves the counts and measurement window in `.verify/staging-load.json`. Staging
admits at most one exercise per 24 hours. Compare the measurement window with
TableDO request and duration data in Cloudflare Analytics, then remove the
temporary secret.

### Staging measurements

On 2026-11-28, 50 concurrent tables played 9,690 actions and completed 223 matches
in ten minutes. Cloudflare attributed 10,210 requests, 33.91 GB-seconds, 351,534
rows read, and 41,591 rows written to the table namespace in the measurement
window. That is about 46 requests and 0.15 GB-seconds per completed match, with
the work from partial matches included. The run used about 42% of the free
daily Durable Object write quota. Bot actions averaged 2.36 ms of provider CPU
in this exercise, above the 2 ms target. Capacity estimates now use the measured
rows and billed duration per event as a conservative baseline.

The same day's seven-day account report observed peak daily amounts of 3,928
Worker requests, 5,028 Durable Object requests, 170.20 GB-seconds of Durable
Object duration, and 1,584 D1 writes before the exercise.

### Phone traces

1. Open staging on an iPhone 11-class device and on a mid-range Android phone.
   Note the device, OS, browser, network and the tested build.
2. Capture a cold launch over 4G and a repeat launch. Note when Home first
   responds to a tap. Compare against 3 seconds cold and 1 second warm.
3. Record one deal and several turns, including a card play and a Last card
   call. In Safari Web Inspector or Chrome DevTools, check frame times, peak
   heap and the tap-to-update delay. Targets are 60 fps, no gameplay frame over
   50 ms, and a heap of at most 100 MB.
4. Record a network change during a match. Note reconnect and action response
   times, with screenshots or exported traces when available.
