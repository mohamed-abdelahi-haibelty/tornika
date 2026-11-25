# Decisions

Notable technical and product choices, newest first. One entry per decision: the date,
the decision, the alternatives considered, and why.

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
