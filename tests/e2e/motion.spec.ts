import { expect, test } from "@playwright/test";
import { at, atVersion, closeAll, has, perform, seatPlayers, t } from "./table-driver.ts";
import { findPlan, journeyOnePolicy } from "./script.ts";

test.describe("table motion", () => {
  test("with reduced motion, a sleep shows its caption and nothing moves on the table", async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const plan = findPlan("1v1", journeyOnePolicy, (candidate) =>
      candidate.steps.some((step) => has(step, "PlayerSlept")),
    );
    const sleepAt = plan.steps.findIndex((step) => has(step, "PlayerSlept"));
    const players = await seatPlayers(browser, "1v1", plan.seed, [
      { locale: "en", name: "Seira", character: "seira" },
      { locale: "fr", name: "Mika", character: "mika" },
    ]);
    const sleep = plan.steps[sleepAt];
    if (sleep === undefined) throw new Error("no sleep in the plan");
    // In 1v1 the sleeper is the player who did not play the sleep card.
    const sleeper = at(players, (sleep.action.seat + 1) % 2);
    await sleeper.page.emulateMedia({ reducedMotion: "reduce" });
    await expect(sleeper.page.locator('[data-table][data-motion="reduced"]')).toBeVisible();

    for (const step of plan.steps.slice(0, sleepAt)) {
      await perform(at(players, step.action.seat), step);
      await atVersion(players, step.version);
    }

    // Record every animation that runs on the table from here until the sleep has played.
    // Sampled on every DOM change (animations start as their elements mount) and on a
    // timer; a background page's animation frames may be throttled.
    await sleeper.page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seenAnimations: seen, sawSleep: false });
      const table = document.querySelector("[data-table]");
      if (table === null) throw new Error("no table");
      const sample = () => {
        if (table.querySelector('[data-animation="sleep"]') !== null) {
          Object.assign(window, { sawSleep: true });
        }
        for (const animation of table.getAnimations({ subtree: true })) {
          const effect = animation.effect;
          if (!(effect instanceof KeyframeEffect)) continue;
          const name = animation instanceof CSSAnimation ? animation.animationName : "script";
          const target = effect.target instanceof Element ? effect.target.className : "";
          const moved = effect.getKeyframes().some((frame) => "transform" in frame);
          seen.push(`${moved ? "transform" : "opacity"} ${name} ${String(target)}`);
        }
      };
      new MutationObserver(sample).observe(table, { subtree: true, childList: true });
      setInterval(sample, 20);
    });

    await perform(at(players, sleep.action.seat), sleep);
    await atVersion(players, sleep.version);
    await expect(sleeper.page.getByText(t(sleeper.locale).table.youSleep)).toBeVisible();
    // The sleep animation ran and finished (it leaves the overlay when done).
    await sleeper.page.waitForFunction(
      () =>
        (window as unknown as { sawSleep: boolean }).sawSleep &&
        document.querySelector('[data-animation="sleep"]') === null,
    );

    const seen = await sleeper.page.evaluate(
      () => (window as unknown as { seenAnimations: string[] }).seenAnimations,
    );
    // Animations did run (fades), and none of them moved anything.
    const kinds = [...new Set(seen)];
    expect(kinds.some((kind) => kind.startsWith("opacity"))).toBe(true);
    expect(kinds.filter((kind) => kind.startsWith("transform"))).toEqual([]);
    await closeAll(players);
  });
});
