# Tornika

Tornika is a real-time multiplayer card game for phones, played by the Mauritanian rules
of a Crazy Eights–style game: sevens and nines put the next player to sleep, Aces attack,
and Jacks change the suit. Two or four players (1 against 1, or 2 against 2 with partners
opposite) play while talking over live voice, chat when they cannot speak, and play for
play-money coins with friends or with strangers through quick play. The interface is in
Arabic (right-to-left), French and English.

> **Status:** Foundation. The workspace, a placeholder page and the Worker that serves it
> exist; no game feature is built yet. See [Product](docs/product.md) for the plan.

## Stack

- Next.js 16 (static export), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Motion
- Cloudflare Workers with Durable Objects (one per table), D1 with Drizzle ORM
- Better Auth (guest, Google, passkey, username)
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

| Command             | Does                                                               |
| ------------------- | ------------------------------------------------------------------ |
| `pnpm dev`          | Next.js dev server (port 3000) and the Worker (port 8787) together |
| `pnpm build`        | Static export of the web app, then a dry-run bundle of the Worker  |
| `pnpm dev:worker`   | Serves the last build through the Worker on port 8787              |
| `pnpm typecheck`    | Strict TypeScript check of every package (`tsc -b`)                |
| `pnpm lint`         | ESLint, with no warnings allowed                                   |
| `pnpm format:check` | Prettier check (`pnpm format` rewrites the files)                  |

Planned with the quality gate: `pnpm test:related`, `pnpm check`, `pnpm verify` and
`pnpm verify:full` (see [Development](docs/development.md)).

## Structure

```
apps/
  web/          Next.js static export: entry routes / and /r/[code], screens, lib
  server/       Cloudflare Worker: static assets, /api/*, later the Durable Objects
packages/
  engine/       the pure game engine (empty so far)
  protocol/     shared schemas and product values (src/config.ts)
docs/           developer documentation
```

## Documentation

- [Product](docs/product.md): what the product does, built and planned
- [Architecture](docs/architecture.md): stack, boundaries, invariants
- [Development](docs/development.md): setup, environment, tests and the quality gate
- [Decisions](docs/decisions.md): notable choices and why
