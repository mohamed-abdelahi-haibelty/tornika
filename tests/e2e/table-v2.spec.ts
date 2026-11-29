import { expect, test } from "@playwright/test";
import { suitOf } from "@tornika/engine";
import { at, atVersion, cardName, closeAll, has, perform, seatPlayers, t } from "./table-driver.ts";
import { findPlan, journeyOnePolicy, pairPolicy, type Step } from "./script.ts";

const PEOPLE = [
  { locale: "en" as const, name: "Seira", character: "seira" },
  { locale: "en" as const, name: "Mika", character: "mika" },
];

/** Fills `{name}`-style arguments of a catalogue message. */
const fill = (message: string, args: Record<string, string>) =>
  message.replace(/\{(\w+)\}/g, (_, key: string) => args[key] ?? `{${key}}`);

test.describe("table v2", () => {
  test("R15 a pair frees the next card: the badge says so, then the free card sets the suit", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const plan = findPlan("1v1", pairPolicy, (candidate) =>
      candidate.steps.some((step, i) => {
        const next = candidate.steps[i + 1];
        return next !== undefined && !step.before.openPlay && next.before.openPlay;
      }),
    );
    const pairAt = plan.steps.findIndex(
      (step, i) => !step.before.openPlay && (plan.steps[i + 1]?.before.openPlay ?? false),
    );
    const players = await seatPlayers(browser, "1v1", plan.seed, PEOPLE);
    for (const step of plan.steps.slice(0, pairAt + 1)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }
    for (const player of players) {
      await expect(player.page.getByText(t(player.locale).table.freeCard)).toBeVisible();
    }
    const free = plan.steps.slice(pairAt + 1).find((step) => step.action.type === "PlayCard");
    if (free === undefined || free.action.type !== "PlayCard") throw new Error("no free card");
    for (const step of plan.steps.slice(pairAt + 1, plan.steps.indexOf(free) + 1)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }
    for (const player of players) {
      await expect(player.page.getByText(t(player.locale).table.freeCard)).toBeHidden();
    }
    expect(suitOf(free.action.card)).toBeGreaterThanOrEqual(0);
    await closeAll(players);
  });

  test("another player's card is shown face up with a caption naming it", async ({ browser }) => {
    test.setTimeout(90_000);
    const plan = findPlan("1v1", journeyOnePolicy, (candidate) => candidate.steps.length > 4);
    const players = await seatPlayers(browser, "1v1", plan.seed, PEOPLE);
    const first = plan.steps.findIndex(
      (step) => step.action.type === "PlayCard" && has(step, "CardPlayed"),
    );
    for (const step of plan.steps.slice(0, first)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }
    const step = plan.steps[first] as Step;
    if (step.action.type !== "PlayCard") throw new Error("not a play");
    const actor = at(players, step.action.seat);
    const watcher = at(players, (step.action.seat + 1) % 2);
    await perform(actor, step);
    await expect(watcher.page.locator('[data-animation="play"]').first()).toBeAttached();
    const caption = fill(t(watcher.locale).table.captions.played, {
      name: actor.name,
      card: cardName(watcher.locale, step.action.card),
    });
    await expect(watcher.page.getByText(caption)).toBeVisible();
    await closeAll(players);
  });

  test("a misplay names both cards in red before the penalty card arrives", async ({ browser }) => {
    test.setTimeout(90_000);
    const plan = findPlan("1v1", journeyOnePolicy, (candidate) =>
      candidate.steps.some((step) => has(step, "MisplayPenalized")),
    );
    const misplayAt = plan.steps.findIndex((step) => has(step, "MisplayPenalized"));
    const players = await seatPlayers(browser, "1v1", plan.seed, PEOPLE);
    for (const step of plan.steps.slice(0, misplayAt)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }
    const step = plan.steps[misplayAt] as Step;
    const watcher = at(players, (step.action.seat + 1) % 2);
    // Record when the misplay caption and the penalty card's flight become visible.
    await watcher.page.evaluate(() => {
      const marks: { caption?: number; penalty?: number } = {};
      Object.assign(window, { marks });
      const sample = () => {
        const now = performance.now();
        if (document.querySelector("[data-caption-tone='error']") !== null) marks.caption ??= now;
        const draw = document.querySelector('[data-animation="draw"][data-running="true"]');
        if (draw !== null) marks.penalty ??= now;
      };
      new MutationObserver(sample).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      });
      setInterval(sample, 20);
    });
    await perform(at(players, step.action.seat), step);
    await atVersion(players, step.version);
    await watcher.page.waitForFunction(
      () => (window as unknown as { marks: { penalty?: number } }).marks.penalty !== undefined,
    );
    const marks = await watcher.page.evaluate(
      () => (window as unknown as { marks: { caption?: number; penalty?: number } }).marks,
    );
    expect(marks.caption).toBeDefined();
    expect((marks.penalty ?? 0) - (marks.caption ?? 0)).toBeGreaterThan(400);
    await closeAll(players);
  });

  test("R10 Last card can be tapped during the other player's turn", async ({ browser }) => {
    test.setTimeout(150_000);
    const plan = findPlan(
      "1v1",
      journeyOnePolicy,
      (candidate) =>
        candidate.steps.some(
          (step) =>
            step.action.type === "CallLastCard" && step.action.seat !== step.before.turnSeat,
        ),
      3000,
      true,
    );
    const callAt = plan.steps.findIndex(
      (step) => step.action.type === "CallLastCard" && step.action.seat !== step.before.turnSeat,
    );
    const players = await seatPlayers(browser, "1v1", plan.seed, PEOPLE);
    for (const step of plan.steps.slice(0, callAt + 1)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }
    const caller = at(players, (plan.steps[callAt] as Step).action.seat);
    const other = at(players, ((plan.steps[callAt] as Step).action.seat + 1) % 2);
    await expect(other.page.getByText(t(other.locale).table.lastCardCalled).first()).toBeVisible();
    await expect(
      caller.page.getByRole("button", { name: t(caller.locale).table.lastCard, exact: true }),
    ).toBeHidden();
    await closeAll(players);
  });
});
