# Architecture

## Stack

- Next.js 16 static export with React 19 and TypeScript, served by the Worker's static
  assets with a single-page fallback
- Tailwind CSS v4, shadcn/ui, Motion, Zustand, `use-intl` (ar, fr, en)
- Cloudflare Workers (free plan): one Worker serves the app, `/api/*` and WebSocket
  upgrades
- Durable Objects with WebSocket Hibernation and SQLite storage: `TableDO` (one per
  table, the authoritative game server), `LobbyDO` (quick-play queues), `UserHubDO`
  (presence and live notices per account), `CapacityDO` (daily free-budget counters)
- D1 with Drizzle ORM and committed migrations
- Better Auth: anonymous guests, Google, passkeys, username and password
- Cloudflare Realtime SFU for voice, behind a `VoiceTransport` interface
- Serwist service worker; Web Push with VAPID sent directly from the Worker
- Vitest, fast-check, `@cloudflare/vitest-plugin`, Testing Library, Playwright, Lighthouse CI, axe

## Installed versions

| Tool             | Version                                                             |
| ---------------- | ------------------------------------------------------------------- |
| Node.js          | 24 (24.18.0 used to build)                                          |
| pnpm             | 10.34.9                                                             |
| TypeScript       | 6.0.3                                                               |
| Next.js          | 16.4.6                                                              |
| React, React DOM | 19.3.1                                                              |
| Wrangler         | 4.168.0 (workerd 1.20261123.1), compatibility date 2026-11-23       |
| ESLint           | 9.39.5, with typescript-eslint 8.74.0 and eslint-config-next 16.4.6 |
| Prettier         | 3.10.1                                                              |
| Vitest           | 5.1.2, with `@cloudflare/vitest-plugin` 1.9.2 and fast-check 4.11.0 |
| Playwright       | 1.65.1, with `@axe-core/playwright` 4.14.1                          |
| Lighthouse CI    | `@lhci/cli` 0.16.1                                                  |

## Built so far

- **Workspace**: a pnpm workspace with `apps/web`, `apps/server`, `packages/engine` and
  `packages/protocol`; strict TypeScript through `tsconfig.base.json` and project
  references.
- **Web app** (`apps/web`): Next.js with `output: "export"`; entry routes `/` and
  `/r/[code]` render a placeholder. `/r/[code]` is exported once with the placeholder
  parameter `_`; real invite codes reach the app through the Worker's fallback.
- **Worker** (`apps/server`, Worker name `tornika`): serves `apps/web/out` through the
  `ASSETS` binding with `not_found_handling: "single-page-application"`, so any unknown
  path (such as `/r/ABC123`) returns the app shell. Only `/api/*` runs the Worker code
  first (`run_worker_first`); `GET /api/health` answers `{ "ok": true }` and other
  `/api/*` paths answer 404 with `{ "error": "NOT_FOUND" }`.
- **Shared values**: `packages/protocol/src/config.ts` holds the product name;
  `apps/web/src/lib/config.ts` and `apps/server/src/lib/config.ts` re-export it.

- **Quality gate**: `scripts/gate.ts` runs four levels locally (`pnpm test:related`,
  `pnpm check`, `pnpm verify`, `pnpm verify:full`) with Vitest projects for unit,
  component and Workers-runtime integration tests, Playwright e2e against the built app,
  Lighthouse CI and axe. See [Development](development.md#quality-gate).

## Planned

- **Game engine** (`packages/engine`): a pure reducer `apply(state, action, rng)` with
  seeded shuffling, per-seat projections, and a bot that sees only its own projection.
- **Protocol** (`packages/protocol`): Zod schemas for every WebSocket message, versioned;
  snapshots under 2 KB, messages capped at 4 KB.
- **Tables**: each table is a Durable Object that owns seats, the engine state, chat and
  voice brokering. Actions carry an `actionId` and a `baseVersion`; the table applies
  them one at a time and broadcasts projections. Reconnects receive a snapshot; an
  absent seat is held and a bot plays after 60 seconds.
- **Coins**: a double-entry ledger in D1. Every movement is one balanced transaction with
  an idempotency key, written in one guarded batch with the balance updates. Stakes move
  to an escrow account when the deal starts and pay out at the end. A daily job
  reconciles balances against entries.
- **Voice**: the table brokers SFU sessions; only seated players publish; spectators
  subscribe only. The SFU secret never leaves the server.
- **Capacity**: counters for every free daily budget; at 80%, spectator audio goes off
  first, then new tables are refused until midnight UTC. Running tables are never cut.
- **Environments**: local (Miniflare), staging (deployed from the laptop) and production
  (deployed from `main` by Cloudflare Workers Builds, verified by a production smoke test
  with automatic rollback).

## Invariants

1. At every engine state, all 52 cards are present exactly once across hands, draw pile
   and discard pile.
2. No message to a client contains another seat's hand, the draw-pile order or the
   played-Ace flags; spectator views contain no hand at all.
3. A table applies actions one at a time; each `actionId` is applied at most once; an
   action with a stale `baseVersion` is never applied; `version` strictly increases.
4. Only the socket bound to a seat can act for that seat, and only when the engine says
   that seat may act.
5. Coins move only through balanced ledger transactions (entries sum to 0) written
   atomically with the balance updates; no user or escrow balance is ever negative.
6. Every ledger transaction has a unique idempotency key; repeating a request with the
   same key changes nothing and returns the original result.
7. The sum of all coin-account balances equals the sum of all ledger entries, and each
   account's balance equals the sum of its entries (checked daily).
8. A disconnect never forfeits a stake; only an explicit Leave does.
9. Guests never hold, send, receive or stake coins.
10. A transfer happens only between accepted friends, from an account at least 3 days old
    with at least 10 finished human matches, within 10,000 sent per UTC day.
11. Only seated players can publish audio; the SFU App Secret never leaves the server.
12. Secrets live only in Worker secrets and `.dev.vars`; they are never logged, committed
    or sent to the client.
13. No audio is recorded or stored; chat is kept only while the table lives, except
    messages attached to a report.
14. No paid resource is created; new tables are refused at 80% of any daily free budget.
15. Schema changes happen only through committed migrations, never edited after commit.
16. Every input is parsed by a schema at the boundary, and authorization runs before any
    data access.
17. While a player is seated, the app never changes the URL.
18. A bot decides only from its own seat's projection.
19. Every user-visible string exists in `ar`, `fr` and `en`; the interface mirrors in
    Arabic, but the table layout and the turn direction never mirror.
20. No per-user data is stored in a shared cache; the service worker never caches
    `/api/*`, WebSockets or voice.
