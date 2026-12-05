# Decisions

Notable technical and product choices, newest first. One entry per decision: the date,
the decision, the alternatives considered, and why.

## 2026-12-05 — The quality gate runs on GitHub Actions in a public repository

- **Chosen**: the repository is public, so GitHub's standard runners are free with no
  monthly minute limit. Every pull request to `main` runs the full gate
  (`pnpm verify:full`) in parallel jobs: the gate's own check stage
  (`node scripts/gate.ts full --stage=check`, one definition of the static checks, unit,
  coverage, integration and simulation tests), one production build shared as a file,
  every e2e project and the axe sweep over eight shards, and Lighthouse (three runs per
  page) over three shards. Documentation-only pull requests skip the heavy jobs. One
  aggregate **Quality gate** result is what the `main` ruleset requires; branch rules on
  a free plan exist only for public repositories.
- **Alternatives**: keep every level on the laptop; raise the e2e worker count instead
  of sharding.
- **Why**: L3 took about 31 minutes on the 8 GB laptop (e2e alone about 20) and blocked
  other work. Each shard keeps one e2e worker, as locally, so speed comes from parallel
  machines, not from more load per machine. No check, threshold or engine was removed.
  The code is visible to anyone; no license is granted, so it stays all rights reserved,
  and third-party files (fonts) keep their own licenses. No job holds a secret.
  Production deployment and the post-merge smoke test with rollback are unchanged.
  `pnpm check` stays the local check while coding; `pnpm verify` and `pnpm verify:full`
  stay as the local fallback if the repository becomes private again.

## 2026-12-05 — Lighthouse emulates the same phone on CI with a CPU slowdown of 2

- **Chosen**: CI runs Lighthouse with a CPU slowdown of 2 (`--cpu-slowdown=2`); the
  laptop keeps 4 from `lighthouserc.json`. Every threshold is unchanged.
- **Alternatives**: lighten the home page until it passes at 4 on CI; raise the TBT
  limit on CI; make Lighthouse report-only on CI.
- **Why**: the slowdown was calibrated on the development laptop. The same tree measured
  a median total blocking time of 157 ms (`/`) and 149 ms (`/r/TESTCD`) there, and
  about 330 ms and 235 ms on GitHub's runners, which execute this JavaScript about twice
  as slowly despite a higher Lighthouse benchmark index. Halving the slowdown keeps the
  emulated device the same mid-range phone, so the budgets keep their meaning.

## 2026-12-05 — Patched transitive dependencies through overrides

- **Chosen**: `pnpm-workspace.yaml` overrides `ws` (pinned to 8.21.0 by miniflare) and
  `cross-spawn` (kept at 7.0.6 under ESLint) to their patched versions in the same major.
- **Alternatives**: wait for the parents to update; lower the audit level.
- **Why**: the dependency audit fails on high and critical advisories, and the latest
  miniflare still pins the vulnerable `ws`. A same-major patch keeps the API unchanged.

## 2026-11-28 — Precache the static export and schedule restarts around matches

The post-build step packages Serwist from the Next.js export and lists only public
assets. This keeps the build on Turbopack and leaves account and game traffic on the
network. A waiting worker checks every app tab for a running match. The requesting tab
reloads after approval.

## 2026-11-28 — Use the account hub for push delivery and quick play

The hub sends a live notice when it has a ready socket. Its offline fallback goes
directly to the browser's push service using Web Crypto. A single event reaches at
most 16 endpoints to bound subrequests. Each quick-play queue persists its allocation
until the selected accounts' hubs acknowledge it. The stake is held at the deal once
the reserved players connect. Reusing these paths keeps live delivery, connection
cleanup and coin settlement consistent.

## 2026-11-26 — Engine state is plain JSON; a rematch keeps the version growing

- **Chosen**: cards are integers 0–51, suits 0–3; `playedAces` is an array used as a set;
  each pile's top is its last element; the winner is a team (`seat % 2`, which also
  covers 1v1). A rematch starts at the previous `version + 1`, not 0.
- **Alternatives**: a `Set` for played Aces (lost when the state is stored as JSON);
  index 0 as the draw pile's top (two conventions for two piles); resetting `version`
  on each match.
- **Why**: the table stores the state as JSON and restores it after eviction, so the state
  must survive `JSON.stringify` unchanged; a table's `version` must strictly increase
  (stale-action checks), and a rematch happens at the same table.

## 2026-11-26 — Engine purity is enforced by lint; leaks are tested by scrambling

- **Chosen**: an ESLint block for engine source bans package imports, `Math.random`,
  `Date`, timers and I/O globals. The projection tests change every hidden part of the
  state (other hands, draw-pile order, played Aces) and require an identical projection.
- **Alternatives**: rely on review; test projections by listing forbidden field names.
- **Why**: nobody reviews the code by hand, so purity must fail a check; a field-name test
  would miss a leak under a new name, while the scramble test catches any dependence on
  hidden data.

## 2026-11-26 — On iPhone, play with voice in the Safari tab; install for notifications

- **Chosen**: both launch modes stay supported. The app recommends the Safari tab for
  playing with voice and the installed web app for notifications (ADR-8 as first set),
  now backed by a first device run.
- **Evidence** (2026-11-26, one iPhone on iOS 26.6.1 plus a Mac, run by one person in the
  staging voice lab): switching to WhatsApp kept the microphone on in the Safari and
  Chrome tabs, and turned it off at once in the installed web app. In both modes the
  publishing connection re-checked ICE on each return and reconnected in 0.2–0.3 s.
  Uplink RTT to the SFU: 45 ms (Mac), 75–117 ms average with peaks of 241–684 ms
  (iPhone).
- **Not yet measured**: hearing between two phones, recovery time to incoming audio, loss
  and jitter, Android, iOS 18, mobile operators, echo and battery. These need several
  phones at once and move to the device round with the voice and chat build. A
  receive-only participant on the iPhone heard nothing in one run; this was not
  reproduced on desktop and is checked again there.
- **Alternatives**: recommend the installed app for everything (it loses the microphone
  in the background), or wait for the full group round before deciding (blocks nothing
  either way, since the recommendation can change before the install flow is built).

## 2026-11-26 — Voice stays at Opus 32 kbps with DTX off

- **Chosen**: Opus about 32 kbps, in-band FEC on, DTX off.
- **Alternatives**: 24 kbps, or DTX on to save bandwidth during silence.
- **Why**: the first device run had no two-way listening, so there is no evidence that DTX
  does not clip speech; the documented default stays until a group round compares them.

## 2026-11-26 — The device-test guide is in Arabic only, outside the catalogues

- **Chosen**: the staging `/lab/guide` page is hard-coded Arabic, RTL.
- **Alternatives**: catalogue keys in `ar`, `fr` and `en`.
- **Why**: it is a one-off instruction sheet for the Arabic-speaking testers, staging only,
  like the English lab screen.

## 2026-11-26 — No username and password sign-in: scrypt does not fit 10 ms of CPU

- **Chosen**: sign-in is Google and passkeys only (plus anonymous guests); usernames stay
  as public handles for friends and tables, never as a credential. No password is
  hashed in the Worker.
- **Measured** (staging, Workers free plan, 2026-11-26): 200 requests per setting, each
  hashing one random password with Better Auth 1.7.28's key derivation (`node:crypto`
  scrypt on workerd, NFKC, 16-byte hex salt, 64-byte key). CPU from `wrangler tail`,
  which samples events, so the CPU columns cover the samples shown; failed requests count
  every reply (HTTP 503 = killed for exceeding CPU). Script: `scripts/hash-probe.ts`.

  | Setting (N, r, p)                 | Memory  | CPU samples | CPU p50 | CPU p99 | Failed requests |
  | --------------------------------- | ------- | ----------- | ------- | ------- | --------------- |
  | 2^10, 8, 1                        | 1 MiB   | 75          | 2 ms    | 7 ms    | 0 of 200        |
  | 2^11, 8, 1                        | 2 MiB   | 70          | 5 ms    | 20 ms   | 0 of 200        |
  | 2^12, 8, 1                        | 4 MiB   | 71          | 10 ms   | 19 ms   | 0 of 200        |
  | 2^13, 8, 1                        | 8 MiB   | 71          | 19 ms   | 33 ms   | 0 of 200        |
  | 2^14, 8, 1                        | 16 MiB  | 76          | 33 ms   | 78 ms   | 110 of 200      |
  | 2^14, 16, 1 (Better Auth default) | 32 MiB  | 90          | killed  | 140 ms  | 183 of 200      |
  | 2^15, 8, 1                        | 32 MiB  | 90          | killed  | killed  | 200 of 200      |
  | 2^16, 8, 1                        | 64 MiB  | 121         | killed  | 268 ms  | 193 of 200      |
  | 2^17, 8, 1 (OWASP minimum)        | 128 MiB | 164         | killed  | killed  | 200 of 200      |

  "Killed" means the percentile falls on an invocation stopped at the CPU limit (tail
  reports about 10 ms for those). The free plan lets some requests run past 10 ms, which
  is why 2^11–2^13 returned 200 while their p99 is over the limit; it kills them once
  the overrun repeats.

