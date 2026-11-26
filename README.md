# Tornika

Tornika is a real-time multiplayer card game for phones, played by the Mauritanian rules
of a Crazy Eights–style game: sevens and nines put the next player to sleep, Aces attack,
and Jacks change the suit. Two or four players (1 against 1, or 2 against 2 with partners
opposite) play while talking over live voice, chat when they cannot speak, and play for
play-money coins with friends or with strangers through quick play. The interface is in
Arabic (right-to-left), French and English.

> **Status:** Foundation complete. The app shell runs: an inline splash, the first-launch
> language picker (Arabic, French, English, with right-to-left Arabic), the Home tab bar
> with empty tabs, an in-memory screen stack, error screens with reference IDs, and a
> Worker that serves it with security headers, a telemetry endpoint and its D1 database
> (local, staging and production). The local quality gate and the design system exist.
> Every merge to `main` deploys production
> (`https://tornika.mohamedabdelahi2002.workers.dev`), checked by a smoke test that rolls
> back on failure; no game feature is playable yet on a phone, but the rules engine is
> complete (every Tornika rule, misplays and penalties, per-player views, a bot player)
> and the protocol package defines every table and hub message. The server runs real tables:
> create one with a code, sit, ready, start, play to the end over the table socket (actions
> applied once and in order), reconnect with a seat token, a bot for absent players,
> spectators, rematch, and match results in D1; no table screen uses it yet. Staging also serves a voice lab (`/lab`,
> with an Arabic tester guide at `/lab/guide`) that measures live voice through Cloudflare
> Realtime SFU on real phones; production does not contain it. See [Product](docs/product.md) for the plan.

## Stack

- Next.js 16 (static export), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Motion
- Cloudflare Workers with Durable Objects (one per table), D1 with Drizzle ORM
- Better Auth (guest, Google, passkey; no password sign-in)
- Cloudflare Realtime SFU for voice, Web Push with VAPID, Serwist service worker
- Vitest, fast-check, Playwright, Lighthouse CI
- Node 24, pnpm 10

## Getting Started

Requirements: Node 24 (`.nvmrc`) and pnpm 10, enabled through Corepack.

```sh
nvm use                     # or: fnm use
corepack enable             # provides the pinned pnpm version
pnpm install
cp apps/server/.dev.vars.example apps/server/.dev.vars   # placeholders are enough for now
pnpm dev
```

- `http://localhost:3000`: the web app with hot reload (`next dev`)
- `http://localhost:8787/api/health`: the Worker, which answers `{"ok":true}`

To run the app as it is deployed (static export served by the Worker, including invite
links such as `/r/ABC123`):

```sh
pnpm build
pnpm dev:worker             # http://localhost:8787
```

## Scripts

| Command                   | Does                                                                           |
| ------------------------- | ------------------------------------------------------------------------------ |
| `pnpm dev`                | Next.js dev server (port 3000) and the Worker (port 8787) together             |
| `pnpm build`              | Static export of the web app, then a dry-run bundle of the Worker              |
| `pnpm dev:worker`         | Serves the last build through the Worker on port 8787                          |
| `pnpm typecheck`          | Strict TypeScript check of every package (`tsc -b`)                            |
| `pnpm lint`               | ESLint, with no warnings allowed                                               |
| `pnpm format:check`       | Prettier check (`pnpm format` rewrites the files)                              |
| `pnpm test:related`       | L0: typecheck and the tests related to the change                              |
| `pnpm check`              | L1: static checks and affected tests; unchanged passes are cached              |
| `pnpm verify`             | L2: L1, coverage, build, affected and smoke e2e specs (before a PR)            |
| `pnpm verify:full`        | L3: everything, fresh, on WebKit and Chromium, Lighthouse and axe              |
| `pnpm gate:stats`         | Durations and cache hits of recent gate runs                                   |
| `pnpm db:generate`        | Writes the next SQL migration from the Drizzle schema                          |
| `pnpm db:migrate:local`   | Applies new migrations to the local database                                   |
| `pnpm db:migrate:staging` | Applies new migrations to the staging database                                 |
| `pnpm deploy:staging`     | Builds with the voice lab, migrates staging, deploys `tornika-staging`         |
| `pnpm test:voice`         | `@voice` voice-lab specs in Chromium (fake microphone) against staging         |
| `pnpm smoke:production`   | After a merge: waits for the deploy, runs `@prod` specs, rolls back on failure |

Rerun only what failed with `pnpm verify --last-failed`. Details are in [Development](docs/development.md).
Production is deployed only by Cloudflare Workers Builds on merge to `main`
(`pnpm deploy:production` is its deploy command and refuses to run elsewhere). See
[Deployment](docs/development.md#deployment).

## Structure

```
apps/
  web/          Next.js static export: entry routes / and /r/[code], screens (the
                in-memory screen stack, splash, language picker, Home shell), i18n
                (ar/fr/en catalogues), lib, components (ui/ = shadcn), features/table,
                styles (tokens, fonts), dev/ (the component gallery at /dev/components),
                lab/ (the staging-only voice lab at /lab)
  server/       Cloudflare Worker: static assets, /api/* (health, version, telemetry,
                tables), the table socket, security headers; durable/ (TableDO, one per
                table, with its storage wrapper; RateLimitDO; the CapacityDO stub);
                features/table (lobby and seat-state rules, routes), features/matches
                (match results, D1 records); staging.ts + lab/ add the staging-only
                voice lab (LabRoomDO and its SFU broker)
    migrations/ generated D1 migrations, committed, never edited
packages/
  engine/       the pure game engine: cards, injected randomness and shuffle, seats,
                the deal and rematch, apply (every rule, one module per rule group in
                rules/), legalMoves, per-viewer projections, the bot and bot-vs-bot
                simulation (no I/O)
  protocol/     shared constants and flags (config.ts), error codes, reference IDs,
                Zod schemas for the table and hub sockets and the API, the protocol
                version and the 4 KB message size guard
scripts/        the quality gate (gate.ts), deploy.ts, smoke-production.ts,
                csp-headers.ts (writes the static `_headers` after the web build) and
                hash-probe.ts (measured password-hash CPU on staging)
tests/          integration (Workers runtime; lab/ runs against the staging Worker), e2e
                (Playwright), staging (the voice lab specs), Lighthouse pages
docs/           developer documentation
```

## Documentation

- [Product](docs/product.md): what the product does, built and planned
- [Architecture](docs/architecture.md): stack, boundaries, invariants
- [Development](docs/development.md): setup, environment, tests and the quality gate
- [Design system](docs/design-system.md): tokens, fonts, components and the gallery
- [Decisions](docs/decisions.md): notable choices and why
