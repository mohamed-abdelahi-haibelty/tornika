# Tornika

Tornika is a real-time multiplayer card game for phones, played by the Mauritanian rules
of a Crazy Eights–style game: sevens and nines put the next player to sleep, Aces attack,
and Jacks change the suit. Two or four players (1 against 1, or 2 against 2 with partners
opposite) play while talking over live voice, chat when they cannot speak, and play for
play-money coins with friends or with strangers through quick play. The interface is in
Arabic (right-to-left), French and English.

> **Status:** Friendly tables are playable end to end. A guest picks a language and a
> character, creates a 1v1 or 2v2 friendly table, shares it by link, code or QR, and
> friends join, sit, mark ready and play full matches on a portrait table with
> lift-and-play and drag-to-play, suit choice after a Valet, Last card, misplays and penalties. Results,
> Play again, Leave, a held seat with a bot after a disconnect, reconnecting, and
> spectators work. The table uses big cards with a large corner index, shows whose turn
> it is with rings, a table-edge glow and a banner, and animates every moment (shuffle and
> deal, other players' cards shown face up, draws, passes, Last card, misplays, Ace
> attacks and K.O., sleep combos, suit changes, win and loss) with captions, recorded
> sounds, Android haptics and a reduced-motion mode; a table settings sheet holds sound,
> haptics, motion and animation speed. 7 and 9 are different ranks, and a pair (7 on 7,
> 9 on 9, Ace on Ace) frees the next card. Newcomers
> are offered an eight-step walkthrough on a practice table after picking a character,
> where a tapping finger shows each gesture to try;
> the rules are in the app (three screens) and on the public page `/how-to-play` (ar,
> fr, en), and Settings and About carry the designer credit. The server engine enforces
> every rule; the quality gate (on GitHub Actions for every pull request), the
> design system and the deploy pipeline exist, and every merge to `main` deploys
> production (`https://tornika.maryass.workers.dev`), checked by a smoke test
> that rolls back on failure. Staging also serves a voice lab (`/lab`, with an Arabic
> tester guide at `/lab/guide` and a copy review of every string at `/lab/copy`);
> production does not contain it. Players can sign in
> with Google or a passkey (no passwords): a guest who signs up keeps their seat and
> history, and the Profile tab, Edit profile (username, character, language saved to the
> account), sign out, sign out other devices, account deletion and a privacy page work.
> Accounts hold play-money coins: 10,000 to start, a daily bonus with a streak, rescue
> coins when broke, a wallet with full history, and staked private tables whose stakes
> lock in escrow at the deal and pay out once at the end, all on a double-entry ledger
> reconciled every day. Seated players can talk, and spectators can listen. Table chat
> includes reactions, starter stickers and reporting. Silent mode turns off the mic and
> game sounds and opens chat. Signed-in players can add and block friends, see who is
> online or in a match, and send live table invites. Eligible players can send coins
> to accepted friends within a daily limit, with a receipt and an entry in both wallets.
> Tornika can be installed on Android and iPhone. An iPhone installation that inherits
> a signed-in session opens Home after language selection. Home opens offline and offers restarts
> between matches. Players can opt into notifications for table invites, friend requests
> and received coins. Quick play matches accounts by mode and stake tier, with 30-second
> turns and a free bot practice offer after 20 seconds. Finished matches give XP and
> levels that unlock frames and card backs, three daily missions that pay coins, and
> achievement badges. Weekly and all-time leaderboards are global or among friends, with
> an opt-out in Settings. A shop sells card backs and frames with coins.
> See [Product](docs/product.md) for the roadmap.

## Stack

- Next.js 16 (static export), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Motion
- Cloudflare Workers with Durable Objects (one per table, one hub per account and one lobby per mode and stake tier), D1 with Drizzle ORM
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

