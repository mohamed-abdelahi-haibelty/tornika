import { expect, test } from "@playwright/test";
import { cardOf } from "@tornika/engine";
import { at, cardName, closeAll, has, play, seatPlayers, suitName, t } from "./table-driver.ts";
import { aceChainPolicy, findPlan, journeyOnePolicy, longestAceChain } from "./script.ts";

test.describe("playing at the table", () => {
  test(
    "journey 1: a seeded 1v1 to a win with a sleep, a suit change, a misplay and a Last card call",
    { tag: "@smoke" },
    async ({ browser }) => {
      test.setTimeout(90_000);
      const plan = findPlan(
        "1v1",
        journeyOnePolicy,
        (candidate) =>
          (["MisplayPenalized", "PlayerSlept", "SuitDeclared", "LastCardCalled"] as const).every(
            (type) => candidate.steps.some((step) => has(step, type)),
          ) &&
          // A plain draw from the pile and a Pass after it, so every gesture is used.
          candidate.steps.some(
            (step) => step.action.type === "Draw" && step.before.pendingAttack === null,
          ) &&
          candidate.steps.some((step) => step.action.type === "Pass"),
      );
      const players = await seatPlayers(browser, "1v1", plan.seed, [
        { locale: "en", name: "Seira", character: "seira" },
        { locale: "fr", name: "Mika", character: "mika" },
      ]);

      await play(plan, players, async (step) => {
        if (has(step, "MisplayPenalized")) {
          // Everyone sees the misplay; the requirement stays that of the last valid card.
          const offender = at(players, step.action.seat);
          const watcher = at(players, (step.action.seat + 1) % 2);
          // Both phones name the wrong card in a red caption before the penalty card.
          for (const { page } of [offender, watcher]) {
            await expect(page.locator('[data-caption-tone="error"]')).toBeVisible();
          }
          for (const { page, locale } of players) {
            await expect(page.getByText(t(locale).table.misplay, { exact: true })).toBeVisible();
            // The badge names the card to follow, or the declared suit (R14.2).
            const { requiredSuit, requiredRank, declaredBy } = step.before;
            const badge =
              declaredBy === null
                ? t(locale).table.follow.replace(
                    "{card}",
                    cardName(locale, cardOf(requiredSuit, requiredRank)),
                  )
                : t(locale).table.required.replace("{suit}", suitName(locale, requiredSuit));
            await expect(page.getByText(badge)).toBeVisible();
          }
        }
        const actor = at(players, step.action.seat);
        const other = at(players, (step.action.seat + 1) % 2);
        const otherText = t(other.locale).table;
        if (has(step, "PlayerSlept")) {
          await expect(other.page.getByText(otherText.youSleep)).toBeVisible();
        }
        if (has(step, "SuitDeclared")) {
          await expect(
            other.page.getByText(otherText.declaredBy.replace("{name}", actor.name)),
          ).toBeVisible();
        }
        if (has(step, "LastCardCalled")) {
          // The ribbon and the tag on the avatar both say it; the tag stays.
          await expect(
            other.page.getByText(otherText.lastCardCalled, { exact: true }).last(),
          ).toBeVisible();
        }
      });

      const winner = plan.final.winner ?? 0;
      for (const [seat, { page, locale }] of players.entries()) {
        const expected =
          seat === winner
            ? t(locale).table.victory
            : t(locale).table.wins.replace("{name}", players[winner]?.name ?? "");
        await expect(page.getByRole("heading", { name: expected, exact: true })).toBeVisible();
      }
      await closeAll(players);
    },
  );

  test(
    "journey 2: a seeded 2v2 with a four-Ace chain ends with the right team winning; Arabic keeps the table order",
    { tag: "@smoke" },
    async ({ browser }) => {
      test.setTimeout(150_000);
      const plan = findPlan("2v2", aceChainPolicy, (candidate) => longestAceChain(candidate) === 4);
      const players = await seatPlayers(browser, "2v2", plan.seed, [
        { locale: "en", name: "Seira", character: "seira" },
        { locale: "ar", name: "Mika", character: "mika" },
        { locale: "fr", name: "Riku", character: "riku" },
        { locale: "ar", name: "Nara", character: "nara" },
      ]);

      // In Arabic too, play runs bottom → right → top → left: seat 1's phone shows seat 2
      // on the right, seat 3 on top and seat 0 on the left.
      const arabic = players[1]?.page;
      if (arabic === undefined) throw new Error("no Arabic player");
      await expect(arabic.locator("html")).toHaveAttribute("dir", "rtl");
      const box = async (seat: number) =>
        arabic.locator(`[data-table] [data-seat="${String(seat)}"]`).boundingBox();
      const [bottom, right, top, left] = await Promise.all([box(1), box(2), box(3), box(0)]);
      await expect(arabic.locator('[data-table] [data-seat="2"]')).toHaveAttribute(
        "data-position",
        "right",
      );
      await expect(arabic.locator('[data-table] [data-seat="3"]')).toHaveAttribute(
        "data-position",
        "top",
      );
      await expect(arabic.locator('[data-table] [data-seat="0"]')).toHaveAttribute(
        "data-position",
        "left",
      );
      expect(right?.x ?? 0).toBeGreaterThan(left?.x ?? Infinity);
      expect(top?.y ?? Infinity).toBeLessThan(bottom?.y ?? 0);

      await play(plan, players);

      const winners = plan.final.winner;
      for (const [seat, { page, locale }] of players.entries()) {
        const text = t(locale).table;
        if (seat % 2 === winners) {
          const partner = players.find((_, s) => s % 2 === winners && s !== seat);
          await expect(
            page.getByRole("heading", {
              name: text.youAndPartnerWin.replace("{name}", partner?.name ?? ""),
              exact: true,
            }),
          ).toBeVisible();
        } else {
          const [first, second] = players.filter((_, s) => s % 2 === winners);
          await expect(
            page.getByRole("heading", {
              name: text.teamWins
                .replace("{first}", first?.name ?? "")
                .replace("{second}", second?.name ?? ""),
              exact: true,
            }),
          ).toBeVisible();
        }
      }
      await closeAll(players);
    },
  );
});