- **Alternatives**: the strongest setting under 8 ms p99, N 2^10 r 8 (1 MiB, 1/128 of
  the OWASP minimum work and 1/256 of Better Auth's default: an offline attacker with a
  leaked hash tries passwords 128 times faster than at the minimum); a weaker hash such
  as PBKDF2 or SHA-256 (worse); hashing on Workers Paid (costs money, refused by the $0
  rule); a separate hashing service (new provider, cost and secrets).
- **Why**: no setting that is safe to store passwords with fits the free plan's CPU
  limit, and the recorded default for this case is to drop username + password and keep
  recovery through Google or a passkey. The owner can still revisit it (tracker question).

## 2026-11-26 — The voice lab exists only in the staging build

- **Chosen**: the staging Worker has its own entry (`src/staging.ts` = the production
  Worker plus `/api/lab/*` and `LabRoomDO`, bound only in `env.staging`); the `/lab` page
  is a page only when the web build adds the `lab.tsx` page extension (`TORNIKA_LAB=1`,
  set by the staging deploy). An e2e spec in the gate and a `@prod` spec in the production
  smoke prove the production build has neither.
- **Alternatives**: one bundle with the lab hidden behind a runtime flag or a 404 (the
  code would still ship to production); a separate lab Worker (a second deploy, URL and
  set of secrets to keep in sync).
- **Why**: the task requires that production does not contain the lab, and a separate
  entry keeps the staging Worker identical to production everywhere else.

## 2026-11-26 — One SDP exchange per SFU session, enforced on both sides

- **Chosen**: the phone queues its own subscriptions and publishes one at a time; the
  room also records "busy" per session in the socket attachment and answers an
  overlapping request with `SFU_BUSY`. A subscription stays busy until the phone's answer
  is accepted by `renegotiate`.
- **Alternatives**: a promise queue in the Durable Object (lost when it hibernates
  between the offer and the answer); trusting the client alone.
- **Why**: the SFU can reject overlapping exchanges with HTTP 406, and Durable Object
  input gates do not hold across the SFU `fetch`; the attachment survives hibernation.

## 2026-11-26 — Voice specs against staging run outside the gate

- **Chosen**: `pnpm test:voice` (`playwright.staging.config.ts`, `tests/staging/`) runs
  the `@voice` lab specs in Chromium against `STAGING_URL`; the lab's server logic is in
  the gate through the `integration-lab` Vitest project (the staging Worker in the
  Workers runtime).
- **Alternatives**: running them in the gate (the gate tests the local production build
  and refuses deployed URLs); a local SFU stand-in (would not prove the real SFU).
- **Why**: the lab exists only on staging, and the point is to prove the real SFU path.

## 2026-11-26 — Only the staging SFU app exists for now

- **Chosen**: the Realtime SFU app `tornika-staging` was created through the account API
  and its ID and secret stored as Worker secrets of `tornika-staging`. The production app
  is created by the task that brings voice to production tables.
- **Alternatives**: create the production app now as well.
- **Why**: an app secret is shown only once, at creation; its only proper home is the
  production Worker's secrets, and production changes only through a merge to `main`.

## 2026-11-26 — Wrangler runs with an account API token on the laptop

