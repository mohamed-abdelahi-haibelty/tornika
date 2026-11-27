import { expect, type Browser, type Page } from "@playwright/test";
import { mayDeclareSuit, mustDeclareSuit, rankOf, suitOf } from "@tornika/engine";
import { messages } from "./catalogues.ts";
import type { Locale } from "./device.ts";
import { newPlayer, open } from "./players.ts";
import type { Plan, Step } from "./script.ts";

/** Drives seeded matches through the table's real gestures, one phone per player. */

export interface Player {
  page: Page;
  locale: Locale;
  name: string;
}

export const t = (locale: Locale) => messages[locale];

export function cardName(locale: Locale, card: number): string {
  const { cards } = t(locale);
  const rank = cards.ranks[String(rankOf(card)) as keyof typeof cards.ranks];
  const suit = cards.suits[String(suitOf(card)) as keyof typeof cards.suits];
  return cards.name.replace("{rank}", rank).replace("{suit}", suit);
}

export function suitName(locale: Locale, suit: number): string {
  const { suits } = t(locale).cards;
  return suits[String(suit) as keyof typeof suits];
}

/** The players take seats 0, 1, … in order at a table seeded with `seed`; the host starts. */
export async function seatPlayers(
  browser: Browser,
  mode: "1v1" | "2v2",
  seed: number,
  people: { locale: Locale; name: string; character: string }[],
): Promise<Player[]> {
  const players: Player[] = [];
  let code = "";
  for (const [index, person] of people.entries()) {
    const page = await newPlayer(browser, person.locale, {
      name: person.name,
      character: person.character,
      named: true,
    });
    if (index === 0) {
      await open(page, "/");
      // A seeded deck is a test-only hook of the table API (`E2E=1`), so the host's
      // phone creates the table through the API (as a guest: an anonymous session), then
      // opens its link like everyone.
      code = await page.evaluate(
        async ({ mode, seed }) => {
          await fetch("/api/auth/sign-in/anonymous", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          const response = await fetch("/api/tables", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode, seed }),
          });
          return ((await response.json()) as { code: string }).code;
        },
        { mode, seed },
      );
    }
    await open(page, `/r/${code}`);
    await page.getByRole("button", { name: t(person.locale).lobby.sit }).click();
    await page.getByRole("button", { name: t(person.locale).lobby.imReady }).click();
    players.push({ page, locale: person.locale, name: person.name });
  }
  const host = players[0];
  if (host === undefined) throw new Error("no players");
  await host.page.getByRole("button", { name: t(host.locale).lobby.start, exact: true }).click();
  for (const player of players) {
    await expect(player.page.locator("[data-version]")).toBeVisible();
  }
  return players;
}

export async function atVersion(players: readonly Player[], version: number): Promise<void> {
  for (const { page } of players) {
    await expect(page.locator(`[data-version="${String(version)}"]`)).toBeAttached();
  }
}

/** Performs one planned action with the gestures a player would use. */
export async function perform(player: Player, step: Step): Promise<void> {
  const { page, locale } = player;
  const text = t(locale).table;
  const { action, before } = step;
  switch (action.type) {
    case "CallLastCard":
      await page.getByRole("button", { name: text.lastCard, exact: true }).click();
      return;
    case "Pass":
      await page.getByRole("button", { name: text.pass, exact: true }).click();
      return;
    case "Draw":
      await page
        .getByRole("button", {
          name: before.pendingAttack === action.seat ? text.drawThree : text.draw,
          exact: true,
        })
        .click();
      return;
    case "PlayCard": {
      const card = page
        .getByRole("group", { name: text.hand })
        .getByRole("button", { name: cardName(locale, action.card), exact: true });
      // Lift, then tap again: one tap alone never plays (R14.6).
      await card.click();
      await expect(card).toHaveAttribute("aria-pressed", "true");
      await card.click();
      const picker = page.getByRole("dialog");
      if (mustDeclareSuit(action.card)) {
        await picker
          .getByRole("button", { name: suitName(locale, action.declareSuit ?? 0), exact: true })
          .click();
      } else if (mayDeclareSuit(before, action.card)) {
        const choice =
          action.declareSuit === undefined
            ? text.keep.replace("{suit}", suitName(locale, suitOf(action.card)))
            : suitName(locale, action.declareSuit);
        await picker.getByRole("button", { name: choice, exact: true }).click();
      }
      return;
    }
  }
}

export async function play(
  plan: Plan,
  players: readonly Player[],
  after?: (step: Step) => Promise<void>,
) {
  for (const step of plan.steps) {
    const actor = players[step.action.seat];
    if (actor === undefined) throw new Error(`no player at seat ${String(step.action.seat)}`);
    await perform(actor, step);
    await atVersion(players, step.version);
    await after?.(step);
  }
}

export async function closeAll(players: readonly Player[]) {
  for (const { page } of players) await page.context().close();
}

export function at(players: readonly Player[], seat: number): Player {
  const player = players[seat];
  if (player === undefined) throw new Error(`no player at seat ${String(seat)}`);
  return player;
}

export const has = (step: Step, type: Step["events"][number]["type"]) =>
  step.events.some((event) => event.type === type);
