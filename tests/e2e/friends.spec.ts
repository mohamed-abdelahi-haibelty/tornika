import { expect, test, type Browser } from "@playwright/test";
import { messages } from "./catalogues";
import { createTable, newPlayer, open } from "./players";
import { signInAs, uniqueName } from "./table-driver";

async function account(browser: Browser, prefix: string, transferReady = false) {
  const page = await newPlayer(browser, "en");
  const username = uniqueName(prefix);
  await open(page, "/");
  await signInAs(page, username, transferReady);
  await open(page, "/");
  await expect(page.getByText(username, { exact: true })).toBeVisible();
  return { page, username };
}

test("two accounts become friends and the invite card opens the inviter’s table @smoke", async ({
  browser,
}) => {
  const [host, peer] = await Promise.all([account(browser, "Host"), account(browser, "Peer")]);
  const en = messages.en;
  await host.page.getByRole("button", { name: en.tabs.friends, exact: true }).click();
  await host.page.getByRole("button", { name: en.friends.addFriend }).click();
  await host.page.getByRole("searchbox", { name: en.friends.search }).fill(peer.username);
  await host.page
    .getByRole("button", { name: en.friends.addNamed.replace("{name}", peer.username) })
    .click();
  const request = peer.page.getByRole("region", { name: en.friends.requests });
  await expect(request.getByText(host.username, { exact: true })).toBeVisible();
  await expect(peer.page.getByRole("dialog")).toHaveCount(0);
  await request.getByRole("button", { name: en.friends.accept }).click();
  await expect(request).toHaveCount(0);
  await host.page.getByRole("button", { name: en.common.back }).click();
  await expect(
    host.page.getByRole("button", { name: `${peer.username} ${en.friends.online}` }),
  ).toBeVisible();

  await host.page.getByRole("button", { name: en.tabs.play, exact: true }).click();
  const code = await createTable(host.page, "1v1");
  await host.page.getByRole("button", { name: en.friends.inviteFriends }).click();
  await host.page
    .getByRole("button", { name: en.friends.inviteNamed.replace("{name}", peer.username) })
    .click();
  const invite = peer.page.getByRole("region", { name: en.friends.invites });
  await expect(
    invite.getByText(en.friends.inviteTitle.replace("{name}", host.username)),
  ).toBeVisible();
  await expect(peer.page.getByRole("dialog")).toHaveCount(0);
  const socket = peer.page.waitForEvent("websocket", {
    predicate: (connection) => new URL(connection.url()).pathname === `/api/tables/${code}/ws`,
  });
  await invite.getByRole("button", { name: en.join.submit, exact: true }).click();
  await socket;
  await expect(
    peer.page.getByRole("heading", { name: en.lobby.tableOf.replace("{name}", host.username) }),
  ).toBeVisible();
  await host.page.context().close();
  await peer.page.context().close();
});

test("a signed friend QR can be added from an image", async ({ browser }) => {
  const [owner, scanner] = await Promise.all([account(browser, "Owner"), account(browser, "Scan")]);
  const en = messages.en;
  for (const { page } of [owner, scanner]) {
    await page.getByRole("button", { name: en.tabs.friends, exact: true }).click();
    await page.getByRole("button", { name: en.friends.addFriend }).click();
  }
  const code = await owner.page.getByRole("img", { name: en.friends.myQr }).screenshot();
  await scanner.page
    .getByLabel(en.friends.scanImage)
    .setInputFiles({ name: "friend.png", mimeType: "image/png", buffer: code });
  await expect(scanner.page.getByText(en.friends.sent)).toBeVisible();
  await owner.page.getByRole("button", { name: en.common.back }).click();
  await expect(
    owner.page.getByRole("region", { name: en.friends.requests }).getByText(scanner.username),
  ).toBeVisible();
  await owner.page.context().close();
  await scanner.page.context().close();
});

test("sends coins to a friend, states a refusal, and updates both wallet histories @smoke", async ({
  browser,
}) => {
  const [sender, receiver] = await Promise.all([
    account(browser, "Send", true),
    account(browser, "Recv"),
  ]);
  const en = messages.en;
  await sender.page.getByRole("button", { name: en.tabs.friends, exact: true }).click();
  await sender.page.getByRole("button", { name: en.friends.addFriend }).click();
  await sender.page.getByRole("searchbox", { name: en.friends.search }).fill(receiver.username);
  await sender.page
    .getByRole("button", { name: en.friends.addNamed.replace("{name}", receiver.username) })
    .click();
  await receiver.page
    .getByRole("region", { name: en.friends.requests })
    .getByRole("button", { name: en.friends.accept })
    .click();
  await sender.page.getByRole("button", { name: en.common.back }).click();

  await receiver.page.getByRole("button", { name: en.tabs.friends, exact: true }).click();
  await receiver.page
    .getByRole("button", { name: en.transfer.sendNamed.replace("{name}", sender.username) })
    .click();
  await expect(
    receiver.page.getByRole("dialog").getByText(en.transfer.ageRequired.replace("{days}", "3")),
  ).toBeVisible();
  await receiver.page.getByRole("button", { name: en.transfer.ok, exact: true }).click();
  await receiver.page.getByRole("button", { name: en.tabs.play, exact: true }).click();

  await sender.page
    .getByRole("button", { name: en.transfer.sendNamed.replace("{name}", receiver.username) })
    .click();
  await sender.page.getByRole("button", { name: "1,000", exact: true }).click();
  await sender.page.getByRole("button", { name: en.transfer.continue, exact: true }).click();
  await expect(
    sender.page.getByRole("heading", {
      name: en.transfer.confirm.replace("{amount}", "1,000").replace("{name}", receiver.username),
    }),
  ).toBeVisible();
  await sender.page.getByRole("button", { name: en.transfer.send, exact: true }).click();
  await expect(
    receiver.page.getByText(
      en.transfer.received.replace("{name}", sender.username).replace("{amount}", "1,000"),
    ),
  ).toBeVisible();
  await expect(receiver.page.getByRole("dialog")).toHaveCount(0);
  await expect(
    sender.page.getByText(
      en.transfer.sent.replace("{amount}", "1,000").replace("{name}", receiver.username),
    ),
  ).toBeVisible();
  await sender.page.getByRole("button", { name: en.tabs.play, exact: true }).click();
  for (const [player, balance, amount] of [
    [sender, "9,000", "−1,000"],
    [receiver, "11,000", "+1,000"],
  ] as const) {
    await player.page
      .getByRole("button", { name: en.wallet.chip.replace("{amount}", balance) })
      .click();
    const movement = player.page
      .getByRole("listitem")
      .filter({ hasText: en.wallet.kinds.transfer });
    await expect(movement).toContainText(amount);
    await player.page.context().close();
  }
});
