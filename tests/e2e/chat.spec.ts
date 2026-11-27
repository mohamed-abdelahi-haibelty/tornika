import { expect, test } from "@playwright/test";
import { messages } from "./catalogues";
import { seatPlayers } from "./table-driver";

test("a table message appears on the sender’s avatar and can be reported and hidden", async ({
  browser,
}) => {
  const [host, peer] = await seatPlayers(browser, "1v1", 4, [
    { locale: "en", name: "Seira", character: "seira" },
    { locale: "fr", name: "Mika", character: "mika" },
  ]);
  if (host === undefined || peer === undefined) throw new Error("two players required");
  const { en, fr } = messages;
  const text = "Bien joué";
  await peer.page.getByRole("button", { name: fr.chat.title, exact: true }).click();
  await peer.page.getByRole("textbox", { name: fr.chat.compose }).fill(text);
  await peer.page.getByRole("button", { name: fr.chat.send, exact: true }).click();
  await expect(host.page.locator("[data-chat-bubble]").getByText(text)).toBeVisible();

  await host.page
    .getByRole("button", { name: en.chat.openPlayer.replace("{name}", "Mika") })
    .click();
  await host.page.getByRole("button", { name: en.chat.report, exact: true }).click();
  await host.page.getByRole("radio", { name: en.chat.reasons.spam }).check();
  const response = host.page.waitForResponse(
    (reply) => new URL(reply.url()).pathname === "/api/reports",
  );
  await host.page.getByRole("button", { name: en.chat.sendReport }).click();
  expect((await response).status()).toBe(201);
  await expect(host.page.getByRole("heading", { name: en.chat.reported })).toBeVisible();
  await host.page.getByRole("switch", { name: en.chat.alsoMute.replace("{name}", "Mika") }).click();
  await host.page.getByRole("button", { name: en.chat.back }).click();
  await host.page.getByRole("button", { name: /^Chat/ }).click();
  await expect(host.page.getByRole("list", { name: en.chat.messages }).getByText(text)).toHaveCount(
    0,
  );

  for (const player of [host, peer]) await player.page.context().close();
});