| Command                   | Does                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                | Next.js dev server (port 3000) and the Worker (port 8787) together                                         |
| `pnpm build`              | Static export of the web app, then a dry-run bundle of the Worker                                          |
| `pnpm dev:worker`         | Serves the last build through the Worker on port 8787                                                      |
| `pnpm typecheck`          | Strict TypeScript check of every package (`tsc -b`)                                                        |
| `pnpm lint`               | ESLint, with no warnings allowed                                                                           |
| `pnpm format:check`       | Prettier check (`pnpm format` rewrites the files)                                                          |
| `pnpm test:related`       | L0: typecheck and the tests related to the change                                                          |
| `pnpm check`              | L1: static checks and affected tests; unchanged passes are cached                                          |
| `pnpm verify`             | L2: L1, coverage, build, affected and smoke e2e specs (before a PR)                                        |
| `pnpm verify:full`        | L3: everything, fresh, on WebKit and Chromium, Lighthouse and axe (pull requests run it on GitHub Actions) |
| `pnpm ledger:simulate`    | 10,000 random coin operations, checking the ledger every 1,000                                             |
| `pnpm gate:stats`         | Durations and cache hits of recent gate runs                                                               |
| `pnpm auth:generate`      | Regenerates Better Auth's Drizzle tables from its plugins (then db:generate)                               |
| `pnpm db:generate`        | Writes the next SQL migration from the Drizzle schema                                                      |
| `pnpm db:migrate:local`   | Applies new migrations to the local database                                                               |
| `pnpm db:migrate:staging` | Applies new migrations to the staging database                                                             |
| `pnpm deploy:staging`     | Builds with the voice lab, migrates staging, deploys `tornika-staging`                                     |
| `pnpm test:voice`         | `@voice` table and voice-lab specs in Chromium against staging                                             |
| `pnpm smoke:production`   | After a merge: waits for the deploy, runs `@prod` specs, rolls back on failure                             |

Rerun only what failed with `pnpm verify --last-failed`. Details are in [Development](docs/development.md).
Production is deployed only by Cloudflare Workers Builds on merge to `main`
(`pnpm deploy:production` is its deploy command and refuses to run elsewhere). See
[Deployment](docs/development.md#deployment).

### Capacity

Tornika stops admitting new tables as daily usage approaches the free quotas.
It reduces spectator audio first and lets running matches finish.
`pnpm cost:report` compares account usage with the provider limits.

### Moderation

The owner can review reports, suspend or mute accounts, correct coins, and view
ledger and matchmaking alerts at `/admin`. Access requires an allowlisted account
and a passkey sign-in within the last 15 minutes. Suspended players can still read
the rules and privacy information.

### Security and privacy

Every page and API reply carries the security headers (CSP, Permissions-Policy, HSTS).
The web build fails if a secret reaches the browser files, and a source scan fails the
tests if any audio-recording code appears. Sessions keep no raw IP address. A daily job
deletes data past its retention period (old sign-up records, reviewed reports, inactive
guests). Account deletion removes all personal data and keeps the ledger balanced. The
threat-by-threat test list is in [docs/architecture.md](docs/architecture.md).

## Structure

```
apps/
  web/          Next.js static export: entry routes / and /r/[code] (route group
                (app)) and the public /how-to-play[/fr|/en] page (its own root
                layout per language), the protected /admin dashboard, screens (the
                in-memory screen stack, splash, language picker, sign-in or guest choice, character picker, Home
                with its Play tab and sheets, the table screen: guest name, sit, lobby,
                game, results, closed; rules, walkthrough, settings, about), i18n
                (ar/fr/en catalogues), lib (table socket client, guest identity, audio
                effects, haptics, device settings, wake lock), components (ui/ =
                shadcn; credit link), features/table (store, session, animation queue,
                hand gestures, suit picker, turn ring), features/howto (rules content,
                walkthrough script),
                styles (tokens, fonts), dev/ (the component gallery at /dev/components),
                lab/ (the staging-only voice lab at /lab)
  server/       Cloudflare Worker: static assets, /api/* (health, version, telemetry,
                tables), the table socket, security headers; durable/ (TableDO, one per
                table, with its storage wrapper; RateLimitDO; the CapacityDO budget guard);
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
