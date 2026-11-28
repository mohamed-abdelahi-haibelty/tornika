import { expect, test, type Browser } from "@playwright/test";
import { messages } from "./catalogues";
import { createTable, newPlayer, open } from "./players";
import { signInAs, uniqueName } from "./table-driver";

async function account(browser: Browser, prefix: string) {
  const page = await newPlayer(browser, "en");
  const username = uniqueName(prefix);
  await open(page, "/");
  await signInAs(page, username);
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
