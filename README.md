# Tornika

Tornika is a real-time multiplayer card game for phones, played by the Mauritanian rules
of a Crazy Eights–style game: sevens and nines put the next player to sleep, Aces attack,
and Jacks change the suit. Two or four players (1 against 1, or 2 against 2 with partners
opposite) play while talking over live voice, chat when they cannot speak, and play for
play-money coins with friends or with strangers through quick play. The interface is in
Arabic (right-to-left), French and English.

> **Status:** Planned. Nothing is built yet; see [Product](docs/product.md) for the plan.

## Stack

- Next.js 16 (static export), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Motion
- Cloudflare Workers with Durable Objects (one per table), D1 with Drizzle ORM
- Better Auth (guest, Google, passkey, username)
- Cloudflare Realtime SFU for voice, Web Push with VAPID, Serwist service worker
- Vitest, fast-check, Playwright, Lighthouse CI
- Node 24, pnpm 10

## Getting Started

<!-- BUILD: the scaffold completes this section, then deletes this comment. -->

```sh
nvm use
pnpm install
cp .dev.vars.example .dev.vars   # fill in the values described in docs/development.md
pnpm dev
```

## Scripts

| Command             | Does                                               |
| ------------------- | -------------------------------------------------- |
| `pnpm dev`          | Development server                                 |
| `pnpm test:related` | Unit tests related to changed files                |
| `pnpm check`        | Static checks, unit and integration tests, audit   |
| `pnpm verify`       | `check` + build + affected and smoke browser tests |
| `pnpm verify:full`  | Everything, on every browser engine                |

## Documentation

- [Product](docs/product.md): what the product does, built and planned
- [Architecture](docs/architecture.md): stack, boundaries, invariants
- [Development](docs/development.md): setup, environment, tests and the quality gate
- [Decisions](docs/decisions.md): notable choices and why