- **Chosen**: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env.local`, loaded
  by the staging deploy and the production smoke test (rollback).
- **Alternatives**: the `wrangler login` session (it stopped authenticating on this
  machine).
- **Why**: the token works unattended and its permissions are listed in `.env.example`.

## 2026-11-26 — The voice lab's screen is in English only

- **Chosen**: the `/lab` texts are hard-coded English, outside the catalogues.
- **Alternatives**: catalogue keys in `ar`, `fr` and `en`.
- **Why**: it is a staging-only measurement tool for the team, never shown to players,
  and is replaced by the real voice client.

## 2026-11-26 — The first paint carries only the splash cards

- **Chosen**: the client app is its own chunk (`next/dynamic`, no server render), and
  the splash's wordmark and tagline fade in 150 ms after the cards, in space reserved
  from the start. The app's code and the splash's web fonts then download after the
  first paint instead of competing with it. Lighthouse LCP on `/` went from 3.35 s to
  2.3 s (performance 0.97).
- **Alternatives**: inlining the stylesheet (`experimental.inlineCss`: measured worse,
  3.0 s); system fonts on the splash (loses the design's type); an SVG wordmark (needs
  font tooling for little gain, since the tagline still needs its font).
- **Why**: about 100 KB of fonts and 100 KB of app code started before the first paint
  on slow 4G; the cards alone paint as fast as the old placeholder page.

## 2026-11-26 — Page CSP from build-time script hashes in `_headers`

- **Chosen**: after `next build`, a script hashes every inline `<script>` of the static
  export (SHA-256) and writes `apps/web/out/_headers`; Cloudflare applies it to every
  static response, including pages the Worker fetches through `ASSETS`. `script-src` is
  `'self'` plus those hashes. The header definitions live in one server module that the
  Worker also uses for its own replies. The build fails if a header line would exceed
  Cloudflare's 2,000-character limit (7 hashes used 846 characters).
- **Alternatives**: `'unsafe-inline'` for scripts (any injected script would run);
  nonces (need server rendering, which a static export does not have); routing every
  page through the Worker to add headers (spends the free daily Worker requests that
  static assets do not).
- **Why**: a strict script policy at no runtime cost. Styles keep `'unsafe-inline'`
  because React and Radix set `style` attributes, which hashes cannot cover.

## 2026-11-26 — Language chosen per device, applied before the first paint

- **Chosen**: the language is stored in `localStorage` (`app.locale`, read and written
  inside try/catch); a tiny inline `<head>` script applies it to `<html lang dir>`
  before the first paint; each catalogue is its own chunk, loaded before the first
  screen. Numbers use `<locale>-u-nu-latn`, so Arabic shows Western digits.
- **Alternatives**: a language segment in the URL (the URL is only an entry point);
  bundling all three catalogues (every phone would download all of them).
- **Why**: no right-to-left flash for a French or English player, no URL change, and
  each phone downloads only its own language. Accounts will also store it later.

## 2026-11-26 — Splash in the HTML, hidden by `data-ready`

- **Chosen**: the entry pages contain the splash markup and its critical CSS inline,
  with the tagline in all three languages (from the catalogues) and CSS showing the
  one matching `<html lang>`. The client sets `<html data-ready>` when its first
  screen has rendered, and the splash fades out.
- **Alternatives**: a React splash (paints only after JavaScript runs); a timer.
- **Why**: the brand is the first paint, and the splash never hides an app that is not
  ready or lingers after one that is.

## 2026-11-26 — Reference IDs and minimal API logging

- **Chosen**: 8-character Crockford base32 reference IDs (`7K2Q9F0B`), generated with
  injected randomness in `packages/protocol`. Every API reply carries one
  (`X-Request-Id`); only unexpected errors and telemetry posts write a log line. The
  error screen shows its own reference and posts it to `/api/telemetry` with the
  screen name and error class, never the message.
- **Alternatives**: logging every request (exceeds the cost guardrail of one line per
  match plus errors); UUIDs (too long to read out to the owner).
- **Why**: a player's report can be matched to a log line without personal data, within
  the free Workers Logs budget.

## 2026-11-26 — API Origin check: same origin plus `ALLOWED_ORIGINS`

- **Chosen**: the JSON API accepts a request only when its `Origin` equals the Worker's
  own origin or appears in the optional `ALLOWED_ORIGINS` variable (local
  development); a missing `Origin` is refused.
- **Alternatives**: a fixed list of the production and staging hosts.
- **Why**: production, staging and local test ports are each their own origin, so no
  list needs maintaining, and a cross-site page can never forge `Origin`.

## 2026-11-26 — Placeholder copy for the empty tabs

- **Chosen**: each Home tab shows a title and a short empty state in the three
  languages, written for the shell (the design has no copy for these placeholders);
  each tab's own screen replaces it.
- **Alternatives**: blank tabs.
- **Why**: every list screen needs an empty state, and a blank screen reads as broken.

## 2026-11-26 — The production smoke test stops on a failed build

- **Chosen**: while waiting for the new commit, `smoke:production` also reads the
  Workers Builds check run on GitHub and fails at once, with the build link, when it
  failed. It runs the specs only after three polls in a row report the new commit.
- **Alternatives**: waiting for the 10-minute timeout; reading the build log through the
  Cloudflare API (needs an extra credential).
- **Why**: a failed build looked the same as a slow one for ten minutes; the check run is
  already readable with the `gh` login every session has. A single match was not enough:
  during the rollout the next request reached an edge still serving the old version, and
  the smoke test rolled back a good deploy.

## 2026-11-26 — The Tailwind theme is exactly the design tokens

- **Chosen**: the design's `tokens.css` is copied unchanged as the theme, after a reset
  that removes Tailwind's default palette; a test keeps it equal to `tokens.json`, and
  another rejects raw hex colours and arbitrary pixel classes in components. Design
  sizes off the type scale use the nearest token.
- **Alternatives**: extra tokens for every size in the mockups; keeping the default
  palette alongside.
- **Why**: one vocabulary for every screen; a colour or size that is not in the design
  cannot slip in unnoticed. Rounding stays within the design's ±2 px tolerance.

## 2026-11-26 — shadcn/ui components restyled in place

- **Chosen**: shadcn/ui (Radix, style `radix-nova`) generated into
  `src/components/ui/` and rewritten with the tokens: unused variants removed, sheets
  only from the bottom, no built-in close buttons (they carried hard-coded English
  text; Escape and the dialog's own buttons close). Class merging uses `cn` configured
  with the design's type scale. The Google font and theme that the shadcn init adds were
  removed.
- **Alternatives**: mapping shadcn's semantic colour names onto the tokens and keeping
  the default styles.
- **Why**: the design's buttons, sheets and tags differ from the defaults in size and
  colour, and a second set of colour names would let screens bypass the tokens.

## 2026-11-26 — Self-hosted OFL fonts

- **Chosen**: EB Garamond, Cormorant Garamond, Noto Naskh Arabic and Amiri as the
  design's woff2 subsets, bundled by Next.js with `font-display: swap`. All four are SIL
  Open Font License 1.1 (licence texts in `apps/web/src/styles/fonts/`), which allows
  bundling and redistribution with the app.
- **Alternatives**: Google Fonts at runtime; `next/font/google`.
- **Why**: no third-party request (privacy and offline shell), and the subsets are
  already cut to latin, latin-ext and arabic.

## 2026-11-26 — Component gallery served only in e2e runs

- **Chosen**: `/dev/components` is part of the static export, but the Worker runs first
  for `/dev/*` and answers 404 unless `E2E=1`; `next dev` always shows it.
- **Alternatives**: a separate build for tests; a client-side check.
- **Why**: the gate tests the same build that ships, and the gallery never reaches
  players.

## 2026-11-26 — Four-colour suits borrow existing tokens, behind a flag

- **Chosen**: `SuitSymbol` and `SuitBadge` accept a four-colour palette (diamonds use
  `team-b`, clubs use `sage`), hidden behind `flags.fourColourDeck` (off). Card faces
  keep the two-colour art.
- **Alternatives**: new colours not in the design; no palette until the art exists.
- **Why**: the design has no four-colour colours or art yet (open question 12); the
  switch stays in one place for when they arrive.

## 2026-11-26 — Deployed commit baked in as Worker variables

- **Chosen**: the deploy script passes `--var BUILD_SHA:<sha> --var BUILT_AT:<time>` to
  `wrangler deploy`; `wrangler.jsonc` holds `dev` placeholders, and `GET /api/version`
  returns them.
- **Alternatives**: `--define` compile-time constants (need hand-written global
  declarations and a second default for tests); reading git at runtime (a Worker has no
  repository).
- **Why**: variables are typed by `wrangler types`, visible in the dashboard, and travel
  with each Worker version, so a rollback also reverts the reported SHA.

## 2026-11-26 — Production deploy guarded to Workers Builds; smoke rollback uses wrangler login

- **Chosen**: `deploy:production` exits unless `WORKERS_CI=1`. `pnpm smoke:production`
  rolls back with whatever credentials wrangler has: the owner's `wrangler login`
  session, or `CLOUDFLARE_API_TOKEN` if set. A wait timeout never rolls back.
- **Alternatives**: a mandatory scoped API token in the shell; rolling back on timeout.
- **Why**: production must change only through a merge; the login session already has
  Workers Scripts write access, so a second credential adds no safety; and on a timeout
  the new version is not serving, so rolling back would replace a good version.

## 2026-11-26 — The gate refuses to run against a deployed URL

- **Chosen**: `E2E_BASE_URL` switches Playwright to a remote target for `@prod` specs;
  the gate exits with an error while it is set.
- **Alternatives**: a separate Playwright config for the smoke test.
- **Why**: one config keeps the devices identical; the refusal keeps the guarantee that
  no environment variable changes what the gate tests.

## 2026-11-26 — Guarded D1 batches fail through an in-SQL check

- **Chosen**: `runGuardedBatch` follows each guarded statement with
  `SELECT CASE WHEN changes() = 0 THEN json('guard') END` in the same D1 batch. A 0-row
  change makes that statement raise an error, so D1 rolls the whole batch back.
- **Alternatives**: read the changed-row counts after the batch and undo with a second
  write (not atomic: a crash in between leaves a partial write); SQLite `RAISE()` (only
  allowed inside triggers); a trigger per table (hidden logic spread across migrations).
- **Why**: D1 has no interactive transactions, and a 0-row `UPDATE` is not an error by
  itself. Checking inside the batch is the only way to fail the batch atomically with no
  extra rows written. The helper recognises the check's error ("malformed JSON") and
  throws `GuardFailedError`.

## 2026-11-26 — Each integration file empties the database itself

- **Chosen**: a Vitest setup file applies the committed migrations and deletes every app
  row before each integration test file.
- **Alternatives**: rely on the Workers Vitest plugin's storage isolation.
- **Why**: the plugin has no isolation option to pin this behaviour, so an explicit reset
  makes "every file starts empty" true whatever the plugin does. It costs a few local
  statements per file.

## 2026-11-25 — Gate tooling: Vitest 5 with the Workers Vitest plugin

- **Chosen**: Vitest 5 with `@cloudflare/vitest-plugin`; integration tests call the
  Worker through `exports.default.fetch()` from `cloudflare:workers`.
- **Alternatives**: `@cloudflare/vitest-pool-workers` with Vitest 4, and its `SELF`
  helper.
- **Why**: the pool package is deprecated and renamed to the plugin, which supports
  Vitest 5 and ships the same workerd release as Wrangler; `SELF` is deprecated.

## 2026-11-25 — The gate caches passes and selects tests by the change

- **Chosen**: each check's pass is cached under a hash of its inputs and skipped until
  they change; tests are selected by Vitest's import graph, a folder convention plus an
  import scan for integration tests, and the e2e map; anything unclear selects
  everything. Business-rule coverage runs each rule area's complete suite, cached per
  area. L3 ignores the cache.
- **Alternatives**: running every suite on every gate; computing coverage from the
  related tests only; a build tool with its own task cache (Turborepo, Nx).
- **Why**: task gates should cost in proportion to the change as the suite grows to
  thousands of tests, without coverage measured from a subset; a small cache in the gate
  script avoids a new tool for one workspace.

## 2026-11-25 — One gate per checkout; the machine-wide lock only for heavy steps

- **Chosen**: `.verify/gate.lock` serialises gates in one checkout; build, browsers and
  Lighthouse also take `~/.cache/dev-gate.lock`. Memory-hungry static checks run at most
  two at a time.
- **Alternatives**: holding the machine-wide lock for the whole gate; unbounded
  parallelism.
- **Why**: two gates in one checkout share `.verify/` and collided on coverage output;
  light checks need not wait for another project's browser run; two tsc/ESLint/Vitest
  processes at once stay within an 8 GB machine running other work.

## 2026-11-25 — No CI runner for L3

Superseded on 2026-12-05: the gate runs on GitHub Actions in a public repository.

- **Chosen**: L3 runs locally at phase ends; it is CI-ready (non-interactive, exit code,
  summary file) but no CI service is configured.
- **Alternatives**: GitHub Actions for L3 and authoritative Lighthouse numbers.
- **Why**: the owner's Actions minutes are used up and paid CI is out of budget. Local
  Lighthouse uses simulated throttling, which is stable enough on this machine.

## 2026-11-25 — E2E and Lighthouse on port 8790; Worker types from the example variables

- **Chosen**: the gate's Worker server listens on 8790 (`WORKER_PORT`), not 8787;
  `wrangler types` reads `apps/server/.dev.vars.example`, not the local `.dev.vars`.
  Lighthouse runs once per page in L2 and three times (median) in L3, with simulated
  slow 4G.
- **Alternatives**: sharing port 8787 with `pnpm dev`; generating types from whatever
  `.dev.vars` exists; three Lighthouse runs per page every time.
- **Why**: the gate must not collide with a running dev server; the types check must
  give the same answer on every machine; one run is enough feedback during a task, and
  phase ends take the median of three.

## 2026-11-25 — Invite links reach the app through the single-page fallback

- **Chosen**: the static export renders `/r/[code]` once with a placeholder parameter;
  the Worker serves the app shell for every unknown path, and the app reads the code
  from the address. Only `/api/*` runs Worker code before the assets.
- **Alternatives**: rewriting `/r/*` to a dedicated exported page in the Worker; running
  the Worker first for every request.
- **Why**: invite codes are not known at build time, and serving assets without running
  Worker code keeps them free and fast.

## 2026-11-25 — TypeScript 6.0 and ESLint 9

- **Chosen**: TypeScript 6.0.3 and ESLint 9.39.5.
- **Alternatives**: TypeScript 7 and ESLint 10, the newest releases.
- **Why**: typescript-eslint supports TypeScript below 6.1 only, and the React, import
  and accessibility plugins bundled with the Next.js ESLint config do not yet accept
  ESLint 10. Upgrade both when the linters support them.

## 2026-11-25 — Plain `<img>` instead of `next/image`

- **Chosen**: the Next.js `no-img-element` lint rule is off; images are plain `<img>` with
  fixed dimensions.
- **Alternatives**: `next/image` with a custom loader.
- **Why**: a static export has no image optimisation server, and the assets are already
  sized.

## 2026-11-23 — Performance is gated by user-felt metrics, not bundle size

- **Chosen**: the gate checks Lighthouse performance, LCP, CLS and TBT, plus field INP
  and frame rate; there is no byte limit on JavaScript.
- **Alternatives**: a fixed JavaScript size budget.
- **Why**: the framework's baseline alone is close to typical size budgets, and what
  players notice is speed, not bytes.

## 2026-11-23 — Quality gate runs locally, no hosted CI

Superseded on 2026-12-05: the gate runs on GitHub Actions in a public repository.

- **Chosen**: every gate level runs on the developer's laptop with a machine-wide lock;
  production deploys through Cloudflare Workers Builds and a production smoke test with
  rollback.
- **Alternatives**: GitHub Actions for the gate.
- **Why**: the account's included Actions minutes are nearly used up and the project
  must cost nothing.

## 2026-11-23 — Everything on Cloudflare's free plans

- **Chosen**: Workers, Durable Objects, D1 and Realtime SFU on free plans; capacity
  counters refuse new tables at 80% of any daily budget.
- **Alternatives**: a VPS with a Node game server; Supabase or Firebase for data; a
  third-party voice service.
- **Why**: a $0 monthly bill is a hard requirement, and one Durable Object per table
  gives an authoritative game server with no infrastructure to run.

## 2026-11-23 — Play-money coins only

- **Chosen**: coins are granted and won, never bought, sold or cashed out.
- **Alternatives**: paid coin packs.
- **Why**: stakes with real money would make the game gambling.

## 2026-11-23 — Three languages, Arabic first

- **Chosen**: Arabic (right-to-left, default), French and English, complete at launch.
- **Alternatives**: a regional dialect as a fourth language.
- **Why**: the owner chose the three written languages the players use.

## 2026-11-23 — No chat word filter and no quick phrases

- **Chosen**: free chat with mute, block, report, rate limits and automatic temporary
  mutes; no predefined phrase buttons.
- **Alternatives**: a banned-words list; one-tap phrases.
- **Why**: the owner's decision; moderation relies on players' reports.

## 2026-11-23 — The design comes before the build

- **Chosen**: the full visual design is produced before the first feature is built.
- **Alternatives**: build with default styles and integrate the design later.
- **Why**: the game's feel depends on the table, cards and motion, and integrating later
  would redo most screens.

## 2026-11-25 — Night-table look, the owner's deck and characters

- **Chosen**: the approved visual design: dark slate and copper,
  serif type (EB Garamond, Cormorant Garamond, Noto Naskh Arabic, Amiri — all OFL),
  the owner's 52-card royal deck and 15 original characters with six expressions, all
  free to pick; a How-to-play walkthrough and rules page; a designer credit link; admin
  player list and timed bans.
- **Alternatives**: the earlier minimal black direction with drawn avatars and SVG cards.
- **Why**: the owner's choice in the design session.

## 2026-11-26 — Rule rulings for cases the rules left open

- **Chosen** (owner): any misplay against an Ace attack, not only a spent Ace, costs
  1 + 3 = 4 cards and ends the attack; a Last card call lapses whenever the hand is not
  exactly one card; after the empty-hand draw (R11.2, R11.4) the player must call Last
  card before playing that card; in 2v2 the partner may win only on the turn right after
  the sleep last card.
- **Alternatives**: 1 card and the attack stays; a call that lasts the match; no call
  after the empty-hand draw; a partner win on any partner turn while the hand is empty.
- **Why**: each follows the written rule most literally (R14.3, R10.1, R11.3).

## 2026-11-26 — Misplays are accepted actions; refusals are only structural

- **Chosen**: `apply` accepts every card play and penalizes a misplay; it refuses only
  `NOT_YOUR_TURN` and `INVALID_ACTION` (second draw, pass before drawing, card not held,
  Valet without a suit, a Last card call without exactly one card). A declaration where
  none is allowed is ignored.
- **Alternatives**: refuse illegal cards; refuse a stray declaration.
- **Why**: R14.5 allows every misplay, and refusing illegal cards would act as a hint.

## 2026-11-26 — The partner's winning turn is a state field

- **Chosen**: `partnerMayWin` in `GameState`, set when a 2v2 player's sleep last card
  hands the turn to the partner and cleared at the next turn change.
- **Alternatives**: derive the window from the other fields.
- **Why**: after an opponent's sleep card the partner can get a second turn before the
  empty-handed player's, and nothing else in the state tells the two apart.

## 2026-11-26 — The bot reuses the engine's legality with its own memory

- **Chosen**: the legality helpers take only the fields they read; the bot fills the
  played-Ace field from the Aces it saw hit the table (opening card, plays, misplays).
- **Alternatives**: a separate bot rule set; giving the bot the full state.
- **Why**: one rule implementation, and Invariant 18. Every played Ace is a public
  event, so an attentive player's memory equals the hidden set.

## 2026-11-26 — Client actions carry no seat

- **Chosen**: the `action` message carries `PlayCard`, `Draw`, `Pass` or `CallLastCard`
  without a seat; the table adds the socket's bound seat before calling the engine.
- **Alternatives**: send the seat and compare it on the server.
- **Why**: a client can never name another seat (Invariant 4, never trust client seat IDs).

## 2026-11-26 — 4 KB message cap, 16 KB for voice SDP

- **Chosen** (owner): every socket message is capped at 4 KB of UTF-8, except
  `voice.offer` and `voice.answer`, which may reach 16 KB.
- **Alternatives**: 4 KB for everything.
- **Why**: SDP offers are often 3–6 KB (Safari more), so a strict 4 KB cap would break
  voice on some phones; every other message keeps the flood protection.

## 2026-11-26 — Property-test arbitraries live in the property test file

- **Chosen**: the fast-check arbitraries sit in `packages/engine/src/properties.test.ts`.
- **Alternatives**: a separate `arbitraries.ts`.
- **Why**: a non-test engine file may not import fast-check (the engine purity lint),
  and widening that lint's ignore list is not allowed.

## 2026-11-26 — Rate limits in a Durable Object per key

- **Chosen**: `RateLimitDO`, one object per key (`tableCreate:ip:<address>`,
  `tableJoin:ip:<address>`), with a sliding window over stored timestamps; it forgets the
  key once every hit has expired.
- **Alternatives**: the Workers rate limiting binding; a D1 table.
- **Why**: the binding only has 10 s and 60 s windows (we need one hour and 10 minutes),
  and D1 would write a row on every join.

## 2026-11-26 — Guest identity until accounts exist

- **Chosen**: `hello` (and `POST /api/tables`) carry a random 128-bit guest token from the
  browser; the user ID is a hash of it, so the token is never stored or sent back. Sign-in
  replaces it behind the same `resolveUser`.
- **Alternatives**: host = the first socket to say `hello`.
- **Why**: anyone holding the code could otherwise take the host role.

## 2026-11-26 — Visitors, players and spectators

- **Chosen**: after `hello` a socket is a visitor (lobby only); `sit` makes it a player;
  `watch` makes it a spectator (at most 8), who cannot sit. New messages `watch`, `close`
  and `spectatorChat`.
- **Alternatives**: every unseated socket is a spectator.
- **Why**: "cannot sit while watching" and the cap of 8 need a distinct spectator role,
  and a full lobby of watchers must not keep new players from seeing the seats.

## 2026-11-26 — Unknown table codes answer over the socket

- **Chosen**: the upgrade is accepted; `hello` gets `TABLE_NOT_FOUND` and close 4004.
  Nothing is written for an unknown code.
- **Alternatives**: refuse the upgrade with 404.
- **Why**: a browser cannot read a refused upgrade's status, so the phone could not tell a
  closed table from a network failure.

## 2026-11-26 — Two rows written per action

- **Chosen**: the bots' Ace memories, the next bot move's time and the match counters live
  in the `snapshot` row, so an accepted action writes that row and one `actions` row.
- **Alternatives**: a memory column per seat.
- **Why**: the Durable Object budget targets one snapshot and one action row per action.

## 2026-11-26 — Refused actions come with the current view

- **Chosen**: `STALE` and `NOT_YOUR_TURN` are followed by a fresh `snapshot`; the
  engine's `INVALID_ACTION` (a card not held, a second draw) is sent as `VALIDATION`.
- **Alternatives**: a new `INVALID_ACTION` error code.
- **Why**: the phone only needs to spring the card back; no new user message is needed.

## 2026-11-26 — Leave, rematch and close

- **Chosen**: Leave works during and after a match (in the lobby, `stand`); a left seat is
  final for the match and its token no longer binds. A rematch needs every present seated
  player (bot-played seats carry on). The host's close deletes the table at once.
  With no human left the bots finish at once, the match is `abandoned`, leavers
  `forfeited`, and the table closes.
- **Alternatives**: wait for absent players before a rematch; keep a closed table for 30
  minutes.
- **Why**: an absent player must not block the others, and a closed table has nothing
  left to keep.

## 2026-11-26 — Test decks and test clocks

- **Chosen**: a table with `meta.seed` uses a seeded RNG per version; the create route
  accepts `seed` only with `E2E=1`. Integration tests set the seed and move timers by
  rewriting stored times, then run the alarm.
- **Alternatives**: a test-only timer override in the Worker.
- **Why**: production code keeps the real 60 s, 1.2 s and 30-minute values, and the seed
  hook is unreachable outside local test runs.

## 2026-11-26 — One table screen for the whole visit

- **Chosen**: entering a table (link, code, create, Back to your table) pushes one `table`
  screen; the table's state picks its view: guest name, sit, lobby, game, closed.
- **Alternatives**: separate lobby, table and results screens on the stack.
- **Why**: the address never changes while seated (Invariant 17), and a reconnect redraws
  whatever the snapshot says without navigation.

## 2026-11-26 — The host sits in the create tap

- **Chosen**: Create table also sends `sit` for seat 0 and does the audio and wake-lock
  unlock in the same tap; the invite sheet opens over the lobby.
- **Alternatives**: the host taps a seat like everyone else.
- **Why**: the creator always plays; it saves a tap and a second unlock gesture.

## 2026-11-26 — Guest names and the invite title

- **Chosen**: a guest's name is the character's name until they type one; someone who
  opens a link is asked once per device for a name and a character. That screen is titled
  "Table K7TQ2M", not "Seira's table".
- **Alternatives**: open a socket first to read the host's name.
- **Why**: the table speaks only after `hello`, which carries the name; a second socket
  would spend the per-IP join limit.

## 2026-11-26 — The hand fan keeps 44 pt slices

- **Chosen**: the fan widens its step when the table is scaled down and becomes the
  scrolling strip once a slice would be under 44 pt on screen (about 7 cards on a phone).
- **Alternatives**: the fan up to 12 cards, as first planned.
- **Why**: 12 overlapping cards cannot keep 44 pt hit slices on a 390-wide stage; touch
  size wins.

## 2026-11-26 — Results show card counts, not faces

- **Chosen**: the results list each other player with their remaining card count as card
  backs.
- **Alternatives**: turn the remaining hands face up, as the design shows.
- **Why**: no message may carry another seat's hand (Invariant 2); revealing them needs a
  protocol change and an owner decision.

## 2026-11-26 — Offline and background on the table

- **Chosen**: the browser's `offline` event suspends the table socket (seat held, actions
  paused, banner); `online` reconnects at once; coming back to a page hidden for 2 s or
  more reconnects so the table renders from a fresh snapshot. Only the Leave button
  leaves.
- **Alternatives**: wait for the socket to time out; keep the old socket after a
  background.
- **Why**: a phone that lost signal or was backgrounded often holds a dead socket; a
  fresh `hello` is the quickest way to the live state.

## 2026-11-26 — End-to-end tables: own addresses, seeded matches, a short grace

- **Chosen**: locally each test browser context sends its own `CF-Connecting-IP` (local
  wrangler honours it; Cloudflare's edge overwrites it); the e2e server applies the D1
  migrations before it starts; scripted matches replay the table's seeded deal with the
  engine in Node to plan moves, then play them with real gestures; with `E2E=1` the
  reconnect grace is 3 s.
- **Alternatives**: raise the production per-IP limits; random play; rewrite stored
  times from the browser.
- **Why**: production limits stay untouched, specs are repeatable, and a browser test
  cannot reach Durable Object storage the way integration tests do.

## 2026-11-26 — Design pieces left to their own tasks

- **Chosen**: not built yet: the (?) help button (How to play), sign-in, wallet, friends,
  missions and stakes on Home and in the lobby, seat level and wins chips, the "Thinking…"
  chip, the voice row, mic button and caption, QR scanning in Join (a phone's camera opens
  the link), the Kaboot results. Arabic third-person captions use neutral phrasing.
- **Alternatives**: placeholders for each.
- **Why**: each needs data or a feature that does not exist yet; characters have no
  recorded gender for feminine verb forms.

## 2026-11-27 — Table motion with CSS keyframes, not the Motion library

- **Chosen**: a small animation queue in TypeScript and CSS keyframes (transform and
  opacity only); elements mount at once with a fixed delay, a 1 s backlog snaps forward,
  and a resync snapshot cancels pending jobs.
- **Alternatives**: Motion (`motion/react`), planned in the stack.
- **Why**: every animation is a fixed keyframe; the library would add weight to the table
  chunk for nothing, and CSS lets reduced motion swap every effect for a fade in one rule.

## 2026-11-27 — Synthesised sound effects, no audio files

- **Chosen**: Web Audio oscillators and filtered noise, one effects gain at most 0.25
  (default 0.125) against voice at 1, ducked to 35% while someone speaks.
- **Alternatives**: recorded samples.
- **Why**: no download, no licences, and the effects stay quieter than voice by
  construction.

## 2026-11-27 — The rules page has its own document per language

- **Chosen**: `/how-to-play` (Arabic), `/how-to-play/fr`, `/how-to-play/en` under their
  own root layout, so the static HTML carries `lang`, `dir`, canonical and hreflang; the
  app moved into an `(app)` route group.
- **Alternatives**: one page switching language in the browser; the app's root layout
  with its boot script.
- **Why**: search engines read the static HTML, and the app's boot script would set the
  language from the visitor's stored choice instead of the address.

## 2026-11-27 — How-to-play scope while other screens do not exist yet

- **Chosen**: a Settings screen with the rows that exist (language, game sounds, How to
  play, About); Profile shows How to play, Replay the walkthrough and Settings; About
  links to How to play only; "Practice against bots" stays hidden. The credit link opens
  the owner's site, `https://abdellahi.dev/en`.
- **Alternatives**: placeholder rows and pages.
- **Why**: Privacy, licences, accounts and bot practice belong to later work; a row that
  leads nowhere would be a stub.

## 2026-11-27 — The frame-time target is checked on real phones

- **Chosen**: the seeded 2v2 trace on headless WebKit is kept as a comparison only.
- **Alternatives**: assert "no frame over 50 ms" in the headless run.
- **Why**: four headless phones on one laptop drop frames with motion off as often as with
  it on (motion on: 13–17 frames over 50 ms; motion off: 26–30); only a real phone
  measures the animation cost.

## 2026-11-27 — Accounts: Google and passkeys, no passwords

- **Chosen**: Better Auth 1.7.28 at `/api/auth/*` with Google, passkeys, anonymous users
  for guests and the username plugin as a public handle. "Create account" is a username
  plus a passkey on the phone; Google sign-ups choose their username next. Password,
  email and recovery-code routes are switched off.
- **Alternatives**: username and password with recovery codes.
- **Why**: password hashing does not fit the free plan's 10 ms CPU limit (see "No username
  and password sign-in" above); a passkey or Google gives the same "sign in on a new phone"
  without a secret to hash.

## 2026-11-27 — A guest signs up by linking, so the user ID never changes

- **Chosen**: a guest links Google (`/link-social`) or adds a passkey to their anonymous
  user; a hook then clears `isAnonymous`. If that Google account already has an account,
  the app signs in to it instead (the guest user is dropped).
- **Alternatives**: a fresh sign-in, with the anonymous plugin's `onLinkAccount` moving
  data to the new user.
- **Why**: a fresh sign-in creates a new user ID; linking keeps the seat, matches and
  everything else keyed by the ID without copying any row.

## 2026-11-27 — The table learns who is connecting from the session cookie

- **Chosen**: the Worker resolves the session on the socket upgrade and passes the user
  to the TableDO in an `X-Tornika-User` header it always overwrites; `hello` carries only
  how a guest appears (name, avatar). Protocol version 2.0.0.
- **Alternatives**: a session token in `hello`; keeping guest tokens beside sessions.
- **Why**: the cookie already travels with the upgrade (same origin), nothing secret goes
  into a message, and only the Worker can reach a TableDO.

## 2026-11-27 — Sign-in and sign-up limits

- **Chosen**: sign-in 5 per 15 min per IP (Better Auth's limiter, database storage);
  new guests 30 per 10 min per IP; session reads not counted; new accounts 3 per 24 h per
  salted IP hash and per device hash, where the device ID is a first-party cookie.
- **Alternatives**: a per-account sign-in limit; a device header.
- **Why**: without passwords there is no per-account secret to guess; Google's redirect
  back cannot carry a custom header, but it carries cookies; counting session reads would
  spend D1 writes on every launch.

## 2026-11-27 — Account deletion keeps match results anonymously

- **Chosen**: one D1 batch points the player's `match_player` rows to a unique
  `deleted_<uuid>` placeholder and deletes the user; the profile, sessions, linked
  accounts and passkeys go with it through foreign keys.
- **Alternatives**: deleting match rows; one shared placeholder.
- **Why**: opponents keep their history; a unique placeholder respects the one-row-per-
  user-per-match index.

## 2026-11-27 — New workers.dev subdomain

- **Chosen**: the account's workers.dev subdomain is `maryass`: production is
  `https://tornika.maryass.workers.dev`, staging `https://tornika-staging.maryass.workers.dev`.
- **Alternatives**: keep the subdomain made from the owner's account name; a paid domain.
- **Why**: the owner asked for an address without personal details; the old addresses
  stopped working at the change.

## 2026-11-27 — Smaller account choices

- **Chosen**: `nodejs_compat` on the Worker (Better Auth keeps per-request state in
  `AsyncLocalStorage`); a new profile's language comes from `Accept-Language`, and an
  account's saved language becomes the language of every phone it signs in on; the
  edit-profile frame row shows only the default frame until the shop sells others; the
  test sign-in is a Better Auth plugin registered only when `E2E=1`.
- **Why**: the smallest set that meets the stories without stubs for later features.

## 2026-11-27 — Coin ledger mechanics

- **Chosen**: the idempotency key is enforced inside the batch by a guarded
  `INSERT … ON CONFLICT DO NOTHING` on `ledger_txn`; after a failed guard the service
  looks the key up to return the original result or `INSUFFICIENT_COINS`. Escrow
  accounts have the fixed ID `escrow:<matchId>`; user accounts random IDs. Account
  deletion posts a new `account_closure` transaction (key `close:<accountId>`) to `burn`.
  Builders exist for every kind whose key is defined; `forfeit` and `mission_reward` wait
  for their features (forfeited shares are a `burn` entry inside the payout).
- **Alternatives**: reading the balance before writing; catching the unique-key error;
  a shared kind for deletions.
- **Why**: the guarded update is a single atomic check; a fixed escrow ID makes opening
  it repeatable; a random user account ID leaves no user ID in the ledger after
  deletion.

## 2026-11-27 — Reconciliation and the property test

- **Chosen**: one daily Cron Trigger (00:05 UTC, also on staging) reads balances,
  transactions and totals in one D1 batch (one consistent snapshot) and records a
  `reconciliation_run`. The X8 property test runs 3,500 sequences, not 10,000.
- **Why**: a batch reads a single snapshot; 10,000 sequences took 177 s against the
  real Workers runtime, 3,500 take about 46 s, inside the 60 s budget.

## 2026-11-27 — Starting coins on every sign-in

- **Chosen**: the starting grant runs on sign-up, guest upgrade and every new session,
  idempotent by `start:<userId>`.
- **Alternatives**: only in the sign-up hook.
- **Why**: an interrupted hook is completed by the next sign-in, and accounts created
  before coins existed receive their grant.

## 2026-11-27 — Staked table safety

- **Chosen**: the TableDO keeps `deal` and `settle` jobs in its own storage; the alarm
  refunds a deal that did not complete within 60 s and retries a failed settlement every
  10 s; storage is not deleted while a job is pending. A running staked match cannot be
  closed; a staked rematch needs every seat's player present (`CONFLICT` otherwise).
  `biggest_pot` is the pot of a match the player was paid from.
- **Alternatives**: in-memory retries; refunding on close; letting a bot stake.
- **Why**: Durable Object memory is lost on eviction; closing mid-match would strand the
  escrow; a bot holds no coins.

## 2026-11-27 — Table protocol 3.0.0

- **Chosen**: snapshots carry `pot`; the protocol major moves to 3.0.0.
- **Why**: phones parse server messages strictly, so a new field breaks an older cached
  client; a new major makes it refuse cleanly instead.

## 2026-11-27 — Separate WebRTC media from table signaling

The table owns session credentials and checks the seat before creating a local audio
track. Publishing and receiving use dedicated sessions so their negotiations can run
independently. A completed seated session can survive a short signaling break when the
same device proves both its seat and voice resume key. The broker retries explicit
throttling. An uncertain track mutation calls for a new session to avoid duplicating
allocations. The browser uses the measured lab baseline of Opus at 32 kbps with FEC
and DTX off. The remaining mobile network and audio checks are part of the phone round.
[Cloudflare negotiation and session lifecycle](https://developers.cloudflare.com/realtime/sfu/concepts/negotiation/)

## 2026-11-27 — Keep table history local and copy report evidence on demand

TableDO chooses the chat channel and batches recent entries within the socket size limit.
Reports copy only recent messages written by the selected player and visible to the
reporter. An account block follows the account. A guest block stays on the device.
The free starter stickers reuse the existing character expressions until sticker art
is available. The unified chat envelope changes the table protocol to 4.0.0.

## 2026-11-27 — Preserve audio preferences when leaving silent mode

Silent mode has its own device preference, so it temporarily overrides game audio
and the microphone without changing their saved controls. A full-quiet setting
also mutes incoming voice. Android haptics keep their existing setting.

## 2026-11-28 — Keep live presence in each account's hub

An account can open several hub sockets. The hub tracks those sockets across
hibernation and writes last seen once when the final one closes. A table-scoped
presence entry lets a table ending clear only its own seat status. The game socket
keeps its existing protocol because the new events are on the account hub.

## 2026-11-28 — Sign friend QR codes and scan on the device

Friend QR codes expire after five minutes and carry a signed account ID. They can be
verified without a lookup table. The app decodes camera frames and uploaded images
locally, and requests camera access when the player selects Scan. Invites stay on
Home while another seat is held, so joining through an invite preserves the current
table's Leave flow.

## 2026-11-28 — Check transfer limits inside the ledger write

The guarded insert checks the current friendship, both directions of blocking and
the day's outgoing ledger entries. Concurrent requests share the same cap without a
second spending counter. Retries return the sender's original transaction, and only
the initial post can emit the receipt. Eligibility uses the existing account creation
timestamp and finished matches with another human seat.

## 2026-11-28 — Voice starts for every seat and retries by itself

Voice used to start only from the Sit button, so a table's creator and a player who
reloaded stayed silent until they found the voice sheet. One failed SFU call also left
voice stuck until a reload. Creating a table now asks for the microphone like Sit does.
A seat restored without a tap starts the microphone silently when the browser already
grants it, and otherwise shows "Tap to resume voice", because reading the permission
state never prompts. Restarts back off (immediately, then 1, 3, 10 and 30 seconds) to
avoid hammering the provider's free allowance. "Re-test mic" starts again after the
last retry.

## 2026-11-28 — A visible shuffle and a slower deal beside the other animations

Players opened a match and missed the deal: it lasted 1.5 s and started while the
table was still appearing. The deal now waits 0.3 s, shows the deck riffling in the
middle for 1.3 s, then deals over 2 s, and each hand fills as its cards land. The deal
runs alongside other animations instead of ahead of them, so a quick first move still
animates at once and is never held back. The backlog drop never removes the deal.
Tapping the table still skips it.

## 2026-11-28 — Bigger piles in the middle of the table

The draw and discard cards were small for the space they had. The pile cards are now
about 1.35 times the design size, and the pile area fills the inner board between
the side seats. The turn ring grows to match, and its side arrows stay visible.

## 2026-11-28 — The walkthrough points at each gesture

A tester pressed Next on the "Lift, then play" step without realising she had to
touch the card. Gesture steps now hide Next and say "Try it on the table". An animated
finger taps on the real element, measured on screen so it follows the fan and every
language. It points at a legal card, then at the lifted card, then at a suit or Last
card.

## 2026-11-28 — A table opened by link waits to know who you are

An account opening an invite link was asked for a guest name, because the table
opened before the app knew the device was signed in. The table screen now waits for
that answer (a moment, shown as an empty screen) before choosing between the name step
and the table.

## 2026-11-28 — Text fields keep focus when their status changes

A field showing the green check was built inside an extra wrapper, so turning valid
rebuilt the input and closed the phone keyboard after each letter. Every field now
always has the wrapper, and only the check is added or removed.

## 2026-11-28 — Lobby controls follow the game screen

Chat and silent mode moved to the lobby's top bar, as in a match, with the table name
on its own line below. The bottom holds three full-width buttons: Voice, I'm ready,
Start.

## 2026-11-28 — Formatting works in a linked worktree

The format scripts find git's local exclude file with `git rev-parse`, since a linked
worktree has no `.git/info/exclude` of its own.

## 2026-11-28 — First launch asks: sign in, or continue as a guest

A new phone went from the language straight to the character, and a player with an
account then had to find Sign in on Home and do it again. After the language, the
first launch now offers Sign in (the usual Google, passkey or new account sheet) or
Continue as a guest (then the character). The guest-name step of an invite link also
offers Sign in, and Google sign-in comes back to that same link. Signing in starts from
a default guest on the device, because the sign-up limits and account linking rely on
the device identity; an account shows its own name and character at tables.

## 2026-11-28 — Progression is written in the same batch as its coin rewards

Each player's progress after a match is one guarded D1 batch. It holds the match marker,
XP, missions with their ledger rewards, level unlocks, achievements and the weekly
score. Two separate writes were rejected, because a crash between them could leave a
mission completed but unpaid. The batch is guarded by the seat's marker, so a retry
changes nothing. It is also guarded by the XP as read, so two matches ending together
cannot overwrite each other. The ledger statements still come from the economy service.

## 2026-11-28 — Who counts for progression

Only seats that won or lost count: a player who pressed Leave finished nothing. A match
counts only with at least two people. Practice and guests never count. The weekly board
follows the same rule. Kaboot gives no XP bonus and no achievement until the rules
define it. The step file's "win a 10,000 pot" achievement follows the written
interpretation instead: win at a table of 100,000 or more.

## 2026-11-28 — Level rewards and the shop's first catalogue (owner)

The owner chose a small level ladder: Sage frame at level 5, Midnight card back at 10,
Night frame at 15 and Gold frame at 20. These stay buyable before then. The shop sells
card backs and frames only. Table themes and sticker packs show "Coming soon" until
their art exists, rather than placeholder items. Ember needs level 55, as in the design.
The free defaults (classic back, copper frame) are owned rows for accounts, granted at
sign-in and backfilled by migration 0012. Guests own nothing.

## 2026-11-28 — Missions are chosen by hash, stored only once they move

The day's three missions are the six templates ranked by a hash of the user, the day
and the template. The same user and day always get the same three without a write.
Rows are written by the first match that moves them, and the progress view fills in
the missing slots at 0.

## 2026-11-28 — Leaderboard opt-out (owner) and caching

The owner asked for a Settings switch to stay off the leaderboards. It is on by
default, and when off the player leaves both the global and the friends boards and is
told so. Global board rows are cached at the edge for 60 seconds under a key that holds
no user data. The caller's own rank is computed per request and never cached.

## 2026-11-28 — Equipped looks at the table

The equipped card back shows on that player's cards at the table. The equipped frame
shows on the player card and profiles, not on the table seats, whose rings already show
the team colours. The table keeps looks in its own small table, created on first use,
so tables stored before the change keep working.

## 2026-11-28 — Match counters from recorded matches

`profile.wins` and `matches_played` now come from the progression batch. Migration 0010
filled them from the matches recorded before, counting only finished matches between
people, so no one's win count dropped to zero.

## 2026-11-28 — Same rank keeps its own suit (owner)

The owner changed the same-rank rule: a 7 on a 7, an 8 on an 8 or an Ace on an Ace no
longer lets the player name a suit. The next player follows the played card's suit, and
only a Valet names one. The suit picker therefore opens only for a Valet, and a
declaration sent with any other card is ignored by the engine.

## 2026-11-28 — The draw pile is refilled at once (owner)

The owner asked for recycling as soon as the last card is drawn instead of on the next
draw. After every accepted action, an empty draw pile is refilled from the cards under
the top discard, so players always see a pile to draw from. A pile with nothing under
the top card stays empty until someone plays.

## 2026-11-28 — Moves shown beside the avatar, and Pass read from the update

Each player's last move (the card, the draw count, or a pass) shows beside their avatar
for 2.2 seconds, apart from the timed animation queue so it never delays the next move.
A Pass has no event of its own; an update that only moves the turn is the player whose
turn it was passing. A new `Passed` event was not added because installed copies of the
app validate events strictly and would reject one they do not know.

## 2026-11-28 — A stale voice track no longer silences the table

A player whose phone dropped can leave a published microphone the SFU no longer has.
Subscribing to it failed the whole request (`not_found_track_error`), so a joining phone
heard nobody and every retry failed the same way. The SFU client now reports such tracks
as missing, and the broker subscribes to the others, retrying the stale one on the next
refresh.

## 2026-11-28 — A tap guard for the installed iPhone app

The splash leaves layout (`display: none`) once faded, and a body lock left by a
closed sheet is removed. A tap that lands on the splash or the bare page clears both
and logs a `blockedTap` report. Production had no reports for the installation freeze.
The freeze came from the Welcome navigation loop documented below.

## 2026-11-29 — Resume a signed-in session on a newly installed app

An iPhone installation can inherit the session cookie with empty local storage.
Welcome tried to open Home, but the missing guest identity sent it back to Welcome
and remounted it repeatedly. Account loading now creates the same default device
guest used by explicit sign-in before publishing the restored account.
Welcome navigates only once Home is available, which also prevents a self-reset if
the local identity is missing.

The first production smoke run rolled back after the guest lobby test's Ready
button stayed unpressed. The trace showed that both players started signed out.
The lobby spec passed on the restored release. The retry keeps the verified app
code and requires a fresh production smoke run.

## 2026-11-28 — Moderation sessions and coin corrections

The admin freshness check is tied to the verified passkey sign-in recorded on
the session. A revoked session can retrieve only a suspension notice, through a
signed cookie, so showing the reason never restores account access. Audit rows
survive account deletion, with the actor reference cleared if the admin deletes
their own account. Negative corrections credit burn to keep issuance and removal
separate in the ledger.

## 2026-11-28 — Capacity estimates and admission

Admission checks a shared table lease counter and UTC-day usage estimates.
Sampling lets the hot path avoid a new storage write for every action. The
Realtime estimate uses subscribed tracks at 57 kbps. Spectator audio cuts out
earlier to preserve headroom for seated players. The account analytics report
is the check against Cloudflare's measured billable usage.

## 2026-11-29 — Sessions keep no raw IP address

Better Auth stores the client IP and browser string on each session by default.
Nothing in the app reads them, and the privacy rules keep only salted hashes of
IP addresses. The session hook now writes both as null and a migration cleared
the stored values. Its rate-limit rows still key on the IP for their window, so
the daily retention job deletes rows older than a day.

## 2026-11-29 — Client bundle secret check

The web build fails if its output holds a secret value from the local
`.dev.vars`, a `NEXT_PUBLIC_` copy of a secret name or a private key. A bare
secret name is allowed: Better Auth's shared code reads `BETTER_AUTH_SECRET` by
name from an environment the browser does not have, and Next.js copies values
into the client only for `NEXT_PUBLIC_` variables.

## 2026-11-29 — Guest inactivity and the privacy page

A guest counts as inactive when the user row, the profile's last presence and
every session refresh are all older than 90 days. At most 50 such guests are
removed per daily run to bound D1 writes. The privacy page keeps its detailed
list of what is kept and for how long, styled like the approved design, and adds
the design's coins section.

## 2026-11-29 — Arabic copy review and the Thmanyah typeface

The owner reviewed every Arabic string (200 changed) and kept the French and English
copy. Arabic text now uses Thmanyah Serif Text, and headings Thmanyah Serif Display,
replacing Noto Naskh Arabic and Amiri at the owner's request. Only the regular, medium
and bold text cuts and the bold display cut are shipped (about 80 KB each), and their
`unicode-range` is Arabic only, so Latin text keeps the Garamond faces.

## 2026-11-29 — A last Valet names no suit, and the winning card stays in view

A Valet played as the announced last card wins at once, so the game no longer asks for
a suit (rule R4.4); a suit sent with it is ignored. The results now wait about two
seconds after a live win, so every player sees the winning card land before the results
cover the table. A table opened on an already finished match shows its results at once.

## 2026-11-29 — Same rank names a suit; 7 or 9 on 7 or 9 frees the next card (owner)

This replaces the 2026-11-28 same-rank entry. A card of the top card's rank (an 8 on an
8, a Dame on a Dame, an Ace on an Ace) may name any suit, and the app always opens the
suit picker for it; a play sent without a suit keeps the card's own, so an older screen
can never get stuck. A 7 or 9 played on a 7 or 9 (one rank) still makes the next player
sleep, and then any card may be played until one is (draws and passes keep it free). A
same-rank last card wins, so it names no suit. The projection gains `openPlay`, so the
table protocol moves to 5.0.0 and older cached phones are refused cleanly; matches stored
before the change load with the play closed.

## 2026-11-29 — Calmer table timing (owner)

Another player's card now takes 750 ms to land (this phone's own tap stays at 420 ms) and
a misplay holds for a second before its penalty card, so everyone can read what was
played and what went wrong. The "Your turn" pop no longer fires when the turn comes
straight back after the player's own 7 or 9, so a run of sleep cards is not interrupted.

## 2026-11-29 — Rule corrections: 7 and 9, pairs and the free card (owner)

7 and 9 are now different ranks with the same sleep effect: a 9 goes on a 7 only by suit.
A 7 on a 7, a 9 on a 9 or an Ace on an Ace is a pair, and the card played after it is
free (any suit and rank, with its own effect). The free card never pairs with the card
under it, and if its holder draws and passes, the next player gets it. The existing
`openPlay` field carries the free card, so the table protocol and stored matches are
unchanged; renaming it would have refused older phones for no change in behaviour. A
free normal card names no suit (it relates to nothing under it), and pairs never show the
suit picker. An opening Ace cannot be countered: the first player takes 3 at the deal and
the next player plays. A player may pass without drawing only when nothing at all is left
to draw.

## 2026-11-29 — Table v2 pacing and sounds (owner)

Other players' actions now stay on screen for a minimum time (a card played is shown face
up for 1.55 s, a pass 1.2 s, a K.O. 0.8 s plus 0.35 s per card). The animation queue snaps
forward only when three or more moments wait and the backlog is over 3 s, and the newest
card played by someone else is always shown in full; a resync still cancels everything.
A "Rapide" speed runs every motion and dwell at 0.6. The synthesised beeps are replaced
by recorded effects decoded once into Web Audio buffers; a valid sleep card makes only
the sleep sound and the turn that comes back after it is silent.

## 2026-11-29 — Local card names in every language (owner copy review)

English and Arabic now use their own card names (Ace, Jack, Queen, King and Diamonds,
Clubs, Spades, Hearts; آس، ولد، ملكة، ملك and ألماس، زهرة، بستوني، قلب) instead of the
French ones; French keeps As, Valet, Dame, Roi. The corner index on the cards stays A, J,
Q, K as printed on the art. All French and English text was reviewed with the owner, and
French uses "tu" throughout.

## 2026-11-29 — Motion with the Web Animations API

Table moments run with the browser's `element.animate()`, as in the reference prototype:
timings carry over exactly, an animation can be sped up (`playbackRate`) for the speed
setting and the deal skip, awaited and cancelled, and nothing is downloaded. Simple loops
(turn ring, halo) stay CSS keyframes. A motion library was rejected: it is built on the
same API and adds weight.

## 2026-11-29 — Lint with a 4 GB heap

Type-aware ESLint over the whole workspace grew past Node's default heap (it peaks near
3 GB) and aborted. `pnpm lint`, which the gate now runs, sets `--max-old-space-size=4096`;
the rules and the zero-warning limit are unchanged.
