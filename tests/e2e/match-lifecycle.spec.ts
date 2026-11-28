import { expect, type Page, test } from "@playwright/test";
import { PROTOCOL_VERSION } from "../../packages/protocol/src/version.ts";
import { messages } from "./catalogues.ts";
import { newPlayer, open } from "./players.ts";
import { aceChainPolicy, findPlan } from "./script.ts";
import { at, atVersion, closeAll, perform, play, seatPlayers } from "./table-driver.ts";

const { en } = messages;

async function versionOf(page: Page): Promise<number> {
  return Number(await page.locator("[data-version]").getAttribute("data-version"));
}

test.describe("match lifecycle", () => {
  test(
    "journey 3: a phone drops mid-attack, the bot decides after the grace, and the phone comes back to the live table",
    { tag: "@smoke" },
    async ({ browser }) => {
      test.setTimeout(90_000);
      const plan = findPlan("1v1", aceChainPolicy, (candidate) =>
        candidate.steps.some((step) => step.before.pendingAttack !== null),
      );
      const attackAt = plan.steps.findIndex((step) => step.before.pendingAttack !== null);
      const players = await seatPlayers(browser, "1v1", plan.seed, [
        { locale: "en", name: "Seira", character: "seira" },
        { locale: "en", name: "Mika", character: "mika" },
      ]);
      for (const step of plan.steps.slice(0, attackAt)) {
        await perform(at(players, step.action.seat), step);
        await atVersion(players, step.version);
      }
      const decision = plan.steps[attackAt];
      if (decision?.before.pendingAttack == null) throw new Error("no attack");
      const target = at(players, decision.before.pendingAttack);
      const other = at(players, (decision.before.pendingAttack + 1) % 2);
      const before = await versionOf(other.page);

      // Losing the network is never a Leave: the seat is held, then the bot plays it.
      await target.page.context().setOffline(true);
      await expect(target.page.getByText(en.connection.lost)).toBeVisible();
      await expect(other.page.getByText(en.table.away, { exact: true })).toBeVisible();
      await expect(other.page.getByText(en.table.botPlaying)).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => versionOf(other.page), { timeout: 10_000 }).toBeGreaterThan(before);

      const back = Date.now();
      await target.page.context().setOffline(false);
      const live = await versionOf(other.page);
      await expect(target.page.locator(`[data-version="${String(live)}"]`)).toBeAttached();
      expect(Date.now() - back).toBeLessThan(2_000);
      await expect(
        target.page.getByRole("group", { name: en.table.hand }).getByRole("button").first(),
      ).toBeVisible();
      await expect(other.page.getByText(en.table.botPlaying)).toHaveCount(0);
      await closeAll(players);
    },
  );

  test("journey 4: Play again by everyone deals a new match with the dealer rotated", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const plan = findPlan("1v1", aceChainPolicy, () => true);
    const players = await seatPlayers(browser, "1v1", plan.seed, [
      { locale: "en", name: "Seira", character: "seira" },
      { locale: "en", name: "Mika", character: "mika" },
    ]);
    const dealer = plan.steps[0]?.before.dealerSeat ?? 0;
    await play(plan, players);

    const [first, second] = players;
    if (first === undefined || second === undefined) throw new Error("two players");
    await first.page.getByRole("button", { name: en.table.playAgain }).click();
    await expect(first.page.getByRole("button", { name: en.table.waitingOthers })).toBeDisabled();
    await second.page.getByRole("button", { name: en.table.playAgain }).click();
    for (const { page } of players) {
      await expect(page.getByRole("button", { name: en.table.playAgain })).toHaveCount(0);
      await expect(page.locator("[data-dealer]")).toHaveAttribute(
        "data-dealer",
        String((dealer + 1) % 2),
      );
      await expect(
        page.getByRole("group", { name: en.table.hand }).getByRole("button"),
      ).toHaveCount(5);
    }
    await closeAll(players);
  });

  test("journey 5: a ?watch spectator sees no hand and no controls, and a console action is refused", async ({
    browser,
  }) => {
    const plan = findPlan("1v1", aceChainPolicy, () => true);
    const players = await seatPlayers(browser, "1v1", plan.seed, [
      { locale: "en", name: "Seira", character: "seira" },
      { locale: "en", name: "Mika", character: "mika" },
    ]);
    const code = new URL(at(players, 0).page.url()).pathname.split("/").at(-1) ?? "";
    const spectator = await newPlayer(browser, "en", {
      name: "Kai",
      character: "kai",
      named: true,
    });
    await open(spectator, `/r/${code}?watch`);
    await expect(spectator.getByText(`${en.table.watching} ·`, { exact: false })).toBeVisible();
    await expect(spectator.getByRole("group", { name: en.table.hand })).toHaveCount(0);
    await expect(spectator.getByRole("button", { name: en.table.play, exact: true })).toHaveCount(
      0,
    );
    await expect(spectator.getByRole("button", { name: en.table.draw, exact: true })).toHaveCount(
      0,
    );
    await expect(spectator.getByRole("button", { name: en.chat.title, exact: true })).toBeVisible();

    // A spectator's own socket, driven from the console, cannot act for anyone (Invariant 4).
    const refusal = await spectator.evaluate(
      async ({ table, protocol }) =>
        new Promise<string>((resolve) => {
          const ws = new WebSocket(
            `${location.origin.replace(/^http/, "ws")}/api/tables/${table}/ws`,
          );
          // The page's own (anonymous) session cookie goes with the upgrade.
          ws.onopen = () => {
            ws.send(
              JSON.stringify({
                type: "hello",
                protocol,
                guest: { name: "Spy", avatar: "kai" },
              }),
            );
          };
          ws.onmessage = (event) => {
            const message = JSON.parse(String(event.data)) as {
              type: string;
              role?: string;
              actionId?: string;
              code?: string;
            };
            if (message.type === "welcome" && message.role === "visitor") {
              ws.send(JSON.stringify({ type: "watch", actionId: "watch-000001" }));
            }
            if (message.type === "ack" && message.actionId === "watch-000001") {
              ws.send(
                JSON.stringify({
                  type: "action",
                  actionId: "spy-0000001",
                  baseVersion: 0,
                  action: { type: "Draw" },
                }),
              );
            }
            if (message.type === "error" && message.actionId === "spy-0000001") {
              resolve(message.code ?? "");
            }
          };
        }),
      { table: code, protocol: PROTOCOL_VERSION },
    );
    expect(refusal).toBe("NOT_YOUR_TURN");
    await spectator.context().close();
    await closeAll(players);
  });
});
